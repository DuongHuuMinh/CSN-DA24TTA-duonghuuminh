// =============================================================
// QUẢN LÝ GIẢNG VIÊN (chỉ Admin). Mỗi giảng viên có 1 tài khoản đăng nhập.
//  GET  /giangvien                 danh sách, tìm kiếm, phân trang
//  GET  /giangvien/them            form thêm (tạo luôn tài khoản)
//  POST /giangvien/them
//  GET  /giangvien/:id             chi tiết + các lớp đang dạy
//  GET  /giangvien/:id/sua         form sửa
//  POST /giangvien/:id/sua
//  POST /giangvien/:id/mat-khau    đặt lại mật khẩu (buộc đổi khi đăng nhập)
//  POST /giangvien/:id/khoa        khóa / mở khóa tài khoản
//  POST /giangvien/:id/xoa         xóa (bị chặn nếu đang có lớp học phần)
// =============================================================
const express = require('express');
const pool = require('../db');
const pw = require('../lib/password');
const { str, USERNAME_RE } = require('../lib/validate');
const { isDuplicate, isReferenced, dupKey } = require('../lib/dbErrors');
const acc = require('../lib/accounts');
const { render404 } = require('../middleware/errors');
const router = express.Router();

const HOC_VI = ['CN.', 'KS.', 'ThS.', 'TS.', 'PGS.TS.', 'GS.TS.'];
const PAGE_SIZE = 10;

function validate(body, isNew) {
  const errors = {};
  const data = acc.validatePerson(body, errors);
  data.ma_gv = str(body.ma_gv).toUpperCase();
  data.hoc_vi = HOC_VI.includes(body.hoc_vi) ? body.hoc_vi : null;
  if (!/^[A-Z0-9]{2,20}$/.test(data.ma_gv)) errors.ma_gv = 'Mã giảng viên gồm 2–20 chữ cái/số, không dấu.';
  if (body.hoc_vi && !data.hoc_vi) errors.hoc_vi = 'Học vị không hợp lệ.';
  if (isNew) {
    data.ten_dang_nhap = str(body.ten_dang_nhap) || data.ma_gv.toLowerCase();
    if (!USERNAME_RE.test(data.ten_dang_nhap)) errors.ten_dang_nhap = 'Tên đăng nhập 3–50 ký tự: chữ, số, dấu chấm, gạch.';
    data.mat_khau = acc.validateNewPassword(body, errors);
  }
  return { data, errors };
}

async function findById(id) {
  const [rows] = await pool.query(
    `SELECT gv.id, gv.ma_gv, gv.hoc_vi, gv.tai_khoan_id, tk.ten_dang_nhap, tk.ho_ten, tk.email,
            tk.so_dien_thoai, tk.trang_thai, tk.lan_dang_nhap_cuoi
       FROM giang_vien gv JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id WHERE gv.id = ?`, [id]);
  return rows[0];
}

router.get('/', async (req, res, next) => {
  try {
    const q = str(req.query.q);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const where = q ? 'WHERE (gv.ma_gv LIKE ? OR tk.ho_ten LIKE ? OR tk.email LIKE ?)' : '';
    const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) total FROM giang_vien gv JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id ${where}`, params);
    const [rows] = await pool.query(
      `SELECT gv.id, gv.ma_gv, gv.hoc_vi, tk.ho_ten, tk.email, tk.trang_thai,
              (SELECT COUNT(*) FROM lop_hoc_phan l WHERE l.giang_vien_id = gv.id) AS so_lop
         FROM giang_vien gv JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id ${where}
        ORDER BY gv.ma_gv LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]);
    res.render('giangvien/index', { title: 'Quản lý giảng viên', rows, total, q, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });
  } catch (err) { next(err); }
});

const showForm = (res, status, gv, errors, isNew) => res.status(status).render('giangvien/form', {
  title: isNew ? 'Thêm giảng viên' : 'Sửa giảng viên', gv, errors, HOC_VI, isNew,
  action: isNew ? '/giangvien/them' : `/giangvien/${gv.id}/sua`,
});

router.get('/them', (req, res) => showForm(res, 200, { hoc_vi: 'ThS.' }, {}, true));

router.post('/them', async (req, res, next) => {
  const { data, errors } = validate(req.body, true);
  if (Object.keys(errors).length) return showForm(res, 400, data, errors, true);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [r] = await conn.query(
      `INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email, so_dien_thoai, phai_doi_mat_khau)
       VALUES (?, ?, 'giang_vien', ?, ?, ?, 1)`,
      [data.ten_dang_nhap, await pw.hash(data.mat_khau), data.ho_ten, data.email, data.so_dien_thoai]);
    await conn.query('INSERT INTO giang_vien (ma_gv, hoc_vi, tai_khoan_id) VALUES (?, ?, ?)', [data.ma_gv, data.hoc_vi, r.insertId]);
    await conn.commit();
    req.session.flash = { type: 'ok', msg: `Đã thêm giảng viên ${data.ho_ten}. Tên đăng nhập: ${data.ten_dang_nhap}.` };
    res.redirect('/giangvien');
  } catch (err) {
    await conn.rollback();
    if (isDuplicate(err)) {
      const [f, m] = acc.dupMessage(dupKey(err));
      return showForm(res, 400, data, { [f]: m }, true);
    }
    next(err);
  } finally { conn.release(); }
});

