# Quỹ họ: thu đóng góp giỗ họ, chi tiêu, báo cáo

Nút **Quỹ họ** trên thanh đỏ. App chỉ **ghi sổ**: ai phải đóng, ai đã đóng,
chi vào việc gì, ai ghi, lúc nào. App không giữ tiền, không tự đọc tài khoản
ngân hàng (thủ quỹ dán sao kê vào để đối chiếu).

| Phần | Nội dung |
|---|---|
| Thu | Đợt thu, danh sách phải thu tự sinh từ cây, trưởng chi ghi thu, in và nhắn tin theo chi |
| Chi và báo cáo | Phiếu chi, tồn quỹ chuyển đợt sau, báo cáo thu chi, bảng vàng công đức, công bố, thủ quỹ |
| Chuyển khoản | Tài khoản nhận tiền, mã QR chuyển khoản (VietQR) có mã riêng từng người, ghi hàng loạt từ sao kê |
| Tự báo đã đóng | Thành viên báo "đã chuyển / đã đưa tiền", trưởng chi hoặc thủ quỹ xác nhận |

## 1. Cài lên Supabase

SQL Editor, chạy `supabase/migrations/101_quy_ho.sql` **sau**
`supabase/schema.sql`. Chạy lại nhiều lần vẫn an toàn; chạy lại `schema.sql`
không mất dữ liệu quỹ (nhưng phải chạy lại 101 sau nó).

Khi tệp 101 có bản mới, chạy lại là đủ: tệp tự thêm bảng, cột mới và điền
các giá trị còn thiếu cho đợt cũ; số liệu cũ giữ nguyên.

Chưa chạy file 101 thì màn Quỹ họ báo "Máy chủ chưa cài sổ quỹ".

Sau khi cài, Admin vào **Cài đặt quỹ** đặt tài khoản nhận tiền, số dư đầu và
chọn thủ quỹ (mục 9).

## 2. Cách tính (Admin đặt cho từng đợt)

| Mục | Mặc định | Ghi chú |
|---|---|---|
| Cách tính | Theo suất đinh | Hoặc theo hộ |
| Mức đóng | 200.000 đ | Mỗi suất / mỗi hộ |
| Bắt đầu đóng từ | 18 tuổi | Tuổi = năm lễ − năm sinh |
| Miễn từ | 0 (không miễn) | Ví dụ 80: các cụ từ 80 tuổi được miễn |
| Hạn thu | trống | Chỉ để hiển thị, in, nhắn tin |
| Mã chuyển khoản | GH + 2 số cuối năm | Ví dụ GH27; trùng năm thì GH27B, GH27C… Admin đổi được (2–8 chữ cái / số, không dấu) |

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

**Hạ mức đóng hoặc đặt tuổi miễn sau khi đã thu** (Quỹ họ 20270102): người đã
đóng tiền mà theo mức mới sẽ thành miễn, hoặc phải thu ít hơn số đã đóng, thì
dòng của người đó được **giữ nguyên** (vẫn số phải thu cũ). App báo có bao
nhiêu người như vậy và nhật ký đợt ghi lại. Muốn đổi cho họ thì hủy phiếu thu
hoặc sửa tay từng dòng. Số "còn thiếu" ở mọi nơi (màn hình, tin Zalo, trang
in, database) là tổng phần thiếu của từng người: người đóng dư không bù cho
người chưa đóng.

Mỗi người trong đợt có **số thứ tự 4 chữ số** (cấp khi vào danh sách, không
đổi). Nội dung chuyển khoản của người đó là `mã đợt + số`, ví dụ `GH27 0042`.

## 3. Chi

Mỗi người thuộc **chi gần nhất** trong các gốc chi của trưởng chi đang hoạt
động (chi con nằm trong chi lớn thì tính vào chi con). Người không thuộc chi
nào có trưởng chi nằm ở nhóm "Chưa có trưởng chi" (Admin, thủ quỹ thu).

Đợt đang mở: chi tính theo trưởng chi hiện tại. **Chốt đợt** thì chi của từng
dòng được đóng băng, đổi trưởng chi về sau không làm lệch báo cáo năm đó.

## 4. Ai làm được gì

**Thủ quỹ** là tài khoản bất kỳ (thường là thành viên) được Admin chọn trong
Cài đặt quỹ. Thủ quỹ làm việc quỹ cho cả họ như Admin nhưng không quản lý đợt
thu và không công bố báo cáo.

**Tài khoản dùng chung** (một mật khẩu cho nhiều con cháu) không gắn người
nào trên cây: chỉ xem tổng cả họ và báo cáo đã công bố, không có "nhà mình",
không báo đóng được, và không bao giờ làm thủ quỹ.

