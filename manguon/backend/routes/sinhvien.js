// =============================================================
// QUẢN LÝ SINH VIÊN (chỉ Admin). Tên đăng nhập của sinh viên là MSSV.
//  GET  /sinhvien                  danh sách, tìm theo MSSV/tên/email, lọc lớp
//  GET  /sinhvien/them, POST       thêm 1 sinh viên
//  GET  /sinhvien/nhap, POST       nhập nhiều sinh viên từ file CSV
//  GET  /sinhvien/:id              chi tiết + các lớp học phần đã đăng ký
//  GET  /sinhvien/:id/sua, POST    sửa
//  POST /sinhvien/:id/mat-khau     đặt lại mật khẩu
//  POST /sinhvien/:id/khoa         khóa / mở khóa
//  POST /sinhvien/:id/xoa          xóa (bị chặn nếu đã nộp phiếu khảo sát)
// =============================================================
const express = require('express');
const { parse } = require('csv-parse/sync');
const pool = require('../db');
const pw = require('../lib/password');
const { str, EMAIL_RE, PHONE_RE } = require('../lib/validate');
const { isDuplicate, isReferenced, dupKey } = require('../lib/dbErrors');
const acc = require('../lib/accounts');
const { render404 } = require('../middleware/errors');
const router = express.Router();

const PAGE_SIZE = 15;
const MSSV_RE = /^[0-9A-Za-z]{5,20}$/;
const LOP_RE = /^[0-9A-Za-z]{2,20}$/;
const MAX_IMPORT = 1000;

function validate(body, isNew) {
  const errors = {};
  const data = acc.validatePerson(body, errors);
  data.mssv = str(body.mssv).toUpperCase();
  data.lop_sinh_hoat = str(body.lop_sinh_hoat).toUpperCase();
  if (!MSSV_RE.test(data.mssv)) errors.mssv = 'MSSV gồm 5–20 chữ số hoặc chữ cái.';
  if (!LOP_RE.test(data.lop_sinh_hoat)) errors.lop_sinh_hoat = 'Lớp sinh hoạt gồm 2–20 chữ cái/số, ví dụ DA24TTA.';
  if (isNew) data.mat_khau = acc.validateNewPassword(body, errors);
  return { data, errors };
}

async function findById(id) {
  const [rows] = await pool.query(
    `SELECT sv.id, sv.mssv, sv.lop_sinh_hoat, sv.tai_khoan_id, tk.ten_dang_nhap, tk.ho_ten, tk.email,
            tk.so_dien_thoai, tk.trang_thai, tk.lan_dang_nhap_cuoi
       FROM sinh_vien sv JOIN tai_khoan tk ON tk.id = sv.tai_khoan_id WHERE sv.id = ?`, [id]);
  return rows[0];
}

