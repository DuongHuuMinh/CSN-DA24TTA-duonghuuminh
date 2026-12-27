// =============================================================
// ĐỢT KHẢO SÁT (chỉ Admin)
//  GET  /dotkhaosat               danh sách đợt
//  GET  /dotkhaosat/them, POST    tạo đợt (ở trạng thái nháp)
//  GET  /dotkhaosat/:id           chi tiết, tiến độ từng lớp
//  GET  /dotkhaosat/:id/sua, POST sửa tên, thời gian, các lớp tham gia
//  POST /dotkhaosat/:id/mo        mở đợt (sinh viên bắt đầu thấy phiếu)
//  POST /dotkhaosat/:id/dong      đóng đợt sớm
//  POST /dotkhaosat/:id/xoa       xóa (chỉ khi chưa có ai nộp)
//  POST /dotkhaosat/:id/nhac      gửi email nhắc sinh viên chưa làm xong (tối đa 1 lần / 12 giờ)
//  POST /dotkhaosat/:id/gui-lai   gửi lại thư mở đợt cho những người bị lỗi
//
// Sinh viên làm được phiếu khi: trang_thai = 'dang_mo' VÀ ngay_bat_dau <= NOW() <= han_chot.
// Quy tắc: lớp trong đợt phải cùng học kỳ với đợt (kiểm tra ở đây, CSDL không tự kiểm được).
// =============================================================
const express = require('express');
const pool = require('../db');
const tb = require('../lib/thongbao');
const mailer = require('../lib/mailer');
const guiEmail = require('../lib/guiEmail');
const { str, toId, toSqlDateTime, toInputDateTime } = require('../lib/validate');
const { isReferenced } = require('../lib/dbErrors');
const { render404 } = require('../middleware/errors');
const router = express.Router();

const tenHocKy = (hk) => `HK${hk.ky} ${hk.nam_bat_dau}–${hk.nam_bat_dau + 1}`;

// Trạng thái hiển thị, tính từ trạng thái lưu trong CSDL và thời gian hiện tại của CSDL
const TRANG_THAI_SQL = `CASE
    WHEN d.trang_thai = 'nhap' THEN 'nhap'
    WHEN d.trang_thai = 'da_dong' THEN 'da_dong'
    WHEN NOW() < d.ngay_bat_dau THEN 'sap_mo'
    WHEN NOW() > d.han_chot THEN 'het_han'
    ELSE 'dang_mo' END`;
const NHAN = { nhap: 'Nháp', sap_mo: 'Sắp mở', dang_mo: 'Đang mở', het_han: 'Hết hạn', da_dong: 'Đã đóng' };

async function findById(id) {
  const [rows] = await pool.query(
    `SELECT d.*, ${TRANG_THAI_SQL} AS hien_thi, hk.ky, hk.nam_bat_dau,
            (SELECT COUNT(*) FROM luot_khao_sat x WHERE x.dot_khao_sat_id = d.id) AS so_luot
       FROM dot_khao_sat d JOIN hoc_ky hk ON hk.id = d.hoc_ky_id WHERE d.id = ?`, [id]);
  return rows[0];
}

async function formOptions() {
  const [hks] = await pool.query('SELECT id, ky, nam_bat_dau FROM hoc_ky ORDER BY nam_bat_dau DESC, ky DESC');
  const [lops] = await pool.query(
    `SELECT l.id, l.ma_lop_hp, l.hoc_ky_id, m.ten_mon, tk.ho_ten AS giang_vien,
            (SELECT COUNT(*) FROM dang_ky_hoc_phan dk WHERE dk.lop_hoc_phan_id = l.id) AS si_so
       FROM lop_hoc_phan l JOIN mon_hoc m ON m.id = l.mon_hoc_id
       JOIN giang_vien gv ON gv.id = l.giang_vien_id JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id
      ORDER BY l.ma_lop_hp`);
  return { hks: hks.map((h) => ({ ...h, ten: tenHocKy(h) })), lops };
}

