#!/usr/bin/env bash
# Cài đặt hệ thống khảo sát lên VPS Ubuntu 22.04/24.04 mới.
# Chạy bằng root, trong thư mục mã nguồn đã git clone về /var/www/khaosat:
#   sudo bash deploy/setup-server.sh khaosat.example.com email-cua-ban@example.com
# Script hỏi xác nhận trước khi tạo CSDL. Mật khẩu CSDL và SESSION_SECRET được sinh ngẫu nhiên,
# chỉ ghi vào file .env (quyền 600), không in ra màn hình.
set -euo pipefail

DOMAIN="${1:-}"; EMAIL="${2:-}"
APP_DIR=/var/www/khaosat
if [[ -z "$DOMAIN" || -z "$EMAIL" ]]; then
  echo "Cách dùng: sudo bash deploy/setup-server.sh <ten-mien> <email-nhan-thong-bao-chung-chi>"; exit 1
fi
if [[ $EUID -ne 0 ]]; then echo "Hãy chạy bằng sudo."; exit 1; fi
if [[ "$(pwd)" != "$APP_DIR" ]]; then echo "Hãy clone mã nguồn vào $APP_DIR và chạy script trong thư mục đó."; exit 1; fi

echo "== 1. Cài phần mềm =="
# Giờ Việt Nam: lịch nhắc email (node-cron) và ngày giờ trong CSDL dùng cùng múi giờ
timedatectl set-timezone Asia/Ho_Chi_Minh || true
apt-get update
apt-get install -y mariadb-server nginx certbot python3-certbot-nginx curl ufw
if ! command -v node >/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_lts.x | bash -
  apt-get install -y nodejs
fi
command -v pm2 >/dev/null || npm install -g pm2

echo "== 2. Tạo CSDL =="
if mariadb -e "USE khaosat_db" 2>/dev/null; then
  echo "CSDL khaosat_db đã có, bỏ qua bước tạo (không xóa dữ liệu)."
else
  read -r -p "Tạo CSDL mới và nạp dữ liệu mẫu? [y/N] " ok
  [[ "$ok" == "y" ]] || { echo "Dừng."; exit 1; }
  mariadb < db/schema.sql
  mariadb khaosat_db < db/seed.sql
  # Mật khẩu mẫu 123456 chỉ để chạy thử: trên máy chủ thật buộc mọi tài khoản đổi ở lần đăng nhập đầu
  mariadb khaosat_db -e "UPDATE tai_khoan SET phai_doi_mat_khau = 1"
fi
DB_PW="$(openssl rand -hex 24)"
mariadb -e "CREATE USER IF NOT EXISTS 'khaosat'@'localhost' IDENTIFIED BY '$DB_PW';
            ALTER USER 'khaosat'@'localhost' IDENTIFIED BY '$DB_PW';
            GRANT SELECT, INSERT, UPDATE, DELETE ON khaosat_db.* TO 'khaosat'@'localhost';
            FLUSH PRIVILEGES;"
# Bảo đảm tắt nhật ký truy vấn (giữ tính ẩn danh của phiếu khảo sát)
mariadb -e "SET GLOBAL general_log = 'OFF';"

echo "== 3. Cấu hình ứng dụng =="
umask 077
cat > .env <<ENV
PORT=3000
HOST=127.0.0.1
NODE_ENV=production
TRUST_PROXY=true
DB_HOST=localhost
DB_PORT=3306
DB_USER=khaosat
DB_PASSWORD=$DB_PW
DB_NAME=khaosat_db
SESSION_SECRET=$(openssl rand -hex 32)
LOGIN_RATE_LIMIT=30
APP_URL=https://$DOMAIN
# Email: điền SMTP_USER và SMTP_PASS (mật khẩu ứng dụng Gmail) rồi khởi động lại.
# Chưa điền thì hệ thống chỉ dựng thư, không gửi (chế độ json).
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=
SMTP_PASS=
MAIL_RATE_PER_SEC=2
NHAC_TRUOC_NGAY=3,1
MUC_TIEU_THAM_GIA=70
ENV
umask 022
id -u khaosat >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin khaosat
chown -R khaosat:khaosat "$APP_DIR"
chmod 600 .env
sudo -u khaosat npm ci --omit=dev

echo "== 4. Chạy ứng dụng bằng PM2 (dưới tài khoản khaosat) =="
sudo -u khaosat HOME="$APP_DIR" pm2 start deploy/ecosystem.config.js
sudo -u khaosat HOME="$APP_DIR" pm2 save
pm2 startup systemd -u khaosat --hp "$APP_DIR" | tail -1 | bash || true

echo "== 5. Nginx =="
sed "s/TEN_MIEN/$DOMAIN/g" deploy/nginx-khaosat.conf > /etc/nginx/sites-available/khaosat
ln -sf /etc/nginx/sites-available/khaosat /etc/nginx/sites-enabled/khaosat
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

echo "== 6. Tường lửa =="
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

echo "== 7. HTTPS (Let's Encrypt) =="
certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" -m "$EMAIL" --agree-tos --redirect --non-interactive

echo "== 8. Sao lưu hằng ngày =="
( crontab -l 2>/dev/null | grep -v khaosat/deploy/backup.sh; echo "0 2 * * * $APP_DIR/deploy/backup.sh" ) | crontab -

echo
echo "XONG. Mở https://$DOMAIN, đăng nhập admin / 123456 và đổi mật khẩu NGAY (web sẽ bắt đổi)."
echo "Sau đó khóa hoặc xóa các tài khoản mẫu (gv001..gv006, sinh viên mẫu)."
