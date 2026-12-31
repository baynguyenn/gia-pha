# Gia phả Đại tộc Nguyễn Văn

Ứng dụng web lưu giữ và tra cứu gia phả của Đại tộc Nguyễn Văn, chạy tại
**https://nguyenvandaitoc.com**.

Con cháu đăng nhập để xem cây gia phả, tìm người, tra cách xưng hô, xem lịch
giỗ và gửi đề xuất bổ sung thông tin. Trưởng chi và Admin duyệt đề xuất, sửa
dữ liệu và quản lý tài khoản. Mọi thay đổi đều được ghi lại và khôi phục được.

## Tính năng

**Xem và tra cứu**

- Cây gia phả theo đời. Mặc định hiện đủ mọi đời; có nút Mở hết, Thu gọn, thu
  từng nhánh, xem riêng một nhánh, phóng to, thu nhỏ, về Cụ Tổ. Nút **Chữ to**
  cho người lớn tuổi.
- **Trang đầu** cho các cụ: chữ to, ô to, ít nút. Có ngày âm dương hôm nay,
  ô tìm người, ba giỗ sắp tới và sáu ô việc hay dùng (Xem cây, Lịch giỗ, Tin
  họ, Văn khấn, Mộ phần, Xưng hô); việc khác ở nút "Thêm công cụ". Thành viên
  và tài khoản dùng chung vào là thấy trang này; Admin, trưởng chi vào thẳng
  cây. Ai cũng bật, tắt được cho máy mình, và bấm nút **Trang đầu** trên thanh
  đầu để mở lại.
- Nút **Tùy chọn** cạnh "Mở hết / Thu gọn": tự chọn hiện từ đời nào đến đời nào
  (ẩn các đời phía trên, mỗi nhóm có nhãn "Con của …"), chọn nhánh nào mở nhánh
  nào thu. Cách mở/thu cây được nhớ trên máy, lần sau mở lại vẫn giữ nguyên.
- Tìm người không cần gõ dấu, tìm được cả theo tên khác (tên húy, tên tự, tên
  thường gọi). Bộ **Lọc** theo đời, còn sống hay đã mất, học vị, danh hiệu và
  "cần kiểm tra lại".
- Bảng chi tiết từng người: thông tin, gia đình (kể cả nhiều vợ, con theo
  mẹ), ảnh đại diện, kho ảnh tư liệu, bài kể có ghi âm.
- **Ông nhiều vợ**: các bà đánh số ①②③ theo thứ tự vợ, thẻ người con ghi
  "① con bà cả", "② con bà hai"… (trên cây, bảng chi tiết, bản in poster
  120×240 cm; Sách gia phả ghi "và bà … (bà hai)"). **Con trưởng** (★) là con trai lớn nhất của vợ cả; vợ cả
  không có con trai thì đến con bà hai. Con chưa ghi mẹ thì xét cùng con vợ
  cả theo thứ tự con, và có dấu ⚠ nhắc ghi mẹ.
- **Con nuôi, con thừa tự, con riêng của vợ**: ghi ở ô "Quan hệ với bố mẹ ghi
  trên cây" (form thêm con, đề xuất sửa, sửa trực tiếp, bảng sửa nhiều người).
  Người con vẫn nằm dưới bố nuôi (bố nhận thừa tự, cha dượng); thẻ có nhãn
  viền đứt "Thừa tự", "Con nuôi", "Con riêng". Con nuôi, thừa tự ghi thêm bố
  đẻ nếu có trên cây: bảng chi tiết có dòng "Bố đẻ", thẻ của bố đẻ liệt kê con
  đã làm con nhà khác, Sách gia phả ghi "Con thừa tự của ông X… Con đẻ của ông
  Z". Con trưởng: con đẻ trước, rồi con thừa tự, rồi con nuôi; con riêng của
  vợ không tính. Trước khi cưới tính máu mủ theo bố mẹ đẻ, cấm thêm cha mẹ
  nuôi với con nuôi.
- **Vợ kế, vợ lẽ**: ở ô "Vợ cả, vợ kế hay vợ lẽ" của bà vợ (form sửa, đề
  xuất, bảng sửa nhiều người). Vợ kế là vợ cưới sau khi bà trước mất hoặc đã
  thôi, vẫn là vợ chính; vợ lẽ (vợ thứ) lấy khi bà cả còn. Số ①②③ vẫn theo
  thứ tự cưới; con trưởng xét con trai các bà vợ chính trước, con trai bà vợ
  lẽ sau. Cây, bảng chi tiết có nhãn viền đứt "Vợ kế", "Vợ lẽ"; Sách gia phả
  ghi "(vợ lẽ)". Hai bản in poster 120×240 cm ghi nhãn nhỏ "thừa tự", "con
  nuôi", "con riêng", "vợ kế", "vợ lẽ" cạnh tên khi ô đủ chỗ (không đổi bố
  cục; ô quá hẹp thì bỏ nhãn).
- **Xưng hô**: tra cách gọi giữa hai người trong họ. **Thống kê** theo đời và
  **Bảng vàng khuyến học** (học hàm, học vị, giải thưởng; chép danh sách để
  đọc ở buổi họp họ).
