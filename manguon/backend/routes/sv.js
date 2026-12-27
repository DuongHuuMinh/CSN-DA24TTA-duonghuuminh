// =============================================================
// SINH VIÊN: trang chủ, danh sách khảo sát, làm phiếu ẩn danh
//  GET  /sv                          trang chủ
//  GET  /sv/khao-sat?tab=&hk=&q=     danh sách (Chưa làm / Đã làm / Hết hạn)
//  GET  /sv/khao-sat/:dot/:lop       phiếu đánh giá
//  POST /sv/khao-sat/:dot/:lop       gửi phiếu
//
// CƠ CHẾ ẨN DANH khi gửi phiếu (xem thêm docs/thiet-ke/THIET_KE_CSDL.md):
//  - luot_khao_sat ghi "sinh viên X đã làm môn Y trong đợt Z" (chỉ lưu ngày, không lưu giờ).
//  - phieu_tra_loi + chi_tiet_tra_loi ghi câu trả lời, KHÔNG có mã sinh viên, KHÔNG có giờ,
//    khóa là UUID v4 ngẫu nhiên. Hai phần không có cột nào nối với nhau.
//  - Cả hai được ghi trong 1 transaction. Khóa chính của luot_khao_sat chặn gửi lần 2,
//    kể cả khi bấm gửi 2 lần cùng lúc: lần sau bị lỗi trùng và toàn bộ bị hủy.
//  - Không ghi nội dung phiếu vào log, không gửi nội dung phiếu qua email.
// =============================================================
const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const ks = require('../lib/khaosat');
const { str, toId } = require('../lib/validate');
const { isDuplicate } = require('../lib/dbErrors');
const { render404 } = require('../middleware/errors');
const router = express.Router();

const MAX_TEXT = 2000;

router.get('/', async (req, res, next) => {
  try {
    const items = await ks.svItems(req.user.sinh_vien_id);
    // "Đợt hiện tại": các đợt còn môn chưa làm, nếu không có thì đợt gần nhất
    const todo = items.filter((x) => x.st === 'todo');
    const curDots = new Set((todo.length ? todo : items.filter((x) => x.st !== 'upcoming').slice(-1)).map((x) => x.dot_id));
    const cur = items.filter((x) => curDots.has(x.dot_id));
    const done = cur.filter((x) => x.st === 'done').length;
    const nearest = todo.length ? Math.min(...todo.map((x) => x.con_ngay)) : null;
    res.render('sv/home', {
      title: 'Trang chủ', todo, done, tong: cur.length, nearest,
      hocKy: cur.length ? ks.tenHocKy(cur[0]) : null,
      ten: req.user.ho_ten.trim().split(/\s+/).pop(), vietTatMon: ks.vietTatMon,
    });
  } catch (err) { next(err); }
});

router.get('/khao-sat', async (req, res, next) => {
  try {
    const tab = ['todo', 'done', 'late'].includes(req.query.tab) ? req.query.tab : 'todo';
    const all = await ks.svItems(req.user.sinh_vien_id);
    const hks = [];
    all.forEach((x) => { if (!hks.find((h) => h.id === x.hoc_ky_id)) hks.push({ id: x.hoc_ky_id, ten: ks.tenHocKy(x), nam: x.nam_bat_dau * 10 + x.ky }); });
    hks.sort((a, b) => b.nam - a.nam);
    const hk = toId(req.query.hk);
    const q = str(req.query.q).toLowerCase();
    // Danh sách chọn Giảng viên / Môn học lấy từ chính các môn của sinh viên (không lộ dữ liệu người khác)
    const uniq = (arr) => [...new Set(arr)].sort((a, b) => a.localeCompare(b, 'vi'));
    const gvs = uniq(all.filter((x) => !hk || x.hoc_ky_id === hk).map((x) => x.giang_vien));
    const mons = uniq(all.filter((x) => !hk || x.hoc_ky_id === hk).map((x) => x.ten_mon));
    const gv = gvs.includes(str(req.query.gv)) ? str(req.query.gv) : '';
    const mon = mons.includes(str(req.query.mon)) ? str(req.query.mon) : '';
    const filtered = all.filter((x) => (!hk || x.hoc_ky_id === hk) && (!gv || x.giang_vien === gv) && (!mon || x.ten_mon === mon)
      && (!q || x.ten_mon.toLowerCase().includes(q) || x.giang_vien.toLowerCase().includes(q) || x.ma_lop_hp.toLowerCase().includes(q)));
    const count = { todo: 0, done: 0, late: 0, upcoming: 0 };
    filtered.forEach((x) => { if (count[x.st] !== undefined) count[x.st]++; });
    let rows = filtered.filter((x) => x.st === tab);
    if (tab !== 'todo') rows = rows.reverse(); // mới nhất trước
    res.render('sv/list', { title: 'Danh sách khảo sát', tab, rows, count, hks, hk, gvs, gv, mons, mon, q: str(req.query.q), vietTatMon: ks.vietTatMon });
  } catch (err) { next(err); }
});

