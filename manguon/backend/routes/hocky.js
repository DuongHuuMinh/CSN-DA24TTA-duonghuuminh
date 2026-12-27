// =============================================================
// HỌC KỲ (chỉ Admin): danh sách, thêm, xóa.
// Học kỳ 1, 2, 3 (hè) theo năm học. Không xóa được học kỳ đã có lớp hoặc đợt khảo sát.
// =============================================================
const express = require('express');
const pool = require('../db');
const { isDuplicate, isReferenced } = require('../lib/dbErrors');
const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT hk.*, (SELECT COUNT(*) FROM lop_hoc_phan l WHERE l.hoc_ky_id = hk.id) AS so_lop,
              (SELECT COUNT(*) FROM dot_khao_sat d WHERE d.hoc_ky_id = hk.id) AS so_dot
         FROM hoc_ky hk ORDER BY nam_bat_dau DESC, ky DESC`);
    res.render('hocky/index', { title: 'Học kỳ', rows, form: { nam_bat_dau: new Date().getFullYear() }, errors: {} });
  } catch (err) { next(err); }
});

router.post('/them', async (req, res, next) => {
  const form = { ky: Number(req.body.ky), nam_bat_dau: Number(req.body.nam_bat_dau) };
  const errors = {};
  if (![1, 2, 3].includes(form.ky)) errors.ky = 'Học kỳ phải là 1, 2 hoặc 3.';
  if (!Number.isInteger(form.nam_bat_dau) || form.nam_bat_dau < 2000 || form.nam_bat_dau > 2100) errors.nam_bat_dau = 'Năm bắt đầu từ 2000 đến 2100.';
  try {
    if (!Object.keys(errors).length) {
      try {
        await pool.query('INSERT INTO hoc_ky (ky, nam_bat_dau) VALUES (?, ?)', [form.ky, form.nam_bat_dau]);
        req.session.flash = { type: 'ok', msg: `Đã thêm học kỳ ${form.ky} năm học ${form.nam_bat_dau}–${form.nam_bat_dau + 1}.` };
        return res.redirect('/hocky');
      } catch (err) {
        if (!isDuplicate(err)) throw err;
        errors.ky = 'Học kỳ này đã có.';
      }
    }
    const [rows] = await pool.query(
      `SELECT hk.*, (SELECT COUNT(*) FROM lop_hoc_phan l WHERE l.hoc_ky_id = hk.id) AS so_lop,
              (SELECT COUNT(*) FROM dot_khao_sat d WHERE d.hoc_ky_id = hk.id) AS so_dot
         FROM hoc_ky hk ORDER BY nam_bat_dau DESC, ky DESC`);
    res.status(400).render('hocky/index', { title: 'Học kỳ', rows, form, errors });
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/xoa', async (req, res, next) => {
  try {
    const [r] = await pool.query('DELETE FROM hoc_ky WHERE id = ?', [req.params.id]);
    req.session.flash = r.affectedRows ? { type: 'ok', msg: 'Đã xóa học kỳ.' } : { type: 'err', msg: 'Học kỳ không tồn tại.' };
    res.redirect('/hocky');
  } catch (err) {
    if (isReferenced(err)) {
      req.session.flash = { type: 'err', msg: 'Không xóa được: học kỳ đã có lớp học phần hoặc đợt khảo sát.' };
      return res.redirect('/hocky');
    }
    next(err);
  }
});

module.exports = router;
