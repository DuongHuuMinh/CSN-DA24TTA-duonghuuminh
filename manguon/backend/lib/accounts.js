// Thao tác tài khoản dùng chung cho quản lý giảng viên và sinh viên.
const pool = require('../db');
const pw = require('./password');
const { str, EMAIL_RE, PHONE_RE, passwordProblem } = require('./validate');

// Kiểm tra phần thông tin tài khoản trong form (họ tên, email, số điện thoại)
function validatePerson(body, errors) {
  const data = {
    ho_ten: str(body.ho_ten).replace(/\s+/g, ' '),
    email: str(body.email).toLowerCase(),
    so_dien_thoai: str(body.so_dien_thoai) || null,
  };
  if (data.ho_ten.length < 2 || data.ho_ten.length > 100) errors.ho_ten = 'Họ tên từ 2 đến 100 ký tự.';
  if (!EMAIL_RE.test(data.email) || data.email.length > 150) errors.email = 'Email không hợp lệ.';
  if (data.so_dien_thoai && !PHONE_RE.test(data.so_dien_thoai)) errors.so_dien_thoai = 'Số điện thoại gồm 9–15 chữ số.';
  return data;
}

function validateNewPassword(body, errors, field = 'mat_khau') {
  const p = typeof body[field] === 'string' ? body[field] : '';
  const problem = passwordProblem(p);
  if (problem) errors[field] = problem;
  return p;
}

// Đăng xuất ngay mọi phiên của một tài khoản (khi khóa, đặt lại mật khẩu, xóa)
function killSessions(taiKhoanId, conn = pool) {
  return conn.query('DELETE FROM sessions WHERE data LIKE ?', [`%"userId":${Number(taiKhoanId)},%`]);
}

async function resetPassword(taiKhoanId, newPassword) {
  await pool.query(
    'UPDATE tai_khoan SET mat_khau_hash = ?, phai_doi_mat_khau = 1, dang_nhap_sai = 0, khoa_den = NULL WHERE id = ?',
    [await pw.hash(newPassword), taiKhoanId]);
  await killSessions(taiKhoanId);
}

async function setLocked(taiKhoanId, locked) {
  await pool.query('UPDATE tai_khoan SET trang_thai = ? WHERE id = ?', [locked ? 'khoa' : 'hoat_dong', taiKhoanId]);
  if (locked) await killSessions(taiKhoanId);
}

// Lỗi trùng khóa UNIQUE -> báo vào đúng ô của form
function dupMessage(key) {
  return {
    uq_tk_email: ['email', 'Email này đã được tài khoản khác sử dụng.'],
    uq_tk_ten: ['ten_dang_nhap', 'Tên đăng nhập này đã tồn tại.'],
    uq_gv_ma: ['ma_gv', 'Mã giảng viên này đã tồn tại.'],
    uq_sv_mssv: ['mssv', 'MSSV này đã tồn tại.'],
  }[key] || ['_', 'Dữ liệu bị trùng với một bản ghi đã có.'];
}

module.exports = { validatePerson, validateNewPassword, killSessions, resetPassword, setLocked, dupMessage };
