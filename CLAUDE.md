# Gia phả Đại tộc Nguyễn Văn

Web gia phả của dòng họ, chạy thật ở https://nguyenvandaitoc.com. React 19 + TypeScript + Vite 8 + Tailwind 4;
Supabase (Postgres, Auth, Storage); hàm và lịch chạy trên Vercel (`api/`). Cấu trúc thư mục, tính năng: README.md.
Bảng dữ liệu, phân quyền, kiểm thử: docs/KIEN-TRUC.md.

## Lệnh
- `npm test`: mọi `scripts/test-*.mjs|ts`, Postgres chạy bằng PGlite, không đụng Supabase thật (~2,5 phút).
  Chạy riêng: `node scripts/run-tests.mjs <từ khoá>`.
- `npm run build`: kiểm CSV mẫu + `tsc -b` + `vite build`. CI (`kiem-tra.yml`) chạy cả test lẫn build.
- `npm run dev`: http://localhost:5173 (preview: cấu hình `gia-pha-dev`). Chưa có `.env` thì là bản chạy thử.
- `npm run validate -- <tệp.csv>`: kiểm CSV trước khi nhập.

## Không bao giờ (trừ khi người dùng đồng ý rõ cho đúng lần đó; "làm nốt" không phải đồng ý)
- Triển khai production (`npm run trien-khai`, `vercel deploy`) hoặc bấm chạy SQL trên Supabase thật.
- Đẩy bản không chứa bản đang chạy; SQL mới phải chạy trước code (docs/TRIEN-KHAI.md mục A2, script tự kiểm).
- Chạy app với `.env` trỏ production rồi thao tác: mọi chỉnh sửa là sửa dữ liệu thật.
- Commit hoặc gửi ra ngoài dữ liệu thật trong `data/` (chỉ `data/gia-pha-mau.csv` được vào Git).
- Dán khoá bí mật vào chat, tệp trong repo, ảnh chụp: khoá chỉ nằm ở Vercel, Supabase, GitHub Secrets.

## Tệp lớn: Grep rồi đọc theo đoạn
`src/hooks/useGenealogyStore.ts` (160 KB), `supabase/schema.sql` (120 KB), `supabase/migrations/101_quy_ho.sql`
(90 KB), `src/App.tsx` (87 KB), `src/components/QuyHoModal.tsx` (82 KB), `src/components/OrgChartCanvas.tsx` (74 KB),
`package-lock.json`.

## Khi làm X, đọc Y
- Sửa `schema.sql` / `101_quy_ho.sql`: tăng số phiên bản trong tệp đó và trong `src/schemaVersion.ts`
  (docs/TRIEN-KHAI.md mục A2 bước 3; test kiểm hai nơi khớp).
- Triển khai, sao lưu, email, nhắc giỗ: docs/TRIEN-KHAI.md. Cài Supabase: docs/CAI-DAT-SUPABASE.md.
- Nhập dữ liệu (CSV, phả giấy): README mục "Dữ liệu CSV", docs/HUONG-DAN-TRUONG-CHI.md mục 8.
- Quỹ họ: docs/QUY-HO.md. Tài khoản: docs/CAP-TAI-KHOAN.md, docs/TAI-KHOAN-DUNG-CHUNG.md.
- Giao việc cho subagent: chép các dòng "Không bao giờ" liên quan vào lời giao (subagent không chắc đọc tệp này).

## Trước khi báo xong
1. `npm test` đạt (chạy nền, ~2,5 phút).
2. Có sửa `.ts` / `.tsx` / `.sql` / CSV mẫu → `npm run build` đạt.
3. Có sửa SQL → số phiên bản đã tăng ở cả hai nơi.
4. Đổi cách dùng / cách cài → README hoặc docs/ đã cập nhật.

## Compact Instructions
Khi tóm tắt, giữ: nhánh và PR đang làm, tệp đã sửa, kết quả test / build gần nhất, việc còn dở,
từng lời đồng ý của người dùng (cho việc gì, lần nào). CLAUDE.md tự nạp lại, không cần chép.

## Bảo trì
Cuối mỗi đợt làm việc: cập nhật bộ nhớ dự án (tình trạng production, dữ liệu phả giấy).
Có quy ước mới: đề xuất nó nên nằm ở CLAUDE.md, rule hay skill — không tự thêm vào CLAUDE.md.