router.get('/', async (req, res, next) => {
  try {
    const q = str(req.query.q);
    const lop = str(req.query.lop);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const where = []; const params = [];
    if (q) { where.push('(sv.mssv LIKE ? OR tk.ho_ten LIKE ? OR tk.email LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    if (lop) { where.push('sv.lop_sinh_hoat = ?'); params.push(lop); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) total FROM sinh_vien sv JOIN tai_khoan tk ON tk.id = sv.tai_khoan_id ${w}`, params);
    const [rows] = await pool.query(
      `SELECT sv.id, sv.mssv, sv.lop_sinh_hoat, tk.ho_ten, tk.email, tk.trang_thai
         FROM sinh_vien sv JOIN tai_khoan tk ON tk.id = sv.tai_khoan_id ${w}
        ORDER BY sv.lop_sinh_hoat, sv.mssv LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]);
    const [lops] = await pool.query('SELECT DISTINCT lop_sinh_hoat FROM sinh_vien ORDER BY lop_sinh_hoat');
    res.render('sinhvien/index', {
      title: 'Quản lý sinh viên', rows, total, q, lop, page,
      lops: lops.map((r) => r.lop_sinh_hoat), pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    });
  } catch (err) { next(err); }
});

const showForm = (res, status, sv, errors, isNew) => res.status(status).render('sinhvien/form', {
  title: isNew ? 'Thêm sinh viên' : 'Sửa sinh viên', sv, errors, isNew,
  action: isNew ? '/sinhvien/them' : `/sinhvien/${sv.id}/sua`,
});

router.get('/them', (req, res) => showForm(res, 200, {}, {}, true));

router.post('/them', async (req, res, next) => {
  const { data, errors } = validate(req.body, true);
  if (Object.keys(errors).length) return showForm(res, 400, data, errors, true);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [r] = await conn.query(
      `INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email, so_dien_thoai, phai_doi_mat_khau)
       VALUES (?, ?, 'sinh_vien', ?, ?, ?, 1)`,
      [data.mssv, await pw.hash(data.mat_khau), data.ho_ten, data.email, data.so_dien_thoai]);
    await conn.query('INSERT INTO sinh_vien (mssv, lop_sinh_hoat, tai_khoan_id) VALUES (?, ?, ?)', [data.mssv, data.lop_sinh_hoat, r.insertId]);
    await conn.commit();
    req.session.flash = { type: 'ok', msg: `Đã thêm sinh viên ${data.ho_ten}. Tên đăng nhập: ${data.mssv}.` };
    res.redirect('/sinhvien');
  } catch (err) {
    await conn.rollback();
    if (isDuplicate(err)) {
      let [f, m] = acc.dupMessage(dupKey(err));
      if (f === 'ten_dang_nhap') [f, m] = ['mssv', 'MSSV này đã được dùng làm tên đăng nhập.'];
      return showForm(res, 400, data, { [f]: m }, true);
    }
    next(err);
  } finally { conn.release(); }
});

// ---------- NHẬP CSV ----------
// Dòng đầu là tiêu đề: mssv,ho_ten,email,lop_sinh_hoat,so_dien_thoai (cột cuối không bắt buộc).
// Kiểm tra toàn bộ file trước; chỉ cần 1 dòng lỗi là không nhập dòng nào.
const COLS = ['mssv', 'ho_ten', 'email', 'lop_sinh_hoat'];

function checkCsv(text) {
  const problems = [];
  let records;
  try {
    records = parse(text.replace(/^\uFEFF/, ''), { columns: (h) => h.map((c) => c.trim().toLowerCase()), skip_empty_lines: true, trim: true, bom: true });
  } catch (e) {
    return { problems: [`File CSV sai định dạng: ${e.message.split('\n')[0]}`], rows: [] };
  }
  if (!records.length) return { problems: ['File không có dòng dữ liệu nào.'], rows: [] };
  const missing = COLS.filter((c) => !(c in records[0]));
  if (missing.length) return { problems: [`Thiếu cột: ${missing.join(', ')}. Dòng đầu phải là: mssv,ho_ten,email,lop_sinh_hoat,so_dien_thoai`], rows: [] };
  if (records.length > MAX_IMPORT) return { problems: [`Mỗi lần nhập tối đa ${MAX_IMPORT} sinh viên.`], rows: [] };

  const seenMssv = new Map(); const seenEmail = new Map();
  const rows = records.map((r, i) => {
    const line = i + 2;
    const row = {
      line, mssv: (r.mssv || '').toUpperCase(), ho_ten: (r.ho_ten || '').replace(/\s+/g, ' '),
      email: (r.email || '').toLowerCase(), lop_sinh_hoat: (r.lop_sinh_hoat || '').toUpperCase(), so_dien_thoai: r.so_dien_thoai || null,
    };
    const e = [];
    if (!MSSV_RE.test(row.mssv)) e.push('MSSV không hợp lệ');
    if (row.ho_ten.length < 2 || row.ho_ten.length > 100) e.push('họ tên 2–100 ký tự');
    if (!EMAIL_RE.test(row.email) || row.email.length > 150) e.push('email không hợp lệ');
    if (!LOP_RE.test(row.lop_sinh_hoat)) e.push('lớp sinh hoạt không hợp lệ');
    if (row.so_dien_thoai && !PHONE_RE.test(row.so_dien_thoai)) e.push('số điện thoại không hợp lệ');
    if (seenMssv.has(row.mssv)) e.push(`trùng MSSV với dòng ${seenMssv.get(row.mssv)}`); else seenMssv.set(row.mssv, line);
    if (seenEmail.has(row.email)) e.push(`trùng email với dòng ${seenEmail.get(row.email)}`); else seenEmail.set(row.email, line);
    if (e.length) problems.push(`Dòng ${line}: ${e.join('; ')}.`);
    return row;
  });
  return { problems, rows };
}

const showImport = (res, status, extra = {}) => res.status(status).render('sinhvien/nhap', {
  title: 'Nhập sinh viên từ CSV', csv: '', problems: [], errors: {}, ...extra,
});

router.get('/nhap', (req, res) => showImport(res, 200));

router.post('/nhap', async (req, res, next) => {
  const csv = typeof req.body.csv === 'string' ? req.body.csv : '';
  const errors = {};
  const matKhau = acc.validateNewPassword(req.body, errors);
  if (!csv.trim()) errors.csv = 'Hãy chọn file CSV hoặc dán nội dung vào ô.';
  if (Object.keys(errors).length) return showImport(res, 400, { csv, errors });

  const { problems, rows } = checkCsv(csv);
  if (problems.length) return showImport(res, 400, { csv, problems });
  try {
    // Đối chiếu với dữ liệu đã có trong CSDL
    const [exist] = await pool.query(
      `SELECT ten_dang_nhap, email FROM tai_khoan WHERE ten_dang_nhap IN (?) OR email IN (?)`,
      [rows.map((r) => r.mssv), rows.map((r) => r.email)]);
    const users = new Set(exist.map((x) => x.ten_dang_nhap.toUpperCase()));
    const emails = new Set(exist.map((x) => x.email.toLowerCase()));
    rows.forEach((r) => {
      if (users.has(r.mssv)) problems.push(`Dòng ${r.line}: MSSV ${r.mssv} đã có trong hệ thống.`);
      if (emails.has(r.email)) problems.push(`Dòng ${r.line}: email ${r.email} đã có trong hệ thống.`);
    });
    if (problems.length) return showImport(res, 400, { csv, problems });

    // Cả lô dùng chung mật khẩu ban đầu, mọi tài khoản đều bị buộc đổi khi đăng nhập lần đầu
    const hash = await pw.hash(matKhau);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      for (const r of rows) {
        const [t] = await conn.query(
          `INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email, so_dien_thoai, phai_doi_mat_khau)
           VALUES (?, ?, 'sinh_vien', ?, ?, ?, 1)`, [r.mssv, hash, r.ho_ten, r.email, r.so_dien_thoai]);
        await conn.query('INSERT INTO sinh_vien (mssv, lop_sinh_hoat, tai_khoan_id) VALUES (?, ?, ?)', [r.mssv, r.lop_sinh_hoat, t.insertId]);
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      if (isDuplicate(err)) return showImport(res, 400, { csv, problems: ['Dữ liệu vừa bị trùng với một tài khoản khác. Không có dòng nào được nhập, hãy thử lại.'] });
      throw err;
    } finally { conn.release(); }
    req.session.flash = { type: 'ok', msg: `Đã nhập ${rows.length} sinh viên.` };
    res.redirect('/sinhvien');
  } catch (err) { next(err); }
});

router.get('/:id(\\d+)', async (req, res, next) => {
  try {
    const sv = await findById(req.params.id);
    if (!sv) return render404(res, 'Sinh viên không tồn tại.');
    const [lops] = await pool.query(
      `SELECT l.id, l.ma_lop_hp, m.ten_mon, tk.ho_ten AS giang_vien, hk.ky, hk.nam_bat_dau
         FROM dang_ky_hoc_phan dk JOIN lop_hoc_phan l ON l.id = dk.lop_hoc_phan_id
         JOIN mon_hoc m ON m.id = l.mon_hoc_id JOIN hoc_ky hk ON hk.id = l.hoc_ky_id
         JOIN giang_vien gv ON gv.id = l.giang_vien_id JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id
        WHERE dk.sinh_vien_id = ? ORDER BY hk.nam_bat_dau DESC, hk.ky DESC, l.ma_lop_hp`, [sv.id]);
    res.render('sinhvien/show', { title: sv.ho_ten, sv, lops });
  } catch (err) { next(err); }
});

router.get('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const sv = await findById(req.params.id);
    if (!sv) return render404(res, 'Sinh viên không tồn tại.');
    showForm(res, 200, sv, {}, false);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const sv = await findById(req.params.id);
    if (!sv) return render404(res, 'Sinh viên không tồn tại.');
    const { data, errors } = validate(req.body, false);
    data.id = sv.id;
    if (Object.keys(errors).length) return showForm(res, 400, data, errors, false);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // MSSV cũng là tên đăng nhập nên đổi cả hai
      await conn.query('UPDATE sinh_vien SET mssv = ?, lop_sinh_hoat = ? WHERE id = ?', [data.mssv, data.lop_sinh_hoat, sv.id]);
      await conn.query('UPDATE tai_khoan SET ten_dang_nhap = ?, ho_ten = ?, email = ?, so_dien_thoai = ? WHERE id = ?',
        [data.mssv, data.ho_ten, data.email, data.so_dien_thoai, sv.tai_khoan_id]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      if (isDuplicate(err)) {
        let [f, m] = acc.dupMessage(dupKey(err));
        if (f === 'ten_dang_nhap') [f, m] = ['mssv', 'MSSV này đã được dùng làm tên đăng nhập.'];
        return showForm(res, 400, data, { [f]: m }, false);
      }
      throw err;
    } finally { conn.release(); }
    req.session.flash = { type: 'ok', msg: 'Đã lưu thay đổi.' };
    res.redirect(`/sinhvien/${sv.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/mat-khau', async (req, res, next) => {
  try {
    const sv = await findById(req.params.id);
    if (!sv) return render404(res, 'Sinh viên không tồn tại.');
    const errors = {};
    const p = acc.validateNewPassword(req.body, errors);
    if (errors.mat_khau) {
      req.session.flash = { type: 'err', msg: errors.mat_khau };
    } else {
      await acc.resetPassword(sv.tai_khoan_id, p);
      req.session.flash = { type: 'ok', msg: 'Đã đặt lại mật khẩu. Sinh viên phải đổi mật khẩu khi đăng nhập.' };
    }
    res.redirect(`/sinhvien/${sv.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/khoa', async (req, res, next) => {
  try {
    const sv = await findById(req.params.id);
    if (!sv) return render404(res, 'Sinh viên không tồn tại.');
    const khoa = sv.trang_thai === 'hoat_dong';
    await acc.setLocked(sv.tai_khoan_id, khoa);
    req.session.flash = { type: 'ok', msg: khoa ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.' };
    res.redirect(`/sinhvien/${sv.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/xoa', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const sv = await findById(req.params.id);
    if (!sv) return render404(res, 'Sinh viên không tồn tại.');
    await conn.beginTransaction();
    // Đăng ký học phần tự xóa theo (CASCADE). Nếu SV đã nộp phiếu, luot_khao_sat chặn lại.
    await conn.query('DELETE FROM dang_ky_hoc_phan WHERE sinh_vien_id = ?', [sv.id]);
    await conn.query('DELETE FROM sinh_vien WHERE id = ?', [sv.id]);
    await conn.query('DELETE FROM tai_khoan WHERE id = ?', [sv.tai_khoan_id]);
    await acc.killSessions(sv.tai_khoan_id, conn);
    await conn.commit();
    req.session.flash = { type: 'ok', msg: `Đã xóa sinh viên ${sv.ho_ten}.` };
    res.redirect('/sinhvien');
  } catch (err) {
    await conn.rollback();
    if (isReferenced(err)) {
      req.session.flash = { type: 'err', msg: 'Không xóa được: sinh viên đã tham gia khảo sát. Có thể khóa tài khoản thay vì xóa.' };
      return res.redirect(`/sinhvien/${req.params.id}`);
    }
    next(err);
  } finally { conn.release(); }
});

module.exports = router;
