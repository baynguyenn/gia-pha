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
| Duyệt người xin vào chi mình | có (ở vai trò Thành viên) | không | mọi người, mọi vai trò |
| Khóa tài khoản Thành viên trong chi | có | không | mọi tài khoản |
| Ghi mộ phần (nơi an táng, vị trí bản đồ) | người trong chi | không (xem) | mọi người |
| Tạo sự kiện, tải ảnh sự kiện | có, hiện ngay | tải ảnh vào sự kiện có sẵn, chờ duyệt | có |
| Duyệt ảnh sự kiện | ảnh do người trong chi gửi | không | mọi ảnh |
| Ghi bài kể, ghi âm lời các cụ | người trong chi | không (nghe, đọc) | mọi người |
| Ghi thu tiền giỗ họ (Quỹ họ) | người trong chi | không (xem nhà mình, báo đã đóng) | mọi người |
| Xác nhận thành viên báo đã đóng | người trong chi | không | mọi người |
| Xóa người khỏi cây, tách người khỏi cây | không | không | có |
| Giao vai trò, chọn gốc chi | không | không | có |

Database kiểm mọi quyền này, kể cả khi ai đó tìm cách gửi thẳng lên máy chủ.
Mọi thay đổi đều ghi nhật ký với tên tài khoản thật; Admin xem và hoàn tác
được.

## 2. Đăng nhập lần đầu

Nếu trưởng họ đã **cấp sẵn tài khoản** cho bạn (gửi riêng tên đăng nhập và
mật khẩu, hoặc báo email được cấp): mở trang gia phả, chọn thẻ **Tên đăng
nhập** (hoặc **Email**), đăng nhập là vào thẳng, không phải chờ duyệt. Dùng
tên đăng nhập thì nên đổi mật khẩu ngay: bấm nút **Trưởng chi** ở góc trên
bên phải → **Đổi mật khẩu**. Quên mật khẩu thì báo trưởng họ đặt lại.

Nếu chưa được cấp sẵn:

1. Mở địa chỉ web gia phả, bấm **Đăng nhập bằng Google** (hoặc nhập email rồi
   gõ mã số trong email).
2. Điền họ tên và "con/cháu của ai", bấm **Gửi lời giới thiệu**.
3. Báo trưởng họ (Admin). Admin duyệt, gắn bạn với tên bạn trên cây, đặt vai
   trò **Trưởng chi** và chọn người gốc chi.
4. Trang tự mở gia phả. Góc phải trên cùng hiện chữ **Trưởng chi**.

## 3. Duyệt người xin vào

Khi con cháu đăng nhập lần đầu, nút **Quản trị** trên thanh đỏ hiện số đỏ:
số người đang chờ.

1. Bấm **Quản trị** → **Tài khoản** → thẻ **Chờ duyệt**.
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

Con cháu sửa thông tin bằng cách gửi đề xuất. Nút **Quản trị** trên thanh đỏ
hiện số đỏ khi có đề xuất đang chờ trong chi của bạn.

1. Bấm **Quản trị** → **Duyệt đề xuất**. Mỗi đề xuất ghi người gửi, ghi chú nguồn tin, và từng ô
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

Bấm **In ấn** → mục **Phạm vi in** đã chọn sẵn **Theo chi** với gốc chi của
bạn.
Có thể đổi sang **Một đời** hoặc **Cả cây**. Bản in khổ 120×240 cm mang ra
tiệm in khổ lớn. Ô **In mã QR dẫn tới trang gia phả** (bật sẵn) in một mã QR
khoảng 9 cm ở góc dưới khung: con cháu đứng trước bản in, quét bằng điện
thoại là mở được trang gia phả. Cây quá kín, không còn chỗ trống thì app bỏ mã
QR và báo dưới ô chọn.

**Sách gia phả của chi (khổ A4):** trong hộp **In ấn**, bấm **Xem và in
sách** ở ô vàng trên cùng. Sách mở sẵn chi của bạn (đổi sang **Cả họ** ngay
trên thanh đỏ). Sách có trang bìa, mục lục, lịch sử họ, phả ký từng đời (mỗi
người một mục có số trong ngoặc vuông, gặp số ở đâu thì lật tới mục đó), sơ đồ
chi, lịch giỗ, mộ phần và trang trắng để con cháu ghi chỗ cần sửa. Bỏ tích
phần nào ở **Chọn phần in** thì sách bỏ phần đó. Bấm **In / Lưu PDF**: in máy
in văn phòng (chọn khổ A4) đóng gáy để ở nhà, hoặc chọn **Lưu dưới dạng PDF**
để gửi Zalo cho con cháu ở xa. Sách không có số điện thoại, địa chỉ.

**Mã QR xác nhận của chi:** mở thẻ người gốc chi → **Mã QR của chi này** →
**Tải ảnh mã QR**. In ảnh đó dán ở nhà thờ họ, hoặc gửi vào nhóm Zalo của
chi trước buổi họp họ: con cháu quét là mở đúng danh sách của chi để rà và
bấm xác nhận.

