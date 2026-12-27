// =============================================================
// ĐĂNG NHẬP, ĐĂNG XUẤT, ĐỔI MẬT KHẨU
//  GET/POST /dang-nhap     (không cần đăng nhập)
//  POST     /dang-xuat
//  GET/POST /doi-mat-khau  (bắt buộc khi đăng nhập lần đầu)
//  GET/POST /quen-mat-khau             gửi email có đường dẫn đặt lại mật khẩu
//  GET/POST /dat-lai-mat-khau/:token   đặt mật khẩu mới bằng đường dẫn trong email
// =============================================================
const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const pool = require('../db');
const pw = require('../lib/password');
const { str, passwordProblem } = require('../lib/validate');
const { homeOf } = require('../middleware/auth');
const mailer = require('../lib/mailer');
const mau = require('../lib/emailMau');

const RESET_PHUT = 30;          // đường dẫn đặt lại mật khẩu có hiệu lực 30 phút
const RESET_TOI_DA_MOI_GIO = 3; // mỗi tài khoản tối đa 3 email đặt lại trong 1 giờ
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/; // 32 byte ngẫu nhiên, mã hóa base64url
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const MAX_FAIL = 5;          // sai 5 lần liên tiếp
const LOCK_MINUTES = 15;     // thì khóa tạm 15 phút
const WRONG = 'Tên đăng nhập hoặc mật khẩu không đúng.';

// Chỉ cho chuyển tiếp tới đường dẫn nội bộ (chặn chuyển hướng sang trang lạ)
const safeNext = (n) => (typeof n === 'string' && /^\/(?![/\\])[^\s]*$/.test(n) ? n : null);