- **Trước khi cưới**: kiểm tra hai người có họ gần không, để con cháu khỏi lấy
  nhầm người trong họ. Hai người cùng có trên cây: tìm tổ chung gần nhất, đếm
  đời hai bên như Luật Hôn nhân và gia đình 2014 (cấm trực hệ, cấm trong ba
  đời, cấm cha chồng với con dâu, mẹ vợ với con rể, mẹ kế, cha dượng với con
  riêng), và theo **lệ họ** N đời do Admin đặt. Người kia không có trên cây:
  gõ tên bố mẹ, ông bà của người ấy (không cần dấu), app dò trong gia phả kể
  cả tên khác và thông tin chồng của con gái trong họ; thông tin người ấy
  không lưu, không gửi đi. Thẻ **Ghi bên ngoại** nhắc ghi con của con gái
  trong họ (hai đời). Kết quả chỉ tính theo gia phả đã ghi.

**Ngày giỗ và lễ**

- **Lịch giỗ** âm lịch và các ngày cúng trong năm (Rằm, mùng Một, Tết, Thanh
  minh, Vu Lan, giỗ Tổ họ…). Trang chính có thẻ đếm lùi các ngày giỗ sắp tới.
- **Văn khấn** mẫu tự điền ngày âm lịch và tên người được cúng; sửa chữ được
  trước khi đọc, chép hoặc in. Đây là bài mẫu, nên nhờ trưởng họ xem lại theo
  lệ của họ.
- Nhắc giỗ cho riêng mình: mỗi người chọn các cụ muốn nhắc, thêm vào Google
  Calendar hoặc tải tệp lịch `.ics`.
- Nhắc giỗ qua email (tùy chọn): mỗi sáng máy chủ gửi thư tới một địa chỉ do
  Admin đặt, ở các mốc 7, 3, 1 ngày trước và sáng ngày giỗ. Trưởng chi tự bật
  trong mục Tài khoản để nhận thư riêng chỉ gồm các ngày giỗ trong chi mình.
- **Thắp hương tưởng niệm**: trong bảng chi tiết người đã khuất, con cháu bấm
  **Thắp một nén hương**, kèm vài lời tưởng nhớ nếu muốn (tối đa 200 chữ).
  Mỗi người một nén cho mỗi cụ mỗi ngày; thắp lại trong ngày thì sửa lời. Ai
  cũng thấy số nén hương và lời của con cháu. Người viết, Admin, trưởng chi
  (người trong chi mình) xóa được lời không phù hợp; nén hương vẫn tính. Tài
  khoản dùng chung chỉ xem. Bản chạy thử lưu trên máy.
- **Mộ phần**: nơi an táng, vị trí trên bản đồ (bấm **Lấy vị trí của tôi**
  khi đứng ở mộ), ghi chú đường đi, tối đa 6 ảnh bia và cảnh quanh mộ. Danh
  sách cả họ gom theo nghĩa trang để đi tảo mộ, có nút mở Google Maps và chép
  gửi Zalo. Admin và trưởng chi (trong chi mình) ghi; mọi người đã duyệt xem
  được.
- **Lịch sử dòng họ** (nút **Lịch sử, tộc ước**): bài viết về nguồn gốc, quê
  gốc, nhà thờ họ, các chi. Admin viết bằng chữ thường (dòng `#` là tiêu đề,
  dòng `-` là gạch đầu dòng), có sẵn dàn ý gợi ý; mỗi lần lưu giữ lại một bản,
  lấy lại được 30 bản gần nhất. Mọi người đã duyệt đọc được.
- **Tộc ước** (cùng nút, thẻ thứ hai): lệ họ viết thành từng điều ("Điều 1.",
  "Điều 2."… tự in đậm), kèm dòng "Thông qua tại buổi họp họ…". Có bản mẫu 10
  điều (giỗ Tổ, quỹ họ, khuyến học, hiếu hỷ, hôn nhân trong họ…) để sửa theo
  lệ họ mình. Admin viết, giữ 30 bản cũ; mọi người đọc.

- **Sổ thắp hương** (nhóm "Dòng họ"): danh sách thắp hương, mừng, công đức
  từng dịp (khánh thành nhà thờ họ…), chép theo thứ tự sổ giấy: họ tên, địa
  chỉ, số tiền, hiện vật, ghi chú. Mọi người đã duyệt (kể cả tài khoản dùng
  chung) xem, tìm, in A4, chép gửi Zalo. Admin nhập từng dòng, dán bảng từ
  Excel hoặc chọn tệp CSV. Chỉ để lưu niệm, không cộng vào Quỹ họ. Tệp có tên
  người thật nên để trong `data/`, không đưa vào Git.

**Phiếu soát** (nút **Phiếu soát** trong nhóm "Dòng họ", dải mời ở Trang đầu)

- Danh sách câu hỏi về chỗ phả ghi mâu thuẫn hoặc còn thiếu. Mọi người đã
  duyệt, kể cả tài khoản dùng chung (phải ghi họ tên), chọn câu trả lời gợi ý
  hoặc viết ý kiến, ghi biết nhờ đâu. Góp ý của ai cả họ cũng đọc được.
