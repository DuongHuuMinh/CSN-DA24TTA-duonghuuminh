#!/usr/bin/env bash
# Sao lưu CSDL mỗi ngày, giữ 14 bản gần nhất.
# Cài lịch chạy lúc 2 giờ sáng:  sudo crontab -e  rồi thêm dòng
#   0 2 * * * /var/www/khaosat/deploy/backup.sh
set -euo pipefail
DIR=/var/backups/khaosat
mkdir -p "$DIR"
chmod 700 "$DIR"
FILE="$DIR/khaosat_db_$(date +%F).sql.gz"
# Chạy bằng quyền root của máy chủ (xác thực qua unix_socket, không cần mật khẩu trong file)
mysqldump --single-transaction --routines khaosat_db | gzip > "$FILE"
chmod 600 "$FILE"
find "$DIR" -name 'khaosat_db_*.sql.gz' -mtime +14 -delete
echo "Đã sao lưu: $FILE"