module.exports = function authRoutes(options = {}) {
  const router = express.Router();

  // Giới hạn theo địa chỉ IP, chống dò mật khẩu hàng loạt trên nhiều tài khoản
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.loginRateLimit || Number(process.env.LOGIN_RATE_LIMIT) || 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (req, res) => res.status(429).render('auth/login', {
      title: 'Đăng nhập', username: str(req.body.username), next: safeNext(req.body.next),
      error: 'Có quá nhiều lần đăng nhập sai từ máy của bạn. Vui lòng thử lại sau 15 phút.',
    }),
  });

  router.get('/dang-nhap', (req, res) => {
    if (req.user) return res.redirect(homeOf(req.user.vai_tro));
    res.render('auth/login', { title: 'Đăng nhập', username: '', error: null, next: safeNext(req.query.next) });
  });

  router.post('/dang-nhap', loginLimiter, async (req, res, next) => {
    const username = str(req.body.username);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const nextUrl = safeNext(req.body.next);
    const fail = (status, error) => res.status(status).render('auth/login', { title: 'Đăng nhập', username, error, next: nextUrl });

    if (!username || !password) return fail(400, 'Hãy nhập tên đăng nhập và mật khẩu.');
    try {
      const [rows] = await pool.query(
        `SELECT id, vai_tro, mat_khau_hash, trang_thai, dang_nhap_sai,
                (khoa_den IS NOT NULL AND khoa_den > NOW()) AS dang_khoa_tam,
                GREATEST(1, CEIL(TIMESTAMPDIFF(SECOND, NOW(), khoa_den) / 60)) AS phut_con
           FROM tai_khoan WHERE ten_dang_nhap = ?`, [username]);
      const u = rows[0];

      if (!u) { await pw.verify(password, pw.DUMMY); return fail(401, WRONG); }
      if (u.dang_khoa_tam) return fail(423, `Tài khoản tạm khóa do nhập sai mật khẩu nhiều lần. Thử lại sau ${u.phut_con} phút.`);

      const ok = await pw.verify(password, u.mat_khau_hash);
      if (!ok) {
        const n = u.dang_nhap_sai + 1;
        if (n >= MAX_FAIL) {
          await pool.query(`UPDATE tai_khoan SET dang_nhap_sai = 0, khoa_den = NOW() + INTERVAL ${LOCK_MINUTES} MINUTE WHERE id = ?`, [u.id]);
          return fail(423, `Bạn đã nhập sai ${MAX_FAIL} lần. Tài khoản tạm khóa ${LOCK_MINUTES} phút.`);
        }
        await pool.query('UPDATE tai_khoan SET dang_nhap_sai = ? WHERE id = ?', [n, u.id]);
        return fail(401, WRONG);
      }
      // Mật khẩu đúng nhưng tài khoản bị Admin khóa
      if (u.trang_thai !== 'hoat_dong') return fail(403, 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.');

      await pool.query('UPDATE tai_khoan SET dang_nhap_sai = 0, khoa_den = NULL, lan_dang_nhap_cuoi = NOW() WHERE id = ?', [u.id]);
      // Tạo phiên mới sau khi đăng nhập (chống chiếm phiên - session fixation)
      req.session.regenerate((err) => {
        if (err) return next(err);
        req.session.userId = u.id;
        req.session.role = u.vai_tro;
        req.session.save((err2) => (err2 ? next(err2) : res.redirect(nextUrl || homeOf(u.vai_tro))));
      });
    } catch (err) { next(err); }
  });

  router.post('/dang-xuat', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('ks.sid');
      res.redirect('/dang-nhap');
    });
  });

  const needLogin = (req, res, nxt) => (req.user ? nxt() : res.redirect('/dang-nhap'));

  router.get('/doi-mat-khau', needLogin, (req, res) => {
    res.render('auth/doimatkhau', { title: 'Đổi mật khẩu', errors: {}, batBuoc: !!req.user.phai_doi_mat_khau });
  });

  router.post('/doi-mat-khau', needLogin, async (req, res, next) => {
    const cu = typeof req.body.mat_khau_cu === 'string' ? req.body.mat_khau_cu : '';
    const moi = typeof req.body.mat_khau_moi === 'string' ? req.body.mat_khau_moi : '';
    const nhapLai = typeof req.body.nhap_lai === 'string' ? req.body.nhap_lai : '';
    const errors = {};
    const p = passwordProblem(moi);
    if (p) errors.mat_khau_moi = p;
    else if (moi === cu) errors.mat_khau_moi = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
    if (moi !== nhapLai) errors.nhap_lai = 'Mật khẩu nhập lại không khớp.';
    if (!cu) errors.mat_khau_cu = 'Hãy nhập mật khẩu hiện tại.';
    const show = (status) => res.status(status).render('auth/doimatkhau', { title: 'Đổi mật khẩu', errors, batBuoc: !!req.user.phai_doi_mat_khau });
    if (Object.keys(errors).length) return show(400);
    try {
      const [[row]] = await pool.query('SELECT mat_khau_hash FROM tai_khoan WHERE id = ?', [req.user.id]);
      if (!(await pw.verify(cu, row.mat_khau_hash))) { errors.mat_khau_cu = 'Mật khẩu hiện tại không đúng.'; return show(400); }
      await pool.query('UPDATE tai_khoan SET mat_khau_hash = ?, phai_doi_mat_khau = 0 WHERE id = ?', [await pw.hash(moi), req.user.id]);
      // Đăng xuất mọi phiên khác của tài khoản này
      await pool.query("DELETE FROM sessions WHERE session_id <> ? AND data LIKE ?", [req.sessionID, `%"userId":${req.user.id},%`]);
      req.session.flash = { type: 'ok', msg: 'Đã đổi mật khẩu.' };
      res.redirect(homeOf(req.user.vai_tro));
    } catch (err) { next(err); }
  });

  // ---------------------------------------------------------- QUÊN MẬT KHẨU
  // Luôn trả cùng một câu trả lời dù tài khoản có tồn tại hay không, để kẻ dò
  // không biết tên đăng nhập hay email nào có thật. Email gửi ở nền nên thời gian
  // phản hồi cũng gần như nhau.
  const forgotLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.forgotRateLimit || 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).render('auth/quenmatkhau', {
      title: 'Quên mật khẩu', sent: false, phut: RESET_PHUT, taiKhoan: str(req.body.tai_khoan).slice(0, 150),
      error: 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau 15 phút.',
    }),
  });

  router.get('/quen-mat-khau', (req, res) => {
    res.render('auth/quenmatkhau', { title: 'Quên mật khẩu', sent: false, phut: RESET_PHUT, taiKhoan: '', error: null });
  });

  router.post('/quen-mat-khau', forgotLimiter, async (req, res, next) => {
    const taiKhoan = str(req.body.tai_khoan).slice(0, 150);
    if (!taiKhoan) {
      return res.status(400).render('auth/quenmatkhau', { title: 'Quên mật khẩu', sent: false, phut: RESET_PHUT, taiKhoan, error: 'Hãy nhập tên đăng nhập hoặc email.' });
    }
    try {
      const [[u]] = await pool.query(
        `SELECT id, ho_ten, email,
                (SELECT COUNT(*) FROM dat_lai_mat_khau d WHERE d.tai_khoan_id = tai_khoan.id AND d.created_at > NOW() - INTERVAL 1 HOUR) AS so_lan
           FROM tai_khoan WHERE (ten_dang_nhap = ? OR email = ?) AND trang_thai = 'hoat_dong' LIMIT 1`, [taiKhoan, taiKhoan]);
      if (u && u.so_lan < RESET_TOI_DA_MOI_GIO) {
        const token = crypto.randomBytes(32).toString('base64url');
        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          // Đường dẫn cũ chưa dùng hết hiệu lực khi có yêu cầu mới
          await conn.query('UPDATE dat_lai_mat_khau SET da_dung = 1 WHERE tai_khoan_id = ? AND da_dung = 0', [u.id]);
          // Chỉ lưu bản băm SHA-256 của mã: lộ CSDL cũng không dùng được đường dẫn
          await conn.query(`INSERT INTO dat_lai_mat_khau (tai_khoan_id, token_hash, het_han) VALUES (?, ?, NOW() + INTERVAL ${RESET_PHUT} MINUTE)`, [u.id, sha256(token)]);
          await conn.commit();
        } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
        const link = `${mailer.appUrl()}/dat-lai-mat-khau/${token}`;
        mailer.background(() => mailer.send({ to: u.email, ...mau.datLaiMatKhau({ hoTen: u.ho_ten, link, phut: RESET_PHUT }) }, { taiKhoanId: u.id, loai: 'dat_lai_mat_khau' }));
      }
      res.render('auth/quenmatkhau', { title: 'Quên mật khẩu', sent: true, phut: RESET_PHUT, taiKhoan: '', error: null });
    } catch (err) { next(err); }
  });

  // Tìm yêu cầu đặt lại còn hiệu lực theo mã trong đường dẫn
  async function findReset(token, conn = pool, lock = false) {
    if (!TOKEN_RE.test(token)) return null;
    const [[r]] = await conn.query(
      `SELECT d.id, d.tai_khoan_id, tk.ten_dang_nhap, tk.vai_tro
         FROM dat_lai_mat_khau d JOIN tai_khoan tk ON tk.id = d.tai_khoan_id
        WHERE d.token_hash = ? AND d.da_dung = 0 AND d.het_han > NOW() AND tk.trang_thai = 'hoat_dong'${lock ? ' FOR UPDATE' : ''}`, [sha256(token)]);
    return r || null;
  }

  router.get('/dat-lai-mat-khau/:token', async (req, res, next) => {
    try {
      const r = await findReset(req.params.token);
      res.status(r ? 200 : 400).render('auth/datlaimatkhau', {
        title: 'Đặt lại mật khẩu', hopLe: !!r, token: req.params.token, tenDangNhap: r ? r.ten_dang_nhap : '', errors: {},
      });
    } catch (err) { next(err); }
  });

  router.post('/dat-lai-mat-khau/:token', async (req, res, next) => {
    const token = req.params.token;
    const moi = typeof req.body.mat_khau_moi === 'string' ? req.body.mat_khau_moi : '';
    const nhapLai = typeof req.body.nhap_lai === 'string' ? req.body.nhap_lai : '';
    const errors = {};
    const p = passwordProblem(moi);
    if (p) errors.mat_khau_moi = p;
    if (moi !== nhapLai) errors.nhap_lai = 'Mật khẩu nhập lại không khớp.';
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // Khóa dòng để 2 yêu cầu cùng lúc không dùng được 1 mã hai lần
      const r = await findReset(token, conn, true);
      if (!r || Object.keys(errors).length) {
        await conn.rollback();
        return res.status(400).render('auth/datlaimatkhau', {
          title: 'Đặt lại mật khẩu', hopLe: !!r, token, tenDangNhap: r ? r.ten_dang_nhap : '', errors,
        });
      }
      await conn.query('UPDATE tai_khoan SET mat_khau_hash = ?, phai_doi_mat_khau = 0, dang_nhap_sai = 0, khoa_den = NULL WHERE id = ?', [await pw.hash(moi), r.tai_khoan_id]);
      await conn.query('UPDATE dat_lai_mat_khau SET da_dung = 1 WHERE tai_khoan_id = ?', [r.tai_khoan_id]);
      // Đăng xuất mọi phiên đang mở của tài khoản (phòng khi người khác đang dùng)
      await conn.query('DELETE FROM sessions WHERE data LIKE ?', [`%"userId":${r.tai_khoan_id},%`]);
      await conn.commit();
    } catch (err) { await conn.rollback(); return next(err); } finally { conn.release(); }
    req.session.flash = { type: 'ok', msg: 'Đã đặt mật khẩu mới. Hãy đăng nhập lại.' };
    res.redirect('/dang-nhap');
  });

  return router;
};