// Thống kê hoàn thành theo học kỳ: chỉ dùng bảng luot_khao_sat (ai đã gửi, ngày nào), không đụng tới câu trả lời.
// Sinh viên in trang này ra PDF để nộp minh chứng điểm rèn luyện.
router.get('/thong-ke', async (req, res, next) => {
  try {
    const all = (await ks.svItems(req.user.sinh_vien_id)).filter((x) => x.st !== 'upcoming');
    const hks = [];
    all.forEach((x) => { if (!hks.find((h) => h.id === x.hoc_ky_id)) hks.push({ id: x.hoc_ky_id, ten: ks.tenHocKy(x), tenDai: `Học kỳ ${x.ky} năm học ${x.nam_bat_dau} - ${x.nam_bat_dau + 1}`, nam: x.nam_bat_dau * 10 + x.ky }); });
    hks.sort((a, b) => b.nam - a.nam);
    const hk = hks.find((h) => h.id === toId(req.query.hk)) || hks[0] || null;
    const rows = hk ? all.filter((x) => x.hoc_ky_id === hk.id).sort((a, b) => a.ten_mon.localeCompare(b.ten_mon, 'vi')) : [];
    const [[sv]] = await pool.query('SELECT mssv, lop_sinh_hoat FROM sinh_vien WHERE id = ?', [req.user.sinh_vien_id]);
    const xong = rows.filter((x) => x.st === 'done').length;
    res.render('sv/thongke', { title: 'Thống kê khảo sát', hks, hk, rows, xong, sv, inLuc: new Date() });
  } catch (err) { next(err); }
});

// Lấy môn của sinh viên trong đợt; null nếu SV không học lớp đó hoặc lớp không thuộc đợt (hoặc đợt nháp)
async function findItem(req) {
  const dotId = toId(req.params.dot); const lopId = toId(req.params.lop);
  if (!dotId || !lopId) return null;
  const [item] = await ks.svItems(req.user.sinh_vien_id, { dotId, lopId });
  return item || null;
}

function blocked(res, item) {
  const msg = {
    done: ['Bạn đã khảo sát môn này', `Bạn đã gửi phiếu khảo sát môn ${item.ten_mon} trong đợt này. Mỗi sinh viên chỉ gửi 1 lần.`, 409],
    late: ['Đợt khảo sát đã kết thúc', `Đợt "${item.dot_ten}" đã hết hạn hoặc đã đóng, không gửi phiếu được nữa.`, 403],
    upcoming: ['Đợt khảo sát chưa bắt đầu', `Đợt "${item.dot_ten}" chưa đến ngày bắt đầu.`, 403],
  }[item.st];
  return res.status(msg[2]).render('error', { title: msg[0], message: msg[1] });
}

const formView = async (res, status, item, answers, missing, error) => res.status(status).render('sv/form', {
  title: 'Khảo sát môn học', back: '/sv/khao-sat', item, answers, missing, error,
  phans: await ks.questionSet(), MUC_SAO: ks.MUC_SAO, MUC_KHOI_LUONG: ks.MUC_KHOI_LUONG, vietTatMon: ks.vietTatMon,
});

router.get('/khao-sat/:dot/:lop', async (req, res, next) => {
  try {
    const item = await findItem(req);
    if (!item) return render404(res, 'Không tìm thấy phiếu khảo sát này trong danh sách của bạn.');
    if (item.st !== 'todo') return blocked(res, item);
    await formView(res, 200, item, {}, [], null);
  } catch (err) { next(err); }
});

