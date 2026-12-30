#include "DocumentDetails.hpp"

#include "Tokenizer.hpp"

#include <algorithm>
#include <cctype>
#include <optional>
#include <string_view>
#include <utility>

namespace margelo::nitro::datacomvn_tinyaeroner {

namespace DocumentDetails {

namespace {

using Token = Pnr2Engine::TokenInput;
using TokenKind = Pnr2Engine::TokenKind;

constexpr int32_t MAX_DATE_TOKENS = 9;    // `15 tháng 3 năm 2021`, `10 / 05 / 2021`
constexpr int32_t MAX_LABEL_FILLERS = 6;  // `Ngày hết hạn hộ chiếu là:`
constexpr int32_t MAX_PLACE_TOKENS = 20;
constexpr int32_t MAX_BLOCK_LINES = 8;    // a pasted form lists a passenger's fields on consecutive lines

// ============================================================================
// Labels
// ============================================================================

struct Label {
  Kind kind;
  Strength strength;
  std::vector<std::string_view> words; // without accents, lower case
};

const std::vector<Label>& labels() {
  using enum Kind;
  using enum Strength;
  // A longer label comes before one it contains.
  static const std::vector<Label> L = {
      {IssuePlace, Clear, {"noi", "cap"}},
      {IssuePlace, Clear, {"co", "quan", "cap"}},
      {IssuePlace, Clear, {"noi", "phat", "hanh"}},
      {IssuePlace, Clear, {"place", "of", "issue"}},
      {IssuePlace, Clear, {"issue", "place"}},
      {IssuePlace, Clear, {"issuing", "authority"}},
      {IssuePlace, Clear, {"issued", "by"}},
      {IssuePlace, Bare, {"cap", "tai"}},
      {IssuePlace, Bare, {"cap", "boi"}},
      {IssueDate, Clear, {"ngay", "thang", "nam", "cap"}},
      {IssueDate, Clear, {"ngay", "cap"}},
      {IssueDate, Clear, {"cap", "ngay"}},
      {IssueDate, Clear, {"date", "of", "issue"}},
      {IssueDate, Clear, {"issue", "date"}},
      {IssueDate, Clear, {"issued", "date"}},
      {IssueDate, Weak, {"ngay", "phat", "hanh"}},
      {IssueDate, Weak, {"issued"}},
      {IssueDate, Weak, {"issue"}},
      {IssueDate, Weak, {"doi"}},
      {IssueDate, Bare, {"cap"}},
      {ExpiryDate, Clear, {"co", "gia", "tri", "den"}},
      {ExpiryDate, Clear, {"date", "of", "expiry"}},
      {ExpiryDate, Clear, {"expiry", "date"}},
      {ExpiryDate, Clear, {"expiration", "date"}},
      {ExpiryDate, Weak, {"ngay", "het", "han"}},
      {ExpiryDate, Weak, {"het", "han"}},
      {ExpiryDate, Weak, {"gia", "tri", "den"}},
      {ExpiryDate, Voucher, {"han", "su", "dung"}},
      {ExpiryDate, Voucher, {"han", "dung"}},
      {ExpiryDate, Weak, {"han", "den"}},
      {ExpiryDate, Clear, {"han", "ho", "chieu"}},
      {ExpiryDate, Clear, {"han", "passport"}},
      {ExpiryDate, Clear, {"han", "hc"}},
      {ExpiryDate, Clear, {"han", "pp"}},
      {ExpiryDate, Clear, {"han", "cccd"}},
      {ExpiryDate, Clear, {"han", "can", "cuoc"}},
      {ExpiryDate, Weak, {"valid", "until"}},
      {ExpiryDate, Weak, {"valid", "to"}},
      {ExpiryDate, Weak, {"valid", "thru"}},
      {ExpiryDate, Weak, {"expiry"}},
      {ExpiryDate, Weak, {"expires"}},
      {ExpiryDate, Weak, {"expired"}},
      {ExpiryDate, Weak, {"exp"}},
      {ExpiryDate, Voucher, {"hsd"}},
      {ExpiryDate, Weak, {"doe"}},
      {ExpiryDate, Bare, {"han"}},
  };
  return L;
}

bool isAscii(const std::string& s) {
  return std::all_of(s.begin(), s.end(), [](unsigned char c) { return c < 0x80U; });
}

bool oneOf(std::string_view word, std::initializer_list<std::string_view> list) {
  return std::find(list.begin(), list.end(), word) != list.end();
}

// Without accents `hạn` is also the name `Hân`, and `cấp` is also `cặp`. Written with accents, only the right word counts.
bool hasRightAccents(const Token& t, std::string_view folded) {
  if (folded == "doi" || folded == "doe") return t.clean == "DOI" || t.clean == "DOE"; // not `đổi`, `Doi`
  if (isAscii(t.clean)) return true;
  if (folded == "cap") return oneOf(t.clean, {"cấp", "Cấp", "CẤP"});
  if (folded == "han") return oneOf(t.clean, {"hạn", "Hạn", "HẠN"});
  if (folded == "noi") return oneOf(t.clean, {"nơi", "Nơi", "NƠI"});
  return true;
}

// The date belongs to something else: `visa hết hạn`, `vé có giá trị đến`.
bool isOtherSubject(const std::string& folded) {
  return oneOf(folded, {"visa", "ve", "ticket", "voucher", "booking", "code", "pnr", "cho", "gplx", "lai", "hiem",
                        "dung", "toan", "coupon", "km", "uu", "phep", "eta", "evisa"});
}

bool isDocumentWord(const std::string& folded) {
  return oneOf(folded, {"ho", "chieu", "hc", "pp", "ppt", "passport", "cccd", "cc", "cmnd", "can", "cuoc", "cong",
                        "dan", "the", "giay", "to"});
}

bool isPlaceEndWord(const std::string& folded) {
  return oneOf(folded, {"sdt", "dt", "tel", "phone", "email", "mail", "sinh", "dob", "cccd", "cmnd", "passport", "pp",
                        "gioi", "quoc", "nationality", "sex", "gender", "stk", "mst", "lien", "ngay"});
}

// ============================================================================
// Text
// ============================================================================

size_t at(int32_t i) { return static_cast<size_t>(i); }

bool isBreak(const Token& t) { return t.kind == TokenKind::Nl || t.kind == TokenKind::BlankNl; }

struct Match {
  Kind kind;
  Strength strength;
  int32_t tStart;
  int32_t tEnd;
};

class Locator {
public:
  Locator(const Tokens& tokens, const Spans& modelSpans, const DateReader& readDate)
      : toks_(tokens), readDate_(readDate), size_(static_cast<int32_t>(tokens.size())), spanAt_(tokens.size(), -1),
        startsName_(tokens.size(), false), folded_(tokens.size()) {
    for (const auto& s : modelSpans) {
      for (int32_t i = s.tStart; i < s.tEnd; ++i) spanAt_[at(i)] = static_cast<int8_t>(s.labelId);
      if (s.labelId == NAME) startsName_[at(s.tStart)] = true;
    }
    for (int32_t i = 0; i < size_; ++i) {
      if (toks_[at(i)].kind == TokenKind::Word || toks_[at(i)].kind == TokenKind::Alnum) {
        folded_[at(i)] = Tokenizer::foldAscii(toks_[at(i)].clean);
      }
    }
  }

