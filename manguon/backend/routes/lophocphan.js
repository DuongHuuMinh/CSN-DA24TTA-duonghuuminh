// =============================================================
// LỚP HỌC PHẦN (chỉ Admin)
//  GET  /lophocphan                    danh sách, lọc học kỳ, tìm
//  GET  /lophocphan/them, POST         thêm
//  GET  /lophocphan/:id                chi tiết + danh sách sinh viên
//  GET  /lophocphan/:id/sua, POST      sửa
//  POST /lophocphan/:id/sinhvien       thêm sinh viên vào lớp (nhập nhiều MSSV)
//  POST /lophocphan/:id/sinhvien/:svId/xoa   bỏ sinh viên khỏi lớp
//  POST /lophocphan/:id/xoa            xóa lớp
// =============================================================
const express = require('express');
const pool = require('../db');
const { str, toId } = require('../lib/validate');
const { isDuplicate, isReferenced } = require('../lib/dbErrors');
const { render404 } = require('../middleware/errors');
const router = express.Router();

const PAGE_SIZE = 15;
const tenHocKy = (hk) => `HK${hk.ky} ${hk.nam_bat_dau}–${hk.nam_bat_dau + 1}`;

async function options() {
  const [mons] = await pool.query('SELECT id, ma_mon, ten_mon FROM mon_hoc ORDER BY ten_mon');
  const [gvs] = await pool.query(
    `SELECT gv.id, gv.ma_gv, gv.hoc_vi, tk.ho_ten FROM giang_vien gv JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id
      WHERE tk.trang_thai = 'hoat_dong' ORDER BY tk.ho_ten`);
  const [hks] = await pool.query('SELECT id, ky, nam_bat_dau FROM hoc_ky ORDER BY nam_bat_dau DESC, ky DESC');
  return { mons, gvs, hks: hks.map((h) => ({ ...h, ten: tenHocKy(h) })) };
}

async function findById(id) {
  const [rows] = await pool.query(
    `SELECT l.*, m.ma_mon, m.ten_mon, gv.ma_gv, tk.ho_ten AS giang_vien, hk.ky, hk.nam_bat_dau,
            (SELECT COUNT(*) FROM luot_khao_sat x WHERE x.lop_hoc_phan_id = l.id) AS so_luot,
            (SELECT COUNT(*) FROM dot_lop x WHERE x.lop_hoc_phan_id = l.id) AS so_dot
       FROM lop_hoc_phan l JOIN mon_hoc m ON m.id = l.mon_hoc_id
       JOIN giang_vien gv ON gv.id = l.giang_vien_id JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id
       JOIN hoc_ky hk ON hk.id = l.hoc_ky_id WHERE l.id = ?`, [id]);
  return rows[0];
}

function validate(body) {
  const data = {
    ma_lop_hp: str(body.ma_lop_hp).toUpperCase(),
    mon_hoc_id: toId(body.mon_hoc_id), giang_vien_id: toId(body.giang_vien_id), hoc_ky_id: toId(body.hoc_ky_id),
  };
  const errors = {};
  if (!/^[A-Z0-9-]{2,20}$/.test(data.ma_lop_hp)) errors.ma_lop_hp = 'Mã lớp gồm 2–20 chữ cái, số hoặc dấu gạch, ví dụ 2627-773.';
  if (!data.mon_hoc_id) errors.mon_hoc_id = 'Hãy chọn môn học.';
  if (!data.giang_vien_id) errors.giang_vien_id = 'Hãy chọn giảng viên.';
  if (!data.hoc_ky_id) errors.hoc_ky_id = 'Hãy chọn học kỳ.';
  return { data, errors };
}

