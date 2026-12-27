# Trộn đề trắc nghiệm

Công cụ web rời, chạy hoàn toàn trong trình duyệt. Đọc `README.md` trước.

## Quyết định đã chốt

- Công cụ đứng riêng: không tài khoản, không quyền, không cơ sở dữ liệu trên máy chủ.
- Tên đơn vị chỉ nằm trong `public/cau_hinh.js`, logo ở `public/assets/img/logo_96.png`. Không viết thẳng tên vào mã, tài liệu hay test.
- Chỉ xuất DOCX. PDF do người dùng tự lưu từ Word.
- Đề và đáp án không rời máy. Không thêm lệnh gọi mạng; CSP trong hai trang chặn sẵn. Đáp án sang điện thoại bằng phần sau dấu `#` của liên kết: trình duyệt không gửi phần này lên máy chủ.

## Quy ước

- Script thường, không dùng ES module, để mở được bằng `file://`. Mỗi file là một IIFE, gắn vào `globalThis.TronDe`.
- Không thư viện ngoài, không font từ mạng, không thuộc tính `style=""`.
- Nội dung = mảng đoạn; đoạn = mảng mẩu `{text, bold?, italic?, underline?, sup?, sub?}`, `{image, width, height}` hoặc `{unsupported}`.
- Câu cố định: `pin: true`; giữ số thứ tự thì thêm `place: N` (số trong đề in ra, từ 1). Không dùng tới thì không ghi trường này.
- Câu tự luận: `kind: 'essay'`, `options: []`, `correct: -1`, thêm `guide` (nội dung) và `lines`. Câu trắc nghiệm không có `kind`. Trong đề, mục tự luận có `answer: -1` và luôn đứng sau mọi câu trắc nghiệm, nên phiếu trả lời đánh số liền từ 1.
- Câu điền từ: `kind: 'fill'`, đáp án nằm ngay trong `stem` dạng `[từ]`, `[]` là chưa ghi. Mọi chỗ in ra đề phải đi qua `T.blank.printed`, nếu không sẽ lộ đáp án; `verify_exam` đếm lại dòng chấm bằng cách khác. Có đáp án A, B thì luôn là trắc nghiệm, dù nằm trong phần "Điền từ".
- Thứ tự trong đề: trắc nghiệm, điền từ, tự luận (`KINDS` trong `exam_mixer.js`).
- Liên kết chấm: byte đầu là 1, chỉ là 2 khi đề có câu điền từ. Giữ đọc được cả hai vì phiếu cũ đã in.
- `config.counts` khoá theo `section.key` của `split_sections`, không theo tên phần: phần điền từ, tự luận có khoá riêng.
- `question.review` là lỗi ghi nhận lúc nhập, chặn trộn cho tới khi người dùng mở câu và lưu.
- Đợt trộn lưu `layout` (thứ tự thật), không tính lại từ seed. Sửa thuật toán không làm đổi đề cũ, nhưng làm hỏng "Mã trộn lại": test GOLDEN sẽ báo.

## Phiếu tô và trang chấm

- Toạ độ phiếu tính bằng mm, gốc là tâm ô góc trên trái. Bố cục chỉ phụ thuộc số câu và số đáp án nhiều nhất, nên mọi mã trong một đợt giống nhau. **Đổi hình học thì phiếu đã in không chấm được nữa.**
- Hàng ô nhỏ trên cùng: 7 bit thứ tự mã, 9 bit dấu của đợt trộn, 8 bit kiểm. Dấu tính từ mã đề và đáp án (`make_key`), nên tải lại đợt cũ vẫn khớp.
- Bộ đọc không được sai mà không báo: câu không chắc phải là `doubt` để người chấm chọn. Sửa ngưỡng trong `judge` thì chạy `tests/run_photo_stress.mjs`, số "sai mà không báo" phải bằng 0.
- Phiếu có tên ảnh `Phieu to` trong DOCX; `verify_exam` đọc lại đúng ảnh đó trước khi cho tải.
- Trong `marks`: `null` là chưa chọn, `-1` là bỏ trống hoặc không tính. Không lưu bài còn `null`.
- Kỳ chấm lưu ở IndexedDB `thieunhi_cham_diem`, tách với `thieunhi_tron_de`, không nằm trong file Sao lưu.

## Đưa lên mạng

- Đích chính là Cloudflare Pages: tự đổi `/cham.html` thành `/cham`. Đường dẫn trong mã phải là tương đối và chịu được việc này; phần `hosting` của `tests/run_ui.mjs` kiểm trên chính file ZIP phát hành.
- File mới trong `public/` tự vào ZIP và thành công khai. Không để dữ liệu thật trong đó.

## Bẫy đã gặp

- `Blob` và `File` có sẵn hàm `bytes()`: kiểm bằng `instanceof Blob`, không kiểm `source.bytes`.

- `with_busy` khoá nút toàn trang. Không bọc hộp thoại hay hộp chọn file trong đó, người dùng sẽ không bấm được.
- Test giao diện phải bấm bằng chuột thật (`press`), không gọi `element.click()`: cách đó đã bỏ lọt lỗi trên.
- Trong hộp thoại mở lâu, lấy bộ câu hỏi bằng `live_set(id)` trước khi ghi, vì cửa sổ khác có thể vừa sửa.
- `.q` dùng `content-visibility: auto`: thẻ ngoài màn hình có `innerText` rỗng và trắng trong ảnh chụp cả trang. Test phải đọc `textContent`.
- `.sr-only` trong vùng cuộn ngang cần khung cha `position: relative`, nếu không trang tràn ngang.
- `cau_hinh.js` do người không rành mã sửa: sai cú pháp thì công cụ vẫn phải chạy. Phôi mẫu lưu kèm `defaults`, nhờ đó đổi cấu hình thì phôi chưa ai điền được cập nhật theo.
- Phôi mẫu được tạo lại trên mỗi máy và khác dấu giờ ZIP: so theo `BUILTIN_ID`, không so byte.
