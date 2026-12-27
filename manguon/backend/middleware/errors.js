// Trang lỗi dùng chung. Không bao giờ hiện chi tiết lỗi kỹ thuật cho người dùng.
function render403(res, message) {
  return res.status(403).render('error', {
    title: 'Không có quyền truy cập',
    message: message || 'Tài khoản của bạn không được phép xem trang này.',
  });
}
function render404(res, message) {
  return res.status(404).render('error', { title: 'Không tìm thấy', message: message || 'Trang bạn tìm không tồn tại.' });
}
module.exports = { render403, render404 };
