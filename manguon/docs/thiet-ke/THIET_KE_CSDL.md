# Thiết kế cơ sở dữ liệu – Giai đoạn 1

CSDL `khaosat_db` gồm 19 bảng, chạy được trên MariaDB 10.4+ (XAMPP) và MySQL 8.0.16+.
Cài đặt: chạy `db/schema.sql` rồi `db/seed.sql`. Kiểm thử ràng buộc: `npm run test:db`.

- Sơ đồ ERD: [erd.png](erd.png) (mã nguồn sơ đồ: [erd.mmd](erd.mmd))
- Sơ đồ use case: [usecase.png](usecase.png) (mã nguồn: [usecase.html](usecase.html))

## Danh sách bảng

| Nhóm | Bảng | Vai trò |
| --- | --- | --- |
| Người dùng | `tai_khoan` | Tài khoản đăng nhập của cả 3 vai trò: tên đăng nhập, mật khẩu bcrypt, vai trò, họ tên, email, khóa tạm khi sai mật khẩu |
| | `giang_vien`, `sinh_vien` | Hồ sơ riêng (mã GV, MSSV, lớp sinh hoạt), mỗi người đúng 1 tài khoản |
| Đào tạo | `mon_hoc` | Giữ nguyên cấu trúc bảng đã có |
| | `hoc_ky` | Học kỳ 1, 2, 3 theo năm học |
| | `lop_hoc_phan` | Môn + giảng viên + học kỳ |
| | `dang_ky_hoc_phan` | Sinh viên nào học lớp nào |
| Khảo sát | `dot_khao_sat` | Tên đợt, học kỳ, ngày bắt đầu, hạn chót, trạng thái nháp / đang mở / đã đóng |
| | `dot_lop` | Các lớp học phần tham gia đợt |
| | `phan_cau_hoi`, `cau_hoi` | Bộ câu hỏi cố định 4 phần, 24 câu (21 câu bắt buộc) |
| Ẩn danh | `luot_khao_sat` | AI đã làm (SV, đợt, lớp, ngày gửi). Khóa chính 3 cột chặn nộp lần 2 |
| | `phieu_tra_loi`, `chi_tiet_tra_loi` | ĐÃ TRẢ LỜI GÌ. Không có SV, không có giờ, khóa là UUID v4 ngẫu nhiên |
| Tiện ích | `thong_bao`, `lien_he` | Màn hình Thông báo và Gửi liên hệ trong mẫu giao diện |
| | `nhat_ky_email` | Ghi lại thư đã gửi / lỗi (không lưu nội dung thư) |
| | `dat_lai_mat_khau` | Token quên mật khẩu, chỉ lưu mã băm SHA-256 |
| | `sessions` | Phiên đăng nhập (dùng ở Giai đoạn 2) |

## Cơ chế ẩn danh

1. `luot_khao_sat` và `phieu_tra_loi` không có cột nào nối với nhau.
2. `phieu_tra_loi` không lưu thời gian và không dùng số tự tăng, nên không thể so thứ tự hay giờ gửi với `luot_khao_sat.ngay_gui`.
3. Khóa phiếu bắt buộc là UUID phiên bản 4 (ràng buộc CHECK). Hàm `UUID()` của MySQL bị từ chối vì là phiên bản 1, có chứa thời gian.
4. Khi nộp, ứng dụng ghi cả hai bảng trong một transaction. Trùng lượt thì hủy toàn bộ.
5. Giảng viên và Admin chỉ xem số liệu tổng hợp. Lớp có dưới 3 phiếu thì chưa hiện kết quả.

## Ràng buộc đáng chú ý

- Khóa ngoại kép trên `luot_khao_sat`: SV phải học lớp đó (`dang_ky_hoc_phan`) và lớp phải thuộc đợt đó (`dot_lop`).
- `chi_tiet_tra_loi.diem` chỉ nhận 1–5; mỗi dòng phải có điểm hoặc nội dung.
- Không xóa được môn học, giảng viên, tài khoản đang được dùng; không xóa được lớp đã có phiếu.
- `dot_khao_sat`: hạn chót phải sau ngày bắt đầu.
- `lien_he`: chuyển sang "đã xử lý" thì bắt buộc có phản hồi.

## Lưu ý cho giai đoạn sau

- Ứng dụng phải đặt `sql_mode` có `STRICT_ALL_TABLES` khi kết nối. Nếu không, MariaDB ở chế độ không nghiêm ngặt sẽ tự cắt giá trị ENUM sai thay vì báo lỗi.
- Ràng buộc "lớp trong đợt phải cùng học kỳ với đợt" kiểm tra ở tầng ứng dụng.
- Dữ liệu mẫu không có phiếu trả lời. Số liệu thống kê chỉ có khi sinh viên mẫu thật sự nộp phiếu qua hệ thống.
