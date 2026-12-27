# Triển khai lên máy chủ (VPS Ubuntu + tên miền + HTTPS)

Mô hình: trình duyệt → Nginx (cổng 80/443, HTTPS) → ứng dụng Node.js (PM2, cổng 3000, chỉ nghe 127.0.0.1) → MariaDB.

## Cần chuẩn bị

- Một VPS Ubuntu 22.04 hoặc 24.04, tối thiểu 1 vCPU, 1 GB RAM, có quyền root/sudo.
- Một tên miền. Trong trang quản lý tên miền, tạo bản ghi `A` cho `@` và `www` trỏ về IP của VPS. Chờ vài phút đến vài giờ để có hiệu lực.
- Mã nguồn đã đẩy lên GitHub (file `.env` không được đẩy lên).

## Cách 1: chạy script tự động

```bash
ssh root@IP_VPS
git clone https://github.com/<tai-khoan>/csn-da24tta-duonghuuminh-khaosat-nodejs.git /var/www/khaosat
cd /var/www/khaosat
sudo bash deploy/setup-server.sh tenmien.com email@cua-ban.com
```

Script `deploy/setup-server.sh` làm lần lượt:

1. Đặt múi giờ máy chủ về giờ Việt Nam. Cài MariaDB, Nginx, Certbot, Node.js LTS, PM2, tường lửa UFW.
2. Tạo CSDL từ `db/schema.sql` + `db/seed.sql` (hỏi xác nhận; nếu CSDL đã có thì bỏ qua, không xóa dữ liệu). Tạo tài khoản CSDL riêng `khaosat` chỉ có quyền SELECT/INSERT/UPDATE/DELETE.
3. Sinh mật khẩu CSDL và `SESSION_SECRET` ngẫu nhiên, ghi vào `.env` (quyền 600), kèm `APP_URL=https://tenmien.com` để link trong email trỏ đúng trang.
4. Chạy ứng dụng bằng PM2 dưới tài khoản hệ thống `khaosat` (không chạy bằng root), tự khởi động lại khi máy chủ khởi động lại.
5. Cấu hình Nginx từ `deploy/nginx-khaosat.conf`.
6. Mở tường lửa cho SSH, HTTP, HTTPS.
7. Xin chứng chỉ HTTPS Let's Encrypt, tự chuyển HTTP sang HTTPS.
8. Đặt lịch sao lưu CSDL lúc 2 giờ sáng (`deploy/backup.sh`, giữ 14 ngày).

## Cách 2: làm tay từng bước

Xem nội dung `deploy/setup-server.sh`, mỗi khối lệnh có tiêu đề `== n. ... ==` tương ứng một bước ở trên.

## Sau khi triển khai

1. Mở `https://tenmien.com`, đăng nhập `admin` / `123456`. Script triển khai đã bật cờ buộc đổi mật khẩu nên web sẽ bắt đặt mật khẩu mới ngay.
2. Khóa hoặc xóa các tài khoản mẫu (`gv001`…`gv006`, sinh viên mẫu), hoặc nạp CSDL không có dữ liệu mẫu.
3. Kiểm tra: `sudo -u khaosat HOME=/var/www/khaosat pm2 status`, `pm2 logs khaosat`.

## Bật gửi email (Nodemailer + Gmail)

1. Vào tài khoản Google dùng để gửi thư, bật Xác minh 2 bước.
2. Tạo Mật khẩu ứng dụng (App Password), được chuỗi 16 ký tự.
3. Sửa `/var/www/khaosat/.env`: điền `SMTP_USER=dia-chi@gmail.com`, `SMTP_PASS=chuoi-16-ky-tu`.
4. Khởi động lại: `sudo -u khaosat HOME=/var/www/khaosat pm2 restart khaosat`.
5. Đăng nhập Admin, mở một đợt khảo sát, xem bảng Email trong trang đợt: cột "Lỗi" phải bằng 0.

Gmail cá nhân giới hạn số thư gửi mỗi ngày. Lớp đông thì nên dùng tài khoản email của trường hoặc dịch vụ gửi thư chuyên dụng (chỉ cần đổi `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`).

## Nâng cấp CSDL đang chạy lên Giai đoạn 4

CSDL tạo trước Giai đoạn 4 cần thêm loại thư "báo kết quả". Chạy một lần (không xóa dữ liệu):

```bash
sudo mariadb khaosat_db < /var/www/khaosat/db/nang-cap/gd4-email.sql
```

Trên XAMPP: mở phpMyAdmin, chọn `khaosat_db`, tab SQL, dán nội dung file `db/nang-cap/gd4-email.sql` rồi bấm Thực hiện.

## Vận hành hằng ngày

| Việc | Lệnh |
| --- | --- |
| Cập nhật code mới từ GitHub | `sudo bash /var/www/khaosat/deploy/update.sh` |
| Xem trạng thái / log | `sudo -u khaosat HOME=/var/www/khaosat pm2 status` / `pm2 logs khaosat` |
| Khởi động lại | `sudo -u khaosat HOME=/var/www/khaosat pm2 restart khaosat` |
| Sao lưu ngay | `sudo /var/www/khaosat/deploy/backup.sh` |
| Phục hồi một bản sao lưu | `gunzip -c /var/backups/khaosat/khaosat_db_NGAY.sql.gz \| sudo mariadb khaosat_db` |
| Gia hạn HTTPS | Certbot tự gia hạn. Kiểm tra: `sudo certbot renew --dry-run` |

## Lưu ý bảo mật

- Không bao giờ chạy lại `db/schema.sql` trên máy chủ đang dùng: file này xóa toàn bộ bảng.
- Không bật `general_log` hoặc binlog của MariaDB: chúng ghi lại thứ tự câu lệnh và có thể làm yếu tính ẩn danh của phiếu khảo sát.
- Cookie phiên chỉ gửi qua HTTPS khi `NODE_ENV=production`. Nếu chạy thử bằng HTTP (chưa có chứng chỉ), đặt tạm `COOKIE_SECURE=false` trong `.env`, rồi xóa dòng đó khi đã có HTTPS.
- Không đưa `.env` hay file sao lưu lên GitHub.

## Đã kiểm tra đến đâu

- Cấu hình Nginx đã qua `nginx -t`, chạy thử Nginx chuyển tiếp tới ứng dụng ở chế độ production: trang đăng nhập, file CSS, tiêu đề HSTS, cookie `Secure` và đăng nhập qua HTTPS đều đúng.
- Cú pháp các script `.sh` đã kiểm tra bằng `bash -n`.
- Chưa chạy trọn `setup-server.sh` trên một VPS thật (cần tên miền thật để Certbot cấp chứng chỉ).
