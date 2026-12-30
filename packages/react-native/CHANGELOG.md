# Changelog

All notable changes to `@datacomvn/tiny-aero-ner` are documented in this file.

## [Unreleased]

## [2.7.0] - 2026-12-30

### Added

- **Two-letter country codes for ID photos (`parseIdDocument`, `scanDocument`):** `nationalityAlpha2` and `issuingCountryAlpha2` (`VN`, `US`), for all ISO 3166-1 countries. `nationality` and `issuingCountry` keep the code of the passport. `D` gives `DE`, the British `GBD`, `GBN`, `GBO`, `GBP`, `GBS` give `GB`, Kosovo's `RKS` gives `XK`. A code that is not a country, such as `XXA` (stateless person) or `UNO`, has no two-letter code.

### Fixed

- **Passports:** a nationality or issuing country that does not exist (`QQQ`) was `accepted`, because the MRZ has no check digit for it. It is now `review` with the new reason `MRZ_COUNTRY_UNKNOWN`, and `scanDocument` tries again at the higher resolution. A misreading that gives another real country cannot be detected.

### Upgrading from 2.6.0

- JavaScript only: nothing to rebuild.

## [2.6.0] - 2026-12-30

### Added

- **Issue date, expiry date and issuing place (`issueDate`, `expiryDate`, `issuePlace`) in Text NER and Excel.** Until now only ID photos returned them. All three are optional: a passenger without them is not marked for review.
  - `parse()` and `infer()` read them when the text labels them (`cấp ngày … tại …`, `Ngày cấp:`, `Hết hạn:`, `Date of expiry`, table columns, `SSR DOCS`). A date without a label is never guessed.
  - `readPassengersFromXlsx` reads their columns, also when date and place share one (`Ngày cấp, nơi cấp`) or when the CCCD and the passport each have their own. New mapping fields: `issueDate`, `expiryDate`, `issuePlace`.
- Reasons `ISSUE_DATE_INVALID`, `EXPIRY_DATE_INVALID` and `DOC_EXPIRED` (expires before the flight). The passenger or row is then `review`.

### Fixed

- **Text NER:** an issuing place (`HA NOI`, `CUC CANH SAT…`) could be returned as an extra passenger, and an issue date as the birthday.
- **Text NER:** dates such as `15-Mar-1995` and `15/Mar/1995` are now read.
- **Passport photos and card backs (`parseIdDocument`):** issue and expiry dates were missed when OCR read both labels before both dates.

### Upgrading from 2.5.1

- Native code changed for Text NER: rebuild the iOS and Android apps. The model file is the same. Excel and ID photo changes are JavaScript only.

## [2.5.1] - 2026-12-30

### Changed

- **`DocumentCamera` shows its photos from files, not from native bitmaps.** Bitmaps are freed as soon as the preview is written, so a closing screen can no longer draw a freed one (the cause behind the 2.3.1 and 2.3.2 fixes). Preview files are deleted when the screen closes and never reach the app.

### Upgrading from 2.5.0

- JavaScript only: nothing to rebuild. The camera still needs `react-native-nitro-image`, which VisionCamera requires.

## [2.5.0] - 2026-12-29

### Fixed

- **Passenger lists (Text NER):** a passenger could get another one's date of birth or document number as `accepted`. It happened when a long list was cut in two, and in lists where someone has no date or number, or where these are written before the name. The whole text is now read at once, and a date or number is matched with the name on its own line or at its place in the list.
- **Printed dates (`parseIdDocument`):** impossible issue or expiry dates were reported as dropped but still returned.
- **Expired cards:** an expiry date read from print now makes the whole result `review` with `MRZ_EXPIRED`, as an MRZ date already did.
- **Expiry date (`dedupeIdDocumentResults`):** a date verified by the MRZ check digit now replaces one read from print.
- **Excel:** document numbers in other formats were dropped without a word; only the first document column was read; rows without a name disappeared; an expiry column could be taken as the document or birthday column.
- **Excel:** a tiny crafted file could freeze the app for seconds. Columns past Excel's last one are ignored.
- **Invalid `flightDate`** (e.g. `31/12/2027`) was replaced by today silently in Text NER and Excel.
- **OCR:** a QR code that is not from a CCCD (a boarding pass, a link) stopped the straightening and MRZ reading.
- **Camera:** photos left by a previous run are now deleted when the app process starts, not when the camera is first used. Photos are cropped and saved one at a time to limit memory.

### Added

