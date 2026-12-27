-- =====================================================================
-- DỮ LIỆU MẪU để chạy thử. Chạy SAU db/schema.sql.
-- Mọi tài khoản mẫu có mật khẩu: 123456 (đổi ngày 15/12/2026 để chạy thử cho nhanh)
-- và KHÔNG bị buộc đổi mật khẩu khi đăng nhập. Tài khoản do Admin tạo
-- hoặc được Admin đặt lại mật khẩu vẫn bị buộc đổi ở lần đăng nhập đầu.
-- KHÔNG dùng các tài khoản này khi triển khai thật.
-- Email mẫu dùng tên miền example.com (tên miền dành riêng cho ví dụ,
-- thư gửi tới sẽ không đến ai).
-- Không có phiếu trả lời mẫu: kết quả thống kê chỉ có khi sinh viên
-- thật sự nộp phiếu qua hệ thống.
-- =====================================================================
SET NAMES utf8mb4;
USE khaosat_db;

INSERT INTO tai_khoan (id, ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email, so_dien_thoai, phai_doi_mat_khau) VALUES
 (1,'admin','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','admin','Quản trị viên','admin@example.com',NULL,0),
 (2,'gv001','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','giang_vien','Trần Minh Hiếu','gv001@example.com','0901000001',0),
 (3,'gv002','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','giang_vien','Nguyễn Bá Nhiệm','gv002@example.com','0901000002',0),
 (4,'gv003','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','giang_vien','Phạm Minh Đương','gv003@example.com','0901000003',0),
 (5,'gv004','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','giang_vien','Nguyễn Trần Diễm Hạnh','gv004@example.com','0901000004',0),
 (6,'gv005','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','giang_vien','Nguyễn Hoàng Duy Thiện','gv005@example.com','0901000005',0),
 (7,'gv006','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','giang_vien','Huỳnh Văn Thanh','gv006@example.com','0901000006',0),
 (8,'110124122','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Dương Hữu Minh','sv110124122@example.com',NULL,0),
 (9,'110124101','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Nguyễn Văn An','sv110124101@example.com',NULL,0),
 (10,'110124102','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Trần Thị Bình','sv110124102@example.com',NULL,0),
 (11,'110124103','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Lê Hoàng Cường','sv110124103@example.com',NULL,0),
 (12,'110124104','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Phạm Ngọc Diệp','sv110124104@example.com',NULL,0),
 (13,'110124105','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Võ Minh Đức','sv110124105@example.com',NULL,0),
 (14,'110124106','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Huỳnh Thị Giang','sv110124106@example.com',NULL,0),
 (15,'110124107','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Đặng Quốc Huy','sv110124107@example.com',NULL,0),
 (16,'110124108','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Bùi Thanh Lan','sv110124108@example.com',NULL,0),
 (17,'110124109','$2b$12$xyjMlUsPwbRY5D/1DvWhIeEK67HZRdz2oHqVLarqIPKMOsivUFmAq','sinh_vien','Ngô Gia Phúc','sv110124109@example.com',NULL,0);

INSERT INTO giang_vien (id, ma_gv, hoc_vi, tai_khoan_id) VALUES
 (1,'GV001','ThS.',2),(2,'GV002','ThS.',3),(3,'GV003','ThS.',4),
 (4,'GV004','ThS.',5),(5,'GV005','ThS.',6),(6,'GV006','ThS.',7);

INSERT INTO sinh_vien (id, mssv, lop_sinh_hoat, tai_khoan_id) VALUES
 (1,'110124122','DA24TTA',8),(2,'110124101','DA24TTA',9),(3,'110124102','DA24TTA',10),
 (4,'110124103','DA24TTA',11),(5,'110124104','DA24TTA',12),(6,'110124105','DA24TTA',13),
 (7,'110124106','DA24TTA',14),(8,'110124107','DA24TTA',15),(9,'110124108','DA24TTA',16),
 (10,'110124109','DA24TTA',17);

INSERT INTO mon_hoc (id, ma_mon, ten_mon, so_tin_chi, loai_mon, mo_ta) VALUES
 (1,'TKPT01','Thống kê và phân tích dữ liệu',3,'Cơ sở ngành','Thống kê mô tả, kiểm định, trực quan hóa dữ liệu.'),
 (2,'DTDM01','Điện toán đám mây',3,'Chuyên ngành','Các mô hình IaaS, PaaS, SaaS và triển khai ứng dụng.'),
 (3,'PTTK01','Phân tích thiết kế hệ thống thông tin',3,'Cơ sở ngành',NULL),
 (4,'LINUX01','Chuyên đề Linux',2,'Chuyên ngành',NULL),
 (5,'TRIET01','Triết học Mác - Lênin',3,'Đại cương',NULL),
 (6,'KNM01','Kỹ năng làm việc nhóm',2,'Kỹ năng mềm',NULL),
 (7,'WIN01','Lập trình ứng dụng trên Windows',3,'Chuyên ngành',NULL),
 (8,'HDH01','Hệ điều hành',3,'Cơ sở ngành',NULL);

INSERT INTO hoc_ky (id, ky, nam_bat_dau) VALUES (1,2,2025),(2,1,2026);

INSERT INTO lop_hoc_phan (id, ma_lop_hp, mon_hoc_id, giang_vien_id, hoc_ky_id) VALUES
 (1,'2526-4359',8,6,1),
 (2,'2627-773',1,1,2),(3,'2627-772',2,2,2),(4,'2627-771',3,3,2),
 (5,'2627-770',7,4,2),(6,'2627-769',4,5,2);

-- 10 sinh viên mẫu học cả 6 lớp học phần
INSERT INTO dang_ky_hoc_phan (sinh_vien_id, lop_hoc_phan_id)
SELECT sv.id, l.id FROM sinh_vien sv CROSS JOIN lop_hoc_phan l;

-- Đợt HK2 2025–2026 đã đóng; đợt HK1 2026–2027 đang mở, hạn chót tính theo
-- thời điểm nạp dữ liệu để luôn chạy thử được.
INSERT INTO dot_khao_sat (id, ten, hoc_ky_id, ngay_bat_dau, han_chot, trang_thai, nguoi_tao_id) VALUES
 (1,'Khảo sát HK2 2025–2026',1,'2026-05-04 00:00:00','2026-05-24 23:59:59','da_dong',1),
 (2,'Khảo sát HK1 2026–2027',2,DATE_SUB(DATE(NOW()), INTERVAL 2 DAY),
    TIMESTAMP(DATE_ADD(DATE(NOW()), INTERVAL 5 DAY),'23:59:59'),'dang_mo',1);

INSERT INTO dot_lop (dot_khao_sat_id, lop_hoc_phan_id) VALUES
 (1,1),(2,2),(2,3),(2,4),(2,5),(2,6);

-- Thông báo mở đợt HK1 2026–2027 cho sinh viên của các lớp trong đợt
-- (giống thông báo hệ thống tự tạo khi Admin bấm "Mở đợt")
INSERT INTO thong_bao (tai_khoan_id, tieu_de, noi_dung)
SELECT DISTINCT sv.tai_khoan_id, 'Đã mở đợt Khảo sát HK1 2026–2027',
       CONCAT('Hạn chót ', DATE_FORMAT(d.han_chot, '%d/%m/%Y %H:%i'), '. Vào Danh sách khảo sát để đánh giá các môn của bạn.')
  FROM dot_khao_sat d JOIN dot_lop dl ON dl.dot_khao_sat_id = d.id
  JOIN dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = dl.lop_hoc_phan_id
  JOIN sinh_vien sv ON sv.id = dk.sinh_vien_id
 WHERE d.id = 2;
