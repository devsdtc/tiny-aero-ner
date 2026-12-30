#include "../NativeParser.hpp"
#include "../Pnr2Engine.hpp"

#include <algorithm>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

using margelo::nitro::datacomvn_tinyaeroner::Pnr2Engine;
namespace NativeParser = margelo::nitro::datacomvn_tinyaeroner::NativeParser;

namespace {

bool readFileBytes(const std::string& path, std::vector<uint8_t>& out) {
  std::ifstream ifs(path, std::ios::binary | std::ios::ate);
  if (!ifs) return false;
  const std::streamsize sz = ifs.tellg();
  if (sz < 0) return false;
  out.resize(static_cast<size_t>(sz));
  ifs.seekg(0, std::ios::beg);
  return sz == 0 || static_cast<bool>(ifs.read(reinterpret_cast<char*>(out.data()), sz));
}

#define CHECK(cond, msg)                                                  \
  do {                                                                    \
    if (!(cond)) {                                                        \
      std::cerr << "[FAIL] " << (msg) << " (line " << __LINE__ << ")\n"; \
      return 1;                                                           \
    }                                                                     \
  } while (0)

} // namespace

int main(int argc, char** argv) {
  const std::string modelPath =
      argc > 1 ? argv[1] : "../../../../models/hiersepcnn-v2/model.pnr2";
  std::vector<uint8_t> weights;
  if (!readFileBytes(modelPath, weights)) {
    std::cerr << "[FAIL] Could not read model at " << modelPath << "\n";
    return 1;
  }

  Pnr2Engine engine;
  CHECK(engine.loadModel(weights.data(), weights.size()), "loadModel failed");

  // 1. Tra Vinh CCCD missing leading zero (`084305123456` -> `84305123456`)
  {
    const std::string json = NativeParser::parseToJson(
        engine, "NGUYEN THI MAI 15/03/2005 CCCD 84305123456", "2026-08-20", "2026-01-10");
    CHECK(json.find("CCCD_LEADING_ZERO_LOST") != std::string::npos,
          "Expected CCCD_LEADING_ZERO_LOST for 84305123456: " + json);
    CHECK(json.find("\"084305123456\"") != std::string::npos,
          "Expected padded alternative 084305123456: " + json);
    CHECK(json.find("PHONE_REJECTED_AS_DOC") == std::string::npos,
          "Must not reject 84305123456 as VN phone: " + json);
  }

  // 2. Real VN mobile phone `84912345678` must NOT become a document
  {
    const std::string json = NativeParser::parseToJson(
        engine, "NGUYEN VAN AN 15/03/1995 SDT 84912345678", "2026-08-20", "2026-01-10");
    CHECK(json.find("\"documentCode\":{\"status\":\"accepted\"") == std::string::npos,
          "Real phone 84912345678 must not be accepted as documentCode: " + json);
    CHECK(json.find("\"value\":\"84912345678\"") == std::string::npos,
          "Real phone 84912345678 must not appear as any field value: " + json);
  }

  // 3. Real VN Viettel phone `84323456789` (uncued) must NOT become a document
  {
    const std::string json = NativeParser::parseToJson(
        engine, "TRAN VAN BINH 10/10/1990 84323456789", "2026-08-20", "2026-01-10");
    CHECK(json.find("\"documentCode\":{\"status\":\"accepted\"") == std::string::npos,
          "Uncued Viettel phone 84323456789 must not be accepted as doc: " + json);
  }

  // 4. Tra Vinh CCCD in `8432...` range WITH explicit CCCD cue (`modelDocType == 1`)
  {
    const std::string json = NativeParser::parseToJson(
        engine, "LE THI HOA 12/05/2020 CCCD 84320512345", "2026-08-20", "2026-01-10");
    CHECK(json.find("084320512345") != std::string::npos,
          "Expected cued 84320512345 to yield padded 084320512345: " + json);
  }

  // 5. General child title + infant DOB is not a conflict: the DOB decides between CHD and INF
  {
    const std::string json = NativeParser::parseToJson(
        engine, "be NGUYEN GIA BAO 15/05/2025", "2026-08-20", "2026-01-10");
    CHECK(json.find("\"type\":{\"status\":\"accepted\",\"value\":\"INF\"") != std::string::npos,
          "Expected accepted INF from DOB: " + json);
    CHECK(json.find("PAX_TYPE_AGE_MISMATCH") == std::string::npos,
          "Child title must not conflict with an infant DOB: " + json);
  }

  // 6. Explicit INF with a child DOB, and a child title with an adult DOB, still go to review
  for (const char* text : {"INF NGUYEN GIA BAO 15/05/2022", "be gai TRAN NGOC HAN 15/05/2010"}) {
    const std::string json = NativeParser::parseToJson(engine, text, "2026-08-20", "2026-01-10");
    CHECK(json.find("PAX_TYPE_AGE_MISMATCH") != std::string::npos,
          "Expected PAX_TYPE_AGE_MISMATCH: " + json);
  }

  // 7. Column paste (names first, then dates or documents) -> values kept, sent to review
  for (const char* text : {"NGUYEN VAN AN\nTRAN THI BINH\nLE VAN CUONG\n15/03/1990\n20/07/1992\n01/12/1988",
                           "NGUYEN VAN AN\nTRAN THI BINH\n034090001234\n034192005678"}) {
    const std::string json = NativeParser::parseToJson(engine, text, "2026-08-20", "2026-01-10");
    CHECK(json.find("COLUMN_PASTE_REVIEW") != std::string::npos,
          "Expected COLUMN_PASTE_REVIEW: " + json);
    CHECK(json.find("\"birthday\":{\"status\":\"accepted\"") == std::string::npos &&
              json.find("\"documentCode\":{\"status\":\"accepted\"") == std::string::npos,
          "Column-pasted fields must not be accepted: " + json);
  }

  // 8. One passenger per block (name, then own date on the next line) is NOT a column paste
  {
    const std::string json = NativeParser::parseToJson(
        engine, "NGUYEN VAN AN\n15/03/1990\nTRAN THI BINH\n20/07/1992\nLE VAN CUONG\n01/12/1988",
        "2026-08-20", "2026-01-10");
    CHECK(json.find("COLUMN_PASTE_REVIEW") == std::string::npos,
          "Stacked passengers must not be flagged as column paste: " + json);
  }

  // 9. A 9-digit CMND (expired 2025-01-01) is never accepted on its own
  {
    const std::string json = NativeParser::parseToJson(
        engine, "DUONG GIA KHANH MR 04/08/1979 CMND 123456789", "2026-08-20", "2026-01-10");
    CHECK(json.find("\"documentCode\":{\"status\":\"review\",\"value\":\"123456789\"") != std::string::npos,
          "Expected CMND in review: " + json);
    CHECK(json.find("CMND_NO_LONGER_VALID") != std::string::npos, "Expected CMND_NO_LONGER_VALID: " + json);
  }

  // 10. `P` glued to a letter passport is ambiguous -> review, code kept, other reading offered
  {
    const std::string json = NativeParser::parseToJson(
        engine, "HOANG THI MAI MRS 12/05/1990 PB4567891", "2026-08-20", "2026-01-10");
    CHECK(json.find("\"documentCode\":{\"status\":\"review\",\"value\":\"PB4567891\"") != std::string::npos &&
              json.find("\"alternatives\":[\"B4567891\"]") != std::string::npos &&
              json.find("BARE_P_PASSPORT_AMBIGUOUS") != std::string::npos,
          "Expected ambiguous P prefix with alternative: " + json);
  }

  // 11. A name without date or document goes to review only when other passengers do have data
  {
    const std::string mixed = NativeParser::parseToJson(
        engine, "1. NGUYEN VAN AN MR 15/03/1990 001090123456\n2. TRAN THI BINH MS", "2026-08-20", "2026-01-10");
    CHECK(mixed.find("\"fullName\":{\"status\":\"accepted\",\"value\":\"NGUYEN VAN AN\"") != std::string::npos &&
              mixed.find("\"fullName\":{\"status\":\"review\",\"value\":\"TRAN THI BINH\"") != std::string::npos,
          "Expected only the name without data in review: " + mixed);
    const std::string namesOnly = NativeParser::parseToJson(
        engine, "1. NGUYEN VAN AN MR\n2. TRAN THI BINH MS", "2026-08-20", "2026-01-10");
    CHECK(namesOnly.find("\"fullName\":{\"status\":\"review\"") == std::string::npos,
          "A plain name list must stay accepted: " + namesOnly);
  }

  // 12. Gender not written: taken from an accepted CCCD, only suggested when the CCCD needs a check
  {
    const auto parse = [&](const char* text) {
      return NativeParser::parseToJson(engine, text, "2026-08-20", "2026-01-10");
    };
    const std::string male = parse("LE VAN HUNG 19/07/1991 CCCD 031091334455");
    CHECK(male.find("\"gender\":{\"status\":\"accepted\",\"value\":\"M\"") != std::string::npos &&
              male.find("\"source\":\"cccd\"") != std::string::npos &&
              male.find("CCCD_INFERRED_GENDER") == std::string::npos,
          "Expected accepted gender M from the CCCD: " + male);
    const std::string female = parse("PHAM THANH HOA 14/02/1994 CCCD 092194556677");
    CHECK(female.find("\"gender\":{\"status\":\"accepted\",\"value\":\"F\"") != std::string::npos,
          "Expected accepted gender F from the CCCD: " + female);
    const std::string wrongYear = parse("LE VAN HUNG 19/07/1985 CCCD 031091334455");
    CHECK(wrongYear.find("CCCD_DOB_MISMATCH") != std::string::npos &&
              wrongYear.find("\"gender\":{\"status\":\"review\",\"value\":\"M\"") != std::string::npos &&
              wrongYear.find("CCCD_INFERRED_GENDER") != std::string::npos,
          "A CCCD with a mismatched birth year must only suggest the gender: " + wrongYear);
    const std::string titled = parse("LE VAN HUNG MR 19/07/1991 CCCD 031191334455");
    CHECK(titled.find("CCCD_GENDER_MISMATCH") != std::string::npos &&
              titled.find("\"gender\":{\"status\":\"accepted\"") == std::string::npos,
          "A title that contradicts the CCCD must stay in review: " + titled);
  }

  // 13. DOB written without separators (`18031999`, `180399`)
  {
    const auto parse = [&](const std::string& text) {
      return NativeParser::parseToJson(engine, text, "2026-08-20", "2026-01-10");
    };
    const std::string accepted = "\"birthday\":{\"status\":\"accepted\",\"value\":\"1999-03-18\"";
    for (const char* text : {"NGUYEN VAN DUONG 18031999", "NGUYEN VAN DUONG 180399", "NGUYEN VAN DUONG MR 18031999",
                             "NGUYEN VAN DUONG\n180399", "18031999 NGUYEN VAN DUONG",
                             "NGUYEN VAN DUONG 180399 001099123456", "NGUYEN VAN DUONG 18031999 0912345678",
                             "NGUYEN VAN DUONG sinh 18031999", "NGUYEN VAN DUONG 18 03 1999",
                             "NGUYEN VAN DUONG 18 3 1999", "NGUYEN VAN DUONG 18 03 99",
                             "Nguyễn Văn Dương 18 03 1999 nam 001099123456"}) {
      const std::string json = parse(text);
      CHECK(json.find(accepted) != std::string::npos, std::string("Expected 1999-03-18 for ") + text + ": " + json);
    }
    CHECK(parse("NGUYEN VAN DUONG 18031999").find("\"span\":[17,25]") != std::string::npos,
          "The DOB span must cover the number as written");
    const std::string two = parse("NGUYEN VAN DUONG 180399\nTRAN THI BINH 200792");
    CHECK(two.find(accepted) != std::string::npos && two.find("\"value\":\"1992-07-20\"") != std::string::npos,
          "Expected one compact DOB per passenger: " + two);

    // `2k` years are explicit, so they are accepted like `18/03/2k1`
    for (const auto& [text, iso] : std::vector<std::pair<std::string, std::string>>{
             {"NGUYEN VAN DUONG 18032k", "2000-03-18"},
             {"NGUYEN VAN DUONG MR 18032k1", "2001-03-18"},
             {"18032K10 NGUYEN VAN DUONG", "2010-03-18"},
             {"NGUYEN VAN DUONG 18 03 2k1", "2001-03-18"}}) {
      const std::string json = parse(text);
      CHECK(json.find("\"birthday\":{\"status\":\"accepted\",\"value\":\"" + iso + "\"") != std::string::npos,
            "Expected " + iso + " for " + text + ": " + json);
    }

    // Two-digit years from 2000 on are only suggested
    const std::string child = parse("LE GIA BAO MSTR 150520");
    CHECK(child.find("\"birthday\":{\"status\":\"review\",\"value\":\"2020-05-15\"") != std::string::npos &&
              child.find("TWO_DIGIT_YEAR") != std::string::npos,
          "Expected 2020-05-15 in review: " + child);
    // The same digits after a passport label are the passport number
    const std::string passport = parse("NGUYEN VAN DUONG HC 18031999");
    CHECK(passport.find("\"birthday\":{\"status\":\"missing\"") != std::string::npos &&
              passport.find("\"value\":\"18031999\"") != std::string::npos,
          "Expected a passport and no DOB: " + passport);

    // An impossible date is reported like `31/02/1999`, without a value
    for (const char* text : {"NGUYEN VAN DUONG 31021999", "NGUYEN VAN DUONG 31022k1", "NGUYEN VAN DUONG 31 02 1999"}) {
      const std::string json = parse(text);
      CHECK(json.find("\"birthday\":{\"status\":\"review\",\"reasons\":[\"INVALID_DOB\"]}") != std::string::npos,
            std::string("Expected INVALID_DOB for ") + text + ": " + json);
    }

    // Not a DOB: booking code, issue date, part of a phone number, expiry-like year, price
    for (const char* text : {"NGUYEN VAN DUONG ma dat cho 180399", "NGUYEN VAN DUONG 001099123456 cap 18032021",
                             "NGUYEN VAN DUONG 0903 120585", "NGUYEN VAN DUONG 150330", "NGUYEN VAN DUONG 18032k30",
                             "NGUYEN VAN DUONG, giá 10102k", "NGUYEN VAN DUONG 0912 18 03 99"}) {
      const std::string json = parse(text);
      CHECK(json.find("\"birthday\":{\"status\":\"missing\"") != std::string::npos,
            std::string("Expected no DOB for ") + text + ": " + json);
    }
    const std::string withDob = parse("NGUYEN VAN DUONG 20/07/1992 HC 12051985");
    CHECK(withDob.find("\"birthday\":{\"status\":\"accepted\",\"value\":\"1992-07-20\"") != std::string::npos,
          "A date-like number must not replace the written DOB: " + withDob);

    // A long list still fits in the token limit once every date is separated
    std::string list;
    for (int i = 0; i < 80; ++i) list += "NGUYEN VAN DUONG 180399\n";
    const std::string many = parse(list);
    const std::string dob = "\"value\":\"1999-03-18\"";
    size_t count = 0;
    for (size_t p = many.find(dob); p != std::string::npos; p = many.find(dob, p + 1)) count++;
    CHECK(count == 80, "Expected 80 DOBs, got " + std::to_string(count));
  }

  // 14. A model without `unseparatedDates` still gets compact dates separated, with the 2.1.1 review rule
  {
    const std::string flag = "\"unseparatedDates\"";
    auto oldWeights = weights;
    const auto at = std::search(oldWeights.begin(), oldWeights.end(), flag.begin(), flag.end());
    CHECK(at != oldWeights.end(), "The v2 model must carry the unseparatedDates flag");
    *(at + 1) = 'x';
    Pnr2Engine oldEngine;
    CHECK(oldEngine.loadModel(oldWeights.data(), oldWeights.size()), "loadModel failed without the flag");
    CHECK(engine.config().unseparatedDates && !oldEngine.config().unseparatedDates, "Wrong unseparatedDates flag");
    const std::string plain =
        NativeParser::parseToJson(oldEngine, "NGUYEN VAN DUONG 18031999", "2026-08-20", "2026-01-10");
    CHECK(plain.find("\"birthday\":{\"status\":\"accepted\",\"value\":\"1999-03-18\"") != std::string::npos,
          "Expected 1999-03-18 without the flag: " + plain);
    const std::string cued =
        NativeParser::parseToJson(oldEngine, "NGUYEN VAN DUONG sinh 18031999", "2026-08-20", "2026-01-10");
    CHECK(cued.find("\"birthday\":{\"status\":\"review\",\"value\":\"1999-03-18\"") != std::string::npos,
          "Expected review without the flag: " + cued);
  }

  // 15. Long lists: every passenger keeps their own birthday and document
  {
    const char* family[] = {"NGUYEN", "TRAN", "LE", "PHAM", "HOANG", "VU", "DANG", "BUI", "DO", "NGO"};
    const char* given[] = {"AN", "BINH", "CHI", "DUNG", "HA", "KHANH", "LINH", "MINH", "NAM", "PHUONG", "QUAN"};
    const auto two = [](int v) { return (v < 10 ? "0" : "") + std::to_string(v); };
    for (int format = 0; format < 7; format++) {
      for (int size : {10, 12, 25, 60}) {
        // Header lines move the window boundaries to different places in the list.
        std::string list;
        for (int i = 0; i < size % 7; i++) list += "Danh sach khach\n";
        std::vector<std::pair<std::string, std::string>> expected;
        for (int i = 0; i < size; i++) {
          const std::string name = std::string(family[i % 10]) + " VAN " + given[i % 11];
          const std::string day = two(1 + i % 28), month = two(1 + i % 12), year = std::to_string(1960 + i % 40);
          const std::string dob = day + "/" + month + "/" + year;
          const std::string doc = "0010" + year.substr(2) + std::to_string(100000 + i * 137);
          expected.emplace_back(year + "-" + month + "-" + day, doc);
          const std::string n = std::to_string(i + 1);
          switch (format) {
            case 0: list += name + " " + dob + " CCCD " + doc + "\n"; break;
            case 1: list += name + "\n" + dob + "\n" + doc + "\n\n"; break;
            case 2: list += n + ". " + name + "\n" + dob + "\nCCCD " + doc + "\n"; break;
            case 3: list += name + "\nNgày sinh: " + dob + "\nSố CCCD: " + doc + "\nGiới tính: Nam\n\n"; break;
            case 4: list += name + " " + dob + " " + doc + ", "; break;
            case 5: list += doc + "\n" + name + "\n" + dob + "\n\n"; break;
            default: list += "Hành khách " + n + ": " + name + "\r\nsinh " + dob + "\r\ncccd " + doc + "\r\n"; break;
          }
        }
        const std::string json = NativeParser::parseToJson(engine, list, "2026-08-20", "2026-01-10");
        const std::string label = "format " + std::to_string(format) + " size " + std::to_string(size);
        std::vector<size_t> starts;
        for (size_t p = json.find("\"fields\":{"); p != std::string::npos; p = json.find("\"fields\":{", p + 1)) {
          starts.push_back(p);
        }
        CHECK(static_cast<int>(starts.size()) == size,
              label + ": " + std::to_string(starts.size()) + " passengers " + json);
        starts.push_back(json.size());
        for (int i = 0; i < size; i++) {
          const std::string one = json.substr(starts[i], starts[i + 1] - starts[i]);
          // Some layouts the model reads only partly, but an accepted value is never another passenger's.
          const bool complete = format == 0 || format == 2 || format == 3 || format == 6;
          const std::pair<const char*, const std::string*> checks[] = {{"\"birthday\":{", &expected[i].first},
                                                                       {"\"documentCode\":{", &expected[i].second}};
          for (const auto& [key, value] : checks) {
            const size_t at = one.find(key);
            const std::string field = one.substr(at, one.find('}', at) - at);
            const bool own = field.find("\"value\":\"" + *value + "\"") != std::string::npos;
            const bool accepted = field.find("\"status\":\"accepted\"") != std::string::npos;
            CHECK(own || (!complete && !accepted),
                  label + " passenger " + std::to_string(i + 1) + " " + field);
          }
        }
      }
    }
  }

  // 16. Lists in blocks (several names, then their dates, then their numbers): no one gets another's data
  {
    const char* family[] = {"NGUYEN", "TRAN", "LE", "PHAM", "HOANG", "VU", "DANG", "BUI", "DO", "NGO"};
    const char* given[] = {"AN", "BINH", "CHI", "DUNG", "HA", "KHANH", "LINH", "MINH", "NAM", "PHUONG", "QUAN"};
    const auto two = [](int v) { return (v < 10 ? "0" : "") + std::to_string(v); };
    for (int block : {2, 4, 1000}) {
      for (int size : {16, 20, 32, 48}) {
        std::string list;
        std::vector<std::pair<std::string, std::string>> expected;
        for (int first = 0; first < size; first += block) {
          std::string names, dates, numbers;
          for (int i = first; i < std::min(size, first + block); i++) {
            const std::string day = two(1 + i % 28), month = two(1 + i % 12), year = std::to_string(1960 + i % 40);
            const std::string doc = "0010" + year.substr(2) + std::to_string(100000 + i * 137);
            expected.emplace_back(year + "-" + month + "-" + day, doc);
            names += std::string(family[i % 10]) + " VAN " + given[i % 11] + "\n";
            dates += day + "/" + month + "/" + year + "\n";
            numbers += doc + "\n";
          }
          list += names + dates + numbers + "\n";
        }
        const std::string json = NativeParser::parseToJson(engine, list, "2026-08-20", "2026-01-10");
        const std::string label = "blocks of " + std::to_string(block) + " size " + std::to_string(size);
        std::vector<size_t> starts;
        for (size_t p = json.find("\"fields\":{"); p != std::string::npos; p = json.find("\"fields\":{", p + 1)) {
          starts.push_back(p);
        }
        CHECK(static_cast<int>(starts.size()) == size, label + ": " + std::to_string(starts.size()) + " passengers");
        starts.push_back(json.size());
        for (int i = 0; i < size; i++) {
          const std::string one = json.substr(starts[i], starts[i + 1] - starts[i]);
          const std::pair<const char*, const std::string*> checks[] = {{"\"birthday\":{", &expected[i].first},
                                                                       {"\"documentCode\":{", &expected[i].second}};
          for (const auto& [key, value] : checks) {
            const size_t at = one.find(key);
            const std::string field = one.substr(at, one.find('}', at) - at);
            CHECK(field.find("\"value\":\"" + *value + "\"") != std::string::npos ||
                      field.find("\"status\":\"accepted\"") == std::string::npos,
                  label + " passenger " + std::to_string(i + 1) + " " + field);
          }
        }
      }
    }
  }

  // 17. One passenger without a birthday or a number must not shift everyone behind them
  {
    const char* family[] = {"NGUYEN", "TRAN", "LE", "PHAM", "HOANG", "VU", "DANG", "BUI", "DO", "NGO"};
    const char* given[] = {"AN", "BINH", "CHI", "DUNG", "HA", "KHANH", "LINH", "MINH", "NAM", "PHUONG", "QUAN"};
    const auto two = [](int v) { return (v < 10 ? "0" : "") + std::to_string(v); };
    for (int format = 0; format < 4; format++) {
      for (int size : {20, 40, 60}) {
        for (int gap : {0, 1}) {  // the third passenger lacks the birthday, or the number
          std::string list;
          std::vector<std::pair<std::string, std::string>> expected;
          for (int i = 0; i < size; i++) {
            const std::string name = std::string(family[i % 10]) + " VAN " + given[i % 11];
            const std::string day = two(1 + i % 28), month = two(1 + i % 12), year = std::to_string(1960 + i % 40);
            const std::string dob = i == 2 && gap == 0 ? "" : day + "/" + month + "/" + year;
            const std::string doc =
                i == 2 && gap == 1 ? "" : "0010" + year.substr(2) + std::to_string(100000 + i * 137);
            expected.emplace_back(dob.empty() ? "" : year + "-" + month + "-" + day, doc);
            const std::string cccd = doc.empty() ? "" : " CCCD " + doc;
            const std::string spaced = dob.empty() ? "" : " " + dob;
            switch (format) {
              case 0: list += name + spaced + cccd + "\n"; break;
              case 1: list += std::to_string(i + 1) + ". " + name + spaced + cccd + "\n"; break;
              case 2: list += name + spaced + cccd + ", "; break;
              default:
                list += "Họ tên: " + name + "\n" + (dob.empty() ? "" : "Ngày sinh: " + dob + "\n") +
                        (doc.empty() ? "" : "CCCD: " + doc + "\n") + "\n";
            }
          }
          const std::string json = NativeParser::parseToJson(engine, list, "2026-08-20", "2026-01-10");
          const std::string label =
              "gap " + std::to_string(gap) + " format " + std::to_string(format) + " size " + std::to_string(size);
          std::vector<size_t> starts;
          for (size_t p = json.find("\"fields\":{"); p != std::string::npos; p = json.find("\"fields\":{", p + 1)) {
            starts.push_back(p);
          }
          CHECK(static_cast<int>(starts.size()) == size, label + ": " + std::to_string(starts.size()) + " passengers");
          starts.push_back(json.size());
          int right = 0;
          for (int i = 0; i < size; i++) {
            const std::string one = json.substr(starts[i], starts[i + 1] - starts[i]);
            const std::pair<const char*, const std::string*> checks[] = {{"\"birthday\":{", &expected[i].first},
                                                                         {"\"documentCode\":{", &expected[i].second}};
            for (const auto& [key, value] : checks) {
              const size_t at = one.find(key);
              const std::string field = one.substr(at, one.find('}', at) - at);
              const bool own = !value->empty() && field.find("\"value\":\"" + *value + "\"") != std::string::npos;
              const bool accepted = field.find("\"status\":\"accepted\"") != std::string::npos;
              if (accepted) CHECK(own, label + " passenger " + std::to_string(i + 1) + " " + field);
              right += own && accepted;
            }
          }
          // A comma list is read with many reviews by this model; there only the wrong accepts are checked.
          CHECK(format == 2 || right >= (2 * size - 1) * 9 / 10, label + ": only " + std::to_string(right) + " accepted");
        }
      }
    }
  }

  // 18. Number and date written before the name: they belong to the name on their own line
  {
    const char* family[] = {"NGUYEN", "TRAN", "LE", "PHAM", "HOANG", "VU", "DANG", "BUI", "DO", "NGO"};
    const char* given[] = {"AN", "BINH", "CHI", "DUNG", "HA", "KHANH", "LINH", "MINH", "NAM", "PHUONG", "QUAN"};
    const auto two = [](int v) { return (v < 10 ? "0" : "") + std::to_string(v); };
    for (const char* sep : {" ", " - ", "\t"}) {
      for (int size : {8, 20}) {
        for (bool gap : {false, true}) {  // the first passenger has no birthday
          std::string list;
          std::vector<std::pair<std::string, std::string>> expected;
          for (int i = 0; i < size; i++) {
            const std::string name = std::string(family[i % 10]) + " VAN " + given[i % 11];
            const std::string day = two(1 + i % 28), month = two(1 + i % 12), year = std::to_string(1960 + i % 40);
            const std::string doc = "0010" + year.substr(2) + std::to_string(100000 + i * 137);
            const bool noDob = gap && i == 0;
            expected.emplace_back(noDob ? "-" : year + "-" + month + "-" + day, doc);
            list += doc + sep + (noDob ? "" : day + "/" + month + "/" + year + sep) + name + "\n";
          }
          const std::string json = NativeParser::parseToJson(engine, list, "2026-08-20", "2026-01-10");
          const std::string label = std::string("leading data, sep '") + sep + "' size " + std::to_string(size);
          std::vector<size_t> starts;
          for (size_t p = json.find("\"fields\":{"); p != std::string::npos; p = json.find("\"fields\":{", p + 1)) {
            starts.push_back(p);
          }
          CHECK(static_cast<int>(starts.size()) == size, label + ": " + std::to_string(starts.size()) + " passengers");
          starts.push_back(json.size());
          for (int i = 0; i < size; i++) {
            const std::string one = json.substr(starts[i], starts[i + 1] - starts[i]);
            const std::pair<const char*, const std::string*> checks[] = {{"\"birthday\":{", &expected[i].first},
                                                                         {"\"documentCode\":{", &expected[i].second}};
            for (const auto& [key, value] : checks) {
              const size_t at = one.find(key);
              const std::string field = one.substr(at, one.find('}', at) - at);
              CHECK(field.find("\"value\":\"" + *value + "\"") != std::string::npos ||
                        field.find("\"status\":\"accepted\"") == std::string::npos,
                    label + " passenger " + std::to_string(i + 1) + " " + field);
            }
          }
        }
      }
    }
  }

  // 19. Data left over is still reported
  {
    const std::string json = NativeParser::parseToJson(
        engine, "NGUYEN VAN AN 15/03/1990 CCCD 001090123456\nLiên hệ: 0901234567 sinh 01/02/1980", "2026-08-20",
        "2026-01-10");
    CHECK(json.find("UNASSIGNED_TOKENS_DROPPED") != std::string::npos, "Expected the warning: " + json);
  }

  // 20. A flight date that cannot be read is reported and leaves the passenger type for review
  {
    const std::string json =
        NativeParser::parseToJson(engine, "BE LE VAN AN 15/03/2025", "31/12/2027", "2026-01-10");
    CHECK(json.find("INVALID_FLIGHT_DATE") != std::string::npos, "Expected INVALID_FLIGHT_DATE: " + json);
  }

  // 21. Issue date, expiry date and issuing place
  {
    const auto parse = [&](const std::string& text) {
      return NativeParser::parseToJson(engine, text, "2026-06-15", "2026-01-10");
    };
    // The nth passenger's field, or "" when there are fewer passengers.
    const auto field = [](const std::string& json, size_t passenger, const std::string& key) -> std::string {
      size_t at = 0;
      for (size_t i = 0; i <= passenger; ++i) {
        at = json.find("\"fields\":{", at + 1);
        if (at == std::string::npos) return "";
      }
      at = json.find("\"" + key + "\":{", at);
      return json.substr(at, json.find('}', at) - at);
    };
    const auto passengers = [](const std::string& json) {
      int n = 0;
      for (size_t p = json.find("\"fields\":{"); p != std::string::npos; p = json.find("\"fields\":{", p + 1)) n++;
      return n;
    };
    const auto has = [&](const std::string& json, size_t passenger, const std::string& key, const std::string& status,
                         const std::string& value) {
      const std::string f = field(json, passenger, key);
      return f.find("\"status\":\"" + status + "\"") != std::string::npos &&
             (value.empty() ? f.find("\"value\"") == std::string::npos
                            : f.find("\"value\":\"" + value + "\"") != std::string::npos);
    };
    struct Expected {
      const char* text;
      const char *issue, *expiry, *place; // empty: not found
    };
    const Expected clear[] = {
        {"NGUYEN VAN AN 15/03/1990 CCCD 001090123456 cấp ngày 10/05/2021 tại Cục Cảnh sát QLHC về TTXH, hết hạn 15/03/2030",
         "2021-05-10", "2030-03-15", "Cục Cảnh sát QLHC về TTXH"},
        {"Họ tên: Nguyễn Văn An\nNgày sinh: 15/03/1990\nCCCD: 001090123456\nNgày cấp: 10/05/2021\nNơi cấp: Hà Nội\n"
         "Có giá trị đến: 15/03/2030", "2021-05-10", "2030-03-15", "Hà Nội"},
        {"NGUYEN VAN AN 15/03/1990 CCCD 001090123456 do Công an Hà Nội cấp ngày 10/05/2021", "2021-05-10", "",
         "Công an Hà Nội"},
        {"NGUYEN VAN AN 15/03/1990 HC B1234567 DOI 10MAY2022 EXP 10-May-2032", "2022-05-10", "2032-05-10", ""},
        {"NGUYEN VAN AN 15/03/1990 hc B1234567 ngày cấp 10.05.22 - hết hạn 10.05.32", "2022-05-10", "2032-05-10", ""},
        {"Họ tên: Nguyễn Văn An\nNgày sinh: 15/03/1990\nHộ chiếu: B1234567\nNgày cấp:\nNgày hết hạn:\n10/05/2022\n10/05/2032",
         "2022-05-10", "2032-05-10", ""},
        {"1.1NGUYEN/VAN AN MR\nSSR DOCS VN HK1 P/VNM/B1234567/VNM/15MAR90/M/10MAY32/NGUYEN/VAN AN", "", "2032-05-10", ""},
        // Labels of something else, or a name that looks like a label
        {"NGUYEN VAN AN 15/03/1990 HC B1234567 visa hết hạn 10/05/2027", "", "", ""},
        {"NGUYEN VAN AN 15/03/1990 HC B1234567\nVé hết hạn giữ chỗ 10/02/2026", "", "", ""},
        {"Nguyen Thi Ngoc Han 10/05/1990 CCCD 001190123456", "", "", ""},
        {"Đỗ Công An 15/03/1990 CCCD 001090123456", "", "", ""},
    };
    for (const auto& e : clear) {
      const std::string json = parse(e.text);
      CHECK(passengers(json) == 1, std::string("Expected one passenger: ") + e.text + "\n" + json);
      for (const auto& [key, value] : {std::pair{"issueDate", e.issue}, {"expiryDate", e.expiry}, {"issuePlace", e.place}}) {
        CHECK(has(json, 0, key, *value ? "accepted" : "missing", value), std::string(key) + ": " + e.text + "\n" + json);
      }
    }

    // A table: the place is not a passenger, the issue date is not a birthday, and an empty cell shifts nothing.
    const std::string table = parse(
        "STT\tHọ tên\tNgày cấp\tNgày sinh\tSố CCCD\tNơi cấp\tHết hạn\n"
        "1\tNguyễn Văn An\t10/05/2021\t15/03/1990\t001090123456\tCục Cảnh sát\t15/03/2030\n"
        "2\tTrần Thị Bình\t\t20/08/1992\t001192123456\tHà Nội\t20/08/2032");
    CHECK(passengers(table) == 2, "Places must not become passengers: " + table);
    CHECK(has(table, 0, "birthday", "accepted", "1990-03-15") && has(table, 0, "issueDate", "accepted", "2021-05-10") &&
              has(table, 0, "issuePlace", "accepted", "Cục Cảnh sát") && has(table, 0, "expiryDate", "accepted", "2030-03-15"),
          "First row: " + table);
    CHECK(has(table, 1, "birthday", "accepted", "1992-08-20") && has(table, 1, "issueDate", "missing", "") &&
              has(table, 1, "issuePlace", "accepted", "Hà Nội") && has(table, 1, "expiryDate", "accepted", "2032-08-20"),
          "Second row: " + table);

    // Values that someone has to check
    const std::string expired = parse("NGUYEN VAN AN 15/03/1990 HC B1234567 hết hạn 10/05/2026");
    CHECK(has(expired, 0, "expiryDate", "review", "2026-05-10") && expired.find("DOC_EXPIRED") != std::string::npos,
          "Expired before the flight: " + expired);
    const std::string swapped = parse("NGUYEN VAN AN 15/03/1990 HC B1234567 cấp 10/05/2025 hết hạn 10/05/2022");
    CHECK(has(swapped, 0, "issueDate", "review", "2025-05-10") && has(swapped, 0, "expiryDate", "review", "2022-05-10") &&
              swapped.find("ISSUE_DATE_INVALID") != std::string::npos,
          "Issued after it expired: " + swapped);
    const std::string impossible = parse("NGUYEN VAN AN 15/03/1990 HC B1234567 exp 31/02/2032");
    CHECK(has(impossible, 0, "expiryDate", "review", "") && impossible.find("EXPIRY_DATE_INVALID") != std::string::npos,
          "31 February: " + impossible);
    const std::string shared = parse("NGUYEN VAN AN 15/03/1990, TRAN THI BINH 20/08/1992 hết hạn 10/05/2032");
    CHECK(field(shared, 0, "expiryDate").find("accepted") == std::string::npos &&
              field(shared, 1, "expiryDate").find("accepted") == std::string::npos,
          "Nobody can tell whose expiry date it is: " + shared);
  }

  std::cout << "[PASS] native_parser_test (21/21 regression checks)\n";
  return 0;
}