router.get('/', async (req, res, next) => {
  try {
    const q = str(req.query.q);
    const hk = toId(req.query.hk);
    const mon = toId(req.query.mon);
    const gv = toId(req.query.gv);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const where = []; const params = [];
    if (mon) { where.push('l.mon_hoc_id = ?'); params.push(mon); }
    if (gv) { where.push('l.giang_vien_id = ?'); params.push(gv); }
    if (q) { where.push('(l.ma_lop_hp LIKE ? OR m.ten_mon LIKE ? OR tk.ho_ten LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    if (hk) { where.push('l.hoc_ky_id = ?'); params.push(hk); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const from = `FROM lop_hoc_phan l JOIN mon_hoc m ON m.id = l.mon_hoc_id JOIN giang_vien gv ON gv.id = l.giang_vien_id
                  JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id JOIN hoc_ky h ON h.id = l.hoc_ky_id ${w}`;
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) total ${from}`, params);
    const [rows] = await pool.query(
      `SELECT l.id, l.ma_lop_hp, m.ten_mon, tk.ho_ten AS giang_vien, h.ky, h.nam_bat_dau,
              (SELECT COUNT(*) FROM dang_ky_hoc_phan dk WHERE dk.lop_hoc_phan_id = l.id) AS si_so
         ${from} ORDER BY h.nam_bat_dau DESC, h.ky DESC, l.ma_lop_hp LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]);
    const { hks, mons, gvs } = await options();
    res.render('lophocphan/index', { title: 'Lớp học phần', rows, total, q, hk, hks, mon, mons, gv, gvs, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), tenHocKy });
  } catch (err) { next(err); }
});

async function showForm(res, status, lop, errors, isNew) {
  res.status(status).render('lophocphan/form', {
    title: isNew ? 'Thêm lớp học phần' : 'Sửa lớp học phần', lop, errors, isNew, ...(await options()),
    action: isNew ? '/lophocphan/them' : `/lophocphan/${lop.id}/sua`,
  });
}

router.get('/them', async (req, res, next) => { try { await showForm(res, 200, {}, {}, true); } catch (err) { next(err); } });

router.post('/them', async (req, res, next) => {
  const { data, errors } = validate(req.body);
  try {
    if (Object.keys(errors).length) return await showForm(res, 400, data, errors, true);
    const [r] = await pool.query('INSERT INTO lop_hoc_phan (ma_lop_hp, mon_hoc_id, giang_vien_id, hoc_ky_id) VALUES (?, ?, ?, ?)',
      [data.ma_lop_hp, data.mon_hoc_id, data.giang_vien_id, data.hoc_ky_id]);
    req.session.flash = { type: 'ok', msg: `Đã thêm lớp ${data.ma_lop_hp}. Thêm sinh viên vào lớp ở bên dưới.` };
    res.redirect(`/lophocphan/${r.insertId}`);
  } catch (err) {
    if (isDuplicate(err)) return showForm(res, 400, data, { ma_lop_hp: 'Mã lớp học phần này đã tồn tại.' }, true).catch(next);
    if (err.code && err.code.startsWith('ER_NO_REFERENCED_ROW')) return showForm(res, 400, data, { mon_hoc_id: 'Môn học, giảng viên hoặc học kỳ không tồn tại.' }, true).catch(next);
    next(err);
  }
});

router.get('/:id(\\d+)', async (req, res, next) => {
  try {
    const lop = await findById(req.params.id);
    if (!lop) return render404(res, 'Lớp học phần không tồn tại.');
    const [svs] = await pool.query(
      `SELECT sv.id, sv.mssv, sv.lop_sinh_hoat, tk.ho_ten,
              EXISTS(SELECT 1 FROM luot_khao_sat x WHERE x.sinh_vien_id = sv.id AND x.lop_hoc_phan_id = ?) AS da_khao_sat
         FROM dang_ky_hoc_phan dk JOIN sinh_vien sv ON sv.id = dk.sinh_vien_id JOIN tai_khoan tk ON tk.id = sv.tai_khoan_id
        WHERE dk.lop_hoc_phan_id = ? ORDER BY sv.mssv`, [lop.id, lop.id]);
    res.render('lophocphan/show', { title: `Lớp ${lop.ma_lop_hp}`, lop, svs, tenHocKy, mssvText: '', problems: [] });
  } catch (err) { next(err); }
});

router.get('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const lop = await findById(req.params.id);
    if (!lop) return render404(res, 'Lớp học phần không tồn tại.');
    await showForm(res, 200, lop, {}, false);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const lop = await findById(req.params.id);
    if (!lop) return render404(res, 'Lớp học phần không tồn tại.');
    const { data, errors } = validate(req.body);
    data.id = lop.id; data.so_luot = lop.so_luot; data.so_dot = lop.so_dot;
    // Lớp đã có người khảo sát: không đổi môn/giảng viên/học kỳ, nếu không kết quả sẽ bị gán sai người.
    if (lop.so_luot > 0 && (data.mon_hoc_id !== lop.mon_hoc_id || data.giang_vien_id !== lop.giang_vien_id || data.hoc_ky_id !== lop.hoc_ky_id)) {
      errors.giang_vien_id = 'Lớp đã có sinh viên khảo sát nên không đổi được môn, giảng viên hay học kỳ.';
    } else if (lop.so_dot > 0 && data.hoc_ky_id !== lop.hoc_ky_id) {
      errors.hoc_ky_id = 'Lớp đang thuộc một đợt khảo sát nên không đổi được học kỳ.';
    }
    if (Object.keys(errors).length) return await showForm(res, 400, data, errors, false);
    try {
      await pool.query('UPDATE lop_hoc_phan SET ma_lop_hp = ?, mon_hoc_id = ?, giang_vien_id = ?, hoc_ky_id = ? WHERE id = ?',
        [data.ma_lop_hp, data.mon_hoc_id, data.giang_vien_id, data.hoc_ky_id, lop.id]);
    } catch (err) {
      if (isDuplicate(err)) return await showForm(res, 400, data, { ma_lop_hp: 'Mã lớp học phần này đã tồn tại.' }, false);
      throw err;
    }
    req.session.flash = { type: 'ok', msg: 'Đã lưu thay đổi.' };
    res.redirect(`/lophocphan/${lop.id}`);
  } catch (err) { next(err); }
});

// Thêm sinh viên: nhập nhiều MSSV, cách nhau bởi dấu phẩy, khoảng trắng hoặc xuống dòng
router.post('/:id(\\d+)/sinhvien', async (req, res, next) => {
  try {
    const lop = await findById(req.params.id);
    if (!lop) return render404(res, 'Lớp học phần không tồn tại.');
    const mssvText = typeof req.body.mssv === 'string' ? req.body.mssv : '';
    const list = [...new Set(mssvText.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean))].slice(0, 500);
    if (!list.length) {
      req.session.flash = { type: 'err', msg: 'Hãy nhập ít nhất một MSSV.' };
      return res.redirect(`/lophocphan/${lop.id}`);
    }
    const [found] = await pool.query('SELECT id, mssv FROM sinh_vien WHERE mssv IN (?)', [list]);
    const map = new Map(found.map((r) => [r.mssv.toUpperCase(), r.id]));
    const notFound = list.filter((m) => !map.has(m));
    let added = 0;
    if (map.size) {
      const [r] = await pool.query('INSERT IGNORE INTO dang_ky_hoc_phan (sinh_vien_id, lop_hoc_phan_id) VALUES ?',
        [[...map.values()].map((svId) => [svId, lop.id])]);
      added = r.affectedRows;
    }
    const daCo = map.size - added;
    const parts = [`Đã thêm ${added} sinh viên vào lớp.`];
    if (daCo) parts.push(`${daCo} sinh viên đã có trong lớp từ trước.`);
    if (notFound.length) parts.push(`Không tìm thấy MSSV: ${notFound.join(', ')}.`);
    req.session.flash = { type: notFound.length ? 'err' : 'ok', msg: parts.join(' ') };
    res.redirect(`/lophocphan/${lop.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/sinhvien/:svId(\\d+)/xoa', async (req, res, next) => {
  try {
    const [r] = await pool.query('DELETE FROM dang_ky_hoc_phan WHERE lop_hoc_phan_id = ? AND sinh_vien_id = ?', [req.params.id, req.params.svId]);
    req.session.flash = r.affectedRows ? { type: 'ok', msg: 'Đã bỏ sinh viên khỏi lớp.' } : { type: 'err', msg: 'Sinh viên không có trong lớp.' };
    res.redirect(`/lophocphan/${req.params.id}`);
  } catch (err) {
    if (isReferenced(err)) {
      req.session.flash = { type: 'err', msg: 'Không bỏ được: sinh viên này đã nộp phiếu khảo sát cho lớp.' };
      return res.redirect(`/lophocphan/${req.params.id}`);
    }
    next(err);
  }
});

router.post('/:id(\\d+)/xoa', async (req, res, next) => {
  try {
    const lop = await findById(req.params.id);
    if (!lop) return render404(res, 'Lớp học phần không tồn tại.');
    if (lop.so_dot > 0) {
      req.session.flash = { type: 'err', msg: 'Không xóa được: lớp đang thuộc một đợt khảo sát. Hãy bỏ lớp khỏi đợt trước.' };
      return res.redirect(`/lophocphan/${lop.id}`);
    }
    await pool.query('DELETE FROM lop_hoc_phan WHERE id = ?', [lop.id]);
    req.session.flash = { type: 'ok', msg: `Đã xóa lớp ${lop.ma_lop_hp}.` };
    res.redirect('/lophocphan');
  } catch (err) {
    if (isReferenced(err)) {
      req.session.flash = { type: 'err', msg: 'Không xóa được: lớp đã có dữ liệu khảo sát.' };
      return res.redirect(`/lophocphan/${req.params.id}`);
    }
    next(err);
  }
});

module.exports = router;