async function validate(body, dot) {
  const errors = {};
  const raw = body.lop;
  const lopIds = [...new Set((Array.isArray(raw) ? raw : raw ? [raw] : []).map(toId).filter(Boolean))];
  const data = {
    ten: str(body.ten).replace(/\s+/g, ' '),
    loi_nhan: str(body.loi_nhan).replace(/\r\n/g, '\n'),
    hoc_ky_id: dot && dot.trang_thai !== 'nhap' ? dot.hoc_ky_id : toId(body.hoc_ky_id),
    ngay_bat_dau: toSqlDateTime(body.ngay_bat_dau),
    han_chot: toSqlDateTime(body.han_chot),
    lopIds,
    // giữ lại giá trị người dùng đã nhập để hiện lại khi có lỗi
    ngay_bat_dau_input: str(body.ngay_bat_dau), han_chot_input: str(body.han_chot),
  };
  if (data.ten.length < 5 || data.ten.length > 150) errors.ten = 'Tên đợt từ 5 đến 150 ký tự.';
  if (data.loi_nhan.length > 500) errors.loi_nhan = 'Lời nhắn tối đa 500 ký tự.';
  if (!data.hoc_ky_id) errors.hoc_ky_id = 'Hãy chọn học kỳ.';
  if (!data.ngay_bat_dau) errors.ngay_bat_dau = 'Ngày bắt đầu không hợp lệ.';
  if (!data.han_chot) errors.han_chot = 'Hạn chót không hợp lệ.';
  if (data.ngay_bat_dau && data.han_chot && data.han_chot <= data.ngay_bat_dau) errors.han_chot = 'Hạn chót phải sau ngày bắt đầu.';
  if (!lopIds.length) errors.lop = 'Hãy chọn ít nhất một lớp học phần.';
  if (lopIds.length && data.hoc_ky_id) {
    const [rows] = await pool.query('SELECT id FROM lop_hoc_phan WHERE id IN (?) AND hoc_ky_id = ?', [lopIds, data.hoc_ky_id]);
    if (rows.length !== lopIds.length) errors.lop = 'Chỉ chọn các lớp thuộc đúng học kỳ của đợt.';
  }
  return { data, errors };
}

router.get('/', async (req, res, next) => {
  try {
    const q = str(req.query.q).slice(0, 100);
    const hk = toId(req.query.hk);
    const tt = Object.keys(NHAN).includes(req.query.tt) ? req.query.tt : '';
    const where = []; const params = [];
    if (q) { where.push('d.ten LIKE ?'); params.push(`%${q}%`); }
    if (hk) { where.push('d.hoc_ky_id = ?'); params.push(hk); }
    if (tt) { where.push(`${TRANG_THAI_SQL} = ?`); params.push(tt); }
    const [rows] = await pool.query(
      `SELECT d.id, d.ten, d.ngay_bat_dau, d.han_chot, ${TRANG_THAI_SQL} AS hien_thi, hk.ky, hk.nam_bat_dau,
              (SELECT COUNT(*) FROM dot_lop dl WHERE dl.dot_khao_sat_id = d.id) AS so_lop,
              (SELECT COUNT(*) FROM dot_lop dl JOIN dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = dl.lop_hoc_phan_id
                WHERE dl.dot_khao_sat_id = d.id) AS can_nop,
              (SELECT COUNT(*) FROM luot_khao_sat x WHERE x.dot_khao_sat_id = d.id) AS da_nop
         FROM dot_khao_sat d JOIN hoc_ky hk ON hk.id = d.hoc_ky_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY d.ngay_bat_dau DESC`, params);
    const { hks } = await formOptions();
    res.render('dotkhaosat/index', { title: 'Đợt khảo sát', rows, NHAN, tenHocKy, q, hk, tt, hks });
  } catch (err) { next(err); }
});

async function showForm(res, status, dot, errors, isNew, extra = {}) {
  res.status(status).render('dotkhaosat/form', {
    title: isNew ? 'Tạo đợt khảo sát' : 'Sửa đợt khảo sát', dot, errors, isNew, dots: [], tuId: null, ...extra, ...(await formOptions()),
    action: isNew ? '/dotkhaosat/them' : `/dotkhaosat/${dot.id}/sua`,
  });
}