- Góp ý không tự sửa cây. Admin đọc, sửa hồ sơ trên cây, rồi **Chốt câu này**
  kèm kết luận. Số đỏ trên nút (chỉ Admin thấy) là góp ý mới từ lần mở trước.
- Admin thêm từng câu hoặc **Nhập từ tệp** JSON; nhập lại tệp thì sửa câu cùng
  mã, giữ góp ý và kết luận. Câu hỏi có tên người thật nên tệp để trong `data/`,
  không đưa vào Git.

**Tin hiếu hỷ** (nút **Tin họ** trong nhóm "Dòng họ")

- Tin buồn, tin cưới, thêm cháu, đỗ đạt, tin khác; gắn với người trên cây.
  Admin và trưởng chi (tin về người trong chi) đăng là hiện ngay; Thành viên
  gửi thì chờ duyệt (**Quản trị → Duyệt tin họ**). Số đỏ trên nút là tin mới
  từ lần mở trước.
- Tin buồn tự tính ngày giỗ âm lịch, lễ 49 ngày, 100 ngày, giỗ đầu, giỗ hết;
  người trên cây vẫn ghi còn sống thì có nút **Ghi đã mất lên cây** mở sẵn form
  sửa với ngày mất, ngày giỗ.
- **Chép tin gửi Zalo**: tin soạn sẵn, có ngày âm lịch.

**Sự kiện và ảnh của họ**

- **Sự kiện & Album** (nhóm "Dòng họ" trên thanh công cụ): mỗi sự kiện (giỗ
  Tổ, họp họ, Tết, khánh thành, tảo mộ, mừng thọ, cưới hỏi…) có ngày (tự hiện
  ngày âm lịch), nơi tổ chức, mô tả và một album ảnh. Danh sách xếp theo năm,
  tìm được theo tên, nơi, năm.
- Tab **Tư liệu dòng họ**: album không gắn ngày cho gia phả gốc, sắc phong,
  văn bia, ảnh cũ nhà thờ họ.
- Mỗi ảnh có chú thích và gắn tên người có trong ảnh. Bảng chi tiết của một
  người có dòng "Có mặt trong N ảnh sự kiện", bấm để xem các ảnh đó.
- Admin và trưởng chi tạo sự kiện, tải ảnh lên là hiện ngay. Thành viên tải
  ảnh vào sự kiện có sẵn; ảnh chờ Admin hoặc trưởng chi duyệt (ở **Quản trị →
  Duyệt ảnh sự kiện**), trong lúc chờ chỉ người gửi thấy. Tài khoản dùng chung
  chỉ xem.
- **Chuẩn bị** (sự kiện có ngày, chưa qua quá 7 ngày): mỗi nhà tự báo số người
  lớn, trẻ em về dự; Admin, trưởng chi ghi hộ nhà không dùng điện thoại. App
  cộng số người, tính số mâm (trẻ em nửa suất, 4 đến 12 người một mâm). Phân
  công việc có sẵn 9 việc mẫu, tích khi xong; chép lời mời và bảng phân công
  gửi Zalo.
- Ảnh được thu nhỏ trước khi tải (cạnh dài 1600 px, kèm ảnh nhỏ 480 px để
  xem nhanh). Admin thấy dung lượng kho ảnh đã dùng trên khoảng 1 GB của gói
  miễn phí Supabase, có cảnh báo khi gần đầy.

**Các cụ cao tuổi** (nút **Mừng thọ** trong nhóm "Dòng họ")

- **Mừng thọ**: danh sách các cụ còn sống đến tuổi mừng thọ trong năm (tuổi
  âm), theo lệ họ mừng từ 60 hoặc 70 tuổi, chỉ các mốc chẵn 5 năm hoặc năm nào
  cũng mừng; từ 100 tuổi năm nào cũng mừng. Chép danh sách gửi Zalo, hoặc bấm
  **Tạo sự kiện Mừng thọ** để có sẵn sự kiện kèm album. Từ tháng 10 app mở sẵn
  năm sau để kịp chuẩn bị cho dịp Tết.
- **Ghi lời các cụ**: danh sách các cụ từ 70 (hoặc 60, 80) tuổi, cụ chưa có bài
  kể, ghi âm nào xếp lên đầu; câu hỏi gợi ý khi ngồi nghe cụ kể, chép gửi Zalo
  cho cháu đi ghi. Admin và trưởng chi (trong chi mình) ghi bài kể, ghi âm ngay
  trong hồ sơ của cụ.
- Báo người quá 110 tuổi mà trên cây vẫn ghi còn sống, và người chưa có năm
  sinh, để bổ sung.

**Đóng góp và duyệt**

- Thành viên gửi **Đề xuất** sửa thông tin, thêm con, thêm vợ. Admin hoặc
  trưởng chi xem ở **Quản trị → Duyệt đề xuất**.
- Admin và trưởng chi (trong chi mình) sửa trực tiếp. Admin có tab **Sửa &
  Nối** để sửa nhiều dòng một lượt, có hoàn tác và **Kiểm tra dữ liệu**
  tự động.
