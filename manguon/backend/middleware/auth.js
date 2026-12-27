// Middleware đăng nhập và phân quyền. Mọi kiểm tra quyền đều làm ở server,
// việc ẩn menu ở giao diện chỉ để gọn mắt, không thay thế được kiểm tra này.
const pool = require('../db');
const { render403 } = require('./errors');

// Chữ trên avatar theo kiểu LMS của trường: chữ đầu của tên rồi chữ đầu của họ, bỏ dấu.
// Ví dụ: "Dương Hữu Minh" -> "MD", "Võ Minh Đức" -> "DV". Tên một chữ: hai chữ cái đầu.
function vietTatTen(hoTen) {
  const bo = (w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'D');
  const chu = String(hoTen || '').trim().split(/\s+/).filter(Boolean).map(bo);
  if (!chu.length) return '?';
  if (chu.length === 1) return chu[0].slice(0, 2).toUpperCase();
  return (chu.at(-1)[0] + chu[0][0]).toUpperCase();
}

const ROLE_NAME = { admin: 'Quản trị viên', giang_vien: 'Giảng viên', sinh_vien: 'Sinh viên' };

// Đọc lại tài khoản từ CSDL ở mỗi request: tài khoản bị khóa hoặc bị đổi quyền
// sẽ có hiệu lực ngay, không phải chờ phiên hết hạn.
async function loadUser(req, res, next) {
  res.locals.user = null;
  const id = req.session && req.session.userId;
  if (!id) return next();
  try {
    const [rows] = await pool.query(
      `SELECT tk.id, tk.ten_dang_nhap, tk.vai_tro, tk.ho_ten, tk.email, tk.so_dien_thoai,
              tk.trang_thai, tk.phai_doi_mat_khau, gv.id AS giang_vien_id, sv.id AS sinh_vien_id
         FROM tai_khoan tk
         LEFT JOIN giang_vien gv ON gv.tai_khoan_id = tk.id
         LEFT JOIN sinh_vien sv ON sv.tai_khoan_id = tk.id
        WHERE tk.id = ?`, [id]);
    const u = rows[0];
    if (!u || u.trang_thai !== 'hoat_dong' || u.vai_tro !== req.session.role) {
      // Tài khoản đã bị xóa, bị khóa hoặc đổi vai trò: hủy phiên
      return req.session.destroy(() => res.redirect('/dang-nhap'));
    }
    u.ten_vai_tro = ROLE_NAME[u.vai_tro];
    u.viet_tat = vietTatTen(u.ho_ten);
    req.user = u;
    res.locals.user = u;
    next();
  } catch (err) { next(err); }
}

function requireLogin(req, res, next) {
  if (req.user) return next();
  if (req.method === 'GET') return res.redirect('/dang-nhap?next=' + encodeURIComponent(req.originalUrl));
  return res.status(401).render('error', { title: 'Chưa đăng nhập', message: 'Bạn cần đăng nhập để thực hiện thao tác này.' });
}

// Tài khoản mới tạo hoặc vừa được đặt lại mật khẩu phải đổi mật khẩu trước khi dùng
const ALLOW_BEFORE_CHANGE = ['/doi-mat-khau', '/dang-xuat'];
function requirePasswordChanged(req, res, next) {
  if (!req.user || !req.user.phai_doi_mat_khau || ALLOW_BEFORE_CHANGE.includes(req.path)) return next();
  if (req.method === 'GET') return res.redirect('/doi-mat-khau');
  return render403(res, 'Bạn cần đổi mật khẩu trước khi tiếp tục.');
}

const requireRole = (...roles) => (req, res, next) => {
  if (req.user && roles.includes(req.user.vai_tro)) return next();
  return render403(res);
};

const homeOf = (role) => ({ admin: '/admin', giang_vien: '/gv', sinh_vien: '/sv' }[role] || '/dang-nhap');

module.exports = { loadUser, requireLogin, requirePasswordChanged, requireRole, homeOf, ROLE_NAME };
