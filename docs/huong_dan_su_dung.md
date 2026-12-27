# Hướng dẫn sử dụng

## 1. Soạn câu hỏi

Có bốn cách: nhập file Word, nhập file Excel, dán văn bản, hoặc bấm **Tự nhập câu hỏi**. File mẫu tải ở bước 1.

### Viết trong Word

```
PHẦN I. GIÁO LÝ
Câu 1. Hội Thánh Công Giáo có mấy Bí tích?
A. 5
B. 6
*C. 7
D. 10
```

- Mỗi câu bắt đầu bằng `Câu 1.` hoặc `1.`. Đánh số tự động của Word cũng đọc được.
- Đáp án từ A tới H. Nhiều đáp án trên một dòng thì cách nhau bằng phím Tab hoặc ít nhất hai dấu cách.
- Đánh dấu đáp án đúng bằng **một** trong các cách: dấu `*` phía trước, dòng `Đáp án: C` ở dưới, hoặc gạch chân, tô màu, in đậm. Dấu hiệu này không bị in ra đề.
- `PHẦN I. ...` chia phần. Câu chỉ đảo trong phần của nó.
- Nhiều câu dùng chung một đoạn dẫn thì đặt giữa `[Nhóm]` và `[Hết nhóm]`. Các câu này luôn đi liền nhau.
- Dòng bắt đầu bằng `#` là ghi chú, bị bỏ qua.

### Câu cố định

Dùng khi đề chỉ lấy một phần của bộ câu hỏi, ví dụ 30 trong 100 câu.

| Muốn | Trong Word | Trong Excel, cột Cố định | Trên web |
|---|---|---|---|
| Câu có trong mọi mã đề, vị trí vẫn đảo | `Câu 4. [Cố định] ...` | `x` | Bấm nút ghim |
| Câu luôn là câu số 5 của đề | `Câu 4. [Cố định số 5] ...` | `5` | Mở câu, chọn **Luôn có và đúng một số thứ tự** |

- Số thứ tự tính trên đề in ra, từ câu đầu tiên. Đề chia phần thì số đó phải nằm trong khoảng của phần chứa câu; sai thì màn hình trộn báo ngay.
- Cố định một câu trong nhóm chung đoạn dẫn là cố định cả nhóm.
- Đáp án A, B, C, D của câu cố định vẫn được đảo.

### Câu điền từ

Đặt từ cần giấu trong ngoặc vuông, ngay trong câu:

```
PHẦN II. ĐIỀN TỪ
Câu 21. Chúa Giêsu sinh tại [Bêlem].
Câu 22. Nhân danh [Cha] và [Con] và [Thánh Thần].
```

Hoặc để dòng chấm rồi ghi đáp án ở dòng dưới, các từ cách nhau bằng dấu chấm phẩy:

```
Câu 23. Nhân danh ........ và ........
Đáp án: Cha; Con
```

- Khi in, mỗi chỗ trống thành một dòng chấm. Các chỗ trống trong một câu dài bằng nhau, nên độ dài không gợi ý đáp án.
- Câu nằm trong phần có chữ "Điền từ" thì tự hiểu là câu điền từ. Ở phần khác thì ghi `[Điền từ]` sau số câu.
- Trên web: mở câu, chọn loại **Điền từ**, bôi đen từ cần giấu rồi bấm **Tạo chỗ trống**. Khung bên dưới cho xem trước câu in ra.
- Trong Excel: cột **Loại** chọn Điền từ. Ghi từ trong ngoặc vuông ngay ở câu hỏi, hoặc để dòng chấm rồi ghi các từ ở cột **Đáp án đúng**.
- Có nhiều cách viết đúng thì ghi chung một ngoặc: `[Bêlem / Bethlehem]`.
- Số từ không khớp số chỗ trống thì công cụ báo câu cần sửa. Chỗ trống chưa có đáp án thì chỉ nhắc, vẫn trộn được.
- Câu điền từ in sau trắc nghiệm, trước tự luận. Đáp án nằm ở sheet **Dien tu** của file Excel.

Điện thoại không đọc chữ viết tay, nên câu điền từ chấm bằng mắt. Muốn chấm bằng phiếu tô thì viết thành câu trắc nghiệm: để dòng chấm trong câu và thêm các đáp án A, B, C, D.

