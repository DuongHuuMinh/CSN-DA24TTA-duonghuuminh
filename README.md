# Hệ thống khảo sát ý kiến sinh viên về chất lượng giảng dạy

**Đồ án cơ sở ngành:** Tìm hiểu thư viện Chart.js và Nodemailer, xây dựng Hệ thống khảo sát ý kiến sinh viên về chất lượng giảng dạy.

| | |
| --- | --- |
| Sinh viên thực hiện | Dương Hữu Minh, MSSV 110124122, lớp DA24TTA |
| Giảng viên hướng dẫn | ThS. Nguyễn Khắc Quốc |
| Đơn vị | Khoa Công nghệ Thông tin, Trường Kỹ thuật và Công nghệ, Đại học Trà Vinh |
| Năm | 2026 |

## Giới thiệu

Website giúp nhà trường tổ chức các đợt khảo sát ý kiến sinh viên về giảng dạy. Sinh viên làm phiếu ẩn danh (24 câu theo phiếu của trường), giảng viên xem kết quả lớp mình bằng biểu đồ và xuất PDF, quản trị viên quản lý môn học, giảng viên, sinh viên, lớp học phần và đợt khảo sát.

- **Chart.js**: biểu đồ radar theo nhóm tiêu chí, cột chồng phân kỳ cho thang Likert, biểu đồ khối lượng học tập, biểu đồ tiến độ nộp phiếu theo ngày.
- **Nodemailer**: email mở đợt, nhắc sinh viên chưa làm (thủ công và tự động bằng node-cron), quên mật khẩu, báo kết quả cho giảng viên.

Công nghệ: Node.js, Express, EJS, MySQL/MariaDB, Chart.js 4, Nodemailer, node-cron, bcrypt.

## Cấu trúc thư mục

```
csn-da24tta-duonghuuminh-khaosat/
├── README.md          Giới thiệu (file này)
├── baocao/            Báo cáo đồ án
│   ├── word/          Báo cáo Word (.docx)
│   ├── pdf/           Báo cáo PDF
│   ├── hinh/          Hình sơ đồ dùng trong báo cáo
│   ├── slide/         Slide thuyết trình, poster
│   └── thamkhao/      Danh mục tài liệu tham khảo
├── manguon/           Mã nguồn website
│   ├── backend/       Express: routes, middleware, lib (email, lịch chạy, kết quả)
│   ├── frontend/      Giao diện: views (EJS), css, js (biểu đồ Chart.js)
│   ├── db/            schema.sql, seed.sql, dữ liệu demo, file nâng cấp CSDL
│   ├── test/          Kiểm thử tự động
│   ├── deploy/        Cấu hình chạy trên máy chủ (PM2, Nginx, HTTPS)
│   ├── docs/          Thiết kế, ảnh chụp màn hình, hướng dẫn triển khai
│   └── *.bat          Cài đặt, chạy web, kiểm thử, tạo dữ liệu demo trên Windows
├── tiendo/            Đề cương chi tiết và báo cáo tiến độ
└── phanmem/           Phần mềm cần cài để chạy đồ án
```

## Cài đặt và chạy nhanh (Windows)

1. Cài Node.js bản LTS và XAMPP (xem [phanmem/](phanmem/README.md)). Mở XAMPP, bấm Start ở dòng MySQL.
2. Vào thư mục `manguon/`, bấm đúp `1-CAI-DAT.bat` (cài thư viện, tạo CSDL, tạo file `.env`).
3. Bấm đúp `2-CHAY-WEB.bat`, mở http://localhost:3000.
4. Dữ liệu để trình bày (dữ liệu giả lập, tên đợt có chữ [DEMO-LỚN]): bấm đúp `5-DU-LIEU-DEMO-LON.bat`.

Dùng dòng lệnh:

```bash
cd manguon
npm install
copy .env.example .env      # macOS/Linux: cp .env.example .env
npm run dev                 # chạy web
npm test                    # kiểm thử tự động
npm run demo:lon            # tạo dữ liệu trình bày
```

Muốn gửi email thật, điền `SMTP_USER`, `SMTP_PASS` (mật khẩu ứng dụng Gmail) trong `manguon/.env`.

## Tài khoản dùng thử

Mật khẩu mọi tài khoản mẫu: `123456`.

| Vai trò | Tên đăng nhập |
| --- | --- |
| Quản trị viên | `admin` |
| Giảng viên | `gv001` đến `gv006` |
| Sinh viên | `110124122` (dữ liệu mẫu), `110124201` (dữ liệu trình bày) |

## Tài liệu

- Báo cáo: [Word](baocao/word/Bao_cao_do_an_Duong_Huu_Minh.docx), [PDF](baocao/pdf/Bao_cao_do_an_Duong_Huu_Minh.pdf)
- Slide, poster: [baocao/slide/](baocao/slide/)
- Tài liệu tham khảo: [baocao/thamkhao/](baocao/thamkhao/README.md)
- Đề cương, báo cáo tiến độ: [tiendo/](tiendo/)
