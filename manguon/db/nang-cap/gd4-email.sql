-- Nâng cấp CSDL đang dùng lên Giai đoạn 4 (KHÔNG xóa dữ liệu).
-- Chạy 1 lần trong phpMyAdmin (tab SQL) hoặc: mysql khaosat_db < db/nang-cap/gd4-email.sql
-- Thêm loại thư 'ket_qua' (báo giảng viên khi kết quả lớp đã xem được).
ALTER TABLE nhat_ky_email
  MODIFY loai ENUM('mo_dot','nhac_thu_cong','nhac_tu_dong','xac_nhan','dat_lai_mat_khau','phan_hoi_lien_he','ket_qua') NOT NULL;