## 6b. Mộ phần

Mở thẻ một người đã mất, kéo xuống mục **Mộ phần** → **Thêm mộ phần**:

- **Nơi an táng**: ví dụ "Nghĩa trang thôn Đông, xã Yên Phú". Ghi cùng một
  cách cho các mộ cùng nghĩa trang để danh sách gom đúng nhóm.
- **Vị trí trên bản đồ**: đang đứng ở mộ thì bấm **Lấy vị trí của tôi**
  (điện thoại hỏi quyền vị trí, chọn Cho phép). Ở nhà thì mở Google Maps, giữ
  ngón tay trên chỗ mộ, chép tọa độ (hoặc đường dẫn **Chia sẻ**) dán vào ô.
  Ô này chỉ nhận tọa độ hoặc đường dẫn Google Maps.
- **Ghi chú**: đường đi, hàng thứ mấy, hướng mộ, đã cải táng hay chưa.

Nút **Mộ phần** trên thanh đỏ mở danh sách cả họ, gom theo nghĩa trang, có
nút **Bản đồ** cho từng mộ và **Chép danh sách** để gửi Zalo trước Thanh minh
hay cuối năm. Thẻ **Chưa có thông tin** liệt kê các cụ chưa ghi mộ để hỏi
thêm. Mọi lần sửa mộ phần đều ghi vào lịch sử thay đổi của người đó.

## 6c. Nhận email nhắc giỗ của chi

Muốn mỗi sáng được nhắc giỗ trong chi mình qua email: bấm nút vai trò (hình chìa khóa) trên thanh đỏ phía trên
để mở **Tài khoản của bạn**, tích ô **Gửi email nhắc giỗ của chi tôi**. App
gửi một thư tới email bạn đăng nhập, chỉ gồm các ngày giỗ trong chi bạn quản
lý, khi còn 7, 3, 1 ngày và sáng ngày giỗ (theo số ngày Admin đặt). Bỏ tích
là tắt. Tài khoản đăng nhập bằng tên không có email nhận thư, ô này bị khóa:
nhờ Admin đổi sang đăng nhập bằng email.

## 6d. Sự kiện & Album

Nút **Sự kiện & Album** (nhóm "Dòng họ" trên thanh đỏ) mở các sự kiện của họ
xếp theo năm:

- **Thêm sự kiện**: chọn loại (giỗ Tổ, họp họ, Tết, khánh thành, tảo mộ,
  mừng thọ, cưới hỏi…), ghi tên, ngày (app tự hiện ngày âm lịch; không nhớ
  ngày thì chỉ ghi năm), nơi tổ chức, mô tả. Sự kiện bạn tạo thì bạn sửa
  được; sự kiện người khác tạo thì nhờ Admin sửa.
- Mở sự kiện, kéo xuống mục **Thêm ảnh vào sự kiện này** → **Chọn ảnh**
  (chọn nhiều ảnh một lượt). Có thể ghi chú thích chung và chọn tên người
  có trong ảnh trước khi chọn ảnh; sửa riêng từng ảnh sau được. Ảnh bạn tải
  hiện ngay cho cả họ.
- Tab **Tư liệu dòng họ**: album cho gia phả gốc, sắc phong, văn bia, ảnh cũ
  nhà thờ họ, không cần ngày.
- **Duyệt ảnh**: con cháu tải ảnh lên thì ảnh chờ duyệt. Ảnh do người trong
  chi bạn gửi hiện ở **Quản trị → Duyệt ảnh sự kiện** (hoặc tab **Chờ duyệt**
  trong Sự kiện & Album). Bấm vào ảnh để xem to, rồi **Duyệt** hoặc **Từ
  chối** (xóa ảnh). Ảnh của người chưa gắn với ai trên cây chỉ Admin duyệt.

Kho ảnh miễn phí của Supabase khoảng 1 GB cho cả họ. Nên chọn ảnh rõ, bỏ ảnh
trùng; app tự thu nhỏ ảnh trước khi tải.

## 6e. Mừng thọ và ghi lời các cụ

Nút **Mừng thọ** (nhóm "Dòng họ" trên thanh đỏ) mở màn **Các cụ cao tuổi**:

- Tab **Mừng thọ**: các cụ còn sống đến tuổi mừng thọ trong năm (tuổi âm:
  năm đó trừ năm sinh, cộng 1). Chọn lệ họ mừng từ 60 hay 70 tuổi, chỉ các mốc
  chẵn (70, 75, 80…) hay năm nào cũng mừng. Từ tháng 10 app mở sẵn năm sau để
  kịp chuẩn bị cho dịp Tết. **Chép danh sách** để gửi Zalo; **Tạo sự kiện
  Mừng thọ** tạo sẵn sự kiện kèm danh sách các cụ để sau buổi lễ tải ảnh vào.
  Cụ chưa có năm sinh trên cây thì không vào danh sách: xem mục "Chưa có năm
  sinh" ở cuối để bổ sung.
