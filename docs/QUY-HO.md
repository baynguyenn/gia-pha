# Quỹ họ: thu đóng góp giỗ họ (giai đoạn 1)

Nút **Quỹ họ** trên thanh đỏ. App chỉ **ghi sổ**: ai phải đóng, ai đã đóng,
ai ghi, lúc nào. App không giữ tiền, không nối ngân hàng.

Trạng thái: code và test xong (17/12/2026), **chưa chạy trên Supabase thật**.

## 1. Cài lên Supabase

SQL Editor, chạy `supabase/migrations/101_quy_ho.sql` **sau** file 100. Chạy
lại nhiều lần vẫn an toàn; chạy lại `schema.sql` hoặc file 100 không mất dữ
liệu quỹ (nhưng phải chạy lại 100 rồi 101 theo thứ tự).

Chưa chạy file 101 thì màn Quỹ họ báo "Máy chủ chưa cài sổ quỹ".

## 2. Cách tính (Admin đặt cho từng đợt)

| Mục | Mặc định | Ghi chú |
|---|---|---|
| Cách tính | Theo suất đinh | Hoặc theo hộ |
| Mức đóng | 200.000 đ | Mỗi suất / mỗi hộ |
| Bắt đầu đóng từ | 18 tuổi | Tuổi = năm lễ − năm sinh |
| Miễn từ | 0 (không miễn) | Ví dụ 80: các cụ từ 80 tuổi được miễn |
| Hạn thu | trống | Chỉ để hiển thị, in, nhắn tin |

- **Theo suất đinh**: mỗi người vai trò "Suất đinh", còn sống, đủ tuổi.
- **Theo hộ**: chỉ chủ hộ, tức suất đinh đủ tuổi **đã có vợ**, hoặc **bố đã
  mất** (hay không có trên cây). Con trai chưa vợ, bố còn sống thì tính vào
  hộ của bố.
- **Năm sinh không rõ** (không có 4 chữ số năm): vẫn đưa vào danh sách, có nhãn
  "Chưa rõ năm sinh" để trưởng chi xem lại, miễn nếu chưa đủ tuổi.
- Con gái, con dâu không tự vào danh sách. Ai muốn đóng thì trưởng chi
  **Thêm người**, hoặc ghi **Công đức**.

Danh sách lập tự động khi tạo đợt. Bấm **Cập nhật theo cây** (Admin) khi cây
đổi: thêm người mới đủ điều kiện; bỏ người không còn đủ điều kiện (đã mất, bị
xóa khỏi cây...) **nếu chưa đóng đồng nào và chưa ai sửa tay**; dòng đã sửa
tay hoặc đã có phiếu giữ nguyên. Đổi mức đóng thì dòng chưa sửa tay tính lại.

## 3. Chi

Mỗi người thuộc **chi gần nhất** trong các gốc chi của trưởng chi đang hoạt
động (chi con nằm trong chi lớn thì tính vào chi con). Người không thuộc chi
nào có trưởng chi nằm ở nhóm "Chưa có trưởng chi" (Admin thu).

Đợt đang mở: chi tính theo trưởng chi hiện tại. **Chốt đợt** thì chi của từng
dòng được đóng băng, đổi trưởng chi về sau không làm lệch báo cáo năm đó.

## 4. Ai làm được gì

| Việc | Admin | Trưởng chi | Thành viên |
|---|---|---|---|
| Tạo, sửa, chốt, mở lại đợt | có | không | không |
| Xóa đợt (chỉ khi chưa có phiếu nào) | có | không | không |
| Xem danh sách, phiếu thu | cả họ | trong chi | nhà mình (mình, bố, chồng, con) |
| Xem tổng cả họ | có | có | có |
| Xem tổng theo chi | có | chi mình | không |
| Ghi thu, ghi công đức | mọi người | người trong chi | không |
| Miễn, sửa số tiền, thêm / bỏ người | mọi người | trong chi | không |
| Hủy phiếu | mọi phiếu | phiếu mình ghi | không |
| Xem nhật ký đợt | tất cả | việc trong chi | không |