  std::vector<Value> read() {
    for (int32_t i = 0; i < size_;) {
      const int32_t end = lineEnd(i);
      if (!readTableLine(i, end)) readLine(i, end);
      i = end + 1;
    }
    return std::move(found_);
  }

private:
  static constexpr int8_t NAME = 0, TITLE = 2, DOB = 3, DOC = 4;

  bool isTab(int32_t i) const { return toks_[at(i)].kind == TokenKind::Tab; }
  bool isPunct(int32_t i) const { return toks_[at(i)].kind == TokenKind::Punct; }
  bool isWordLike(int32_t i) const { return !folded_[at(i)].empty(); }

  // Index of the line break that ends the line, or the number of tokens.
  int32_t lineEnd(int32_t i) const {
    while (i < size_ && !isBreak(toks_[at(i)])) ++i;
    return i;
  }

  int digitsIn(int32_t i) const {
    const auto& s = toks_[at(i)].clean;
    return static_cast<int>(std::count_if(s.begin(), s.end(), [](unsigned char c) { return std::isdigit(c); }));
  }

  std::string textOf(int32_t from, int32_t to) const {
    std::string out;
    for (int32_t i = from; i < to; ++i) {
      if (i > from && toks_[at(i)].spaceBefore) out.push_back(' ');
      out += toks_[at(i)].clean;
    }
    return out;
  }