- **Ghi chú cần xem lại** (trong tab Sửa & Nối): app nhắc những người có ghi
  chú chứa chữ "mờ", "chưa chắc" hoặc "kiểm tra". Xem lại xong, bấm **Đã xem
  lại** ở dòng đó (app thêm câu "Đã xem lại" kèm nguồn vào cuối ghi chú) là
  hết nhắc. Cũng hết nhắc khi ghi chú đã có "đã kiểm tra", "đã xác nhận",
  "đã xác minh"…, hoặc khi người đó đã có tích xanh xác nhận.
- **Lịch sử thay đổi** ghi ai sửa, lúc nào, giá trị cũ và mới; Admin khôi phục
  được từng giá trị.
- **Xác nhận thông tin**: mỗi người trên cây có trạng thái đã hay chưa xác
  nhận. Đường dẫn `/xac-nhan/<mã người đứng đầu chi>` mở danh sách riêng của
  một chi để con cháu rà và xác nhận; trang này không hiện số điện thoại và
  địa chỉ.

**In ấn**

- Xuất ảnh PNG khổ 120×240 cm, hai kiểu: **Xuất bản in gia phả** (hàng ngang)
  và **Xuất phả đồ trực quan** (theo cành). In cả cây, theo chi hoặc từ đời nào đến đời nào.
  Cây quá lớn so với khổ giấy thì app báo rõ thay vì in chữ quá nhỏ.
- Bản in có **mã QR** (khoảng 9 cm, góc dưới khung) dẫn tới trang gia phả.
  Mỗi chi có **mã QR xác nhận** riêng (thẻ người gốc chi → **Mã QR của chi
  này**), tải thành ảnh để in dán hoặc gửi Zalo.
- **Sách gia phả khổ A4** (**In ấn → Xem và in sách**): quyển gia phả đọc như
  sách, cho cả họ hoặc một chi: trang bìa có câu đối, mục lục, lịch sử dòng họ,
  tộc ước, phả ký từng đời (mỗi người một mục có số, ghi con thứ mấy của ai, vợ, con,
  mộ), sơ đồ các chi thụt lề, lịch giỗ theo tháng âm, mộ phần, bảng vàng và
  trang ghi chép bổ sung. Bấm **In / Lưu PDF**: in máy in văn phòng hoặc lưu
  PDF gửi con cháu. Sách không có số điện thoại, địa chỉ.
- Lịch sử ấn bản và tra cứu phạm húy khi đặt tên con.
- Nên xuất ảnh khổ lớn trên máy tính; trên điện thoại, iPad ảnh có thể ra
  trắng hoặc thiếu nét (app có cảnh báo).

**Quỹ họ**

- Đợt thu đóng góp theo chi, danh sách phải thu tự sinh từ cây, phiếu thu,
  phiếu chi, báo cáo thu chi, công bố báo cáo.
- Mã QR chuyển khoản (VietQR) riêng từng người, ghi thu hàng loạt từ sao kê,
  thành viên tự báo đã đóng để thủ quỹ hoặc trưởng chi xác nhận.
- App chỉ ghi sổ: không giữ tiền, không tự đọc tài khoản ngân hàng.

**Dữ liệu**

- Admin xuất CSV (mở bằng Excel), sao lưu và khôi phục bằng tệp JSON, nhập
  CSV có màn **So sánh trước khi lưu**.
- Cài ra màn hình chính như một app (PWA).
- Gửi đường dẫn trang qua Zalo, Facebook có ảnh xem trước
  (`public/images/og-image.png`).

**Cho Admin**

- **Quản trị → Tình trạng hệ thống**: một màn xem trang gia phả có khỏe không:
  sao lưu database và ảnh lần gần nhất có được không, họ có mấy Admin, Admin
  nào lâu không vào, kho ảnh sắp đầy chưa, có lỗi mới không. Mục này hiện số
  việc cần lo trên menu Quản trị.
- **In Sổ bàn giao** (trong màn trên): một tờ A4 ghi địa chỉ trang, các tài
  khoản dịch vụ, người giữ quyền Admin và các bước khi Admin không làm tiếp
  được, để cất ở nhà thờ họ. Sổ không có mật khẩu. Chi tiết kỹ thuật ở
  [docs/BAN-GIAO.md](docs/BAN-GIAO.md).
- Dải đỏ báo ngay khi database chưa chạy SQL mới (hoặc quên chạy tiếp
  `101_quy_ho.sql`).
- Lỗi giao diện trên máy người dùng tự ghi về máy chủ (giữ 90 ngày); dải vàng
  báo khi có lỗi mới, bấm **Xem lỗi** để đọc chi tiết.

## Vai trò và quyền

Quyền được kiểm ở database (Row Level Security và hàm Postgres), không chỉ ẩn
nút trên giao diện.