### Câu tự luận

```
PHẦN III. TỰ LUẬN
Câu 31 (2 điểm). Em hãy kể tên bảy Bí tích.
Gợi ý: đủ bảy Bí tích
Câu 32. [6 dòng] Dụ ngôn người Samari dạy em điều gì?
```

- Câu không có đáp án A, B, C nằm trong phần có chữ "Tự luận" được hiểu là câu tự luận. Ở phần khác thì ghi `[Tự luận]` sau số câu.
- `[6 dòng]` chừa 6 dòng kẻ dưới câu. Các ghi chú gộp được: `[Tự luận, 6 dòng, cố định]`.
- Dòng `Gợi ý:` hoặc `Đáp án:` là gợi ý chấm, chỉ có trong file Excel đáp án (sheet **Tu luan**), không in ra đề.
- Câu tự luận luôn in cuối đề, đánh số nối tiếp. Rút ngẫu nhiên và cố định được như câu trắc nghiệm.
- Trong Excel: cột **Loại** chọn Tự luận, thêm cột **Gợi ý chấm** và **Số dòng** nếu cần.

Công thức soạn bằng Equation, hộp văn bản và ảnh dạng EMF không đọc được. Công cụ báo rõ câu nào có, để thay bằng ảnh PNG hoặc JPG.

### Câu cần sửa

Câu thiếu đáp án đúng hoặc có dấu hiệu mâu thuẫn được đánh dấu **Cần sửa**. Còn câu cần sửa thì chưa trộn được.

### Đáp án phải giữ chỗ

"Tất cả các ý trên" được giữ ở cuối; câu có "Cả A và B" được giữ nguyên thứ tự. Công cụ tự nhận ra, và có thể đổi ở ô **Khi trộn** của từng câu.

## 2. Chuẩn bị phôi

Phôi là một file Word `.docx` bình thường, trang trí tuỳ ý. Chỗ cần web điền thì ghi tên ô trong hai dấu ngoặc nhọn.

| Ô | Ý nghĩa |
|---|---|
| `{{Câu hỏi}}` | Bắt buộc, đứng một mình một dòng. Phông và cỡ chữ của dòng này áp cho cả đề |
| `{{Mã đề}}` | Nên có, đặt được cả ở đầu trang và chân trang |
| `{{Số câu}}` | Số câu của đề. Tách riêng thì dùng `{{Số câu trắc nghiệm}}`, `{{Số câu điền từ}}` và `{{Số câu tự luận}}` |
| `{{Phiếu tô}}` | Phiếu tô tròn để chấm bằng điện thoại, đứng một mình một dòng, chỗ rộng từ 12 cm. Không có ô này thì phiếu in ở trang riêng cuối đề |
| `{{Phiếu trả lời}}` | Bảng để học viên ghi đáp án trắc nghiệm, đứng một mình một dòng |
| `{{Bảng đáp án}}` | Đáp án đúng, chỉ dùng cho bản của giáo lý viên, đứng một mình một dòng |
| `{{Tên bất kỳ}}` | Ô tự đặt, ví dụ `{{Ngày thi}}`. Web hiện ô để điền |

Cách nhanh nhất: bấm **Tải phôi mẫu về sửa**, sửa trong Word, rồi **Tải phôi của tôi lên**.

## 3. Trộn và tải

1. Chọn số mã đề và mã đầu tiên, hoặc sửa thẳng danh sách mã.
2. Muốn đề ngắn hơn bộ câu hỏi thì giảm số câu của từng phần. Dưới mỗi ô có ghi bao nhiêu câu cố định, bao nhiêu câu rút ngẫu nhiên. Mặc định các mã dùng chung một tập câu để độ khó bằng nhau; bỏ chọn thì mỗi mã rút riêng.
3. Bấm **Trộn đề**, rồi **Tải tất cả (.zip)**.

ZIP gồm mỗi mã một file Word và một file Excel bảng đáp án. Khi tạo ZIP, công cụ đọc lại từng đề và so với bộ câu hỏi; sai lệch thì báo lỗi, không cho tải.

**Lấy PDF:** mở file đề bằng Word, chọn **Lưu thành (Save As)**, chọn **PDF**.

