# Hệ thống khảo sát ý kiến sinh viên về chất lượng giảng dạy

Đồ án cơ sở ngành, Dương Hữu Minh, lớp DA24TTA. Công nghệ: Node.js, Express, EJS, MySQL/MariaDB.

Tình trạng: đã xong Giai đoạn 1 (CSDL), Giai đoạn 2 (đăng nhập, phân quyền, quản lý của Admin), Giai đoạn 3 (sinh viên làm phiếu ẩn danh, giảng viên xem lớp và kết quả, thông báo, liên hệ).
Giai đoạn 4 đã có: email Nodemailer (mở đợt, nhắc, quên mật khẩu, báo kết quả), nhắc tự động bằng node-cron, biểu đồ Chart.js ở trang kết quả và trang đợt.

Mã nguồn chia hai phần: `backend/` (Express, xử lý nghiệp vụ, CSDL, email, API JSON) và `frontend/` (giao diện EJS, CSS, JavaScript trình duyệt). Hai phần chạy chung một tiến trình Node.js trên một tên miền.

## 1. Cài đặt trên Windows (XAMPP)

1. Cài Node.js bản LTS từ https://nodejs.org (mở Terminal gõ `node -v` để kiểm tra).
2. Cài XAMPP từ https://www.apachefriends.org. Mở XAMPP Control Panel, bấm Start ở dòng MySQL (bật thêm Apache nếu muốn dùng phpMyAdmin).
3. Vào http://localhost/phpmyadmin, tab Import, lần lượt nạp `db/schema.sql` rồi `db/seed.sql`.
   Chú ý: `schema.sql` xóa và tạo lại toàn bộ bảng, chỉ chạy khi cài mới.
4. Mở Terminal tại thư mục dự án:

```bash
npm install
copy .env.example .env      # macOS/Linux: cp .env.example .env
npm run dev
```

5. Mở trình duyệt: http://localhost:3000

Đã cài bản trước Giai đoạn 4 thì nạp thêm `db/nang-cap/gd4-email.sql` trong phpMyAdmin (tab SQL), không cần chạy lại `schema.sql`.

Email: chưa điền `SMTP_USER`, `SMTP_PASS` trong `.env` thì hệ thống chỉ dựng thư, không gửi đi (vẫn ghi nhật ký). Cách lấy mật khẩu ứng dụng Gmail xem `docs/TRIEN_KHAI.md`, mục "Bật gửi email".

Nếu báo "Không kết nối được MySQL", kiểm tra XAMPP đã bật MySQL chưa và sửa `DB_USER`, `DB_PASSWORD` trong `.env`.

## 2. Tài khoản mẫu

Mọi tài khoản mẫu có mật khẩu `123456` và không bị buộc đổi mật khẩu. Mật khẩu hợp lệ: từ 6 ký tự, tối đa 72 byte. Tài khoản do Admin tạo hoặc đặt lại mật khẩu vẫn phải đổi ở lần đăng nhập đầu.

| Vai trò | Tên đăng nhập |
| --- | --- |
| Quản trị viên | `admin` |
| Giảng viên | `gv001` đến `gv006` |
| Sinh viên | MSSV, ví dụ `110124122` |

Đây là dữ liệu chạy thử. Khi triển khai thật phải đổi mật khẩu admin ngay và xóa các tài khoản mẫu.

## 3. Chức năng đã có

Chung cho mọi vai trò: đăng nhập, đăng xuất, đổi mật khẩu (bắt buộc ở lần đầu), xem và sửa email, số điện thoại.

Quản trị viên:

