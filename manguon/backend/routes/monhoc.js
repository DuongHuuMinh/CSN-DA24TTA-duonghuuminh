// =============================================================
// QUẢN LÝ MÔN HỌC: Xem danh sách, Xem chi tiết, Thêm, Sửa, Xóa
//
//  GET  /monhoc            -> danh sách (có tìm kiếm, lọc, phân trang)
//  GET  /monhoc/them       -> form thêm
//  POST /monhoc/them       -> lưu môn mới
//  GET  /monhoc/:id        -> xem chi tiết
//  GET  /monhoc/:id/sua    -> form sửa
//  POST /monhoc/:id/sua    -> lưu thay đổi
//  POST /monhoc/:id/xoa    -> xóa (bị chặn nếu môn đang có lớp học phần)
//  Chỉ Admin vào được (kiểm tra ở backend/app.js). :id chỉ nhận số.
// =============================================================
const express = require('express');
const pool = require('../db');
const { isReferenced } = require('../lib/dbErrors');
const router = express.Router();

const LOAI_MON = ['Đại cương', 'Cơ sở ngành', 'Chuyên ngành', 'Kỹ năng mềm'];
const PAGE_SIZE = 10;

const MESSAGES = {
  them: 'Đã thêm môn học mới.',
  sua: 'Đã lưu thay đổi.',
  xoa: 'Đã xóa môn học.',
};

// Kiểm tra dữ liệu form. Trả về { data, errors }.
function validate(body) {
  const data = {
    ma_mon: (body.ma_mon || '').trim().toUpperCase(),
    ten_mon: (body.ten_mon || '').trim(),
    so_tin_chi: Number(body.so_tin_chi),
    loai_mon: body.loai_mon,
    mo_ta: (body.mo_ta || '').trim() || null,
  };
  const errors = {};
  if (!/^[A-Z0-9]{2,20}$/.test(data.ma_mon)) errors.ma_mon = 'Mã môn gồm 2–20 chữ cái/số, không dấu, không khoảng trắng.';
  if (data.ten_mon.length < 3) errors.ten_mon = 'Tên môn phải có ít nhất 3 ký tự.';
  if (!Number.isInteger(data.so_tin_chi) || data.so_tin_chi < 1 || data.so_tin_chi > 10) errors.so_tin_chi = 'Số tín chỉ từ 1 đến 10.';
  if (!LOAI_MON.includes(data.loai_mon)) errors.loai_mon = 'Hãy chọn loại môn.';
  return { data, errors };
}

// ---------- XEM DANH SÁCH ----------
router.get('/', async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    const loai = LOAI_MON.includes(req.query.loai) ? req.query.loai : '';
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    // Ghép điều kiện WHERE. Luôn dùng dấu ? để chống SQL Injection, KHÔNG cộng chuỗi trực tiếp.
    const where = [];
    const params = [];
    if (q) { where.push('(ma_mon LIKE ? OR ten_mon LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
    if (loai) { where.push('loai_mon = ?'); params.push(loai); }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM mon_hoc ${whereSql}`, params);
    const [rows] = await pool.query(
      `SELECT * FROM mon_hoc ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );

    res.render('monhoc/index', {
      title: 'Quản lý môn học',
      rows, total, q, loai, page,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      LOAI_MON,
      message: MESSAGES[req.query.ok],
    });
  } catch (err) { next(err); }
});

// ---------- THÊM ----------
router.get('/them', (req, res) => {
  res.render('monhoc/form', { title: 'Thêm môn học', mon: { so_tin_chi: 3 }, errors: {}, LOAI_MON, action: '/monhoc/them' });
});

router.post('/them', async (req, res, next) => {
  const { data, errors } = validate(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).render('monhoc/form', { title: 'Thêm môn học', mon: data, errors, LOAI_MON, action: '/monhoc/them' });
  }
  try {
    await pool.query(
      'INSERT INTO mon_hoc (ma_mon, ten_mon, so_tin_chi, loai_mon, mo_ta) VALUES (?, ?, ?, ?, ?)',
      [data.ma_mon, data.ten_mon, data.so_tin_chi, data.loai_mon, data.mo_ta]
    );
    res.redirect('/monhoc?ok=them');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).render('monhoc/form', { title: 'Thêm môn học', mon: data, errors: { ma_mon: 'Mã môn này đã tồn tại.' }, LOAI_MON, action: '/monhoc/them' });
    }
    next(err);
  }
});

// Lấy 1 môn theo id, dùng cho xem/sửa/xóa
async function findById(id) {
  const [rows] = await pool.query('SELECT * FROM mon_hoc WHERE id = ?', [id]);
  return rows[0];
}

// ---------- XEM CHI TIẾT ----------
router.get('/:id(\\d+)', async (req, res, next) => {
  try {
    const mon = await findById(req.params.id);
    if (!mon) return res.status(404).render('error', { title: 'Không tìm thấy', message: 'Môn học không tồn tại hoặc đã bị xóa.' });
    res.render('monhoc/show', { title: mon.ten_mon, mon });
  } catch (err) { next(err); }
});

// ---------- SỬA ----------
router.get('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const mon = await findById(req.params.id);
    if (!mon) return res.status(404).render('error', { title: 'Không tìm thấy', message: 'Môn học không tồn tại.' });
    res.render('monhoc/form', { title: 'Sửa môn học', mon, errors: {}, LOAI_MON, action: `/monhoc/${mon.id}/sua` });
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/sua', async (req, res, next) => {
  const id = req.params.id;
  const { data, errors } = validate(req.body);
  const action = `/monhoc/${id}/sua`;
  if (Object.keys(errors).length) {
    return res.status(400).render('monhoc/form', { title: 'Sửa môn học', mon: { ...data, id }, errors, LOAI_MON, action });
  }
  try {
    const [result] = await pool.query(
      'UPDATE mon_hoc SET ma_mon = ?, ten_mon = ?, so_tin_chi = ?, loai_mon = ?, mo_ta = ? WHERE id = ?',
      [data.ma_mon, data.ten_mon, data.so_tin_chi, data.loai_mon, data.mo_ta, id]
    );
    if (result.affectedRows === 0) return res.status(404).render('error', { title: 'Không tìm thấy', message: 'Môn học không tồn tại.' });
    res.redirect('/monhoc?ok=sua');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).render('monhoc/form', { title: 'Sửa môn học', mon: { ...data, id }, errors: { ma_mon: 'Mã môn này đã tồn tại.' }, LOAI_MON, action });
    }
    next(err);
  }
});

// ---------- XÓA ----------
// Dùng POST (không dùng link GET) để tránh xóa nhầm khi trình duyệt tự tải trước link.
router.post('/:id(\\d+)/xoa', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM mon_hoc WHERE id = ?', [req.params.id]);
    res.redirect('/monhoc?ok=xoa');
  } catch (err) {
    if (isReferenced(err)) {
      req.session.flash = { type: 'err', msg: 'Không xóa được: môn học này đang có lớp học phần. Hãy xóa các lớp học phần của môn trước.' };
      return res.redirect('/monhoc');
    }
    next(err);
  }
});

module.exports = router;
