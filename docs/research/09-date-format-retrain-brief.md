# 09. Đề bài: train lại model Text NER để đọc ngày sinh không có dấu ngăn cách

> **Đã làm xong ngày 2026-12-28.** Kết quả ở [ADR-013](05-decision-log-and-escalation-criteria.md), cách chạy lại ở [tài liệu 07, mục 8](07-track-a-end-to-end-nitro-v2.md). Phần dưới là đề bài gốc, mô tả tình trạng trước khi train.

## 1. Vấn đề

Người dùng gõ ngày sinh theo nhiều kiểu, nhưng model `v3.1` (`models/hiersepcnn-v2/model.pnr2`) chỉ được học ngày có dấu ngăn cách (`18/03/1999`, `18-03-1999`, `18.03.1999`, `18MAR1999`, `18 tháng 3 năm 1999`). Nó coi dãy số liền là số giấy tờ, và cắt ngày cách nhau bằng dấu trắng thành các số rời.

| Người dùng gõ (sau `NGUYEN VAN DUONG`) | Bản `2.1.1` hiện tại | Mong muốn |
|---|---|---|
| `18031999`, `180399` | Đúng, nhờ code C++ viết lại thành `18/03/1999` trước khi vào model | Model tự đọc |
| `18032k`, `18032k1`, `18032k10` | Đúng, cũng nhờ code | Model tự đọc |
| `18 03 1999`, `18 3 1999` | **Thiếu ngày sinh, không cảnh báo** | `1999-03-18` |
| `18 03 99`, `18 03 2k1` | **Thiếu ngày sinh, không cảnh báo** | `1999-03-18`, `2001-03-18` |
| `sinh 18031999` | Đúng nhưng `review` | `accepted` |
| `HC 18031999` (số hộ chiếu) | **Gợi ý sai thành ngày sinh**, `review` | Hộ chiếu `18031999`, không có ngày sinh |
| `gia 10102k` (giá tiền) | **Tên thành `NGUYEN VAN DUONG GIA`, ngày sinh `2000-10-10`, đều `accepted`** | Không phải ngày sinh, tên không dính `GIA` |
| `mã đặt chỗ 180399`, `0903 120585` | Không có ngày sinh (đúng) | Giữ nguyên |

`180320` (năm 2 số từ 2000) vẫn phải là `review` với `TWO_DIGIT_YEAR`. Đây là quy tắc, không phải lỗi của model.

## 2. Mục tiêu

Train tiếp từ `v3.1` để model tự hiểu các kiểu trên theo ngữ cảnh, không làm kém những gì đang đúng. Giữ nguyên kiến trúc và định dạng `PNR2` (4 head, khoảng 517 KB). Không thêm luật từ khóa ngôn ngữ vào `NativeParser.cpp`.

## 3. Đã có sẵn

Nhánh `feat/model-date-formats`, **chưa commit, chưa train lần nào**:

- `scripts/generate-v2.ts`: thêm các kiểu ngày mới (22% số ngày), hộ chiếu 8 chữ số sau `HC`/`PP`/`Passport`, số điện thoại viết cách, và mẫu gài bẫy (mã đặt chỗ, giá tiền, mã đơn). Đã chạy được, nhưng tỉ lệ các mẫu là ước lượng ban đầu, cần xem lại.
- `neural/pnr2_to_ckpt.py`: dựng lại checkpoint từ file `.pnr2`, vì checkpoint gốc `.pt` không còn.

Hai thư mục bị git bỏ qua, chỉ có trên máy này: `data/neural/` (dữ liệu đã sinh, 24.000 mẫu train) và `artifacts/neural/base_v3_1.pt` (checkpoint đã dựng lại).

## 4. Cách chạy

```bash
node scripts/generate-v2.ts --n-train 24000

PY="uv run --python 3.12 --with torch --with numpy python"
$PY neural/pnr2_to_ckpt.py --pnr2 models/hiersepcnn-v2/model.pnr2 --out artifacts/neural/base_v3_1.pt

# Tham số kiến trúc phải khớp model đang dùng. lr và số epoch là gợi ý, lấy theo lần fine-tune v3.1.
$PY neural/train.py --init artifacts/neural/base_v3_1.pt --doc-type-head \
  --dim 128 --block-hidden 192 --dilations 1,2,4,8,1,2,4,8 \
  --link-dim 48 --char-hidden 32 --tok-char-out 64 \
  --epochs 3 --lr 5e-4 --save-last --device cpu --tag v3_2 --seed 1

# BẮT BUỘC có --skip-ts, xem mục 6
$PY neural/quantize_export.py --ckpt artifacts/neural/sepcnn_v3_2_seed1.pt \
  --out-bin artifacts/neural/v3_2.pnr2 --skip-ts
```

Trên Apple M2, CPU nhanh hơn MPS: `0.47` so với `0.67` giây mỗi batch 64 mẫu, tức khoảng 3 phút mỗi epoch, chưa tính bước đánh giá.

## 5. Phần C++ phải sửa kèm

Chỉ thay file model thì **không có tác dụng với ngày viết liền**, vì code đang viết lại chúng trước khi model nhìn thấy. Các chỗ liên quan trong `packages/react-native/cpp/NativeParser.cpp`:

1. `findCompactDates` / `separateCompactDates` viết lại ngày viết liền. Với model mới phải tắt đi, nếu không model vẫn chỉ thấy `18/03/1999`.
2. `followsUnlabelledWord` hạ `sinh 18031999` xuống `review`. Với model mới nên bỏ, nếu số đo cho phép.
3. `parseDateSpan` chưa đổi được chuỗi cách bằng dấu trắng (`18 03 1999`, `18 3 1999`, `18 03 99`, `18 03 2k1`). Cần thêm. Hiện nó trả `INVALID_DOB`.

