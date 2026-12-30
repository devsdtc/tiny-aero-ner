#pragma once

#include "Pnr2Engine.hpp"

#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace margelo::nitro::datacomvn_tinyaeroner {

/**
 * Issue date, expiry date and issuing place of a passenger's document, for `parse()`.
 *
 * The model marks these dates only as "not a date of birth", and does not mark the place at all. What they are
 * is told by the label next to them (`Ngày cấp`, `exp`, `Nơi cấp`), so this step reads labels:
 * `locate()` finds the labelled values, `assign()` gives them to the passengers the model found.
 */
namespace DocumentDetails {

using Tokens = std::vector<Pnr2Engine::TokenInput>;
using Spans = std::vector<Pnr2Engine::NeuralSpan>;

enum class Kind : uint8_t { IssueDate = 0, ExpiryDate = 1, IssuePlace = 2 };

enum class Strength : uint8_t {
  Clear,   // says by itself that it is about a document
  Weak,    // also said of other things (`exp`), so it must stand by a passenger
  Voucher, // mostly said of vouchers (`HSD`), so it needs a document number
  Bare,    // one everyday word, without accents (`cap`, `han`): read only after a document number on the same line
};

struct Date {
  bool isDate = false; // written like a date, though it may not exist (`31/02/2021`)
  std::string iso;     // empty when the date does not exist
  std::vector<std::string> reasons;
};
using DateReader = std::function<Date(const std::string&)>;

struct Value {
  Kind kind = Kind::IssueDate;
  Strength strength = Strength::Clear;
  bool inTable = false; // it belongs to the passenger of its row
  int32_t label = 0;    // token of the label, or of the value in a table
  int32_t tStart = 0;
  int32_t tEnd = 0;
  std::string value;
  std::vector<std::string> reasons; // not empty: someone has to check it
};

struct Document {
  size_t passenger = 0;
  int32_t token = 0;
};

struct Detail {
  size_t passenger = 0;
  Value value;
};

std::vector<Value> locate(const Tokens& tokens, const Spans& modelSpans, const DateReader& readDate);

/** True when the model read a labelled place as a person, or a labelled date as a date of birth. */
bool misread(const Value& value, const Spans& modelSpans);

/** `names` has one span per passenger, `documents` one entry per passenger who has a number. */
std::vector<Detail> assign(const Tokens& tokens,
                           const std::vector<Value>& values,
                           const Spans& names,
                           std::vector<Document> documents);

} // namespace DocumentDetails

} // namespace margelo::nitro::datacomvn_tinyaeroner
