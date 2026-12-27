// =============================================================
// GỬI LIÊN HỆ (sinh viên, giảng viên) và XỬ LÝ LIÊN HỆ (Admin)
//  GET/POST /lien-he               người dùng gửi và xem liên hệ của mình
//  GET      /lienhe?tt=            Admin: danh sách theo trạng thái
//  GET/POST /lienhe/:id            Admin: xem và trả lời (chuyển sang "Đã xử lý")
// =============================================================
const express = require('express');
const pool = require('../db');
const { str, toId } = require('../lib/validate');
const tb = require('../lib/thongbao');
const { render404 } = require('../middleware/errors');

const LOAI = {
  sai_thong_tin: 'Sai thông tin môn học / giảng viên',
  loi_khao_sat: 'Lỗi khi làm khảo sát',
  thieu_mon: 'Thiếu môn trong danh sách',
  khac: 'Khác',
};
const MAX = 1000;

// ---------- Phía người gửi ----------
const user = express.Router();

async function myList(taiKhoanId) {
  const [rows] = await pool.query(
    'SELECT id, loai, noi_dung, trang_thai, phan_hoi, created_at, xu_ly_luc FROM lien_he WHERE tai_khoan_id = ? ORDER BY created_at DESC, id DESC',
    [taiKhoanId]);
  return rows;
}

user.get('/', async (req, res, next) => {
  try {
    res.render('lienhe/index', { title: 'Gửi liên hệ', rows: await myList(req.user.id), LOAI, form: { loai: 'sai_thong_tin', noi_dung: '' }, errors: {} });
  } catch (err) { next(err); }
});

user.post('/', async (req, res, next) => {
  try {
    const form = { loai: req.body.loai, noi_dung: str(req.body.noi_dung) };
    const errors = {};
    if (!LOAI[form.loai]) errors.loai = 'Hãy chọn loại liên hệ.';
    if (form.noi_dung.length < 10) errors.noi_dung = 'Nội dung ít nhất 10 ký tự.';
    else if (form.noi_dung.length > MAX) errors.noi_dung = `Nội dung tối đa ${MAX} ký tự.`;
    if (Object.keys(errors).length) {
      return res.status(400).render('lienhe/index', { title: 'Gửi liên hệ', rows: await myList(req.user.id), LOAI, form, errors });
    }
    await pool.query('INSERT INTO lien_he (tai_khoan_id, loai, noi_dung) VALUES (?, ?, ?)', [req.user.id, form.loai, form.noi_dung]);
    req.session.flash = { type: 'ok', msg: 'Đã gửi liên hệ. Phản hồi sẽ hiện ở đây và trong mục Thông báo.' };
    res.redirect('/lien-he');
  } catch (err) { next(err); }
});

// ---------- Phía Admin ----------
const admin = express.Router();

admin.get('/', async (req, res, next) => {
  try {
    const tt = req.query.tt === 'da_xu_ly' ? 'da_xu_ly' : 'dang_xu_ly';
    const [rows] = await pool.query(
      `SELECT lh.id, lh.loai, lh.noi_dung, lh.created_at, lh.xu_ly_luc, tk.ho_ten, tk.vai_tro, tk.ten_dang_nhap
         FROM lien_he lh JOIN tai_khoan tk ON tk.id = lh.tai_khoan_id
        WHERE lh.trang_thai = ? ORDER BY lh.created_at ${tt === 'dang_xu_ly' ? 'ASC' : 'DESC'} LIMIT 200`, [tt]);
    const [[dem]] = await pool.query(
      "SELECT SUM(trang_thai = 'dang_xu_ly') AS dang, SUM(trang_thai = 'da_xu_ly') AS xong FROM lien_he");
    res.render('lienhe/admin-index', { title: 'Liên hệ', rows, tt, LOAI, dem: { dang: Number(dem.dang) || 0, xong: Number(dem.xong) || 0 } });
  } catch (err) { next(err); }
});

async function findOne(id) {
  const [rows] = await pool.query(
    `SELECT lh.*, tk.ho_ten, tk.email, tk.vai_tro, tk.ten_dang_nhap, xl.ho_ten AS nguoi_xu_ly
       FROM lien_he lh JOIN tai_khoan tk ON tk.id = lh.tai_khoan_id
       LEFT JOIN tai_khoan xl ON xl.id = lh.nguoi_xu_ly_id WHERE lh.id = ?`, [id]);
  return rows[0];
}

admin.get('/:id(\\d+)', async (req, res, next) => {
  try {
    const lh = await findOne(req.params.id);
    if (!lh) return render404(res, 'Liên hệ không tồn tại.');
    res.render('lienhe/admin-show', { title: 'Xử lý liên hệ', lh, LOAI, phanHoi: '', errors: {} });
  } catch (err) { next(err); }
});

admin.post('/:id(\\d+)', async (req, res, next) => {
  try {
    const lh = await findOne(req.params.id);
    if (!lh) return render404(res, 'Liên hệ không tồn tại.');
    const phanHoi = str(req.body.phan_hoi);
    const errors = {};
    if (lh.trang_thai === 'da_xu_ly') errors.phan_hoi = 'Liên hệ này đã được xử lý.';
    else if (phanHoi.length < 2) errors.phan_hoi = 'Hãy nhập nội dung phản hồi.';
    else if (phanHoi.length > MAX) errors.phan_hoi = `Phản hồi tối đa ${MAX} ký tự.`;
    if (Object.keys(errors).length) return res.status(400).render('lienhe/admin-show', { title: 'Xử lý liên hệ', lh, LOAI, phanHoi, errors });

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.query(
        `UPDATE lien_he SET trang_thai = 'da_xu_ly', phan_hoi = ?, nguoi_xu_ly_id = ?, xu_ly_luc = NOW()
          WHERE id = ? AND trang_thai = 'dang_xu_ly'`, [phanHoi, req.user.id, lh.id]);
      if (r.affectedRows) {
        const tom = lh.noi_dung.length > 60 ? lh.noi_dung.slice(0, 60) + '…' : lh.noi_dung;
        await tb.toAccount(lh.tai_khoan_id, 'Liên hệ của bạn đã được xử lý', `"${tom}" · Phản hồi: ${phanHoi}`.slice(0, 500), conn);
      }
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; } finally { conn.release(); }
    req.session.flash = { type: 'ok', msg: 'Đã trả lời và chuyển liên hệ sang "Đã xử lý". Người gửi nhận được thông báo.' };
    res.redirect('/lienhe');
  } catch (err) { next(err); }
});

module.exports = { user, admin, LOAI };