- `deleteDocumentPhotos(uris)` from `@datacomvn/tiny-aero-ner/camera`. Submitting also deletes the camera's own photos that were given in `initialPhotos` and then removed or retaken.
- Excel reasons `DOC_CODE_UNRECOGNIZED`, `TWO_DIGIT_YEAR`, `INVALID_FLIGHT_DATE`, mapping field `extraDocumentCodes`, and `MISSING_NAME` rows (no `fullName`). Text NER reports `INVALID_FLIGHT_DATE` on the passenger type.

### Upgrading from 2.4.0

- Native code changed: rebuild the iOS and Android apps.
- `parse` now returns an error for text over 16,384 tokens (about 1,000 passengers).
- Excel rows can now come without `fullName` (`status: 'review'`), and more rows are `review`.
- After `submit`, do not keep using photos the user removed or replaced: they are deleted.

## [2.4.0] - 2026-12-29

### Added

- **`DocumentCamera` speaks Vietnamese and English:** pass `language={i18n.language}`. No language keeps Vietnamese; any other code gets English. `labels` still replaces single texts.

### Changed

- Neutral Vietnamese wording: "Thẻ căn cước" instead of "CCCD", "2 dòng ký tự", "Thiết bị" instead of "Máy này".

### Upgrading from 2.3.2

- JavaScript only: nothing to rebuild. Apps that pass every text in `labels` can replace that with `language`.

## [2.3.2] - 2026-12-29

### Fixed

- **`DocumentCamera` no longer shows a red screen in development builds when it closes** (`failed to define internal native state property`): freeing a thumbnail that React had frozen threw after the bitmap was already released.

### Upgrading from 2.3.1

- JavaScript only: nothing to rebuild.

## [2.3.1] - 2026-12-29

### Fixed

- **`DocumentCamera` no longer leaves ID photos behind.** Photos go to the library's own folder in the app cache. Closing the screen deletes every photo taken there that was not submitted (deleted, retaken, or discarded), and the folder is emptied at the next app start.
- **`DocumentCamera` frees its native bitmaps** (full photo, preview and thumbnails) instead of waiting for the garbage collector.

### Upgrading from 2.3.0

- **Rebuild the native app** (`pod install` + iOS and Android builds): the camera uses new native methods.
- A submitted photo is only available until the next app start. Copy the file if you keep it longer.
- `getEngineInfo().version` reports `2.3.1` after that build.

## [2.3.0] - 2026-12-29

Adds a document camera screen at a new entry point. Existing functions do not change.

### Added
- **`DocumentCamera`,** from the new entry point `@datacomvn/tiny-aero-ner/camera`: a full-screen camera for CCCD and passports with a frame that fits both, crop to the frame, a thumbnail list that can be viewed, reordered and deleted, and retaking a single photo. It returns photos; `scanDocuments` reads them.

### Upgrading from 2.2.1
- **Nothing to do** unless you use the camera. `getEngineInfo().version` reports `2.3.0` after the next native build.
- **Using the camera:** add `react-native-vision-camera@^5.2.5`, `react-native-nitro-image` and `react-native-safe-area-context` (optional peer dependencies) and the camera permission entries, run `pod install` and rebuild the native app.

## [2.2.1] - 2026-12-29

Reads the date of birth from CCCD photos whose QR is covered or unreadable. Function signatures do not change.

### Upgrading from 2.2.0
- **An OTA update is enough:** only TypeScript code changed. `getEngineInfo().version` keeps reporting `2.2.0` until the next native build.
- **Coming from 2.1.1 or older,** rebuild the native app and follow the 2.2.0 steps below.

### Fixed
- **CCCD photo without a readable QR, missing date of birth:** Apple Vision often returns `Date of birth:` and `15/03/1995` as two lines, and the parser took the slashes in the date for another label. The date is now read below its label, above it (tilted cards), or elsewhere on the card when its year matches the CCCD number.
- **Best of several readings:** a photo is read as taken, straightened, and sometimes again at a higher resolution. Between printed-text readings, the one with the date of birth and more fields now wins; before, the first one stayed even when it had no date of birth.
- **Card not recognized or wrong name:** `ldentity`, `CUƯỚC` and `Full name.` no longer make the scan fail, and headings such as `Citizen Identity Card` are no longer returned as the passenger name.
- **Missing expiry date on Android:** ML Kit reads the small print as `đếnog/03/2O35`. Such dates are repaired, and the expiry date is also found without its label because it falls on the birthday at age 14, 25, 40 or 60.

Fields read from printed text still always go to `review`.

## [2.2.0] - 2026-12-28