Database kiểm mọi quyền (hàm `quy_*`, không ai đọc / ghi thẳng bảng). Danh
sách **chưa đóng** chỉ Admin và trưởng chi thấy.

## 5. Ghi thu

- **Thu tiền** ở từng dòng: số tiền mặc định là số còn thiếu. Nhận nhiều hơn
  thì phần dư tự thành **công đức** (hai phiếu). Nhận ít hơn thì dòng thành
  "Còn thiếu", thu tiếp lần sau.
- **Ghi công đức**: người trên cây hoặc người ngoài cây (cháu ngoại, thông
  gia, khách); đánh dấu ẩn danh nếu người đó muốn (dùng khi công bố ở giai
  đoạn 2).
- **Phiếu không sửa, không xóa.** Ghi nhầm thì **Hủy** (bắt buộc ghi lý do)
  rồi ghi phiếu mới. Phiếu hủy vẫn còn, gạch ngang, ghi người hủy và lúc hủy.
- Không ghi được: tiền suất cho người được miễn (ghi công đức), tiền suất
  vượt số còn thiếu, ngày thu ở tương lai, đợt đã chốt.

## 6. In và nhắn tin theo chi

Bảng **theo chi** có hai nút:

- **In**: trang A4 (mở tab mới, bấm "In trang này" hoặc lưu PDF) gồm STT,
  họ tên, đời, năm sinh, phải thu, đã đóng, còn thiếu, cột **Ký nhận** để cầm
  đi thu từng nhà, và dòng cộng.
- **Tin nhắn**: soạn sẵn tin gửi nhóm Zalo của chi (mức đóng, hạn, đã thu, còn
  thiếu, người thu). Mặc định **không kèm tên từng người**; đánh dấu "Kèm tên"
  thì thêm danh sách đã đóng / chưa đóng. Sửa được trước khi chép.

## 7. Chưa có ở giai đoạn 1

- Phiếu chi (mua lễ, làm cỗ), báo cáo thu chi công khai, bảng vàng công đức,
  tồn quỹ chuyển năm sau.
- Vai trò thủ quỹ, bàn giao tiền mặt từ trưởng chi lên thủ quỹ.
- Mã QR chuyển khoản (VietQR) có nội dung riêng từng hộ, đối chiếu sao kê.
- Thành viên tự báo "đã chuyển khoản".
- Sổ quỹ không chạy ở chế độ dữ liệu mẫu trên máy (cần Supabase).

## 8. Kỹ thuật

| Phần | File |
|---|---|
| Database | `supabase/migrations/101_quy_ho.sql`: bảng `quy_dot`, `quy_phai_thu`, `quy_phieu_thu`, `quy_nhat_ky`; RPC `quy_ds_dot`, `quy_xem_dot`, `quy_luu_dot`, `quy_lap_danh_sach`, `quy_chot_dot`, `quy_xoa_dot`, `quy_sua_dong`, `quy_them_nguoi`, `quy_bo_dong`, `quy_ghi_thu`, `quy_huy_phieu`, `quy_nhat_ky_dot` |
| Gọi RPC | `src/lib/quyHo.ts` |
| Hàm thuần | `src/utils/quyHo.ts` (trạng thái, tiền, lọc, tin nhắn, trang in) |
| Giao diện | `src/components/QuyHoModal.tsx`, nút trong `src/App.tsx` |
| Test | `scripts/test-quy-ho.mjs` (98 kiểm tra trên PGlite: quyền, cách tính, chốt, chạy lại migration), `scripts/test-quy-ho-client.ts` (39 kiểm tra) |

Tiền lưu số nguyên đồng (`bigint`), tối đa 1 tỷ một phiếu. Phiếu có số thứ
tự `so_phieu` để đọc cho nhau ("phiếu số 12").
