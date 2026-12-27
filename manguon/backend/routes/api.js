// =============================================================
// API TRẢ DỮ LIỆU JSON CHO BIỂU ĐỒ (Chart.js gọi bằng fetch)
//  GET /api/ket-qua/:dot/:lop     Admin, giảng viên dạy lớp đó: số liệu gộp từng câu, điểm theo nhóm
//  GET /api/dot/:id/tien-do       Chỉ Admin: số lượt nộp theo ngày và các ngày gửi email
//
// Cùng quy tắc với trang kết quả: chỉ trả số liệu khi đợt đã kết thúc và lớp đủ
// NGUONG_AN_DANH phiếu. API không bao giờ trả ý kiến mở.
// Biểu đồ tiến độ theo ngày chỉ dành cho Admin: với lớp nhỏ, số lượt nộp theo
// ngày có thể giúp giảng viên đoán ai nộp lúc nào.
// =============================================================
const express = require('express');
const pool = require('../db');
const kq = require('../lib/ketqua');
const ks = require('../lib/khaosat');
const { toId } = require('../lib/validate');
const { ngayGio } = require('../lib/ngay');
const router = express.Router();

const loiJson = (res, status, message) => res.status(status).json({ loi: message });

// Kiểm tra đăng nhập và quyền, trả lỗi dạng JSON thay vì trang HTML
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!req.user) return loiJson(res, 401, 'Bạn cần đăng nhập.');
  if (req.user.phai_doi_mat_khau) return loiJson(res, 403, 'Bạn cần đổi mật khẩu trước khi tiếp tục.');
  next();
});
const chi = (...roles) => (req, res, next) => (roles.includes(req.user.vai_tro) ? next() : loiJson(res, 403, 'Bạn không có quyền xem dữ liệu này.'));

router.get('/ket-qua/:dot/:lop', chi('admin', 'giang_vien'), async (req, res, next) => {
  try {
    const dotId = toId(req.params.dot); const lopId = toId(req.params.lop);
    const lop = dotId && lopId ? await kq.info(dotId, lopId) : null;
    if (!lop) return loiJson(res, 404, 'Không tìm thấy lớp này trong đợt khảo sát.');
    if (req.user.vai_tro === 'giang_vien' && lop.giang_vien_id !== req.user.giang_vien_id) return loiJson(res, 403, 'Bạn chỉ xem được kết quả các lớp mình giảng dạy.');
    const lyDo = kq.lyDoAn(lop, ngayGio);
    const chung = { lop: { ten_mon: lop.ten_mon, ma_lop_hp: lop.ma_lop_hp, so_phieu: Number(lop.so_phieu), si_so: Number(lop.si_so) } };
    if (lyDo) return res.json({ ...chung, hien: false, lyDo });
    const { stats } = await kq.aggregate(dotId, lopId);
    res.json({ ...chung, hien: true, mucSao: ks.MUC_SAO.slice(1), mucKhoiLuong: ks.MUC_KHOI_LUONG.slice(1), ...kq.bieuDo(await ks.questionSet(), stats) });
  } catch (err) { next(err); }
});

router.get('/dot/:id/tien-do', chi('admin'), async (req, res, next) => {
  try {
    const id = toId(req.params.id);
    const [[dot]] = id ? await pool.query(
      `SELECT d.id, d.ten, DATE_FORMAT(d.ngay_bat_dau, '%Y-%m-%d') AS tu,
              DATE_FORMAT(LEAST(d.han_chot, GREATEST(NOW(), d.ngay_bat_dau)), '%Y-%m-%d') AS den,
              (SELECT COUNT(*) FROM dot_lop dl JOIN dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = dl.lop_hoc_phan_id
                WHERE dl.dot_khao_sat_id = d.id) AS can_nop
         FROM dot_khao_sat d WHERE d.id = ? AND d.trang_thai <> 'nhap'`, [id]) : [[null]];
    if (!dot) return loiJson(res, 404, 'Đợt khảo sát không tồn tại hoặc chưa mở.');
    const [luot] = await pool.query(
      `SELECT DATE_FORMAT(ngay_gui, '%Y-%m-%d') AS ngay, COUNT(*) AS n
         FROM luot_khao_sat WHERE dot_khao_sat_id = ? GROUP BY ngay_gui`, [dot.id]);
    const [mail] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS ngay, loai, COUNT(*) AS n
         FROM nhat_ky_email WHERE dot_khao_sat_id = ? AND trang_thai = 'da_gui' AND loai IN ('mo_dot','nhac_thu_cong','nhac_tu_dong')
        GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d'), loai`, [dot.id]);
    // Đủ mọi ngày từ ngày bắt đầu tới hôm nay (hoặc hạn chót), ngày không ai nộp là 0
    const theoNgay = new Map(luot.map((r) => [r.ngay, Number(r.n)]));
    const ngay = []; const soLuot = []; const luyKe = []; let cong = 0;
    for (let d = new Date(`${dot.tu}T00:00:00Z`); d <= new Date(`${dot.den}T00:00:00Z`) && ngay.length < 366; d.setUTCDate(d.getUTCDate() + 1)) {
      const k = d.toISOString().slice(0, 10);
      const n = theoNgay.get(k) || 0; cong += n;
      ngay.push(k); soLuot.push(n); luyKe.push(cong);
    }
    res.json({
      dot: { id: dot.id, ten: dot.ten }, canNop: Number(dot.can_nop), ngay, soLuot, luyKe,
      suKien: mail.map((m) => ({ ngay: m.ngay, loai: m.loai, so: Number(m.n) })),
    });
  } catch (err) { next(err); }
});

// Lỗi trong API cũng trả JSON
// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] API ${req.method} ${req.path}:`, err.code || '', err.message);
  loiJson(res, 500, 'Hệ thống đang gặp sự cố.');
});

module.exports = router;