New v2 Text NER model (`v3.2`), trained on dates of birth typed without separators. Function signatures do not change.

### Upgrading from 2.1.1
- **Rebuild the native app** (run `pod install` on iOS): C++ code changed.
- **Ship the new `model.pnr2`** (`529,212` bytes, SHA-256 `b4213b66...9fb2`) to get the improvements. The previous `v1` and `v3.1` files still load and give the same results as in 2.1.1.

### Added
- **Text NER dates typed with spaces:** `18 03 1999`, `18 3 1999`, `18 03 99` and `18 03 2k1` are read as dates of birth. Before, the DOB was missing without any warning.
- **Excel:** a DOB cell with the text `18 03 1999` is read as a date instead of `DOB_INVALID`.

### Changed
- **Text NER model `v3.2`:** same size and architecture as `v3.1`. On the 1,040 benchmark messages, fully correct passengers go from `71.59%` to `74.56%`, wrong accepted fields (`FAR`) from `4.14%` to `3.78%`, coverage from `86.73%` to `88.42%`, and phantom passengers from `142` to `123`. Synthetic data; not measured on real agent messages.
- **`sinh 18031999` is now accepted** instead of `review`, and `HC 18031999` is read as the passport number instead of a suggested DOB.
- **Impossible dates without separators** (`31021999`) now go to review with `INVALID_DOB`, like `31/02/1999`, instead of leaving the DOB missing.

### Known limits
- A word without accents right after the name can still be read as part of it: `NGUYEN VAN DUONG booking 180399` gives the name `NGUYEN VAN DUONG BOOKING` and accepts the number as a DOB, as in 2.1.1.
- `0903 120585` (a phone number typed in two groups) may be suggested as a DOB in review. It is never accepted.

## [2.1.1] - 2026-12-28

Reads dates of birth typed without separators. The bundled `.pnr2` models and function signatures do not change.

### Upgrading from 2.1.0
- **Rebuild the native app** (run `pod install` on iOS): C++ code changed, so an OTA update alone is not enough.

### Fixed
- **Text NER dates of birth without separators:** `NGUYEN VAN DUONG 18031999` and `180399` now give `1999-03-18`, and `18032k1` gives `2001-03-18`. The model read such numbers as documents, so the DOB was missing. They are now shown to the model as `18/03/1999`, and it still decides from the context whether the number is a DOB.
  - Two-digit years from 2000 on go to review (`TWO_DIGIT_YEAR`), as for `DD/MM/YY`.
  - A number right after another word (`sinh 18031999`, `HC 18031999`) goes to review (`LOW_CONFIDENCE`), because it may be a document number.
- **Excel:** a DOB cell with the text `18031999`, `180399`, `18032k1` or `18/03/2k1` is read as a date instead of `DOB_INVALID`.

## [2.1.0] - 2026-12-26

Better scans of tilted, small or blurry ID photos, a Text NER engine about `3.2x` faster, and stricter `review` rules. The bundled `.pnr2` models and existing function signatures do not change.

### Upgrading from 2.0.0
- **Rebuild the native app** (run `pod install` on iOS): C++, Swift and Kotlin code changed, so an OTA update alone is not enough.
- **Check code that reads `status` or `reasons` from Text NER:** more fields go to `review` (9-digit CMND, column paste, glued `P` codes, names without data) and `CMND_NO_LONGER_VALID` is a new Text NER reason. Gender taken from an accepted CCCD is now `accepted`.
- **App size:** about `0.6 MB` more on both platforms for the MRZ model, and about `0.3 MB` more on Android for Google's scan screen client.
- **Keep the license notice:** `THIRD_PARTY_NOTICES.md` covers the MRZ model.

### Added
- **Straightening tilted and small ID photos:** when the first pass finds no QR, the document is straightened, enlarged and read again. iOS corrects perspective (Vision + Core Image); Android rotates, crops and enlarges along the text lines.
- **MRZ line model:** MRZ rows are read a second time by the FastMRZ model (Apache-2.0, INT8, `606,420` bytes, `THIRD_PARTY_NOTICES.md`) in the library's own C++, without ONNX Runtime. Check digits, printed name/number checks and `accepted`/`review` rules do not change. On simulated images of fake documents, correct MRZ reads went from `119` to `144` (Vision on macOS) and from `71` to `143` (ML Kit on an Android 17 emulator) of 144 normal photos, and from `50` to `102` and `12` to `93` of 120 hard ones, with 0 wrong `accepted`. Not measured on phones or real cards yet.
- **`openDocumentScanner({ pageLimit })`:** opens Google's document scan screen on Android and returns photo URIs for `scanDocuments()`. Returns `unavailable` on iOS and without Google Play Services.

