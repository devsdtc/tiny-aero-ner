// Runs the C++ parser over stdin so `scripts/evaluate.ts --native` can score it.
// One record per line: flightDate <TAB> today <TAB> text, with `\\`, `\n`, `\t`, `\r` escaped in the text.
//
//   C=packages/react-native/cpp
//   clang++ -std=c++20 -O2 -I$C scripts/native-cli.cpp $C/NativeParser.cpp $C/DocumentDetails.cpp $C/Pnr2Engine.cpp $C/Tokenizer.cpp -o /tmp/native-cli
#include "NativeParser.hpp"
#include "Pnr2Engine.hpp"

#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
#include <vector>

using namespace margelo::nitro::datacomvn_tinyaeroner;

static std::string unescape(const std::string& s) {
  std::string out;
  for (size_t i = 0; i < s.size(); ++i) {
    if (s[i] != '\\' || i + 1 == s.size()) { out += s[i]; continue; }
    const char c = s[++i];
    out += c == 'n' ? '\n' : c == 't' ? '\t' : c == 'r' ? '\r' : c;
  }
  return out;
}

int main(int argc, char** argv) {
  if (argc != 2) {
    std::cerr << "Usage: " << argv[0] << " <model.pnr2> < records.tsv\n";
    return 2;
  }
  std::ifstream f(argv[1], std::ios::binary);
  const std::vector<uint8_t> bytes((std::istreambuf_iterator<char>(f)), {});
  Pnr2Engine engine;
  if (!engine.loadModel(bytes.data(), bytes.size())) {
    std::cerr << "Cannot load " << argv[1] << "\n";
    return 1;
  }
  std::string line;
  while (std::getline(std::cin, line)) {
    const size_t a = line.find('\t');
    const size_t b = line.find('\t', a + 1);
    std::cout << NativeParser::parseToJson(engine, unescape(line.substr(b + 1)), line.substr(0, a),
                                           line.substr(a + 1, b - a - 1)) << "\n";
  }
}