// ?tu=<id>: sao chép tên, lời nhắn, học kỳ và các lớp của một đợt cũ; thời gian để trống cho Admin chọn lại
router.get('/them', async (req, res, next) => {
  try {
    const dot = { lopIds: [], ngay_bat_dau_input: '', han_chot_input: '', trang_thai: 'nhap' };
    const tuId = toId(req.query.tu);
    const goc = tuId ? await findById(tuId) : null;
    if (goc) {
      const [l] = await pool.query('SELECT lop_hoc_phan_id FROM dot_lop WHERE dot_khao_sat_id = ?', [goc.id]);
      Object.assign(dot, { ten: `${goc.ten} (bản sao)`.slice(0, 150), loi_nhan: goc.loi_nhan || '', hoc_ky_id: goc.hoc_ky_id, lopIds: l.map((x) => x.lop_hoc_phan_id) });
    }
    const [dots] = await pool.query('SELECT id, ten FROM dot_khao_sat ORDER BY ngay_bat_dau DESC LIMIT 50');
    await showForm(res, 200, dot, {}, true, { dots, tuId: goc ? goc.id : null });
  } catch (err) { next(err); }
});

router.post('/them', async (req, res, next) => {
  try {
    const { data, errors } = await validate(req.body, null);
    data.trang_thai = 'nhap';
    if (Object.keys(errors).length) return await showForm(res, 400, data, errors, true);
    const conn = await pool.getConnection();
    let id;
    try {
      await conn.beginTransaction();
      const [r] = await conn.query(
        'INSERT INTO dot_khao_sat (ten, loi_nhan, hoc_ky_id, ngay_bat_dau, han_chot, trang_thai, nguoi_tao_id) VALUES (?, ?, ?, ?, ?, \'nhap\', ?)',
        [data.ten, data.loi_nhan || null, data.hoc_ky_id, data.ngay_bat_dau, data.han_chot, req.user.id]);
      id = r.insertId;
      await conn.query('INSERT INTO dot_lop (dot_khao_sat_id, lop_hoc_phan_id) VALUES ?', [data.lopIds.map((l) => [id, l])]);
      await conn.commit();
    } catch (err) { await conn.rollback(); throw err; } finally { conn.release(); }
    req.session.flash = { type: 'ok', msg: 'Đã tạo đợt ở trạng thái nháp. Bấm "Mở đợt" khi sẵn sàng cho sinh viên làm.' };
    res.redirect(`/dotkhaosat/${id}`);
  } catch (err) { next(err); }
});

router.get('/:id(\\d+)', async (req, res, next) => {
  try {
    const dot = await findById(req.params.id);
    if (!dot) return render404(res, 'Đợt khảo sát không tồn tại.');
    const [lops] = await pool.query(
      `SELECT l.id, l.ma_lop_hp, m.ten_mon, tk.ho_ten AS giang_vien,
              (SELECT COUNT(*) FROM dang_ky_hoc_phan dk WHERE dk.lop_hoc_phan_id = l.id) AS si_so,
              (SELECT COUNT(*) FROM luot_khao_sat x WHERE x.dot_khao_sat_id = dl.dot_khao_sat_id AND x.lop_hoc_phan_id = l.id) AS da_nop
         FROM dot_lop dl JOIN lop_hoc_phan l ON l.id = dl.lop_hoc_phan_id JOIN mon_hoc m ON m.id = l.mon_hoc_id
         JOIN giang_vien gv ON gv.id = l.giang_vien_id JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id
        WHERE dl.dot_khao_sat_id = ? ORDER BY l.ma_lop_hp`, [dot.id]);
    // Thống kê email của đợt (đếm theo loại thư và kết quả gửi)
    const [emailRows] = await pool.query(
      `SELECT loai, trang_thai, COUNT(*) AS n, MAX(created_at) AS gan_nhat
         FROM nhat_ky_email WHERE dot_khao_sat_id = ? GROUP BY loai, trang_thai`, [dot.id]);
    const email = {};
    emailRows.forEach((r) => {
      const e = email[r.loai] || (email[r.loai] = { da_gui: 0, loi: 0, gan_nhat: null });
      e[r.trang_thai] = Number(r.n);
      if (!e.gan_nhat || r.gan_nhat > e.gan_nhat) e.gan_nhat = r.gan_nhat;
    });
    const soChuaXong = dot.hien_thi === 'dang_mo' ? (await guiEmail.chuaLam(dot.id)).length : 0;
    res.render('dotkhaosat/show', { title: dot.ten, dot, lops, NHAN, tenHocKy, email, soChuaXong, mailMode: mailer.mode(), mocNhac: guiEmail.mocNhac(),
      mucTieu: Number(process.env.MUC_TIEU_THAM_GIA) || null, scripts: ['/vendor/chartjs/chart.umd.min.js', '/js/bieudo.js'] });
  } catch (err) { next(err); }
});