  bool hasSpan(int8_t label, int32_t from, int32_t to) const {
    return std::find(spanAt_.begin() + from, spanAt_.begin() + to, label) != spanAt_.begin() + to;
  }

  std::optional<Match> labelAt(int32_t i, int32_t end) const {
    for (const auto& l : labels()) {
      const auto n = static_cast<int32_t>(l.words.size());
      if (i + n > end) continue;
      bool ok = true;
      for (int32_t k = 0; k < n && ok; ++k) {
        const int32_t t = i + k;
        // `han` in `Nguyen Ngoc Han` is a name. A label of several words is one even if the model saw a name there.
        ok = folded_[at(t)] == l.words[at(k)] && hasRightAccents(toks_[at(t)], folded_[at(t)]) &&
             (n > 1 || spanAt_[at(t)] != NAME);
      }
      if (!ok) continue;
      // With its accents, `cấp` or `hạn` can no longer be another word or a name.
      const bool plain = l.strength == Strength::Bare && isAscii(toks_[at(i)].clean);
      return Match{l.kind, l.strength == Strength::Bare && !plain ? Strength::Weak : l.strength, i, i + n};
    }
    return std::nullopt;
  }

  bool aboutSomethingElse(int32_t label, int32_t begin) const {
    for (int32_t i = label - 1, words = 0; i >= begin && words < 3; --i) {
      const auto& t = toks_[at(i)];
      if (isPunct(i) && t.clean != "-" && t.clean != ":") return false;
      if (t.kind == TokenKind::Digits || isTab(i) || spanAt_[at(i)] >= 0) return false;
      if (isWordLike(i)) {
        if (isOtherSubject(folded_[at(i)])) return true;
        ++words;
      }
    }
    return false;
  }

  struct FoundDate {
    int32_t tStart;
    int32_t tEnd;
    Date date;
  };

  std::optional<FoundDate> dateAt(int32_t i, int32_t end) const {
    if (i >= end || digitsIn(i) == 0) return std::nullopt;
    for (int32_t to = std::min(end, i + MAX_DATE_TOKENS); to > i; --to) {
      if (isPunct(to - 1) || isTab(to - 1)) continue;
      Date d = readDate_(textOf(i, to));
      if (d.isDate) return FoundDate{i, to, std::move(d)};
    }
    return std::nullopt;
  }

  // The date, when the line holds nothing else.
  std::optional<FoundDate> dateLine(int32_t begin) const {
    const int32_t end = lineEnd(begin);
    auto date = dateAt(begin, end);
    if (date && date->tEnd != end) date.reset();
    return date;
  }

