// =============================================================
// TÀI KHOẢN CỦA TÔI (mọi vai trò)
//  GET  /tai-khoan   xem thông tin
//  POST /tai-khoan   sửa email, số điện thoại (họ tên, MSSV, lớp chỉ Admin sửa)
// =============================================================
const express = require('express');
const pool = require('../db');
const { str, EMAIL_RE, PHONE_RE } = require('../lib/validate');
const { isDuplicate } = require('../lib/dbErrors');
const router = express.Router();

async function profile(user) {
  if (user.vai_tro === 'sinh_vien') {
    const [[sv]] = await pool.query('SELECT mssv, lop_sinh_hoat FROM sinh_vien WHERE id = ?', [user.sinh_vien_id]);
    return sv || {};
  }
  if (user.vai_tro === 'giang_vien') {
    const [[gv]] = await pool.query('SELECT ma_gv, hoc_vi FROM giang_vien WHERE id = ?', [user.giang_vien_id]);
    return gv || {};
  }
  return {};
}

router.get('/', async (req, res, next) => {
  try {
    res.render('taikhoan/index', { title: 'Tài khoản', hs: await profile(req.user), form: req.user, errors: {} });
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  const form = { email: str(req.body.email).toLowerCase(), so_dien_thoai: str(req.body.so_dien_thoai) || null };
  const errors = {};
  if (!EMAIL_RE.test(form.email) || form.email.length > 150) errors.email = 'Email không hợp lệ.';
  if (form.so_dien_thoai && !PHONE_RE.test(form.so_dien_thoai)) errors.so_dien_thoai = 'Số điện thoại gồm 9–15 chữ số.';
  try {
    if (!Object.keys(errors).length) {
      try {
        await pool.query('UPDATE tai_khoan SET email = ?, so_dien_thoai = ? WHERE id = ?', [form.email, form.so_dien_thoai, req.user.id]);
        req.session.flash = { type: 'ok', msg: 'Đã lưu thông tin liên hệ.' };
        return res.redirect('/tai-khoan');
      } catch (err) {
        if (!isDuplicate(err)) throw err;
        errors.email = 'Email này đã được tài khoản khác sử dụng.';
      }
    }
    res.status(400).render('taikhoan/index', { title: 'Tài khoản', hs: await profile(req.user), form: { ...req.user, ...form }, errors });
  } catch (err) { next(err); }
});

module.exports = router;
