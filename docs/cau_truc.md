# Cấu trúc mã và kiểm thử

`scripts/make_release.mjs` đóng gói `public/` thành file ZIP trong `dist/`. `public/_headers` là tiêu đề bảo mật cho Cloudflare Pages.

Hai trang: `index.html` để soạn và trộn đề, `cham.html` để chấm.

| File trong `public/assets/js` | Việc |
|---|---|
| `../../cau_hinh.js` | Tên đơn vị và thông tin điền sẵn của phôi mẫu |
| `core_util.js` | Hàm chung, kiểu nội dung có định dạng |
| `zip_file.js`, `xlsx_file.js`, `docx_reader.js` | Đọc và ghi ZIP, Excel, đọc Word |
| `fill_blank.js` | Câu điền từ: tìm chỗ trống, tách đáp án, dạng in ra đề |
| `question_parser.js` | Tách câu hỏi, đáp án, phần, đoạn dẫn; báo lỗi từng câu |
| `exam_mixer.js` | Thuật toán trộn |
| `docx_template.js` | Đọc phôi, đổ đề vào phôi, đọc lại để đối chiếu |
| `exam_export.js` | Tạo đợt trộn, DOCX, bảng đáp án, ZIP |
| `bubble_sheet.js` | Phiếu tô: bố cục, vẽ, gói đáp án vào liên kết, đọc phiếu từ ảnh |
| `qr_code.js` | Tạo mã QR |
| `database.js` | Lưu IndexedDB dùng chung |
| `data_store.js` | Bộ câu hỏi, phôi, đợt trộn; sao lưu, khôi phục |
| `grade_book.js` | Tính điểm, lưu bài và ảnh, bảng điểm Excel, ZIP ảnh |
| `sample_files.js` | File mẫu và phôi mẫu |
| `ui_kit.js`, `app.js`, `grade_app.js` | Giao diện chung, trang trộn, trang chấm |

Không dùng thư viện ngoài.

## Kiểm thử

Cần Node 22 trở lên và Edge hoặc Chrome. Hai lệnh có đuôi `.ps1` cần Word và Excel.

```powershell
node tests/run_tests.mjs --files
```

```powershell
powershell -ExecutionPolicy Bypass -File tests/make_office_files.ps1
```

```powershell
node tests/run_ui.mjs
```

```powershell
node tests/run_photo_stress.mjs 36
```

```powershell
powershell -ExecutionPolicy Bypass -File tests/check_office.ps1
```

Lệnh `run_photo_stress` đo độ chính xác của bộ đọc phiếu trên ảnh giả lập (nghiêng, bóng đổ, giấy cong, tẩy xoá); số cuối là số phiếu mỗi mức.

Kết quả và ảnh chụp nằm ở `tests/output/`.

Quy ước mã và các bẫy đã gặp: [CLAUDE.md](../CLAUDE.md).