- Môn học: thêm, sửa, xóa, tìm, lọc.
- Giảng viên, sinh viên: thêm (kèm tài khoản), sửa, khóa/mở khóa, đặt lại mật khẩu, xóa. Sinh viên nhập được hàng loạt từ file CSV.
- Học kỳ, lớp học phần, danh sách sinh viên của từng lớp.
- Đợt khảo sát: tạo (nháp), chọn lớp tham gia, mở, đóng, xem tiến độ nộp theo lớp.
- Xem bộ câu hỏi (24 câu cố định theo phiếu của trường).
- Mở đợt thì mọi sinh viên của các lớp trong đợt nhận thông báo trong hệ thống.
- Liên hệ: xem liên hệ đang chờ, trả lời; người gửi nhận thông báo.
- Xem kết quả từng lớp (nút Kết quả ở trang chi tiết đợt).
- Email (Nodemailer): mở đợt thì mỗi sinh viên nhận 1 thư; nút "Nhắc N sinh viên chưa làm xong" (tối đa 1 lần / 12 giờ); bảng thống kê thư gửi được và thư lỗi, nút gửi lại thư lỗi; nút kiểm tra kết nối email ở bảng điều khiển.
- Nhắc tự động (node-cron): 8 giờ sáng khi còn 3 ngày và 1 ngày tới hạn chót, chỉ gửi người chưa làm xong, không gửi trùng trong ngày. Đóng đợt hoặc qua hạn thì giảng viên lớp đủ 3 phiếu nhận thư báo kết quả.
- Biểu đồ tỉ lệ nộp phiếu theo ngày (Chart.js), có vạch đánh dấu ngày gửi email và đường mục tiêu.

Sinh viên:

- Trang chủ: số môn chưa làm, đã làm, số ngày đến hạn chót.
- Danh sách khảo sát theo 3 tab Chưa làm / Đã làm / Hết hạn, tìm theo môn, giảng viên, mã nhóm, lọc theo học kỳ.
- Làm phiếu 4 phần (A, B: 1–5 sao; C: khối lượng; D: ý kiến mở). Báo câu bắt buộc còn thiếu, gửi 1 lần duy nhất.
- Thông báo, gửi liên hệ và xem phản hồi. Giao diện điện thoại có thanh điều hướng dưới.

Giảng viên:

- Lớp của tôi: các lớp mình dạy, số phiếu đã nộp từng đợt (không thấy ai đã nộp).
- Kết quả lớp: biểu đồ radar theo nhóm tiêu chí, biểu đồ cột chồng phân kỳ cho thang Likert (phần A, B) và khối lượng học tập (phần C), tải biểu đồ thành ảnh PNG; bảng số câu trả lời từng mức, điểm trung bình, ý kiến mở. Chỉ hiện khi đợt đã kết thúc và lớp có từ 3 phiếu.
- Thông báo, gửi liên hệ.

Ẩn danh: bảng `luot_khao_sat` ghi ai đã làm (chỉ ngày), bảng `phieu_tra_loi` ghi câu trả lời với mã ngẫu nhiên, không có mã sinh viên và giờ gửi. Hai bảng không có cột nối với nhau. Khóa chính của `luot_khao_sat` chặn gửi lần 2, kể cả khi bấm gửi nhiều lần cùng lúc.

## 4. Bảo mật

- Mật khẩu băm bằng bcrypt (cost 12). Phiên đăng nhập lưu trong bảng `sessions` của MySQL, cookie HttpOnly, SameSite=Lax, tạo phiên mới sau khi đăng nhập.
- Sai mật khẩu 5 lần liên tiếp thì tài khoản bị khóa 15 phút; mỗi địa chỉ IP bị giới hạn số lần đăng nhập sai.
- Middleware kiểm tra đăng nhập và vai trò ở server cho mọi đường dẫn (`backend/middleware/auth.js`). Tài khoản bị khóa bị đăng xuất ngay.
- Mọi form POST có mã CSRF (`backend/middleware/csrf.js`).
- Mọi câu SQL dùng tham số `?`. CSDL chạy ở chế độ `STRICT_ALL_TABLES`.
- EJS mã hóa dữ liệu khi in ra (`<%= %>`); tiêu đề Content-Security-Policy chỉ cho chạy script của chính trang.
- Trang lỗi không hiện chi tiết kỹ thuật; server không ghi nội dung form vào log.
- Quên mật khẩu: trả lời giống nhau dù tài khoản có hay không; mã đặt lại 32 byte ngẫu nhiên, CSDL chỉ lưu bản băm SHA-256, hết hạn 30 phút, dùng 1 lần, tối đa 3 lần/giờ mỗi tài khoản và giới hạn theo IP. Link trong thư lấy từ `APP_URL`, không theo tiêu đề Host.
- Email: nội dung thư lọc ký tự HTML; nhật ký email không lưu nội dung thư; danh sách nhắc lấy từ `luot_khao_sat`, không đọc phiếu trả lời.
- API biểu đồ (`/api/...`) kiểm tra đăng nhập và quyền giống trang web, chỉ trả số liệu gộp, không trả ý kiến mở.

