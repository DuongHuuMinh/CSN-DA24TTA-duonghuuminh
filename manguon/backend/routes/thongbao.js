// THÔNG BÁO của người đang đăng nhập (sinh viên, giảng viên).
// Mở trang thì các thông báo mới được đánh dấu là đã xem.
const express = require('express');
const pool = require('../db');
const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, tieu_de, noi_dung, da_xem, created_at FROM thong_bao WHERE tai_khoan_id = ? ORDER BY created_at DESC, id DESC LIMIT 100',
      [req.user.id]);
    await pool.query('UPDATE thong_bao SET da_xem = 1 WHERE tai_khoan_id = ? AND da_xem = 0', [req.user.id]);
    res.locals.nav.unread = 0;
    res.render('thongbao/index', { title: 'Thông báo', rows });
  } catch (err) { next(err); }
});

module.exports = router;