  // First token after the label that is not a separator or a word such as `ngày`, `hộ chiếu`.
  int32_t skipFillers(const Match& m, int32_t end) const {
    int32_t i = m.tEnd;
    for (int32_t words = 0; i < end; ++i) {
      if (isTab(i)) continue;
      if (isPunct(i)) {
        if (oneOf(toks_[at(i)].clean, {",", ";", "?", "!"})) break;
        continue;
      }
      if (digitsIn(i) > 0 || m.strength == Strength::Bare || toks_[at(m.tStart)].clean == "DOI") break;
      if (!oneOf(folded_[at(i)], {"ngay", "la", "den", "date", "on", "until"}) && !isDocumentWord(folded_[at(i)])) break;
      if (++words > MAX_LABEL_FILLERS) break;
    }
    return i;
  }

  int32_t afterPunct(int32_t i, int32_t end) const {
    while (i < end && (isPunct(i) || isTab(i))) ++i;
    return i;
  }

  void addDate(const Match& m, const FoundDate& d, bool inTable = false, bool sure = true) {
    auto reasons = d.date.reasons;
    if (!sure) reasons.push_back("LOW_CONFIDENCE");
    found_.push_back({m.kind, m.strength, inTable, m.tStart, d.tStart, d.tEnd, d.date.iso, std::move(reasons)});
  }

  // ---- `label: value` -------------------------------------------------------

  void readLine(int32_t begin, int32_t end) {
    for (int32_t i = begin; i < end;) {
      const auto m = labelAt(i, end);
      if (!m) {
        i = std::max(readSsrDocs(i, begin, end), readIssuerBeforeDate(i, end));
        continue;
      }
      i = m->tEnd;
      if (aboutSomethingElse(m->tStart, begin)) continue;
      if (m->strength == Strength::Bare && !hasSpan(DOC, begin, m->tStart)) continue;
      if (m->kind == Kind::IssuePlace) {
        i = std::max(i, readPlace(*m, begin, afterPunct(m->tEnd, end), end));
        continue;
      }
      const int32_t valueAt = skipFillers(*m, end);
      if (const auto date = dateAt(valueAt, end)) {
        addDate(*m, *date);
        i = date->tEnd;
        if (m->kind == Kind::IssueDate) i = std::max(i, readPlaceAfterDate(*m, begin, i, end));
      } else if (valueAt == end) {
        readDateBelow(*m, begin, end);
      }
    }
  }

  // The label alone on a line whose value is below.
  std::optional<Match> emptyDateLabel(int32_t begin) const {
    if (begin < 0 || begin >= size_) return std::nullopt;
    const int32_t end = lineEnd(begin);
    for (int32_t i = begin; i < end; ++i) {
      if (const auto m = labelAt(i, end)) {
        const bool empty = m->kind != Kind::IssuePlace && skipFillers(*m, end) == end;
        return empty ? m : std::nullopt;
      }
    }
    return std::nullopt;
  }

  bool singleBreak(int32_t i) const { return i < size_ && toks_[at(i)].kind == TokenKind::Nl; }

  void readDateBelow(const Match& m, int32_t begin, int32_t end) {
    if (!singleBreak(end)) return;
    if (begin > 0) {
      int32_t above = begin - 1;
      while (above > 0 && !isBreak(toks_[at(above - 1)])) --above;
      if (emptyDateLabel(above)) return; // read together with the label above
    }
    const int32_t second = end + 1;
    const int32_t secondEnd = lineEnd(second);
    const auto other = emptyDateLabel(second);
    if (!other) {
      const auto date = dateAt(second, secondEnd);
      // One date per line is a pasted column, where each date is another passenger's.
      if (date && !(isLineOfDate(second) && singleBreak(secondEnd) && isLineOfDate(secondEnd + 1))) addDate(m, *date);
      return;
    }
    // Two labels, then two dates in the same order
    if (other->kind == m.kind || !singleBreak(secondEnd)) return;
    const auto first = dateLine(secondEnd + 1);
    if (!first || !singleBreak(first->tEnd)) return;
    const auto last = dateLine(first->tEnd + 1);
    if (!last || (singleBreak(last->tEnd) && isLineOfDate(last->tEnd + 1))) return;
    addDate(m, *first);
    addDate(*other, *last);
  }

