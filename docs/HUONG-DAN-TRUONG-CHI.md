# Hướng dẫn cho trưởng chi

Trưởng chi là người được trưởng họ (Admin) giao quản lý một chi: một người gốc
cùng toàn bộ con cháu, dâu, rể của người đó. Tài liệu này dành cho trưởng chi
và cả Admin để biết trưởng chi làm được gì.

## 1. Trưởng chi làm được gì

| Việc | Trưởng chi | Thành viên | Admin |
|---|---|---|---|
| Xem toàn bộ cây | có | có | có |
| Sửa thẳng thông tin người trong chi | có | không (gửi đề xuất) | mọi người |
| Thêm con, thêm vợ cho người trong chi | có, lưu ngay | gửi đề xuất | có |
| Duyệt đề xuất của con cháu trong chi | có | không | mọi đề xuất |
| Duyệt người xin vào chi mình | có | không | mọi người |
| Khóa tài khoản Thành viên trong chi | có | không | mọi tài khoản |
| Xóa người khỏi cây, tách người khỏi cây | không | không | có |
| Giao vai trò, chọn gốc chi | không | không | có |

Database kiểm mọi quyền này, kể cả khi ai đó tìm cách gửi thẳng lên máy chủ.
Mọi thay đổi đều ghi nhật ký với tên tài khoản thật; Admin xem và hoàn tác
được.

## 2. Đăng nhập lần đầu

1. Mở địa chỉ web gia phả, bấm **Đăng nhập bằng Google** (hoặc nhập email rồi
   gõ mã số trong email).
2. Điền họ tên và "con/cháu của ai", bấm **Gửi lời giới thiệu**.
3. Báo trưởng họ (Admin). Admin duyệt, gắn bạn với tên bạn trên cây, đặt vai
   trò **Trưởng chi** và chọn người gốc chi.
4. Trang tự mở gia phả. Góc phải trên cùng hiện chữ **Trưởng chi**.

## 3. Duyệt người xin vào

Khi con cháu đăng nhập lần đầu, nút **Tài khoản** trên thanh đỏ hiện số người
đang chờ.

1. Bấm **Tài khoản** → thẻ **Chờ duyệt**.
2. Đọc lời giới thiệu. Chưa chắc thì gọi số điện thoại người đó để lại.
3. Ô **Gắn với người trên cây**: gõ tên (không cần dấu), chọn đúng người. Mỗi
   dòng ghi đời và tên bố để phân biệt người trùng tên. Bạn chỉ chọn được
   người trong chi mình.
4. Bấm **Duyệt vào gia phả**. Người đó vào được ngay.

Người chưa có tên trên cây (con mới sinh, dâu mới cưới): thêm người đó vào cây
trước (mục 5), rồi mới duyệt. Người thuộc chi khác: để trưởng chi đó hoặc
Admin duyệt.

Muốn chặn một con cháu trong chi (ví dụ máy bị mất): thẻ **Đang hoạt động** →
**Khóa**. Chỉ Admin mở khóa lại được.

## 4. Duyệt đề xuất

Con cháu sửa thông tin bằng cách gửi đề xuất. Nút **Duyệt** trên thanh đỏ hiện
số đề xuất đang chờ trong chi của bạn.

1. Bấm **Duyệt**. Mỗi đề xuất ghi người gửi, ghi chú nguồn tin, và từng ô
   thay đổi: lúc gửi đang ghi gì → đề xuất đổi thành gì. Đề xuất gửi từ
   **tài khoản dùng chung** thì họ tên do người gửi tự gõ, nên hỏi lại khi
   thông tin quan trọng.
2. Ô có nhãn **Hiện đã khác lúc gửi** nghĩa là hồ sơ đã được sửa sau khi
   người đó gửi đề xuất. Chọn **Giữ như hiện nay** hoặc **Dùng giá trị đề
   xuất** cho từng ô.
3. Bấm **Duyệt** hoặc **Từ chối**. Nhiều đề xuất cho cùng một người thì duyệt
   lần lượt từ cái gửi trước.

## 5. Tự sửa, thêm người trong chi

Bấm vào một người trong chi để mở thẻ chi tiết:

- **Sửa trực tiếp (Trưởng chi)**: sửa mọi ô của hồ sơ. Phải ghi "Người xác
  nhận / nguồn" (ví dụ "phả giấy trang 12", "chú Ba xác nhận qua điện thoại").
- **Thêm con / Thêm vợ / Đề xuất sửa**: mở form như Thành viên, nhưng có thêm
  nút **Lưu ngay**. Bấm **Lưu ngay** để ghi thẳng, hoặc **Gửi vào hàng chờ** nếu
  muốn Admin xem lại.
- Gán con cho đúng mẹ (nhà có nhiều vợ): mở thẻ người mẹ, tích chọn các con
  rồi bấm xác nhận.

Không làm được: xóa người, bỏ trống ô bố để tách người khỏi cây, nối một
người trong chi sang người ngoài chi. Cần những việc đó thì báo Admin.

## 6. In phả đồ của chi

Bấm **In** → mục **Phạm vi in** đã chọn sẵn **Theo chi** với gốc chi của bạn.
Có thể đổi sang **Một đời** hoặc **Cả cây**. Bản in khổ 120×240 cm mang ra
tiệm in khổ lớn.

## 7. Nhập dữ liệu từ phả giấy

Gợi ý chia việc:

1. Admin nhập khung: các đời đầu đến người gốc mỗi chi.
2. Mỗi trưởng chi nhập tiếp chi mình bằng **Thêm con / Thêm vợ → Lưu ngay**,
   ghi nguồn là trang phả giấy.
3. Mời con cháu đăng nhập, tự bổ sung năm sinh, nghề nghiệp, ngày giỗ, ảnh.
   Trưởng chi duyệt.

Chụp ảnh từng trang phả gửi Admin cũng được: người hỗ trợ kỹ thuật có thể chép
ảnh sang tệp CSV để Admin nhập một lần (phả chữ Hán Nôm cần người đọc được đối
chiếu lại).

## 8. Giữ an toàn thông tin

- Số điện thoại, địa chỉ của người còn sống là dữ liệu cá nhân: chỉ ghi khi
  người đó đồng ý. App chỉ cho chính người đó, trưởng chi (người trong chi
  mình) và Admin xem; Thành viên khác không thấy, kể cả khi tìm kiếm.
- Không duyệt người mình không nhận ra; gọi điện hỏi lại trước.
- Đổi máy, mất điện thoại: báo Admin khóa tài khoản cũ.