| Vai trò | Được làm |
|---|---|
| Chờ duyệt | Đăng nhập được nhưng chỉ thấy màn chờ duyệt |
| Thành viên | Xem cây, gửi đề xuất, xác nhận thông tin, đổi ảnh đại diện, gửi ảnh sự kiện (chờ duyệt). Chỉ thấy số điện thoại và địa chỉ của chính mình |
| Tài khoản dùng chung | Như Thành viên, nhưng không xác nhận, không tải ảnh, không thấy số điện thoại và địa chỉ của ai. Cả họ chỉ có một |
| Trưởng chi | Trong chi mình: sửa trực tiếp, duyệt đề xuất, duyệt người xin vào (ở mức Thành viên), khóa tài khoản, duyệt ảnh sự kiện do người trong chi gửi; thấy số điện thoại và địa chỉ trong chi. Tạo sự kiện, tải ảnh sự kiện không cần duyệt. Ghi bài kể, ghi âm lời các cụ trong chi. Không xóa người |
| Admin | Toàn quyền: phân vai trò, cấp tài khoản, bật tài khoản dùng chung, xem lịch sử thay đổi, sao lưu, cài đặt nhắc giỗ, cài đặt quỹ |

Thủ quỹ không phải vai trò đăng nhập: Admin chọn người làm thủ quỹ trong
**Quỹ họ → Cài đặt quỹ**. Bảng quyền chi tiết của Quỹ họ ở
[docs/QUY-HO.md](docs/QUY-HO.md).

## Đăng nhập

- **Email**: nhận thư có mã số để đăng nhập. Người mới tự đăng ký sẽ ở trạng
  thái chờ duyệt.
- **Google**: nút chỉ hiện khi project Supabase đã bật Google.
- **Tên đăng nhập + mật khẩu**: tài khoản do Admin cấp sẵn ở **Tài khoản → Cấp
  tài khoản**, không cần email, được duyệt ngay. Xem
  [docs/CAP-TAI-KHOAN.md](docs/CAP-TAI-KHOAN.md).
- **Mật khẩu dùng chung**: Admin bật ở **Tài khoản → Dùng chung**; người có
  mật khẩu chỉ cần gõ mật khẩu là vào xem. App không biết ai đang bấm, nên mọi
  đề xuất từ tài khoản này đều phải qua duyệt. Xem
  [docs/TAI-KHOAN-DUNG-CHUNG.md](docs/TAI-KHOAN-DUNG-CHUNG.md).
- **Admin đăng nhập bằng mật khẩu** (tùy chọn): chỉ hiện khi đặt
  `VITE_ADMIN_EMAIL`.

## Công nghệ

- Giao diện: React 19, TypeScript, Vite 8, Tailwind CSS 4.
- Máy chủ: Supabase (Postgres, Auth, Storage với kho ảnh riêng tư
  `gia-pha-media`); hàm serverless và lịch chạy (Cron) trên Vercel, thư mục
  `api/`.
- Âm lịch tính theo thuật toán của Hồ Ngọc Đức (`src/utils/lunar.ts`).
- Kiểm thử chạy Postgres ngay trong Node bằng PGlite, không cần Supabase thật.

## Cấu trúc thư mục

```
src/
  App.tsx                   Khung trang và thanh công cụ
  components/               Màn hình, hộp thoại (quy/ là Quỹ họ)
  hooks/useGenealogyStore.ts  Trạng thái và các lệnh gọi Supabase
  utils/                    Âm lịch, xưng hô, tìm kiếm, bố cục cây, bản in, CSV…
  siteTitle.ts              Tên gia phả hiện trên giao diện
api/                        Hàm Vercel: keep-alive, remind-gio,
                            shared-account, provision-account
supabase/
  schema.sql                Bảng, hàm, quyền, kho ảnh (chạy lại được)
  migrations/101_quy_ho.sql Quỹ họ (chạy sau schema.sql)
scripts/                    Bài kiểm thử test-*, kiểm tra CSV, bộ chạy test,
                            triển khai (trien-khai.mjs), sao lưu ảnh
data/gia-pha-mau.csv        Dữ liệu giả để chạy thử
docs/                       Hướng dẫn chi tiết
public/                     Ảnh, phông chữ, icon, manifest, service worker
.github/workflows/          Kiểm thử tự động và sao lưu hằng tuần
```

## Chạy trên máy

Cần Node.js 22 (bản CI đang dùng) và một project Supabase.

1. `npm install`
2. Sao chép `.env.example` thành `.env`, điền `VITE_SUPABASE_URL` và
   `VITE_SUPABASE_ANON_KEY`.
3. `npm run dev`, mở http://localhost:5173.

Chưa điền `.env` thì app mở ở **Bản chạy thử**: dữ liệu chỉ lưu trong trình
duyệt, không có Quỹ họ. `npm run dev` chỉ chạy giao diện; các hàm trong
`api/` (tài khoản dùng chung, cấp tài khoản, nhắc giỗ) chỉ chạy trên Vercel.
Nếu `.env` trỏ vào Supabase production thì mọi chỉnh sửa khi chạy thử là sửa
dữ liệu thật.

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy thử ở http://localhost:5173 |
| `npm test` | Chạy mọi `scripts/test-*.mjs` và `scripts/test-*.ts` |
| `node scripts/run-tests.mjs am-lich quy-ho` | Chỉ chạy các test có tên chứa những từ này |
| `npm run build` | Kiểm tra CSV mẫu, kiểm kiểu TypeScript, dựng bản chạy thật vào `dist/` |
| `npm run validate -- <tệp.csv>` | Kiểm tra một tệp CSV trước khi nhập (bỏ trống thì kiểm tệp mẫu) |
| `npm run preview` | Xem bản đã dựng |
| `npm run trien-khai` | Kiểm CI, database rồi đưa `origin/main` lên production |

