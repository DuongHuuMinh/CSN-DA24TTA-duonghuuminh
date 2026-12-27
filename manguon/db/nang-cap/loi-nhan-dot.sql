-- Nâng cấp CSDL đang dùng (KHÔNG xóa dữ liệu), 27/12/2026.
-- Chạy 1 lần trong phpMyAdmin (chọn khaosat_db, tab SQL) hoặc: mysql khaosat_db < db/nang-cap/loi-nhan-dot.sql
-- Thêm lời nhắn của Admin cho từng đợt khảo sát (hiện ở đầu phiếu và trong thư mở đợt).
ALTER TABLE dot_khao_sat ADD COLUMN loi_nhan VARCHAR(500) NULL AFTER ten;
