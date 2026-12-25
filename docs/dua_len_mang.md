# Đưa công cụ lên mạng miễn phí

Dùng Cloudflare Pages. Mỗi người dùng chỉ cần mở đường dẫn, không cài đặt, không tài khoản.

## Vì sao chọn Cloudflare Pages

- Lượt mở trang tĩnh miễn phí, không giới hạn. Có sẵn HTTPS nên điện thoại mở được camera.
- Kéo thả một thư mục là xong, không cần GitHub.
- GitHub Pages bản miễn phí chỉ chạy với kho công khai. Netlify bản miễn phí có hạn mức tháng, hết thì trang tạm dừng.

## Đưa lên lần đầu

1. Sửa tên, logo nếu cần, xem [Tuỳ chỉnh](tuy_chinh.md).
2. Đăng ký hoặc đăng nhập tại https://dash.cloudflare.com (gói Free).
3. Mở **Workers & Pages** → **Create application** → ở phần Pages chọn **Get started** → **Drag and drop your files**.
4. Đặt tên dự án, ví dụ `tron-de-giao-ly`. Tên này thành địa chỉ `https://tron-de-giao-ly.pages.dev`.
5. Kéo thư mục `public` vào, bấm **Deploy site**.
6. Mở địa chỉ vừa có. Thấy trang "Bắt đầu từ bộ câu hỏi" là được, gửi đường dẫn đó cho mọi người.

Cloudflare có thể gợi ý dùng Workers thay cho Pages. Cứ chọn Pages.

## Cập nhật bản mới

Mở dự án trên Cloudflare, bấm **Create a new deployment**, chọn **Production**, kéo thư mục `public` mới vào. Địa chỉ giữ nguyên, dữ liệu của người dùng không mất.

**Đừng đổi tên miền khi mọi người đã dùng.** Dữ liệu trong trình duyệt gắn với địa chỉ; đổi địa chỉ thì phải tải **Sao lưu** ở chỗ cũ rồi khôi phục ở chỗ mới.

## Người dùng cần biết

- Câu hỏi, đáp án, điểm và ảnh nằm trên máy của từng người. Người khác mở cùng đường dẫn không thấy.
- Muốn chia sẻ bộ câu hỏi thì gửi file Word, Excel hoặc file **Sao lưu**.
- Ai có đường dẫn cũng mở được công cụ. Trang đã đặt chế độ không cho Google lập chỉ mục.
- Mã QR hiện ngay khi bấm **Chấm bằng điện thoại**, không phải ghi địa chỉ.

## Cách khác: gửi thẳng file ZIP

Nén nội dung thư mục `public` thành một file ZIP rồi gửi qua Zalo. Máy có Node thì chạy lệnh này, file nằm trong `dist/`:

```powershell
node scripts/make_release.mjs
```

Người nhận giải nén, mở `index.html` bằng Chrome hoặc Edge là dùng được trên máy tính, không cần mạng. Cách này không có mã QR cho điện thoại. Người nhận cũng có thể tự đưa file ZIP đó lên Cloudflare của họ theo các bước trên.