  bool isLineOfDate(int32_t begin) const { return begin < size_ && dateLine(begin).has_value(); }

  bool startsAuthority(int32_t i, int32_t end) const {
    const auto& w = folded_[at(i)];
    const std::string next = i + 1 < end ? folded_[at(i + 1)] : "";
    return w == "cuc" || toks_[at(i)].clean == "CA" || (w == "cong" && next == "an") || (w == "bo" && next == "cong");
  }

  // `do Công an Hà Nội cấp ngày 10/05/2021`. `Đỗ Công An` alone is a person.
  int32_t readIssuerBeforeDate(int32_t i, int32_t end) {
    if (folded_[at(i)] != "do" || i + 1 >= end || !startsAuthority(i + 1, end)) return i + 1;
    for (int32_t to = i + 2; to < std::min(end, i + 2 + MAX_PLACE_TOKENS) && digitsIn(to) == 0 && !isTab(to); ++to) {
      const auto m = labelAt(to, end);
      if (!m) continue;
      if (m->kind != Kind::IssueDate || folded_[at(to)] != "cap" || !dateAt(skipFillers(*m, end), end)) break;
      addPlace({Kind::IssuePlace, Strength::Weak, i, i + 1}, i + 1, to, true);
      return to;
    }
    return i + 1;
  }

  // `cấp ngày 10/05/2021 tại Cục Cảnh sát`, `cấp 10/05/2021, CA Hà Nội`
  int32_t readPlaceAfterDate(const Match& m, int32_t begin, int32_t i, int32_t end) {
    const Match place{Kind::IssuePlace, m.strength, m.tStart, m.tEnd};
    i = afterPunct(i, end);
    if (i >= end || !isWordLike(i) || labelAt(i, end)) return i;
    if (oneOf(folded_[at(i)], {"tai", "boi", "by"})) return readPlace(place, begin, i + 1, end);
    return startsAuthority(i, end) ? readPlace(place, begin, i, end) : i;
  }

  int32_t readPlace(const Match& m, int32_t begin, int32_t from, int32_t end) {
    if (from >= end) {
      if (!singleBreak(end) || m.tEnd > end) return from;
      const int32_t next = end + 1;
      const int32_t nextEnd = lineEnd(next);
      for (int32_t i = next; i < nextEnd; ++i) {
        if (labelAt(i, nextEnd) || digitsIn(i) > 0 || spanAt_[at(i)] > TITLE || toks_[at(i)].clean == ":" ||
            isPlaceEndWord(folded_[at(i)])) {
          return from;
        }
      }
      // A name below may be the next passenger, unless it reads like an authority.
      if (next < nextEnd && (startsAuthority(next, nextEnd) || !hasSpan(NAME, next, nextEnd))) {
        addPlace(m, next, nextEnd, true);
      }
      return from;
    }
    int32_t to = from;
    bool whole = true; // it ends where the line, the cell or the next label does
    for (; to < end; ++to) {
      if (isTab(to) || oneOf(toks_[at(to)].clean, {";", "|"}) || labelAt(to, end)) break;
      const bool nextPerson = (startsName_[at(to)] || spanAt_[at(to)] == TITLE) && to > from && isPunct(to - 1) &&
                              (m.tStart != begin || hasSpan(DOB, to, end) || hasSpan(DOC, to, end));
      if (nextPerson || digitsIn(to) >= 4 || spanAt_[at(to)] > TITLE || isPlaceEndWord(folded_[at(to)]) ||
          to - from >= MAX_PLACE_TOKENS) {
        whole = false;
        break;
      }
    }
    const bool question = std::any_of(toks_.begin() + from, toks_.begin() + to, [](const auto& t) { return t.clean == "?"; });
    if (!question) addPlace(m, from, to, whole);
    return to;
  }