router.get('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const dot = await findById(req.params.id);
    if (!dot) return render404(res, 'Đợt khảo sát không tồn tại.');
    const [l] = await pool.query('SELECT lop_hoc_phan_id FROM dot_lop WHERE dot_khao_sat_id = ?', [dot.id]);
    await showForm(res, 200, {
      ...dot, lopIds: l.map((x) => x.lop_hoc_phan_id),
      ngay_bat_dau_input: toInputDateTime(dot.ngay_bat_dau), han_chot_input: toInputDateTime(dot.han_chot),
    }, {}, false);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/sua', async (req, res, next) => {
  try {
    const dot = await findById(req.params.id);
    if (!dot) return render404(res, 'Đợt khảo sát không tồn tại.');
    const { data, errors } = await validate(req.body, dot);
    Object.assign(data, { id: dot.id, trang_thai: dot.trang_thai, so_luot: dot.so_luot });
    if (Object.keys(errors).length) return await showForm(res, 400, data, errors, false);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('UPDATE dot_khao_sat SET ten = ?, loi_nhan = ?, hoc_ky_id = ?, ngay_bat_dau = ?, han_chot = ? WHERE id = ?',
        [data.ten, data.loi_nhan || null, data.hoc_ky_id, data.ngay_bat_dau, data.han_chot, dot.id]);
      const [cur] = await conn.query('SELECT lop_hoc_phan_id id FROM dot_lop WHERE dot_khao_sat_id = ?', [dot.id]);
      const curIds = cur.map((x) => x.id);
      const bo = curIds.filter((x) => !data.lopIds.includes(x));
      const them = data.lopIds.filter((x) => !curIds.includes(x));
      // Lớp đã có sinh viên nộp phiếu sẽ bị CSDL chặn không cho bỏ khỏi đợt
      if (bo.length) await conn.query('DELETE FROM dot_lop WHERE dot_khao_sat_id = ? AND lop_hoc_phan_id IN (?)', [dot.id, bo]);
      if (them.length) await conn.query('INSERT INTO dot_lop (dot_khao_sat_id, lop_hoc_phan_id) VALUES ?', [them.map((l) => [dot.id, l])]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      if (isReferenced(err)) return await showForm(res, 400, data, { lop: 'Không bỏ được lớp đã có sinh viên nộp phiếu trong đợt này.' }, false);
      throw err;
    } finally { conn.release(); }
    req.session.flash = { type: 'ok', msg: 'Đã lưu thay đổi.' };
    res.redirect(`/dotkhaosat/${dot.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/mo', async (req, res, next) => {
  try {
    const dot = await findById(req.params.id);
    if (!dot) return render404(res, 'Đợt khảo sát không tồn tại.');
    const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM dot_lop WHERE dot_khao_sat_id = ?', [dot.id]);
    let msg; let soTb = 0;
    if (dot.trang_thai === 'dang_mo') msg = 'Đợt này đang mở rồi.';
    else if (!n) msg = 'Đợt chưa có lớp học phần nào.';
    else if (dot.hien_thi !== 'nhap' && dot.hien_thi !== 'da_dong') msg = 'Trạng thái đợt không cho phép mở.';
    if (!msg) {
      // Mở đợt và tạo thông báo cho sinh viên trong cùng 1 transaction
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [r] = await conn.query("UPDATE dot_khao_sat SET trang_thai = 'dang_mo' WHERE id = ? AND trang_thai <> 'dang_mo' AND han_chot > NOW()", [dot.id]);
        if (!r.affectedRows) msg = 'Hạn chót đã qua. Hãy sửa hạn chót trước khi mở đợt.';
        else {
          const ngay = req.app.locals.ngayGio;
          soTb = await tb.toStudentsOfRound(dot.id, `Đã mở đợt ${dot.ten}`,
            `Thời gian làm phiếu: ${ngay(dot.ngay_bat_dau)} đến ${ngay(dot.han_chot)}. Vào mục Danh sách khảo sát để làm phiếu.`, conn);
        }
        await conn.commit();
      } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    }
    // Email gửi ở nền sau khi đã lưu, để trang trả lời ngay. Kết quả gửi xem ở mục Email của đợt.
    if (!msg) mailer.background(() => guiEmail.moDot(dot.id));
    req.session.flash = msg ? { type: 'err', msg } : { type: 'ok', msg: `Đã mở đợt khảo sát và gửi thông báo tới ${soTb} sinh viên. Email đang được gửi ở nền.` };
    res.redirect(`/dotkhaosat/${dot.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/dong', async (req, res, next) => {
  try {
    const [r] = await pool.query("UPDATE dot_khao_sat SET trang_thai = 'da_dong' WHERE id = ? AND trang_thai = 'dang_mo'", [req.params.id]);
    // Đợt đã kết thúc: báo giảng viên các lớp đủ phiếu
    if (r.affectedRows) mailer.background(() => guiEmail.baoKetQua(Number(req.params.id)));
    req.session.flash = r.affectedRows ? { type: 'ok', msg: 'Đã đóng đợt khảo sát. Sinh viên không nộp phiếu được nữa.' } : { type: 'err', msg: 'Chỉ đóng được đợt đang mở.' };
    res.redirect(`/dotkhaosat/${req.params.id}`);
  } catch (err) { next(err); }
});

const GIO_GIUA_HAI_LAN_NHAC = 12;
router.post('/:id(\\d+)/nhac', async (req, res, next) => {
  try {
    const dot = await findById(req.params.id);
    if (!dot) return render404(res, 'Đợt khảo sát không tồn tại.');
    const back = () => res.redirect(`/dotkhaosat/${dot.id}`);
    if (dot.hien_thi !== 'dang_mo') { req.session.flash = { type: 'err', msg: 'Chỉ gửi nhắc được khi đợt đang trong thời gian làm phiếu.' }; return back(); }
    // Chống gửi dồn dập: mỗi đợt chỉ nhắc thủ công 1 lần trong 12 giờ
    const [[{ n }]] = await pool.query(
      `SELECT COUNT(*) n FROM nhat_ky_email WHERE dot_khao_sat_id = ? AND loai = 'nhac_thu_cong'
          AND created_at > NOW() - INTERVAL ${GIO_GIUA_HAI_LAN_NHAC} HOUR`, [dot.id]);
    if (n) { req.session.flash = { type: 'err', msg: `Đợt này vừa được nhắc trong ${GIO_GIUA_HAI_LAN_NHAC} giờ qua. Hãy chờ thêm để sinh viên không bị làm phiền.` }; return back(); }
    const so = (await guiEmail.chuaLam(dot.id)).length;
    if (!so) { req.session.flash = { type: 'ok', msg: 'Mọi sinh viên đã làm xong, không cần nhắc.' }; return back(); }
    mailer.background(() => guiEmail.nhac(dot.id, 'nhac_thu_cong'));
    req.session.flash = { type: 'ok', msg: `Đang gửi email nhắc tới ${so} sinh viên chưa làm xong.` };
    back();
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/gui-lai', async (req, res, next) => {
  try {
    const dot = await findById(req.params.id);
    if (!dot) return render404(res, 'Đợt khảo sát không tồn tại.');
    if (dot.trang_thai === 'nhap') { req.session.flash = { type: 'err', msg: 'Đợt chưa mở nên chưa có thư để gửi lại.' }; return res.redirect(`/dotkhaosat/${dot.id}`); }
    // moDot() bỏ qua những người đã nhận thư thành công, nên chỉ người bị lỗi được gửi lại
    mailer.background(() => guiEmail.moDot(dot.id));
    req.session.flash = { type: 'ok', msg: 'Đang gửi lại thư mở đợt cho những người chưa nhận được.' };
    res.redirect(`/dotkhaosat/${dot.id}`);
  } catch (err) { next(err); }
});

router.post('/:id(\\d+)/xoa', async (req, res, next) => {
  try {
    const dot = await findById(req.params.id);
    if (!dot) return render404(res, 'Đợt khảo sát không tồn tại.');
    if (dot.so_luot > 0) {
      req.session.flash = { type: 'err', msg: 'Không xóa được: đợt đã có sinh viên nộp phiếu.' };
      return res.redirect(`/dotkhaosat/${dot.id}`);
    }
    await pool.query('DELETE FROM dot_khao_sat WHERE id = ?', [dot.id]);
    req.session.flash = { type: 'ok', msg: `Đã xóa đợt "${dot.ten}".` };
    res.redirect('/dotkhaosat');
  } catch (err) {
    if (isReferenced(err)) {
      req.session.flash = { type: 'err', msg: 'Không xóa được: đợt đã có dữ liệu khảo sát.' };
      return res.redirect(`/dotkhaosat/${req.params.id}`);
    }
    next(err);
  }
});

module.exports = router;
