// Chống CSRF: mỗi phiên có một mã bí mật ngẫu nhiên. Mọi form POST phải gửi kèm
// mã này (ô ẩn _csrf). Trang web lạ không đọc được mã nên không giả mạo được yêu cầu.
const crypto = require('crypto');

function csrf(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const sent = String((req.body && req.body._csrf) || req.get('x-csrf-token') || '');
  const a = Buffer.from(sent);
  const b = Buffer.from(req.session.csrfToken);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  return res.status(403).render('error', {
    title: 'Phiên làm việc không hợp lệ',
    message: 'Biểu mẫu đã hết hạn hoặc không hợp lệ. Hãy tải lại trang và thử lại.',
  });
}
module.exports = csrf;