router.get('/:id(\\d+)', async (req, res, next) => {
  try {
    const gv = await findById(req.params.id);
    if (!gv) return render404(res, 'Giảng viên không tồn tại.');
    const [lops] = await pool.query(
      `SELECT l.id, l.ma_lop_hp, m.ten_mon, hk.ky, hk.nam_bat_dau,
              (SELECT COUNT(*) FROM dang_ky_hoc_phan dk WHERE dk.lop_hoc_phan_id = l.id) AS si_so
         FROM lop_hoc_phan l JOIN mon_hoc m ON m.id = l.mon_hoc_id JOIN hoc_ky hk ON hk.id = l.hoc_ky_id
        WHERE l.giang_vien_id = ? ORDER BY hk.nam_bat_dau DESC, hk.ky DESC, l.ma_lop_hp`, [gv.id]);
    res.render('giangvien/show', { title: gv.ho_ten, gv, lops, errors: {} });
  } catch (err) { next(err); }
});

router.get('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const gv = await findById(req.params.id);
    if (!gv) return render404(res, 'Giảng viên không tồn tại.');
    showForm(res, 200, gv, {}, false);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const gv = await findById(req.params.id);
    if (!gv) return render404(res, 'Giảng viên không tồn tại.');
    const { data, errors } = validate(req.body, false);
    data.id = gv.id; data.ten_dang_nhap = gv.ten_dang_nhap;
    if (Object.keys(errors).length) return showForm(res, 400, data, errors, false);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('UPDATE giang_vien SET ma_gv = ?, hoc_vi = ? WHERE id = ?', [data.ma_gv, data.hoc_vi, gv.id]);
      await conn.query('UPDATE tai_khoan SET ho_ten = ?, email = ?, so_dien_thoai = ? WHERE id = ?',
        [data.ho_ten, data.email, data.so_dien_thoai, gv.tai_khoan_id]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      if (isDuplicate(err)) {
        const [f, m] = acc.dupMessage(dupKey(err));
        return showForm(res, 400, data, { [f]: m }, false);
      }
      throw err;
    } finally { conn.release(); }
    req.session.flash = { type: 'ok', msg: 'Đã lưu thay đổi.' };
    res.redirect(`/giangvien/${gv.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/mat-khau', async (req, res, next) => {
  try {
    const gv = await findById(req.params.id);
    if (!gv) return render404(res, 'Giảng viên không tồn tại.');
    const errors = {};
    const p = acc.validateNewPassword(req.body, errors);
    if (Object.keys(errors).length) {
      req.session.flash = { type: 'err', msg: errors.mat_khau };
      return res.redirect(`/giangvien/${gv.id}`);
    }
    await acc.resetPassword(gv.tai_khoan_id, p);
    req.session.flash = { type: 'ok', msg: 'Đã đặt lại mật khẩu. Giảng viên phải đổi mật khẩu khi đăng nhập.' };
    res.redirect(`/giangvien/${gv.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/khoa', async (req, res, next) => {
  try {
    const gv = await findById(req.params.id);
    if (!gv) return render404(res, 'Giảng viên không tồn tại.');
    const khoa = gv.trang_thai === 'hoat_dong';
    await acc.setLocked(gv.tai_khoan_id, khoa);
    req.session.flash = { type: 'ok', msg: khoa ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.' };
    res.redirect(`/giangvien/${gv.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/xoa', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const gv = await findById(req.params.id);
    if (!gv) return render404(res, 'Giảng viên không tồn tại.');
    await conn.beginTransaction();
    await conn.query('DELETE FROM giang_vien WHERE id = ?', [gv.id]);
    await conn.query('DELETE FROM tai_khoan WHERE id = ?', [gv.tai_khoan_id]);
    await acc.killSessions(gv.tai_khoan_id, conn);
    await conn.commit();
    req.session.flash = { type: 'ok', msg: `Đã xóa giảng viên ${gv.ho_ten}.` };
    res.redirect('/giangvien');
  } catch (err) {
    await conn.rollback();
    if (isReferenced(err)) {
      req.session.flash = { type: 'err', msg: 'Không xóa được: giảng viên đang phụ trách lớp học phần. Có thể khóa tài khoản thay vì xóa.' };
      return res.redirect(`/giangvien/${req.params.id}`);
    }
    next(err);
  } finally { conn.release(); }
});

module.exports = router;