// Kiểm tra câu trả lời. Trả về { rows: [[cau_hoi_id, diem, noi_dung]], answers, missing, invalid }
function readAnswers(body, phans) {
  const rows = []; const answers = {}; const missing = []; let invalid = false;
  const known = new Set();
  phans.forEach((p) => p.cau.forEach((c) => {
    const key = `q${c.id}`; known.add(key);
    const raw = body[key];
    if (Array.isArray(raw)) { invalid = true; return; }
    if (p.loai === 'mo') {
      const t = typeof raw === 'string' ? raw.trim() : '';
      answers[key] = t;
      if (t.length > MAX_TEXT) invalid = true;
      else if (t) rows.push([c.id, null, t]);
      else if (c.bat_buoc) missing.push(c.id);
      return;
    }
    if (raw === undefined || raw === '') { if (c.bat_buoc) missing.push(c.id); return; }
    if (!/^[1-5]$/.test(String(raw))) { invalid = true; return; }
    answers[key] = Number(raw);
    rows.push([c.id, Number(raw), null]);
  }));
  // Trường lạ (không phải câu hỏi) thì bỏ qua, chỉ chặn dạng q<số> không có trong bộ câu hỏi
  Object.keys(body).forEach((k) => { if (/^q\d+$/.test(k) && !known.has(k)) invalid = true; });
  return { rows, answers, missing, invalid };
}

router.post('/khao-sat/:dot/:lop', async (req, res, next) => {
  try {
    const item = await findItem(req);
    if (!item) return render404(res, 'Không tìm thấy phiếu khảo sát này trong danh sách của bạn.');
    if (item.st !== 'todo') return blocked(res, item);

    const phans = await ks.questionSet();
    const { rows, answers, missing, invalid } = readAnswers(req.body, phans);
    if (invalid) return formView(res, 400, item, answers, missing, 'Dữ liệu phiếu không hợp lệ. Hãy tải lại trang và làm lại.');
    if (missing.length) return formView(res, 400, item, answers, missing, `Còn ${missing.length} câu bắt buộc chưa trả lời (tô đỏ nhạt).`);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // Kiểm tra lại thời hạn ngay trong transaction, khóa dòng đợt để Admin không đóng đợt giữa chừng
      const [[dot]] = await conn.query(
        `SELECT (trang_thai = 'dang_mo' AND NOW() BETWEEN ngay_bat_dau AND han_chot) AS mo
           FROM dot_khao_sat WHERE id = ? FOR UPDATE`, [item.dot_id]);
      if (!dot || !dot.mo) { await conn.rollback(); return blocked(res, { ...item, st: 'late' }); }
      // (1) AI đã làm: chỉ ngày gửi
      await conn.query('INSERT INTO luot_khao_sat (sinh_vien_id, dot_khao_sat_id, lop_hoc_phan_id, ngay_gui) VALUES (?, ?, ?, CURDATE())',
        [req.user.sinh_vien_id, item.dot_id, item.lop_id]);
      // (2) ĐÃ TRẢ LỜI GÌ: mã ngẫu nhiên, không có sinh viên, không có giờ
      const phieuId = crypto.randomUUID();
      await conn.query('INSERT INTO phieu_tra_loi (id, dot_khao_sat_id, lop_hoc_phan_id) VALUES (?, ?, ?)', [phieuId, item.dot_id, item.lop_id]);
      await conn.query('INSERT INTO chi_tiet_tra_loi (phieu_id, cau_hoi_id, diem, noi_dung) VALUES ?', [rows.map((r) => [phieuId, ...r])]);
      // Thông báo cảm ơn: chỉ ghi tên môn, không ghi nội dung đánh giá
      await conn.query('INSERT INTO thong_bao (tai_khoan_id, tieu_de, noi_dung) VALUES (?, ?, ?)',
        [req.user.id, `Cảm ơn bạn đã khảo sát môn ${item.ten_mon}`, `${item.dot_ten} · Nhóm ${item.ma_lop_hp}`]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      if (isDuplicate(err)) return blocked(res, { ...item, st: 'done' });
      throw err;
    } finally { conn.release(); }

    req.session.flash = { type: 'ok', msg: `Đã gửi phiếu khảo sát môn ${item.ten_mon}. Cảm ơn bạn!` };
    res.redirect('/sv/khao-sat?tab=done');
  } catch (err) { next(err); }
});

module.exports = router;