## Biến môi trường

Biến có tiền tố `VITE_` được đóng gói vào trang web, ai cũng đọc được. Không
bao giờ đặt khóa bí mật với tiền tố `VITE_`.

**Phía trình duyệt** (`.env` trên máy, Environment Variables trên Vercel):

| Biến | Cần | Dùng để |
|---|---|---|
| `VITE_SUPABASE_URL` | Bắt buộc | Địa chỉ project Supabase |
| `VITE_SUPABASE_ANON_KEY` | Bắt buộc | Khóa anon (publishable) của Supabase |
| `VITE_ADMIN_EMAIL` | Tùy chọn | Hiện ô Admin đăng nhập bằng mật khẩu |
| `VITE_MEMBER_EMAIL` | Để trống | Kiểu cũ; email tài khoản dùng chung nay lấy từ database |

**Phía máy chủ** (chỉ đặt trên Vercel, không commit):

| Biến | Cần | Dùng để |
|---|---|---|
| `SUPABASE_URL` | Bắt buộc | Địa chỉ project Supabase cho các hàm `api/` |
| `SUPABASE_SERVICE_ROLE_KEY` | Bắt buộc, **bí mật** | Khóa toàn quyền database: giữ Supabase hoạt động, nhắc giỗ, tài khoản dùng chung, cấp tài khoản |
| `CRON_SECRET` | Nên đặt, **bí mật** | Chặn người lạ gọi lịch chạy. Thiếu biến này thì nhắc giỗ không chạy; keep-alive vẫn chạy nhưng để ngỏ |
| `RESEND_API_KEY` | Tùy chọn, **bí mật** | Gửi email nhắc giỗ qua Resend |
| `REMINDER_FROM_EMAIL` | Tùy chọn | Địa chỉ gửi đã xác thực trên Resend (mặc định `onboarding@resend.dev`) |
| `SITE_URL` | Tùy chọn | Địa chỉ trang, dùng trong thư nhắc giỗ và để suy ra tên miền email kỹ thuật |
| `SHARED_ACCOUNT_EMAIL` | Tùy chọn | Email đăng nhập của tài khoản dùng chung (mặc định `dung-chung@<tên miền trang>`) |
| `LOGIN_NAME_EMAIL_DOMAIN` | Tùy chọn | Tên miền email kỹ thuật của tài khoản tên đăng nhập |

Ngoài Vercel: `SUPABASE_DB_URL` (chuỗi kết nối database) chỉ đặt ở GitHub
Secrets cho việc sao lưu; mật khẩu SMTP gửi thư đăng nhập chỉ dán trong
Supabase. Thêm hoặc đổi biến trên Vercel xong phải triển khai lại mới có hiệu
lực.

## Thiết lập Supabase

Làm khi dựng project mới:

1. Tạo project Supabase, chọn vùng Singapore.
2. **SQL Editor**: chạy toàn bộ `supabase/schema.sql`, sau đó
   `supabase/migrations/101_quy_ho.sql`. Cả hai tệp chạy lại nhiều lần được và
   không xóa dữ liệu. Supabase có thể hỏi "Potential issue detected" vì tệp có
   lệnh xóa rồi tạo lại quy tắc quyền: chọn chạy tiếp.
3. **Authentication**: bật Email và cho phép người mới đăng ký. Mẫu thư có mã
   số, SMTP riêng và đăng nhập Google làm theo
   [docs/CAI-DAT-SUPABASE.md](docs/CAI-DAT-SUPABASE.md).
4. Tạo Admin đầu tiên: người làm Admin đăng nhập app một lần bằng email, rồi
   trong SQL Editor chạy

   ```sql
   select public.bootstrap_admin('email-cua-admin@example.com');
   ```

   Quay lại app, bấm **Kiểm tra lại**.

Mỗi khi bản mới có sửa `schema.sql` hoặc `101_quy_ho.sql`: chạy lại
`schema.sql` rồi đến `101_quy_ho.sql` (đúng thứ tự này) trên Supabase
**trước** khi đưa code lên. Người sửa một trong hai tệp phải tăng số trong hàm
`schema_version()` (hoặc `quy_schema_version()`) và trong
`src/schemaVersion.ts`; test kiểm hai nơi khớp nhau.

## Triển khai

Production chạy trên Vercel, dự án `gia-pha` (scope `baynguyenn`), tên miền
nguyenvandaitoc.com. Dự án Vercel **không nối với GitHub**: đẩy code lên
`main` không tự triển khai. Biến môi trường đã đặt sẵn trên Vercel và bản dựng
chạy trên Vercel.

Cách nên dùng, một lệnh từ thư mục repo:

```powershell
npm run trien-khai
```

Script `scripts/trien-khai.mjs` đưa `origin/main` lên (hoặc nhánh ghi sau
`--`), và dừng nếu: commit chưa đẩy lên GitHub, CI chưa xanh, bản mới không
chứa bản đang chạy, hoặc database chưa chạy SQL mới (so `schema_version()`
với `src/schemaVersion.ts`). Chi tiết ở [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md),
mục A2.