  void addPlace(const Match& m, int32_t from, int32_t to, bool sure, bool inTable = false) {
    while (to > from && isPunct(to - 1) && toks_[at(to - 1)].clean != ")") --to;
    if (to <= from || isOtherSubject(folded_[at(from)])) return;
    const bool hasWord = std::any_of(folded_.begin() + from, folded_.begin() + to,
                                     [](const std::string& w) { return w.size() >= 2; });
    if (!hasWord) return;
    std::vector<std::string> reasons;
    if (!sure) reasons.push_back("LOW_CONFIDENCE");
    found_.push_back({Kind::IssuePlace, m.strength, inTable, m.tStart, from, to, textOf(from, to), std::move(reasons)});
  }

  // `P/VNM/B1234567/VNM/15MAR90/M/10MAY32/NGUYEN/VAN AN`: the date after the sex is the expiry date.
  int32_t readSsrDocs(int32_t i, int32_t begin, int32_t end) {
    const auto slash = [&](int32_t t) { return t >= begin && t < end && toks_[at(t)].clean == "/"; };
    if (!slash(i - 1) || !slash(i + 1) || !oneOf(toks_[at(i)].clean, {"M", "F", "MI", "FI"})) return i + 1;
    const auto date = dateAt(i + 2, end);
    if (!date || !slash(date->tEnd)) return i + 1;
    addDate({Kind::ExpiryDate, Strength::Clear, i, i + 1}, *date, true);
    return date->tEnd;
  }

  // ---- Tables ---------------------------------------------------------------

  struct Cell {
    int32_t begin;
    int32_t end;
  };
  struct Column {
    size_t index;
    Kind kind;
  };

  std::vector<Cell> cellsOf(int32_t begin, int32_t end, const std::string& sep) const {
    std::vector<Cell> cells;
    int32_t from = begin;
    bool quoted = false; // `"NGUYEN, VAN AN"` is one cell
    for (int32_t i = begin; i <= end; ++i) {
      if (i < end) {
        const bool tab = isTab(i);
        if (sep != "\t" && toks_[at(i)].clean == "\"") quoted = !quoted;
        if (quoted || (sep == "\t" ? !tab : tab || toks_[at(i)].clean != sep)) continue;
      }
      cells.push_back({from, i});
      from = i + 1;
      // Consecutive tabs are one token, with an empty cell between each two.
      if (i < end && sep == "\t") cells.insert(cells.end(), toks_[at(i)].clean.size() - 1, Cell{i, i});
    }
    if (sep == "|") { // `| a | b |`
      if (cells.size() > 1 && cells.front().begin == cells.front().end) cells.erase(cells.begin());
      if (cells.size() > 1 && cells.back().begin == cells.back().end) cells.pop_back();
    }
    return cells;
  }

  // Returns true when the line is a table header or a row under one.
  bool readTableLine(int32_t begin, int32_t end) {
    if (begin == end) return false;
    if (readHeader(begin, end)) return true;
    if (columns_.empty()) return false;
    const auto cells = cellsOf(begin, end, separator_);
    // Pasted from a spreadsheet, a row may lack its last cells. Other separators also occur inside a cell.
    if (cells.size() < 2 || (separator_ != "\t" && cells.size() != headerCells_)) {
      columns_.clear();
      return false;
    }
    for (const auto& c : columns_) {
      if (c.index >= cells.size()) continue;
      const Cell cell = cells[c.index];
      const Match m{c.kind, Strength::Clear, cell.begin, cell.begin};
      if (c.kind == Kind::IssuePlace) {
        addPlace(m, cell.begin, cell.end, true, true);
      } else if (const auto date = dateAt(cell.begin, cell.end)) {
        addDate(m, *date, true, date->tEnd == cell.end);
      }
    }
    return true;
  }