**In lại đề cũ:** vào **Các đợt đã trộn**, bấm **Tải lại**. Đợt cũ giữ nguyên câu hỏi và phôi tại lúc trộn, kể cả khi bộ câu hỏi đã sửa.

## 4. Chấm bằng điện thoại

### Chuẩn bị một lần

Đưa công cụ lên mạng, miễn phí và chỉ vài phút: xem [Đưa công cụ lên mạng](dua_len_mang.md). Điện thoại cần địa chỉ này để mở trang chấm. Chưa có hosting thì vẫn chấm được trên máy tính, xem cuối mục.

### In đề

Ở bước trộn, để dấu ở ô **In kèm phiếu tô để chấm bằng điện thoại**. Phiếu nằm ở trang cuối của từng đề, mã đề đã in sẵn. Phiếu chứa được 100 câu loại bốn đáp án.

Dặn học viên: tô kín ô bằng bút mực hoặc bút chì đậm, tô số thứ tự của mình trong danh sách. Số 7 thì tô 0 và 7.

In đúng khổ giấy, không che bốn góc đen của phiếu.

### Chấm

1. Trên máy tính, ở kết quả trộn, bấm **Chấm bằng điện thoại**. Lần đầu thì ghi địa chỉ của công cụ trên mạng.
2. Dùng ứng dụng Camera của điện thoại quét mã QR. Trang chấm mở ra, đáp án có sẵn. **Mã này chứa đáp án, đừng để học viên quét.**
3. Bấm **Lớp và danh sách tên**, ghi tên lớp và dán danh sách tên. Bỏ qua bước này thì bảng điểm chỉ có số thứ tự.
4. Bấm **Chấm bằng camera**, đưa cả bốn góc đen vào khung hình. Trang tự đọc và hiện điểm. Ghi điểm vào bài, bấm **Lưu, chấm bài tiếp**.

Câu tô không rõ, tô hai ô hoặc gạch chéo thì trang hỏi lại, không tự đoán. Có thể sửa mọi câu ở **Sửa đáp án từng câu**.

Trường hợp khác:

- **Chụp từng phiếu**: dùng khi điện thoại không mở được camera trong trang.
- **Chọn ảnh có sẵn**: chọn một loạt ảnh đã chụp. Bài rõ được lưu luôn, bài còn nghi ngờ thì hỏi từng bài.

### Điểm phần viết và cách tính

Đề có câu điền từ hoặc tự luận thì mặc định trắc nghiệm tối đa 7, phần viết tối đa 3; đổi ở **Cách tính điểm**. Điểm phần viết là một số chung cho điền từ và tự luận, nhập lúc xem bài hoặc nhập thẳng vào bảng kết quả.

### Lưu ảnh bài chấm

Để dấu ở ô **Lưu ảnh bài chấm** thì mỗi bài giữ lại ảnh phiếu. Bấm **Xem** để mở lại, **Tải ảnh** để lấy một ảnh, hoặc **Tải ... ảnh bài chấm** để lấy cả lớp trong một file ZIP. Ảnh tải về có thể kèm vòng đúng, sai và điểm, hoặc là ảnh gốc.

### Lấy kết quả

Bấm **Tải bảng điểm (.xlsx)**. File có ba sheet: bảng điểm theo số thứ tự (em chưa có bài cũng được ghi), bài làm từng câu, và thông tin kỳ thi.

Điểm và ảnh chỉ nằm trên máy đang chấm, không gộp giữa hai điện thoại và không nằm trong file **Sao lưu**. Chấm xong nên tải về ngay: iPhone có thể tự xoá dữ liệu của trang lâu ngày không mở.

### Chấm trên máy tính

Chụp các phiếu bằng điện thoại, chép ảnh sang máy tính. Ở hộp **Chấm bằng điện thoại**, bấm **Mở trang chấm**, rồi **Chọn ảnh có sẵn**.

## 5. Sao lưu

Dữ liệu chỉ nằm trong trình duyệt. Xoá dữ liệu duyệt web hoặc đổi máy là mất, nên bấm **Sao lưu** sau mỗi lần soạn.

Khôi phục không ghi đè dữ liệu đang có. Nội dung khác nhau thì tạo thêm bản có chữ "(khôi phục)".

File sao lưu có cả đáp án, hãy giữ kín.
