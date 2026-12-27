-- =====================================================================
-- CƠ SỞ DỮ LIỆU: khaosat_db
-- Hệ thống khảo sát ý kiến sinh viên về chất lượng giảng dạy
--
-- Chạy được trên MySQL 8.0.16+ và MariaDB 10.4+ (XAMPP dùng MariaDB).
-- CẢNH BÁO: file này XÓA và TẠO LẠI toàn bộ bảng. Chỉ chạy khi cài mới.
-- Sau file này chạy tiếp db/seed.sql để có dữ liệu mẫu.
--
-- NGUYÊN TẮC ẨN DANH (quan trọng nhất):
--   * luot_khao_sat  = AI đã làm phiếu (có sinh_vien_id), KHÔNG có nội dung.
--   * phieu_tra_loi  = ĐÃ TRẢ LỜI GÌ, KHÔNG có sinh_vien_id, KHÔNG có giờ gửi,
--                      khóa chính là UUID ngẫu nhiên (v4) do ứng dụng sinh ra.
--   Hai bảng không có cột nào nối với nhau, kể cả gián tiếp qua thời gian
--   hay số thứ tự, nên không thể truy ngược phiếu về sinh viên.
--   KHÔNG dùng hàm UUID() của MySQL cho phieu_tra_loi.id vì UUID() là
--   phiên bản 1, có chứa thời điểm tạo.
-- =====================================================================
SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS khaosat_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE khaosat_db;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS sessions, dat_lai_mat_khau, nhat_ky_email, lien_he, thong_bao,
  chi_tiet_tra_loi, phieu_tra_loi, luot_khao_sat, cau_hoi, phan_cau_hoi,
  dot_lop, dot_khao_sat, dang_ky_hoc_phan, lop_hoc_phan, hoc_ky,
  sinh_vien, giang_vien, mon_hoc, tai_khoan;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- 1. TÀI KHOẢN: dùng chung cho Admin, Giảng viên, Sinh viên
