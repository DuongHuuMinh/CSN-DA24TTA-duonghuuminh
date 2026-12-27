// Bảng điều khiển của Admin: số liệu đếm trực tiếp từ CSDL.
const express = require('express');
const pool = require('../db');
const mailer = require('../lib/mailer');
const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const [[dem]] = await pool.query(`
      SELECT (SELECT COUNT(*) FROM mon_hoc) AS mon_hoc,
             (SELECT COUNT(*) FROM giang_vien) AS giang_vien,
             (SELECT COUNT(*) FROM sinh_vien) AS sinh_vien,
             (SELECT COUNT(*) FROM lop_hoc_phan) AS lop_hoc_phan`);
    // Đợt đang mở và còn hạn, kèm số lượt đã nộp / số lượt cần nộp
    const [dots] = await pool.query(`
      SELECT d.id, d.ten, d.han_chot,
             (SELECT COUNT(*) FROM dot_lop dl JOIN dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = dl.lop_hoc_phan_id
               WHERE dl.dot_khao_sat_id = d.id) AS can_nop,
             (SELECT COUNT(*) FROM luot_khao_sat l WHERE l.dot_khao_sat_id = d.id) AS da_nop
        FROM dot_khao_sat d
       WHERE d.trang_thai = 'dang_mo' AND NOW() BETWEEN d.ngay_bat_dau AND d.han_chot
       ORDER BY d.han_chot`);
    const [[{ n: loiEmail7Ngay }]] = await pool.query("SELECT COUNT(*) n FROM nhat_ky_email WHERE trang_thai = 'loi' AND created_at > NOW() - INTERVAL 7 DAY");
    res.render('admin/index', { title: 'Bảng điều khiển', dem, dots, mailMode: mailer.mode(), loiEmail7Ngay });
  } catch (err) { next(err); }
});

// Kiểm tra cấu hình email: kết nối và đăng nhập thử máy chủ SMTP (transporter.verify của Nodemailer)
router.post('/kiem-tra-email', async (req, res, next) => {
  try {
    const kq = await mailer.verify();
    req.session.flash = { type: kq.ok ? 'ok' : 'err', msg: kq.message };
    res.redirect('/admin');
  } catch (err) { next(err); }
});

module.exports = router;
