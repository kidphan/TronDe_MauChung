# Tuỳ chỉnh thành bản của bạn

Không cần biết lập trình. Đổi tên, logo, màu chỉ cần Notepad.

## 1. Lấy về

Trên GitHub bấm **Code** → **Download ZIP**, rồi giải nén. Mở `public/index.html` bằng Chrome hoặc Edge để xem thử.

## 2. Đổi tên và thông tin điền sẵn

Mở `public/cau_hinh.js` bằng Notepad, sửa chữ **giữa hai dấu nháy**:

```js
ten_don_vi: 'Giáo xứ Thánh Tâm',
thong_tin_phoi: {
  giao_xu: 'Thánh Tâm',
  xu_doan: 'Xứ đoàn Kitô Vua',
  ten_ky_thi: 'Kiểm tra Giáo lý học kỳ I',
```

| Mục | Hiện ở đâu |
|---|---|
| `ten_don_vi` | Dưới tên công cụ, ở cả trang trộn và trang chấm |
| `thong_tin_phoi` | Điền sẵn vào phôi mẫu. Người dùng vẫn sửa được ở bước **Phôi** |

- Để `''` thì mục đó trống.
- Giữ nguyên dấu nháy và dấu phẩy cuối dòng. Tên có dấu `'` thì bọc bằng dấu nháy kép: `"Jeanne d'Arc"`.
- Lưu xong thì mở lại trang. Sửa sai thì công cụ vẫn chạy và báo file bị lỗi.
- Phôi mẫu đã có người điền trên máy nào thì máy đó giữ thông tin đã điền.

## 3. Đổi logo

Chép đè `public/assets/img/logo_96.png` bằng logo của bạn: giữ đúng tên file, ảnh PNG vuông, từ 96 x 96 điểm ảnh.

## 4. Đổi màu

Mở `public/assets/css/style.css`, sửa tám mã màu `--brand-50` đến `--brand-950` ở đầu file. Giữ thứ tự từ nhạt tới đậm để chữ vẫn dễ đọc:

- `--brand-950`: nền đầu trang.
- `--brand-600`, `--brand-700`: nút bấm và liên kết.
- `--brand-50`, `--brand-100`: nền nhạt.

## 5. Đổi mẫu đề in ra

Không phải sửa mã. Trong công cụ, vào bước **Phôi**, bấm **Tải phôi mẫu về sửa**, trang trí lại trong Word rồi **Tải phôi của tôi lên**. Xem [Hướng dẫn sử dụng](huong_dan_su_dung.md), mục 2.

## 6. Chia sẻ bản của bạn

Đưa thư mục `public` lên mạng miễn phí theo [Đưa công cụ lên mạng](dua_len_mang.md).

Mọi thứ trong `public` đều công khai. Đừng để bộ câu hỏi thật, đáp án hay danh sách học viên trong đó.

## 7. Khi có bản mới

Giữ lại ba file bạn đã sửa: `cau_hinh.js`, `logo_96.png`, `style.css`. Chép bản mới đè lên rồi đặt lại `cau_hinh.js` và `logo_96.png`. Riêng `style.css` thì sửa lại các mã màu trong file mới.

## 8. Sửa sâu hơn

Đọc [Cấu trúc mã](cau_truc.md) trước. Ba thứ không nên đổi khi đã có người dùng:

- **Kích thước phiếu tô** trong `bubble_sheet.js`: đổi thì phiếu đã in không chấm được nữa.
- **Tên kho dữ liệu** `thieunhi_tron_de`, `thieunhi_cham_diem`: đổi thì dữ liệu cũ không hiện ra.
- **Thuật toán trộn** trong `exam_mixer.js`: đổi thì "Mã trộn lại" cũ ra đề khác.