Làm tay thì triển khai từ một worktree sạch, để các tệp ngoài Git (`.env`, dữ
liệu thật trong `data/`…) không bị gửi lên:

```bash
# Chạy từ thư mục repo chính (Git Bash)
git worktree add --detach ../gia-pha-deploy main
cd ../gia-pha-deploy
npx vercel link --yes --project gia-pha --scope baynguyenn
rm -f .env.local && git checkout .gitignore   # vercel link tự tạo/sửa hai tệp này
# Ghi commit đang đưa lên, để lần sau npm run trien-khai biết trang chạy bản nào
printf '{"commit":"%s","ref":"thu-cong","luc":"%s"}\n' "$(git rev-parse HEAD)" "$(date -u +%FT%TZ)" > public/phien-ban.json
npx vercel deploy --prod --scope baynguyenn
cd -
git worktree remove ../gia-pha-deploy
```

Trước khi triển khai, so bản đang chạy với nhánh định đưa lên và chạy SQL mới
(nếu có) trên Supabase trước. Repo nằm trong OneDrive nên lệnh xóa worktree đôi
khi báo `Permission denied`: chờ vài giây rồi chạy lại, sau đó
`git worktree prune`.

Lịch chạy tự động khai báo trong `vercel.json`:

| Đường dẫn | Giờ | Việc |
|---|---|---|
| `/api/keep-alive` | 07:00 giờ Việt Nam | Đọc một dòng để Supabase gói Free không tự tạm dừng sau 7 ngày không có truy cập |
| `/api/remind-gio` | 08:00 giờ Việt Nam | Gửi email nhắc giỗ (cần `RESEND_API_KEY`, `CRON_SECRET` và địa chỉ nhận do Admin đặt trong **Quản trị → Duyệt đề xuất → Cài đặt**) |

`vercel.json` cũng đặt các header bảo mật (Content-Security-Policy…) và chuyển
mọi đường dẫn không thuộc `/api/` về `index.html`.

## Kiểm thử và sao lưu

- `.github/workflows/kiem-tra.yml`: mỗi lần đẩy lên `main` hoặc mở pull
  request, GitHub chạy `npm test` và `npm run build`. Thấy dấu đỏ ở tab
  Actions thì đừng triển khai bản đó.
- `.github/workflows/sao-luu.yml`: 01:00 sáng thứ Hai giờ Việt Nam (chạy tay
  được ở tab Actions), gồm hai việc độc lập:
  - Database: `pg_dump` schema `public` ra hai tệp, bản đầy đủ để khôi phục
    nguyên trạng và bản chỉ dữ liệu (bỏ bảng `accounts`) để nạp vào project
    mới. Giữ 90 ngày ở mục Artifacts.
  - Ảnh và ghi âm: tải toàn bộ kho Storage `gia-pha-media` bằng
    `scripts/sao-luu-kho-anh.mjs`, nén `tar.gz`. Giữ 14 ngày.
  - Mọi tệp được mã hóa (gpg, AES-256, đuôi `.gpg`) trước khi tải lên: mục
    Artifacts của kho mã công khai thì ai có tài khoản GitHub cũng tải được.
    Thiếu mật khẩu mã hóa thì workflow báo đỏ, không tải gì lên.
  - Cần bốn secret: `SUPABASE_DB_URL` (chuỗi Session pooler),
    `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SAO_LUU_MAT_KHAU` (mật khẩu
    mã hóa, từ 20 ký tự; mất là không mở được bản sao lưu). Cách đặt, cách
    giải mã và cách khôi phục ảnh (`--khoi-phuc`) ở
    [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md), mục G.
- Cuối mỗi lần chạy, workflow ghi kết quả (được hay hỏng, dung lượng) vào
  bảng `backup_log` qua hàm `record_backup`; Admin xem ở **Quản trị → Tình
  trạng hệ thống**. Không đặt được secret thì bước này tự bỏ qua.
- Admin nên tải hai bản sao lưu về Drive hoặc OneDrive mỗi tháng, vì GitHub
  tự xóa sau 90 ngày (database) và 14 ngày (ảnh).
- Trong app, Admin vào **Quản trị → Sao lưu và nhập dữ liệu** để xuất JSON
  hoặc CSV bất cứ lúc nào
  (không gồm ảnh).

## Dữ liệu CSV

Tệp CSV có 27 cột:

```
id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, thu_tu, trang_thai,
nam_sinh, ngay_mat, ngay_gio_am, thong_tin_chong, nghe_nghiep, noi_cong_tac,
hoc_vi, hoc_ham, giai_thuong, so_dien_thoai, dia_chi, ghi_chu, chua_xac_minh,
id_me, ten_khac, loai_con, id_bo_de, loai_vo
```

- `ten_khac` ghi tên húy, tên tự, tên thường gọi (ví dụ `húy Tý; tự Bình`), bỏ
  trống được. Tệp 23 cột chưa có cột này vẫn nhập được.