- Tab **Ghi lời các cụ**: các cụ từ 70 tuổi (đổi được 60, 80), cụ chưa có bài
  kể, ghi âm nào xếp lên đầu. Bấm **Chỉ chi của tôi** để lọc chi mình. Giao cho
  một cháu về ngồi nghe cụ kể: mở **Câu hỏi gợi ý** → **Chép câu hỏi gửi
  Zalo**. Ghi âm bằng điện thoại, mỗi đoạn vài phút.
- Ghi vào app: bấm tên cụ để mở hồ sơ, kéo xuống mục **Ký ức & lời kể** →
  thêm bài, ghi âm trực tiếp hoặc tải tệp ghi âm từ điện thoại lên. Bạn ghi
  được cho người trong chi mình; người chi khác thì nhờ trưởng chi đó hoặc
  Admin.

## 7. Thu tiền giỗ họ (Quỹ họ)

Admin mở đợt thu (ví dụ "Giỗ tổ 2027", 300.000 đ mỗi suất đinh), app tự lập
danh sách người phải đóng. Bạn bấm **Quỹ họ** trên thanh đỏ:

1. Bảng **theo chi** cho biết chi bạn đã đủ bao nhiêu suất, thu được bao
   nhiêu, còn thiếu bao nhiêu.
2. **In**: danh sách A4 có cột ký nhận, cầm đi thu từng nhà.
3. **Tin nhắn**: tin soạn sẵn để dán vào nhóm Zalo của chi. Mặc định không
   kèm tên từng người; chỉ đánh dấu "Kèm tên" khi cả chi đồng ý.
4. Ai đóng thì bấm **Thu tiền** ở dòng người đó, chọn tiền mặt hay chuyển
   khoản. Đóng dư thì phần dư tự ghi là công đức. Người ngoài cây (cháu ngoại,
   thông gia) cúng tiền: **Ghi công đức**.
5. Cụ già, người khó khăn: bấm nút bút chì ở dòng đó → **Miễn**, ghi lý do.
   Thiếu ai thì **Thêm người**.
6. Ghi nhầm: tab **Phiếu thu** → **Hủy** (ghi lý do) rồi ghi lại. Phiếu không
   sửa, không xóa được; Admin thấy hết trong **Nhật ký**.
7. **Chuyển khoản**: khi quỹ có tài khoản ngân hàng, mỗi người có mã chuyển
   khoản riêng (ví dụ `GH27 0042`, in ở cột "Mã CK" và trong tin nhắn khi
   kèm tên). Nút QR nhỏ ở dòng chưa đóng mở mã QR đã điền sẵn số tiền và nội
   dung, chụp lại gửi cho người đóng. Tiền chuyển khoản do thủ quỹ đối chiếu
   sao kê và ghi sổ, bạn không cần ghi lại.
8. **Báo đóng**: con cháu tự bấm "Báo đã đóng" trên app. Tab **Báo đóng** hiện
   các lần báo của người trong chi: thấy tiền thật thì **Ghi phiếu**; đã ghi
   rồi (tay hoặc từ sao kê) thì **Đã có phiếu** để không ghi trùng; không thấy
   tiền thì **Không xác nhận** và ghi lý do.
9. Tab **Chi tiêu** và **Báo cáo**: xem họ đã chi gì, tồn quỹ bao nhiêu, bảng
   vàng công đức. Phiếu chi do Admin hoặc thủ quỹ ghi.

App chỉ ghi sổ, không giữ tiền. Tiền mặt bạn nộp cho thủ quỹ (hoặc người giữ
quỹ của họ) như trước nay. Quy tắc đầy đủ: [QUY-HO.md](QUY-HO.md).

## 8. Nhập dữ liệu từ phả giấy

Gợi ý chia việc:

1. Admin nhập khung: các đời đầu đến người gốc mỗi chi.
2. Mỗi trưởng chi nhập tiếp chi mình bằng **Thêm con / Thêm vợ → Lưu ngay**,
   ghi nguồn là trang phả giấy.
3. Mời con cháu đăng nhập, tự bổ sung năm sinh, nghề nghiệp, ngày giỗ, ảnh.
   Trưởng chi duyệt.

Chụp ảnh từng trang phả gửi Admin cũng được: người hỗ trợ kỹ thuật có thể chép
ảnh sang tệp CSV để Admin nhập một lần (phả chữ Hán Nôm cần người đọc được đối
chiếu lại).

## 9. Giữ an toàn thông tin

- Số điện thoại, địa chỉ của người còn sống là dữ liệu cá nhân: chỉ ghi khi
  người đó đồng ý. App chỉ cho chính người đó, trưởng chi (người trong chi
  mình) và Admin xem; Thành viên khác không thấy, kể cả khi tìm kiếm.
- Không duyệt người mình không nhận ra; gọi điện hỏi lại trước.
- Đổi máy, mất điện thoại: báo Admin khóa tài khoản cũ.