| Việc | Admin | Thủ quỹ | Trưởng chi | Thành viên |
|---|---|---|---|---|
| Tạo, sửa, chốt, mở lại đợt | có | không | không | không |
| Xóa đợt (chỉ khi chưa có phiếu thu, phiếu chi nào) | có | không | không | không |
| Cài đặt quỹ, chọn thủ quỹ | có | không | không | không |
| Xem danh sách, phiếu thu | cả họ | cả họ | trong chi | nhà mình (mình, bố, chồng, con) |
| Xem tổng cả họ | có | có | có | có |
| Xem tổng theo chi | có | có | chi mình | không |
| Ghi thu, ghi công đức | mọi người | mọi người | người trong chi | không |
| Miễn, sửa số tiền, thêm / bỏ người | mọi người | mọi người | trong chi | không |
| Hủy phiếu thu | mọi phiếu | mọi phiếu | phiếu mình ghi | không |
| Ghi từ sao kê ngân hàng | có | có | không | không |
| Ghi, hủy phiếu chi | có | có | không (chỉ xem) | không |
| Xem báo cáo thu chi, bảng vàng | có | có | có | khi Admin đã công bố |
| Công bố / thôi công bố báo cáo | có | không | không | không |
| Báo "đã đóng" cho người trong nhà | không cần (ghi thu thẳng) | không cần | không cần | có |
| Xác nhận lần báo | mọi người | mọi người | người trong chi | không |
| Xem nhật ký đợt | tất cả | tất cả | việc trong chi | không |

Database kiểm mọi quyền (hàm `quy_*`, không ai đọc / ghi thẳng bảng). Danh
sách **chưa đóng** chỉ Admin, thủ quỹ và trưởng chi thấy.

## 5. Ghi thu

- **Thu tiền** ở từng dòng: số tiền mặc định là số còn thiếu. Nhận nhiều hơn
  thì phần dư tự thành **công đức** (hai phiếu). Nhận ít hơn thì dòng thành
  "Còn thiếu", thu tiếp lần sau.
- **Ghi công đức**: người trên cây hoặc người ngoài cây (cháu ngoại, thông
  gia, khách); đánh dấu **ẩn danh** nếu người đó muốn: bảng vàng in là
  "Người hảo tâm", chỉ Admin và thủ quỹ thấy tên thật. Trong danh sách phiếu
  và nhật ký đợt, trưởng chi khác cũng chỉ thấy "Người hảo tâm" (không mã
  người, không ghi chú, công đức ẩn danh không cộng vào dòng của người đó);
  người ghi phiếu và nhà người đó vẫn thấy phiếu của mình.
- **Phiếu không sửa, không xóa.** Ghi nhầm thì **Hủy** (bắt buộc ghi lý do)
  rồi ghi phiếu mới. Phiếu hủy vẫn còn, gạch ngang, ghi người hủy và lúc hủy.
- Không ghi được: tiền suất cho người được miễn (ghi công đức), tiền suất
  vượt số còn thiếu, ngày thu ở tương lai, đợt đã chốt.

## 6. In và nhắn tin theo chi

Bảng **theo chi** có hai nút:

- **In**: trang A4 (mở tab mới, bấm "In trang này" hoặc lưu PDF) gồm STT,
  họ tên, **mã chuyển khoản** từng người, đời, năm sinh, phải thu, đã đóng,
  còn thiếu, cột **Ký nhận** để cầm đi thu từng nhà, dòng cộng, và tài khoản
  nhận tiền của quỹ (nếu đã đặt).
- **Tin nhắn**: soạn sẵn tin gửi nhóm Zalo của chi (mức đóng, hạn, đã thu, còn
  thiếu, người thu, tài khoản quỹ, cách ghi nội dung chuyển khoản). Mặc định
  **không kèm tên từng người**; đánh dấu "Kèm tên" thì thêm danh sách đã đóng
  / chưa đóng, người chưa đóng kèm mã chuyển khoản (`ND: GH27 0042`). Sửa được
  trước khi chép.

## 7. Chuyển khoản bằng mã QR

Khi quỹ đã có tài khoản nhận tiền:

- **Thành viên** thấy nút **Chuyển khoản** ở từng người trong nhà còn thiếu
  tiền: mã QR (chuẩn VietQR, app ngân hàng nào cũng quét được) đã điền sẵn
  ngân hàng, số tài khoản, số tiền còn thiếu và nội dung `GH27 0042`. Có nút
  chép số tài khoản, số tiền, nội dung cho người không quét được.
- **Trưởng chi, thủ quỹ, Admin** có nút QR nhỏ ở từng dòng chưa đóng đủ, để
  gửi cho người đóng.
- Người chuyển giữ nguyên nội dung thì lúc đối chiếu sao kê app tự nhận ra
  người đó.

## 8. Ghi từ sao kê ngân hàng

Tab **Sao kê** (Admin, thủ quỹ; đợt đang mở):