- `loai_con`: để trống là con đẻ; `thua_tu` con thừa tự, `nuoi` con nuôi,
  `rieng` con riêng của vợ (bố trên cây là cha dượng). `id_bo_de`: mã bố (mẹ)
  đẻ của con nuôi, con thừa tự nếu có trên cây. Tệp 23, 24 cột chưa có hai
  cột này vẫn nhập được (giữ loại con đang có).
- `loai_vo` (chỉ cho vợ / con dâu): để trống là vợ cả (hoặc chưa rõ); `ke` vợ
  kế, `le` vợ lẽ (vợ thứ). Tệp 23, 24, 26 cột chưa có cột này vẫn nhập được
  (giữ loại vợ đang có).
- Lưu tệp bằng **CSV UTF-8** (Excel: Lưu thành → CSV UTF-8). App nhận cột phân
  cách bằng dấu phẩy, dấu chấm phẩy hoặc tab; tệp ANSI / Windows-1258 bị từ chối
  vì vỡ dấu. Mở tệp trong Excel bằng **Dữ liệu → Từ văn bản/CSV** để không vỡ dấu.
- App báo rõ dòng nào lệch số cột (thường do dấu phẩy trong ô chưa đặt trong
  ngoặc kép), ngoặc kép không đóng, hoặc giá trị lạ ở `vai_tro`, `gioi_tinh`,
  `trang_thai`, `chua_xac_minh`, `doi` (1–100), `thu_tu` (1–1000). Dòng lỗi
  không được nhập; ở chế độ **thay toàn bộ**, tệp còn dòng lỗi bị từ chối cả
  tệp (nếu không, người ở dòng lỗi sẽ bị tính là xóa).
- Kiểm tra bằng `npm run validate -- <tệp.csv>`, rồi nhập ở **Quản trị → Sao lưu
  và nhập dữ liệu → Nhập từ tệp CSV**; app hiện màn so sánh để chọn từng thay đổi trước khi lưu.
- `data/gia-pha-mau.csv` là họ giả "Mẫu" (44 người, 9 đời) dùng cho kiểm thử
  và chạy thử. Admin nạp được ở **Quản trị → Sao lưu và nhập dữ liệu → Nạp dữ
  liệu mẫu để xem thử**;
  không nạp khi đã có dữ liệu thật.
- Git bỏ qua mọi tệp khác trong `data/`, nên có thể để tệp dữ liệu thật ở đó
  trên máy mà không lo bị commit.

## Đổi tên hoặc hình ảnh

Tên gia phả đặt ở `src/siteTitle.ts`. Tên còn nằm trong ảnh
`public/images/ui-title-banner.png` và `public/images/og-image.png` (chữ vẽ
trong ảnh; ảnh xem trước khi gửi link có cả tên miền), `index.html` (cả các
thẻ `og:`),
`public/manifest.json` và `api/remind-gio.ts`. Đổi ảnh hoặc icon thì tăng
`CACHE_NAME` trong `public/sw.js` để máy đã cài app nhận ảnh mới.

## Tài liệu thêm

| Tệp | Nội dung |
|---|---|
| [docs/CAI-DAT-SUPABASE.md](docs/CAI-DAT-SUPABASE.md) | Cài Supabase, mẫu thư đăng nhập, SMTP, đăng nhập Google |
| [docs/TRIEN-KHAI.md](docs/TRIEN-KHAI.md) | Triển khai lên Vercel, địa chỉ trang, SMTP, nhắc giỗ qua Resend, sao lưu và khôi phục, danh sách kiểm tra |
| [docs/KIEN-TRUC.md](docs/KIEN-TRUC.md) | Kiến trúc, bảng dữ liệu, phân quyền ở database, hàm máy chủ |
| [docs/CAP-TAI-KHOAN.md](docs/CAP-TAI-KHOAN.md) | Admin cấp tài khoản tên đăng nhập hoặc email |
| [docs/TAI-KHOAN-DUNG-CHUNG.md](docs/TAI-KHOAN-DUNG-CHUNG.md) | Tài khoản dùng chung cho con cháu |
| [docs/HUONG-DAN-TRUONG-CHI.md](docs/HUONG-DAN-TRUONG-CHI.md) | Hướng dẫn dành cho trưởng chi |
| [docs/QUY-HO.md](docs/QUY-HO.md) | Quỹ họ: cách dùng, bảng quyền, kỹ thuật |
| [docs/BAN-GIAO.md](docs/BAN-GIAO.md) | Bàn giao: các tài khoản dịch vụ, việc kiểm tra hằng năm, các bước khi Admin không làm tiếp được |

## Giấy phép

Bản quyền © 2026 Đại tộc Nguyễn Văn.

Mã nguồn dùng giấy phép **PolyForm Noncommercial License 1.0.0** (xem
[LICENSE](LICENSE)): chỉ được dùng cho mục đích phi thương mại; không dùng để
kinh doanh, bán lại hay thu phí dịch vụ. Ai nhận bản sao mã nguồn, toàn bộ hay
một phần, cũng phải nhận kèm điều khoản giấy phép và dòng `Required Notice`
trong tệp `LICENSE`.

Phông chữ Barlow trong `public/fonts/` dùng giấy phép SIL Open Font License
(`public/fonts/OFL-Barlow.txt`).