-- ---------------------------------------------------------------------
CREATE TABLE tai_khoan (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  ten_dang_nhap      VARCHAR(50)  NOT NULL,
  mat_khau_hash      CHAR(60)     NOT NULL,                 -- bcrypt, không bao giờ lưu mật khẩu gốc
  vai_tro            ENUM('admin','giang_vien','sinh_vien') NOT NULL,
  ho_ten             VARCHAR(100) NOT NULL,
  email              VARCHAR(150) NOT NULL,
  so_dien_thoai      VARCHAR(15)  NULL,                     -- chuỗi để giữ số 0 đầu
  trang_thai         ENUM('hoat_dong','khoa') NOT NULL DEFAULT 'hoat_dong',
  phai_doi_mat_khau  TINYINT(1)   NOT NULL DEFAULT 1,        -- buộc đổi mật khẩu lần đầu
  dang_nhap_sai      TINYINT UNSIGNED NOT NULL DEFAULT 0,    -- đếm số lần sai liên tiếp
  khoa_den           DATETIME     NULL,                      -- khóa tạm do sai mật khẩu nhiều lần
  lan_dang_nhap_cuoi DATETIME     NULL,
  created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_tk_ten UNIQUE (ten_dang_nhap),
  CONSTRAINT uq_tk_email UNIQUE (email),
  CONSTRAINT ck_tk_ten CHECK (ten_dang_nhap REGEXP '^[A-Za-z0-9._-]{3,50}$'),
  CONSTRAINT ck_tk_sdt CHECK (so_dien_thoai IS NULL OR so_dien_thoai REGEXP '^[0-9]{9,15}$')
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. GIẢNG VIÊN, SINH VIÊN: hồ sơ riêng, mỗi người đúng 1 tài khoản
--    (họ tên, email, số điện thoại nằm ở tai_khoan, không lặp lại)
-- ---------------------------------------------------------------------
CREATE TABLE giang_vien (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  ma_gv        VARCHAR(20) NOT NULL,
  hoc_vi       VARCHAR(30) NULL,                            -- ví dụ: ThS., TS.
  tai_khoan_id INT NOT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_gv_ma UNIQUE (ma_gv),
  CONSTRAINT uq_gv_tk UNIQUE (tai_khoan_id),
  CONSTRAINT fk_gv_tk FOREIGN KEY (tai_khoan_id) REFERENCES tai_khoan(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE sinh_vien (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  mssv          VARCHAR(20) NOT NULL,
  lop_sinh_hoat VARCHAR(20) NOT NULL,                       -- ví dụ: DA24TTA
  tai_khoan_id  INT NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_sv_mssv UNIQUE (mssv),
  CONSTRAINT uq_sv_tk UNIQUE (tai_khoan_id),
  CONSTRAINT ck_sv_mssv CHECK (mssv REGEXP '^[0-9A-Za-z]{5,20}$'),
  CONSTRAINT fk_sv_tk FOREIGN KEY (tai_khoan_id) REFERENCES tai_khoan(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. MÔN HỌC (giữ nguyên cấu trúc bảng đã có), HỌC KỲ, LỚP HỌC PHẦN
-- ---------------------------------------------------------------------
CREATE TABLE mon_hoc (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  ma_mon     VARCHAR(20)  NOT NULL UNIQUE,
  ten_mon    VARCHAR(150) NOT NULL,
  so_tin_chi TINYINT      NOT NULL DEFAULT 3,
  loai_mon   ENUM('Đại cương','Cơ sở ngành','Chuyên ngành','Kỹ năng mềm') NOT NULL,
  mo_ta      TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT ck_mh_tc CHECK (so_tin_chi BETWEEN 1 AND 10)
) ENGINE=InnoDB;

CREATE TABLE hoc_ky (
  id       INT AUTO_INCREMENT PRIMARY KEY,
  ky       TINYINT NOT NULL,                                -- 1, 2 hoặc 3 (hè)
  nam_bat_dau SMALLINT NOT NULL,                            -- 2026 cho năm học 2026–2027
  CONSTRAINT uq_hk UNIQUE (ky, nam_bat_dau),
  CONSTRAINT ck_hk_ky CHECK (ky BETWEEN 1 AND 3),
  CONSTRAINT ck_hk_nam CHECK (nam_bat_dau BETWEEN 2000 AND 2100)
) ENGINE=InnoDB;

CREATE TABLE lop_hoc_phan (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  ma_lop_hp     VARCHAR(20) NOT NULL,                       -- ví dụ: 2627-773
  mon_hoc_id    INT NOT NULL,
  giang_vien_id INT NOT NULL,
  hoc_ky_id     INT NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_lhp_ma UNIQUE (ma_lop_hp),
  CONSTRAINT fk_lhp_mon FOREIGN KEY (mon_hoc_id)    REFERENCES mon_hoc(id)    ON DELETE RESTRICT,
  CONSTRAINT fk_lhp_gv  FOREIGN KEY (giang_vien_id) REFERENCES giang_vien(id) ON DELETE RESTRICT,
  CONSTRAINT fk_lhp_hk  FOREIGN KEY (hoc_ky_id)     REFERENCES hoc_ky(id)     ON DELETE RESTRICT
) ENGINE=InnoDB;

-- Sinh viên nào học lớp học phần nào
CREATE TABLE dang_ky_hoc_phan (
  sinh_vien_id    INT NOT NULL,
  lop_hoc_phan_id INT NOT NULL,
  PRIMARY KEY (sinh_vien_id, lop_hoc_phan_id),
  KEY idx_dk_lop (lop_hoc_phan_id),
  CONSTRAINT fk_dk_sv  FOREIGN KEY (sinh_vien_id)    REFERENCES sinh_vien(id)    ON DELETE CASCADE,
  CONSTRAINT fk_dk_lhp FOREIGN KEY (lop_hoc_phan_id) REFERENCES lop_hoc_phan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. ĐỢT KHẢO SÁT và các lớp tham gia đợt
-- ---------------------------------------------------------------------
CREATE TABLE dot_khao_sat (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  ten           VARCHAR(150) NOT NULL,
  loi_nhan      VARCHAR(500) NULL,                          -- lời nhắn của Admin, hiện ở đầu phiếu và trong thư mở đợt
  hoc_ky_id     INT NOT NULL,
  ngay_bat_dau  DATETIME NOT NULL,
  han_chot      DATETIME NOT NULL,
  trang_thai    ENUM('nhap','dang_mo','da_dong') NOT NULL DEFAULT 'nhap',
  -- nháp: chưa cho SV thấy; đang mở: SV làm được trong [ngay_bat_dau, han_chot];
  -- đã đóng: Admin đóng sớm hoặc đã qua hạn.
  nguoi_tao_id  INT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_dot_thoigian CHECK (han_chot > ngay_bat_dau),
  CONSTRAINT fk_dot_hk FOREIGN KEY (hoc_ky_id) REFERENCES hoc_ky(id) ON DELETE RESTRICT,
  CONSTRAINT fk_dot_tk FOREIGN KEY (nguoi_tao_id) REFERENCES tai_khoan(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE dot_lop (
  dot_khao_sat_id INT NOT NULL,
  lop_hoc_phan_id INT NOT NULL,
  PRIMARY KEY (dot_khao_sat_id, lop_hoc_phan_id),
  KEY idx_dl_lop (lop_hoc_phan_id),
  CONSTRAINT fk_dl_dot FOREIGN KEY (dot_khao_sat_id) REFERENCES dot_khao_sat(id) ON DELETE CASCADE,
  CONSTRAINT fk_dl_lhp FOREIGN KEY (lop_hoc_phan_id) REFERENCES lop_hoc_phan(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. BỘ CÂU HỎI (cố định theo phiếu chính thức của trường)
-- ---------------------------------------------------------------------
CREATE TABLE phan_cau_hoi (
  id       INT AUTO_INCREMENT PRIMARY KEY,
  ma_phan  CHAR(1) NOT NULL,                                -- A, B, C, D
  tieu_de  VARCHAR(200) NOT NULL,
  loai     ENUM('sao','khoi_luong','mo') NOT NULL,
  -- sao: thang 1–5 (1 = Hoàn toàn không đồng ý … 5 = Hoàn toàn đồng ý)
  -- khoi_luong: 1 Quá ít, 2 Hơi ít, 3 Phù hợp, 4 Khá nhiều, 5 Quá nhiều
  -- mo: câu trả lời tự do
  ghi_chu  VARCHAR(255) NULL,
  thu_tu   TINYINT NOT NULL,
  CONSTRAINT uq_phan_ma UNIQUE (ma_phan)
) ENGINE=InnoDB;

CREATE TABLE cau_hoi (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  phan_id   INT NOT NULL,
  ma_cau    VARCHAR(10) NOT NULL,                           -- 1.1 … 4.2
  nhom      VARCHAR(100) NULL,                              -- nhóm I–IV của phần A
  noi_dung  TEXT NOT NULL,
  bat_buoc  TINYINT(1) NOT NULL DEFAULT 1,
  thu_tu    TINYINT NOT NULL,
  CONSTRAINT uq_ch_ma UNIQUE (ma_cau),
  CONSTRAINT fk_ch_phan FOREIGN KEY (phan_id) REFERENCES phan_cau_hoi(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. KHẢO SÁT ẨN DANH
-- ---------------------------------------------------------------------
-- 6a. AI đã làm: chặn nộp lần 2 bằng khóa chính 3 cột.
--     Khóa ngoại kép bảo đảm: SV có học lớp đó, và lớp đó thuộc đợt đó.
--     Chỉ lưu NGÀY gửi (để hiện "Đã gửi 10/11"), không lưu giờ.
CREATE TABLE luot_khao_sat (
  sinh_vien_id    INT  NOT NULL,
  dot_khao_sat_id INT  NOT NULL,
  lop_hoc_phan_id INT  NOT NULL,
  ngay_gui        DATE NOT NULL,
  PRIMARY KEY (sinh_vien_id, dot_khao_sat_id, lop_hoc_phan_id),
  KEY idx_lks_dot_lop (dot_khao_sat_id, lop_hoc_phan_id),
  CONSTRAINT fk_lks_dk  FOREIGN KEY (sinh_vien_id, lop_hoc_phan_id)
    REFERENCES dang_ky_hoc_phan(sinh_vien_id, lop_hoc_phan_id) ON DELETE RESTRICT,
  CONSTRAINT fk_lks_dl  FOREIGN KEY (dot_khao_sat_id, lop_hoc_phan_id)
    REFERENCES dot_lop(dot_khao_sat_id, lop_hoc_phan_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 6b. ĐÃ TRẢ LỜI GÌ: không có sinh_vien_id, không có thời gian, id ngẫu nhiên.
CREATE TABLE phieu_tra_loi (
  id              CHAR(36) NOT NULL PRIMARY KEY,            -- UUID v4 do ứng dụng sinh (crypto.randomUUID)
  dot_khao_sat_id INT NOT NULL,
  lop_hoc_phan_id INT NOT NULL,
  KEY idx_ptl_dot_lop (dot_khao_sat_id, lop_hoc_phan_id),
  CONSTRAINT ck_ptl_uuid CHECK (id REGEXP '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
  CONSTRAINT fk_ptl_dl FOREIGN KEY (dot_khao_sat_id, lop_hoc_phan_id)
    REFERENCES dot_lop(dot_khao_sat_id, lop_hoc_phan_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE chi_tiet_tra_loi (
  phieu_id   CHAR(36) NOT NULL,
  cau_hoi_id INT NOT NULL,
  diem       TINYINT NULL,                                  -- câu loại sao / khối lượng: 1–5
  noi_dung   TEXT NULL,                                     -- câu mở
  PRIMARY KEY (phieu_id, cau_hoi_id),
  KEY idx_cttl_cau (cau_hoi_id),
  CONSTRAINT ck_cttl_diem CHECK (diem IS NULL OR diem BETWEEN 1 AND 5),
  CONSTRAINT ck_cttl_coGiaTri CHECK (diem IS NOT NULL OR noi_dung IS NOT NULL),
  CONSTRAINT fk_cttl_phieu FOREIGN KEY (phieu_id)   REFERENCES phieu_tra_loi(id) ON DELETE CASCADE,
  CONSTRAINT fk_cttl_cau   FOREIGN KEY (cau_hoi_id) REFERENCES cau_hoi(id)       ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. THÔNG BÁO, LIÊN HỆ (màn hình "Thông báo", "Gửi liên hệ" trong mẫu)
-- ---------------------------------------------------------------------
CREATE TABLE thong_bao (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  tai_khoan_id INT NOT NULL,
  tieu_de      VARCHAR(200) NOT NULL,
  noi_dung     VARCHAR(500) NULL,
  da_xem       TINYINT(1) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_tb_tk (tai_khoan_id, da_xem),
  CONSTRAINT fk_tb_tk FOREIGN KEY (tai_khoan_id) REFERENCES tai_khoan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE lien_he (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  tai_khoan_id   INT NOT NULL,                              -- người gửi
  loai           ENUM('sai_thong_tin','loi_khao_sat','thieu_mon','khac') NOT NULL,
  noi_dung       VARCHAR(1000) NOT NULL,
  trang_thai     ENUM('dang_xu_ly','da_xu_ly') NOT NULL DEFAULT 'dang_xu_ly',
  phan_hoi       VARCHAR(1000) NULL,
  nguoi_xu_ly_id INT NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  xu_ly_luc      DATETIME NULL,
  KEY idx_lh_tk (tai_khoan_id),
  KEY idx_lh_tt (trang_thai),
  CONSTRAINT ck_lh_noidung CHECK (CHAR_LENGTH(TRIM(noi_dung)) >= 10),
  CONSTRAINT ck_lh_xuly CHECK (trang_thai = 'dang_xu_ly' OR (phan_hoi IS NOT NULL AND xu_ly_luc IS NOT NULL)),
  CONSTRAINT fk_lh_tk FOREIGN KEY (tai_khoan_id)   REFERENCES tai_khoan(id) ON DELETE CASCADE,
  CONSTRAINT fk_lh_xl FOREIGN KEY (nguoi_xu_ly_id) REFERENCES tai_khoan(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. EMAIL: nhật ký gửi (không lưu nội dung thư), đặt lại mật khẩu
-- ---------------------------------------------------------------------
CREATE TABLE nhat_ky_email (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  tai_khoan_id    INT NULL,
  loai            ENUM('mo_dot','nhac_thu_cong','nhac_tu_dong','xac_nhan','dat_lai_mat_khau','phan_hoi_lien_he','ket_qua') NOT NULL,
  dot_khao_sat_id INT NULL,
  trang_thai      ENUM('da_gui','loi') NOT NULL,
  thong_bao_loi   VARCHAR(500) NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_nke_dot (dot_khao_sat_id, loai, tai_khoan_id),
  CONSTRAINT fk_nke_tk  FOREIGN KEY (tai_khoan_id)    REFERENCES tai_khoan(id)    ON DELETE SET NULL,
  CONSTRAINT fk_nke_dot FOREIGN KEY (dot_khao_sat_id) REFERENCES dot_khao_sat(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE dat_lai_mat_khau (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  tai_khoan_id INT NOT NULL,
  token_hash   CHAR(64) NOT NULL,                           -- SHA-256 của token, không lưu token gốc
  het_han      DATETIME NOT NULL,
  da_dung      TINYINT(1) NOT NULL DEFAULT 0,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_dlmk_token UNIQUE (token_hash),
  CONSTRAINT fk_dlmk_tk FOREIGN KEY (tai_khoan_id) REFERENCES tai_khoan(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. PHIÊN ĐĂNG NHẬP (thư viện express-mysql-session dùng bảng này)
-- ---------------------------------------------------------------------
CREATE TABLE sessions (
  session_id VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  expires    INT UNSIGNED NOT NULL,
  data       MEDIUMTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 10. DỮ LIỆU BẮT BUỘC: bộ câu hỏi chính thức (24 câu)
-- ---------------------------------------------------------------------
INSERT INTO phan_cau_hoi (id, ma_phan, tieu_de, loai, ghi_chu, thu_tu) VALUES
 (1,'A','Phần A. Đánh giá hoạt động giảng dạy của giảng viên','sao','1 sao = Hoàn toàn không đồng ý · 5 sao = Hoàn toàn đồng ý',1),
 (2,'B','Phần B. Đánh giá về môn học và học liệu','sao','1 sao = Hoàn toàn không đồng ý · 5 sao = Hoàn toàn đồng ý',2),
 (3,'C','Phần C. Khối lượng học tập','khoi_luong','Chọn mức phù hợp với cảm nhận của bạn. "Phù hợp" là tốt nhất.',3),
 (4,'D','Phần D. Ý kiến đóng góp (không bắt buộc)','mo',NULL,4);

INSERT INTO cau_hoi (phan_id, ma_cau, nhom, noi_dung, bat_buoc, thu_tu) VALUES
 (1,'1.1','I. Kế hoạch & tổ chức giảng dạy','Giảng viên phổ biến Đề cương chi tiết, mục tiêu và Chuẩn đầu ra môn học (CLO) rõ ràng ngay từ đầu học kỳ.',1,1),
 (1,'1.2','I. Kế hoạch & tổ chức giảng dạy','Giảng viên hướng dẫn đầy đủ, rõ ràng về nội dung môn học, tài liệu học tập và các quy định kiểm tra đánh giá.',1,2),
 (1,'1.3','I. Kế hoạch & tổ chức giảng dạy','Giảng viên thực hiện giảng dạy theo đúng kế hoạch/thời khóa biểu và quy định chuyên môn của nhà trường.',1,3),
 (1,'1.4','II. Phương pháp giảng dạy & thúc đẩy học tập tích cực','Phương pháp giảng dạy đa dạng, thu hút và kích thích tư duy chủ động, phản biện của sinh viên.',1,4),
 (1,'1.5','II. Phương pháp giảng dạy & thúc đẩy học tập tích cực','Giảng viên hướng dẫn sinh viên phương pháp tự học, tự nghiên cứu và rèn luyện kỹ năng giải quyết vấn đề.',1,5),
 (1,'1.6','II. Phương pháp giảng dạy & thúc đẩy học tập tích cực','Giảng viên ứng dụng hiệu quả công nghệ thông tin, hệ thống TMS/LMS và các công cụ hỗ trợ dạy học hiện đại.',1,6),
 (1,'1.7','II. Phương pháp giảng dạy & thúc đẩy học tập tích cực','Giảng viên chú trọng kết hợp rèn luyện kỹ năng mềm (làm việc nhóm, giao tiếp, thuyết trình...) cho sinh viên.',1,7),
 (1,'1.8','III. Kiểm tra, đánh giá & phản hồi kết quả','Các hình thức kiểm tra, đánh giá (quá trình, giữa kỳ, thi kết thúc) phù hợp với Chuẩn đầu ra (CLO) của môn học.',1,8),
 (1,'1.9','III. Kiểm tra, đánh giá & phản hồi kết quả','Tiêu chí đánh giá, thang điểm/rubric chấm điểm được công khai minh bạch và áp dụng công bằng.',1,9),
 (1,'1.10','III. Kiểm tra, đánh giá & phản hồi kết quả','Giảng viên công bố kết quả và cung cấp nhận xét/góp ý kịp thời giúp sinh viên nhận biết điểm mạnh, điểm yếu để cải thiện.',1,10),
 (1,'1.11','IV. Tác phong, thái độ & hỗ trợ sinh viên','Giảng viên thể hiện sự nhiệt tình, trách nhiệm và tâm huyết trong quá trình giảng dạy.',1,11),
 (1,'1.12','IV. Tác phong, thái độ & hỗ trợ sinh viên','Giảng viên sẵn sàng giải đáp thắc mắc, tư vấn và hỗ trợ sinh viên trong và ngoài giờ lên lớp.',1,12),
 (1,'1.13','IV. Tác phong, thái độ & hỗ trợ sinh viên','Giảng viên có thái độ tôn trọng, công bằng, lắng nghe và ứng xử chuẩn mực với sinh viên.',1,13),
 (1,'1.14','IV. Tác phong, thái độ & hỗ trợ sinh viên','ĐÁNH GIÁ CHUNG: Mức độ hài lòng tổng thể của bạn đối với hoạt động giảng dạy của giảng viên.',1,14),
 (2,'2.1',NULL,'Giáo trình, bài giảng và tài liệu tham khảo của môn học cập nhật, hữu ích và dễ dàng truy cập.',1,1),
 (2,'2.2',NULL,'Bài tập, thảo luận, thực hành/tiểu luận/đồ án có tính thực tiễn và giúp củng cố kiến thức môn học.',1,2),
 (2,'2.3',NULL,'Môn học cung cấp cho sinh viên những kiến thức, kỹ năng hữu ích và cần thiết cho ngành học/nghề nghiệp tương lai.',1,3),
 (2,'2.4',NULL,'ĐÁNH GIÁ CHUNG: Mức độ hài lòng tổng thể của bạn về nội dung và chất lượng của môn học.',1,4),
 (3,'3.1',NULL,'Thời lượng dành cho học lý thuyết',1,1),
 (3,'3.2',NULL,'Thời lượng dành cho thực hành',1,2),
 (3,'3.3',NULL,'Thời lượng dành cho tự học',1,3),
 (3,'3.4',NULL,'Thời lượng dành cho thực tập, thực tế (nếu có)',0,4),
 (4,'4.1',NULL,'Những điểm bạn cảm thấy ấn tượng hoặc hài lòng nhất về môn học và phương pháp giảng dạy của giảng viên:',0,1),
 (4,'4.2',NULL,'Những góp ý hoặc đề xuất cụ thể để giảng viên và Nhà trường cải tiến môn học tốt hơn trong các học kỳ sau:',0,2);