  bool readHeader(int32_t begin, int32_t end) {
    for (int32_t i = begin; i < end; ++i) {
      if (digitsIn(i) > 0) return false;
    }
    for (const char* sep : {"\t", "|", ";", ","}) {
      const auto cells = cellsOf(begin, end, sep);
      if (cells.size() < 3) continue;
      std::vector<Column> columns;
      for (size_t c = 0; c < cells.size(); ++c) {
        for (int32_t i = cells[c].begin; i < cells[c].end; ++i) {
          const auto m = labelAt(i, cells[c].end);
          if (!m) continue;
          if (!aboutSomethingElse(i, cells[c].begin) && skipFillers(*m, cells[c].end) == cells[c].end) {
            columns.push_back({c, m->kind});
          }
          break;
        }
      }
      if (columns.empty()) return false;
      columns_ = std::move(columns);
      separator_ = sep;
      headerCells_ = cells.size();
      return true;
    }
    return false;
  }

  const Tokens& toks_;
  const DateReader& readDate_;
  int32_t size_;
  std::vector<int8_t> spanAt_; // model label of each token, -1 for none
  std::vector<bool> startsName_;
  std::vector<std::string> folded_; // words only
  std::vector<Column> columns_;
  std::string separator_;
  size_t headerCells_ = 0;
  std::vector<Value> found_;
};

// ============================================================================
// Whose document is it
// ============================================================================

class Owners {
public:
  Owners(const Tokens& tokens, const std::vector<Value>& values, const Spans& names, std::vector<Document> documents)
      : toks_(tokens), values_(values), names_(names), docs_(std::move(documents)), docOf_(names.size(), nullptr) {
    std::sort(docs_.begin(), docs_.end(), [](const auto& a, const auto& b) { return a.token < b.token; });
    for (const auto& d : docs_) docOf_[d.passenger] = &d;
    for (size_t i = 0; i < names_.size(); ++i) namesByToken_.emplace_back(names_[i].tStart, i);
    std::sort(namesByToken_.begin(), namesByToken_.end());
  }

  struct Owner {
    size_t passenger;
    bool sure;
  };

  std::optional<Owner> of(const Value& v) const {
    if (names_.empty()) return std::nullopt;
    if (v.strength != Strength::Voucher) return find(v);
    // Never sure, as nothing in `HSD: 31/12/2026` tells a card from a voucher, unless the number is on that line.
    const Document* here = documentBefore(v.label, line(v.label));
    const Document* above = documentBefore(v.label, line(v.label) - MAX_BLOCK_LINES);
    if (above == nullptr) return std::nullopt;
    return Owner{above->passenger, here != nullptr};
  }

private:
  int32_t line(int32_t i) const { return toks_[at(i)].lineIdx; }