### Changed
- **Text NER speed:** about `3.2x` faster on an Apple M2 at `-O3`: p50 goes from `2.67` to `0.80 ms` on `test_neon` and from `6.27` to `1.88 ms` on `multi_msg_paste`. The pointwise layers (about 90% of inference time) and the character encoder now use weights packed at load time, 128-bit vectors (NEON/SSE via Clang vector extensions, no intrinsics) and a vectorized GELU; arm64 takes four tokens per pass. Extracted values are unchanged on the 1,040 benchmark messages for both the v1 and v2 models (largest confidence difference `1.9e-4`). Not measured on a phone yet.
- **Gender from the CCCD number:** when the text gives no gender and the CCCD is accepted, `gender` is now `accepted` with `source: 'cccd'` instead of always `review`. If the CCCD itself needs a check, the gender stays in review with `CCCD_INFERRED_GENDER`. The Excel reader fills a blank or absent gender from a 12-digit CCCD that passes its checks, and the ID-document parser fills a missing gender but keeps it in review.

### Fixed
- **Android app build:** `android/build.gradle` no longer sets the codegen `libraryName`. The React Native CLI used it to make the host app include `DatacomvnTinyAeroNerSpecs.h`, which this Nitro-only library never generates. If a build still reports the missing header, delete the app's `android/build/generated/autolinking` folder once.
- **Android release builds with R8 on AGP 9:** the library now keeps the constructors of the ML Kit registrars. R8 removed them, so every scan failed and `getOcrStatus()` reported `MODEL_NOT_READY`.
- **iOS OCR:** when Vision cannot run its QR request (the iOS simulator, for example), the scan now keeps the text instead of returning `OCR_READ_FAILED`.
- **Text NER passenger type:** a general child title (`bé`, `em bé`, `Mstr`, `Miss`, `CHD`) next to a DOB under 2 years no longer raises `PAX_TYPE_AGE_MISMATCH`; the DOB decides and `type` is accepted as `INF`. `INF` with an older DOB and adult/child contradictions still go to review. The Excel reader is unchanged: its explicit type column must still match the DOB.
- **Text NER column paste:** when names are listed on some lines and dates or documents on others, the paired fields now go to review with `COLUMN_PASTE_REVIEW` instead of being accepted on row order alone. Values are unchanged.
- **Text NER 9-digit CMND:** always goes to review with the new reason `CMND_NO_LONGER_VALID` (expired 2025-01-01), as in the OCR parser. This also stops 9-digit foreign passport numbers from being accepted as `CCCD`.
- **Text NER glued `P`:** codes like `PB1234567` go to review with `BARE_P_PASSPORT_AMBIGUOUS`; the value is kept as written and `alternatives[0]` holds `B1234567`.
- **Text NER names without data:** when other passengers in the message have a date or a document, a name with neither goes to review with `LOW_CONFIDENCE`. Plain name lists are not affected.

## [2.0.0] - 2026-12-24

First unified release combining **Text NER (C++20)**, **built-in `.xlsx` Excel import (`fflate`)**, **OS-native Vision / ML Kit unbundled OCR & QR**, and the **pure-TS identity document parser (`/id-doc`)** in a single npm package.

### Added
- **Built-in `.xlsx` Excel reader (pure-TS + `fflate`, exported directly from main entrypoint — no `/excel` subpath):** `readPassengersFromXlsx`, `inferExcelColumns`, `decodeXlsxWorkbook`, `excelSerialToIsoDate`, `XlsxReadError`. Supports `sharedStrings`, `inlineStr`, `1900`/`1904` serial dates (incl. Lotus leap-year bug), zip-bomb guards, contact-column denylisting, split-name column joining (`Họ | Đệm | Tên`, `First | Last`), `needs_mapping` override, and strict leading-zero CCCD cross-validation.
- **Built-in OS-native OCR & QR (`scanDocument`, `scanDocuments`, `getOcrStatus`, `isOcrAvailable`):**
  - iOS: Apple Vision (`~0 KB` model), single-pass EXIF-aware decode (`CGImageSourceCreateThumbnailAtIndex`), safe `file://` URL handling, `autoreleasepool`.
  - Android: Google ML Kit **unbundled Play Services only** (`~0.46 MB` total; no bundled ML Kit models, no empty `DEPENDENCIES` `<meta-data>`), single-matrix EXIF rotation+scale (fixed `TRANSPOSE`/`TRANSVERSE`), `GoogleApiAvailability` + `ModuleInstallClient` status checks, atomic ref-counted bitmap recycling, and R8 `consumer-rules.pro`.
  - QR-only **3× upscale fallback** (capped at `3072 px`) for `320–1799 px` images on both iOS and Android (fixes dense CCCD QR misses on `960–1300 px` Safari/Zalo images).
  - Sequential multi-photo batching with `onProgress`, `3200 px` retry (including after `ocr-text` fallback) with ranked result selection, and zero PII logging.