## 5. Dữ liệu demo để xem biểu đồ

```bash
npm run demo        # hoặc bấm đúp 4-DU-LIEU-DEMO.bat
npm run demo:xoa    # xóa dữ liệu demo
```

Lệnh này tạo một đợt riêng tên "[DEMO] Khảo sát thử – dữ liệu giả lập" (đã đóng, 14 ngày, kết thúc hôm qua) cho 5 lớp mẫu, với 32 phiếu sinh ngẫu nhiên. Phiếu được lưu giống hệt khi sinh viên nộp thật (hai bảng tách rời). Lớp Chuyên đề Linux chỉ có 2 phiếu để thấy quy tắc ẩn danh. Đợt demo có nhật ký email giả lập (mở đợt, 2 lần nhắc) để biểu đồ tiến độ có vạch đánh dấu. Không chạy được khi `NODE_ENV=production`. Chạy lại sẽ xóa đợt demo cũ rồi tạo mới, không đụng vào các đợt khác.

Xem: `admin` → Đợt khảo sát → đợt [DEMO]; `gv001` đến `gv005` → Lớp của tôi → Kết quả.

## 5b. Kiểm thử

```bash
npm test          # 50 ca: đăng nhập, phân quyền, CSRF, SQL Injection, XSS, chức năng Admin, làm phiếu ẩn danh, kết quả, liên hệ, email, quên mật khẩu, nhắc tự động, API biểu đồ
npm run test:db   # 13 ca: ràng buộc CSDL và cơ chế ẩn danh (cần đã nạp schema.sql, seed.sql)
```

`npm test` tự tạo CSDL riêng `khaosat_test`, không đụng vào dữ liệu trong `khaosat_db`, và không gửi email thật (chế độ json).

## 6. Cấu trúc thư mục

```
backend/                     PHẦN BACKEND (Node.js + Express)
  server.js                  Khởi động server
  app.js                     Cấu hình Express, bảo mật, khai báo đường dẫn
  db.js                      Kết nối MySQL
  middleware/                Đăng nhập, phân quyền, CSRF, trang lỗi
  lib/                       Nghiệp vụ dùng chung: kiểm tra dữ liệu, mật khẩu, khảo sát, kết quả
  routes/                    Xử lý từng chức năng
frontend/                    PHẦN FRONTEND (giao diện)
  views/                     Trang EJS (backend ghép dữ liệu vào rồi gửi HTML cho trình duyệt)
  public/                    CSS, JavaScript và thư viện chạy trên trình duyệt
db/schema.sql, seed.sql      Tạo CSDL và dữ liệu mẫu
docs/thiet-ke/               ERD, use case, mô tả CSDL
docs/anh-chup/               Ảnh chụp màn hình khi chạy thử
deploy/                      Cấu hình chạy trên máy chủ thuê (PM2, Nginx, HTTPS)
test/                        Kiểm thử tự động
```

## 7. Điều khiển nhanh

Trên Windows, bấm đúp các file ở thư mục gốc:

- `1-CAI-DAT.bat`: cài thư viện, tạo file `.env` (làm một lần).
- `2-CHAY-WEB.bat`: chạy web và mở http://localhost:3000. Đóng cửa sổ để tắt.
- `3-KIEM-THU.bat`: chạy bộ kiểm thử tự động.

Triển khai lên máy chủ thật (VPS, tên miền, HTTPS): xem [docs/TRIEN_KHAI.md](docs/TRIEN_KHAI.md) và thư mục `deploy/`.