  std::optional<Owner> find(const Value& v) const {
    const int32_t here = line(v.label);
    int32_t begin = v.label;
    while (begin > 0 && !isBreak(toks_[at(begin - 1)])) --begin;
    int32_t end = v.label;
    while (end < static_cast<int32_t>(toks_.size()) && !isBreak(toks_[at(end)])) ++end;

    const auto first = std::lower_bound(namesByToken_.begin(), namesByToken_.end(), std::make_pair(begin, size_t{0}));
    const auto last = std::lower_bound(first, namesByToken_.end(), std::make_pair(end, size_t{0}));
    const auto count = last - first;
    const Document* docHere = documentBefore(v.inTable ? end : v.label, here);

    if (count == 1) return Owner{first->second, docHere == nullptr || docHere->passenger == first->second};
    if (docHere != nullptr && (count == 0 || v.inTable)) return Owner{docHere->passenger, count == 0};
    if (v.inTable) return std::nullopt;
    if (count > 1) {
      const auto name = nameBefore(v.label, here);
      if (!name) return Owner{first->second, false};
      return Owner{*name, docHere != nullptr && docHere->passenger == *name};
    }
    if (v.strength == Strength::Bare) return std::nullopt;

    // On a line of its own, as in a pasted form. The passenger is above it.
    int32_t firstWord = begin;
    while (firstWord < v.label && toks_[at(firstWord)].kind != TokenKind::Word) ++firstWord;
    if (firstWord != v.label && v.strength == Strength::Weak && !sharesLine(v, begin)) return std::nullopt;

    const auto name = nameBefore(v.label, here - MAX_BLOCK_LINES);
    const Document* doc = documentBefore(v.label, here - MAX_BLOCK_LINES);
    const bool alone = names_.size() == 1;
    if (name && doc != nullptr) {
      if (doc->passenger != *name) return Owner{doc->passenger, false};
      // In a list with one passenger per line, a line below the last one is often about all of them.
      const bool onePerLine = line(names_[*name].tStart) == line(doc->token);
      const bool betweenTwo = here == line(doc->token) + 1 && namesByToken_.back().first > v.label;
      return Owner{*name, alone || !onePerLine || betweenTwo};
    }
    if (name) {
      const Document* later = docOf_[*name];
      return Owner{*name, alone || (later != nullptr && later->token > v.label && nameBefore(later->token, 0) == name)};
    }
    if (doc != nullptr) return Owner{doc->passenger, alone};
    if (alone && line(names_[0].tStart) - here <= MAX_BLOCK_LINES) return Owner{0, true};
    return std::nullopt;
  }

  // `Ngày cấp: 10/05/2021 - hết hạn: 10/05/2031`: the second label follows one that starts the line.
  bool sharesLine(const Value& v, int32_t begin) const {
    return std::any_of(values_.begin(), values_.end(),
                       [&](const Value& o) { return o.label >= begin && o.label < v.label; });
  }

  std::optional<size_t> nameBefore(int32_t token, int32_t fromLine) const {
    auto it = std::lower_bound(namesByToken_.begin(), namesByToken_.end(), std::make_pair(token, size_t{0}));
    if (it == namesByToken_.begin()) return std::nullopt;
    --it;
    if (line(it->first) < fromLine) return std::nullopt;
    return it->second;
  }

  const Document* documentBefore(int32_t token, int32_t fromLine) const {
    auto it = std::lower_bound(docs_.begin(), docs_.end(), token,
                               [](const Document& d, int32_t t) { return d.token < t; });
    if (it == docs_.begin()) return nullptr;
    --it;
    return line(it->token) < fromLine ? nullptr : &*it;
  }

  const Tokens& toks_;
  const std::vector<Value>& values_;
  const Spans& names_;
  std::vector<Document> docs_;
  std::vector<const Document*> docOf_;
  std::vector<std::pair<int32_t, size_t>> namesByToken_;
};

} // namespace

std::vector<Value> locate(const Tokens& tokens, const Spans& modelSpans, const DateReader& readDate) {
  return Locator(tokens, modelSpans, readDate).read();
}

bool misread(const Value& value, const Spans& modelSpans) {
  const uint8_t wrong = value.kind == Kind::IssuePlace ? 0 : 3; // NAME, DOB
  return std::any_of(modelSpans.begin(), modelSpans.end(), [&](const auto& s) {
    return s.labelId == wrong && s.tStart < value.tEnd && s.tEnd > value.tStart;
  });
}

std::vector<Detail> assign(const Tokens& tokens,
                           const std::vector<Value>& values,
                           const Spans& names,
                           std::vector<Document> documents) {
  const Owners owners(tokens, values, names, std::move(documents));
  std::vector<Detail> out;
  for (const auto& v : values) {
    const auto owner = owners.of(v);
    if (!owner) continue;
    out.push_back({owner->passenger, v});
    if (!owner->sure) out.back().value.reasons.push_back("LOW_CONFIDENCE");
  }
  return out;
}

} // namespace DocumentDetails

} // namespace margelo::nitro::datacomvn_tinyaeroner