- **Pure-TS identity document parser (`parseIdDocument`, `dedupeIdDocumentResults`, also exported at `@datacomvn/tiny-aero-ner/id-doc`):**
  - CCCD chip (2021) & Thẻ Căn cước (2024) QR (`>= 7` positional fields preserving `||`, exposes `issueDate` from slot `[6]`, never leaks extra fields `7+` or residential address).
  - ICAO 9303 MRZ TD1 (Vietnamese 12-digit CCCD only; non-`VNM` TD1 → `UNSUPPORTED_DOCUMENT_TYPE`) & TD3 (`7/3/1` check digits, max 1-char repair always `review`, OCR name & printed passport number cross-check, split-fragment joining, `<+` filler drift tolerance, `1DVNM`/`LDVNM` prefix repair always `review`).
  - Legacy 9-digit CMND rejection (`CMND_NO_LONGER_VALID`).
  - Printed-text fallback (`ocr-text`, always `review` / `PRINTED_TEXT_FALLBACK`) for Vietnamese CCCD / Thẻ Căn cước front & back (excludes CMND, driving licences, and passports), extracting `nationality`, `issueDate`, `issuePlace` (`Bộ Công an` / `Cục Cảnh sát QLHC về TTXH`), `expiryDate`, and `placeOfOrigin`.
  - Per-field provenance: optional printed enrichments keep field-level `status: 'review'` even on verified QR/MRZ cards; strict 2-photo unkeyed back-side merge prevents cross-card contamination.
  - Real-world MRZ chevron-noise repair: when TD1 line 3 misreads `<` as `K` (e.g. `LEK VANKAN`) while ID/DOB/sex match the front printed card, adopts the clean printed name (`LE VAN AN`) marked `review`.
- **Text NER async API:** `parseAsync()` running on Nitro's background thread pool.
- **Example app (`packages/react-native/example/`):** 4 tabs (`Text NER`, `Excel`, `OCR / ID`, `Số liệu`), real multi-photo/camera pickers (`react-native-image-picker`), real `.xlsx` picker (`@react-native-documents/picker`), and `build:android:release` script.

### Fixed
- **iOS Vision text-line order:** fixed inverted Y-sort (`b.midY - a.midY` → descending `midY`) and switched both iOS and Android to strictly transitive row-grouped sorting (prevents TimSort `IllegalArgumentException` crashes).
- **Android RN Gradle codegen duplicate dex classes:** scoped `react { jsRootDir = file("../src") }` and disabled unused codegen tasks in `android/build.gradle` so Nitro-only builds never emit duplicate `RNCSafeAreaProviderManagerInterface` / `NativeDocumentPicker` classes.
- **Text NER (`v1.0.1` fixes included in `2.0.0`):** routed `NitroRunner.infer()` through `parse()` (never leaking `review` values into accepted data) and guarded Trà Vinh `084…` CCCD numbers from being swallowed by the `84…` phone rule.
- **Printed-text parsing edge cases:** prevented `"Nam"` in `"Việt Nam"` from flipping female gender to `'M'`, handled `Có giá trị đến22/02/2031` (no space before date, Hermes-safe), handled `NATIONALIY VIET NAM` typo, prevented Thẻ Căn cước 2024 `Ngày, tháng, năm sinh / hết hạn` from leaking into `issueDate`, rejected `Personal identification number` from triggering back-side metadata, and keyed CCCDs solely on `documentCode`.

### Security & Privacy
- Zero custom ONNX/TFLite/Hugging Face OCR models.
- Never feeds raw ID-document OCR text into `model.pnr2`.
- Zero logging of QR payloads, MRZ lines, or PII in native or JS code.
- Reads untrusted `.xlsx` files with pure-TS + `fflate` (not `xlsx@0.18.5`).

## [1.0.0] - 2026-12-23

- Initial published release of `@datacomvn/tiny-aero-ner` with end-to-end C++20 Nitro Text NER (`parse()`, `loadModel()`, `readPnr2HeaderMeta()`).