1. Mở sao kê tài khoản quỹ (internet banking hoặc file Excel), chép các dòng
   **tiền vào**, dán vào ô. Dán cả bảng có cột số dư cũng được: app lấy số
   tiền đầu tiên trong dòng, dòng có nhiều số thì cho chọn lại.
2. Bấm **Đọc sao kê**. App đọc ngày, số tiền, tìm mã `GH27 0042` trong nội
   dung (không phân biệt hoa thường, chấp nhận `GH27-0042`, `GH270042`) để
   ghép người, tự tách tiền suất / công đức theo số còn thiếu.
3. Kiểm tra từng dòng: dòng không có mã thì tìm người bằng tay; sửa ngày, số
   tiền, cách tách nếu cần. Dòng nghi đã ghi tay (cùng người, cùng số tiền,
   chuyển khoản) không được chọn sẵn.
4. Bấm **Ghi N dòng đã chọn**. Mỗi dòng thành phiếu thu chuyển khoản, ghi chú
   "Sao kê: …", có nhãn **Từ sao kê**. Dòng lỗi (vượt số phải thu, người được
   miễn…) báo riêng, không làm hỏng dòng khác.

**Dán lại cùng sao kê không ghi trùng**: mỗi dòng có khóa (ngày + số tiền +
nội dung); dòng đã ghi hiện "Đã ghi rồi". Hủy phiếu đó thì dòng ghi lại được.

Người ngoài cây chuyển công đức (không có mã): ghi tay bằng **Ghi công đức**.

## 9. Cài đặt quỹ (Admin)

- **Tài khoản nhận tiền**: ngân hàng, số tài khoản, chủ tài khoản. Có mã QR
  thử: quét bằng app ngân hàng để chắc tên chủ tài khoản đúng trước khi gửi
  cho cả họ. Ai đã được duyệt cũng xem được tài khoản này.
- **Số dư đầu**: tiền quỹ đang có trước đợt thu đầu tiên ghi trên app (ví dụ
  chuyển từ sổ giấy), có thể âm nếu quỹ đang nợ.
- **Thủ quỹ**: bật / tắt cho từng tài khoản đang hoạt động. Có thể có nhiều
  thủ quỹ. Khóa tài khoản thì người đó mất quyền thủ quỹ theo.

## 10. Chi tiêu, tồn quỹ, báo cáo

- Tab **Chi tiêu**: Admin, thủ quỹ ghi **phiếu chi** (hạng mục: lễ vật, cỗ,
  thuê rạp loa xe, tu bổ, hiếu hỷ, khuyến học, khác; nội dung, số tiền, tiền
  mặt / chuyển khoản, ngày, người nhận). Như phiếu thu: không sửa, không
  xóa, ghi nhầm thì hủy có lý do. Trưởng chi xem được.
- **Tồn quỹ**: tồn đầu đợt = số dư đầu + (thu − chi) của mọi đợt trước (xếp
  theo năm rồi ngày tạo). Tồn cuối = tồn đầu + thu − chi. Năm sau mở đợt mới
  là tồn tự chuyển sang.
- **Chốt đợt đóng băng tồn đầu** (Quỹ họ 20270102): lúc chốt, tồn đầu của đợt
  được lưu lại (`quy_dot.ton_dau_chot`, nhật ký chốt ghi số này). Sau đó có ai
  ghi thêm phiếu vào một đợt trước còn mở, hay Admin sửa số dư đầu, thì báo
  cáo đã chốt **không đổi số**; tab Báo cáo, trang in và tin nhắn hiện thêm
  một dòng ghi chú nêu số tính theo sổ hiện tại và phần chênh. Muốn báo cáo
  lấy số mới thì Admin mở lại đợt rồi chốt lại. Nên chốt các đợt theo thứ tự
  thời gian để tồn cuối đợt trước khớp tồn đầu đợt sau. Đợt đã chốt từ bản cũ
  được điền số đang hiện khi chạy tệp `101_quy_ho.sql` mới.
- Tab **Báo cáo**: tồn đầu, thu (tiền suất, công đức, số người công đức; tiền
  mặt / chuyển khoản), chi theo hạng mục, tồn cuối, tiền suất theo từng chi,
  các khoản chi, **bảng vàng công đức** (gộp theo người, cao xuống thấp; mỗi
  lần ẩn danh là một dòng "Người hảo tâm"). Nút:
  - **In báo cáo**: trang A4 có chỗ ký thủ quỹ.
  - **In bảng vàng**: trang A4 để dán ở nhà thờ họ.
  - **Tin nhắn Zalo**: báo cáo ngắn, kèm bảng vàng hoặc không.
