#!/usr/bin/env bash
# Cập nhật mã nguồn mới từ GitHub lên máy chủ. Chạy: sudo bash deploy/update.sh
# Không chạy lại schema.sql (sẽ xóa dữ liệu).
set -euo pipefail
cd /var/www/khaosat
sudo -u khaosat git pull --ff-only
sudo -u khaosat npm ci --omit=dev
sudo -u khaosat HOME=/var/www/khaosat pm2 reload khaosat
echo "Đã cập nhật và khởi động lại ứng dụng."