**Tương thích:** app tự nạp file `.pnr2`, nên người dùng có thể nâng thư viện mà vẫn dùng model cũ (`v1` hoặc `v3.1`). Khi đó cách viết lại hiện tại phải còn hoạt động. Gợi ý: thêm một cờ trong `config` của `PNR2` (ví dụ `unseparatedDates: true`) và chỉ tắt phần viết lại khi model có cờ đó. Bộ nạp C++ hiện bỏ qua khóa lạ, nên model mới vẫn nạp được trên bản `2.1.1`.

## 6. Bẫy cần tránh

- `quantize_export.py` không có `--skip-ts` sẽ **ghi đè** `src/neural/weights.generated.ts` và `test/fixtures/neural_parity.json`, là trọng số và dữ liệu test của model `v1`.
- `scripts/evaluate.ts --neural` đo model `v1` bản TypeScript, **không phải** `v2` C++. Repo chưa có lệnh chấm bản C++: cần viết một CLI nhỏ gọi `NativeParser::parseToJson` rồi đưa kết quả vào cùng cách chấm điểm.
- Mẫu `zero_pax_chat` gắn nhãn ngày bằng regex chỉ biết ngày có dấu ngăn cách. Nếu cho ngày viết liền vào đó, chúng sẽ bị gắn nhãn sai là "không phải ngày".
- Không đưa dữ liệu trong `data/*.jsonl`, `data/realistic/` và `data/distill/` vào train. Đó là bộ đo.
- Câu gài bẫy dùng để đo phải khác câu trong bộ sinh dữ liệu, ví dụ `booking 180399`, `mã giữ chỗ 180399`, `số hộ chiếu 12051985`, `tổng tiền 10102k`. Nếu không thì chỉ đang đo việc học thuộc.

## 7. Mốc so sánh (bản `2.1.1`, model `v3.1`)

**Theo kiểu viết ngày.** Lấy các tin trong `data/` có ngày sinh dạng số có dấu, viết lại đúng ngày sinh đó theo từng kiểu (`1.063` tin), chạy C++ với `flightDate = 2026-08-20`, `today = 2026-01-10`. Đếm khách có tên khớp đáp án:

| Kiểu viết | Đúng, `accepted` | Đúng, `review` | Thiếu |
|---|---:|---:|---:|
| `18/03/1999` (đối chiếu) | `1.721` | `118` | `42` |
| `18031999` | `1.344` | `491` | `47` |
| `180399` | `1.124` | `696` | `55` |
| `18 03 1999` | `36` | `2` | `1.856` |
| `18 03 99` | `36` | `2` | `1.854` |

Kiểu viết năm 2 số luôn có nhiều `review` hơn vì quy tắc `TWO_DIGIT_YEAR`.

**Bộ đo chung.** 7 bộ, `1.040` tin, tức mọi bộ trong mục 6 trừ `dev` và `train_neon` (ADR-009, ADR-010): `PEM 71,53%`, `FAR 4,14%` (`381` trường), `Cov 86,72%`. Đây là số của bản `2.1.0`, dùng cùng model. Nên chạy lại công cụ chấm mới trên bản hiện tại để có mốc của chính nó.

## 8. Điều kiện để thay model

Đây là ngưỡng đề xuất, chủ dự án có thể điều chỉnh:

1. Trên 7 bộ đo chung: `FAR` không tăng, `PEM` và `Cov` không giảm, số khách ảo (`Ph`) không tăng.
2. `18 03 1999` và `18031999` đạt gần mức của `18/03/1999` ở bảng trên. Ngày có dấu ngăn cách không kém đi.
3. Số ngày sinh bị `accepted` sai không tăng, kể cả khi viết liền hoặc viết cách ngày bay, ngày cấp, ngày hết hạn.
4. Đúng các ca ở mục 1 và các câu gài bẫy chưa có trong dữ liệu train.
5. Kết quả tính trên file INT8 chạy bằng C++, không phải checkpoint PyTorch. Nên train ít nhất 2 seed để chắc không phải do may rủi.

Nếu không đạt, giữ `v3.1` và ghi lại kết quả. Khi đó `18 03 1999` có thể xử lý bằng cách viết lại như ngày viết liền.

## 9. Việc phải làm khi đạt

- Thay `models/hiersepcnn-v2/model.pnr2`, cập nhật `manifest.json` (SHA-256, `version`, `checkpoint`) và sinh lại `packages/react-native/example/src/model-v2.generated.ts`.
- Kiểm tra C++ khớp PyTorch bằng `cpp/tests/pnr2_parity_test.cpp`, bổ sung ca mới vào `cpp/tests/native_parser_test.cpp`.
- Rà `src/detect/dob.ts`, `src/neural/parse-fields.ts` và `src/excel/parse.ts` theo quy tắc đồng bộ trong `AGENTS.md`. Hiện cả ba đều chưa đọc đầy đủ dạng cách bằng dấu trắng.
- Cập nhật `CHANGELOG.md` mục `[Unreleased]`, ADR mới ở tài liệu 05, tài liệu 07 và preset của app mẫu.
- Chạy đủ các lệnh kiểm tra trong `AGENTS.md`, gồm cả test C++.
- **Phát hành:** phải gộp vào `main` và push trước khi `npm publish`, và chỉ phát hành khi chủ dự án đồng ý. Không thêm GitHub Actions.