- **Công bố** (Admin): thành viên chỉ thấy báo cáo và bảng vàng của đợt sau
  khi Admin bấm **Công bố cho cả họ**; thôi công bố được, kể cả khi đợt đã
  chốt. Công bố không lộ danh sách ai chưa đóng: thành viên chỉ thấy số tổng
  theo chi.

## 11. Thành viên tự báo đã đóng

- Thành viên bấm **Báo đã đóng** ở người trong nhà (mình, bố, chồng, con): số
  tiền (mặc định số còn thiếu), chuyển khoản / tiền mặt, ngày, ghi chú. Lần
  báo **chưa phải phiếu thu**, chưa tính là đã đóng. Đang chờ thì rút lại
  được. Mỗi tài khoản có tối đa 10 lần báo đang chờ trong một đợt.
- Tab **Báo đóng** (trưởng chi trong chi, thủ quỹ, Admin) có 3 cách xử lý:
  - **Ghi phiếu**: thấy tiền thật thì ghi phiếu thu (tách tiền suất / công đức
    sửa được), hình thức theo lần báo, ghi chú "Tự báo: …".
  - **Đã có phiếu**: khoản này đã ghi rồi (ghi tay hoặc từ sao kê) thì gắn
    lần báo với phiếu đó, không ghi trùng.
  - **Không xác nhận**: không thấy tiền; bắt buộc ghi lý do, thành viên thấy
    lý do.
- Hủy hết các phiếu của một lần báo đã xác nhận thì lần báo quay về "Chờ xác
  nhận".

## 12. Chưa có

- Bàn giao tiền mặt từ trưởng chi lên thủ quỹ (sổ tiền mặt riêng từng người).
- Tự đọc giao dịch từ ngân hàng (cần dịch vụ trả phí hoặc webhook ngân hàng);
  hiện thủ quỹ dán sao kê.
- Nhắc đóng tự động (Zalo / email); hiện chép tin nhắn gửi tay.
- Sổ quỹ không có trong Bản chạy thử trên máy (cần Supabase).

## 13. Kỹ thuật

| Phần | File |
|---|---|
| Database | `supabase/migrations/101_quy_ho.sql`: bảng `quy_dot`, `quy_phai_thu`, `quy_phieu_thu`, `quy_phieu_chi`, `quy_bao_dong`, `quy_cai_dat` (một dòng), `quy_thu_quy`, `quy_nhat_ky` |
| RPC đợt, thu | `quy_ds_dot`, `quy_xem_dot`, `quy_luu_dot`, `quy_lap_danh_sach`, `quy_chot_dot`, `quy_xoa_dot`, `quy_sua_dong`, `quy_them_nguoi`, `quy_bo_dong`, `quy_ghi_thu`, `quy_huy_phieu`, `quy_nhat_ky_dot` |
| RPC chi, cài đặt, sao kê, báo đóng | `quy_ghi_chi`, `quy_huy_chi`, `quy_cong_bo`, `quy_lay_cai_dat`, `quy_luu_cai_dat`, `quy_ds_tai_khoan`, `quy_dat_thu_quy`, `quy_ghi_sao_ke`, `quy_bao_dong`, `quy_rut_bao`, `quy_xu_ly_bao` |
| Gọi RPC | `src/lib/quyHo.ts` |
| Hàm thuần | `src/utils/quyHo.ts` (trạng thái, tiền, lọc, tin nhắn, trang in, báo cáo, bảng vàng), `src/utils/vietQr.ts` (chuỗi VietQR, danh sách ngân hàng, đọc mã từ nội dung), `src/utils/qrSvg.ts` (vẽ QR thành SVG), `src/utils/saoKe.ts` (đọc, ghép sao kê) |
| Giao diện | `src/components/QuyHoModal.tsx` (màn chính, nút trong `src/App.tsx`), `src/components/quy/` (`ChiTieuTab`, `BaoCaoTab`, `CaiDatQuy`, `QrChuyenKhoan`, `BaoDongPanel`, `ChoXacNhanTab`, `SaoKeTab`, `ui`) |
| Thư viện thêm | `qrcode-generator` (MIT, không phụ thuộc gói khác) để vẽ mã QR |
| Test | `scripts/test-quy-ra-soat-2026-12.mjs` (giữ nguyên dòng đã đóng khi hạ mức, đóng băng tồn đầu), `scripts/test-quy-ho.mjs` (trên PGlite: quyền, cách tính, chốt, thủ quỹ, phiếu chi, tồn quỹ, công bố, bảng vàng, sao kê, báo đóng, chạy lại tệp 101), `scripts/test-quy-ho-client.ts`, `scripts/test-vietqr-saoke.ts` |

Tiền lưu số nguyên đồng (`bigint`), tối đa 1 tỷ một phiếu. Phiếu thu, phiếu
chi có số thứ tự riêng (`so_phieu`) để đọc cho nhau ("phiếu số 12").
