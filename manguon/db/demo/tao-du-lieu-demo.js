// =====================================================================
// TẠO DỮ LIỆU DEMO ĐỂ XEM BIỂU ĐỒ
//   npm run demo        tạo (hoặc tạo lại) đợt "[DEMO] ..." với phiếu giả lập
//   npm run demo:xoa    xóa toàn bộ dữ liệu demo
//
// ĐÂY LÀ DỮ LIỆU GIẢ LẬP, chỉ dùng để xem biểu đồ khi chạy thử trên máy.
//  - Mọi thứ nằm trong một đợt riêng tên bắt đầu bằng "[DEMO]", đã đóng, không
//    đụng vào các đợt khác. Không chạy được khi NODE_ENV=production.
//  - Phiếu được lưu đúng như khi sinh viên nộp thật: luot_khao_sat (ai đã nộp,
//    chỉ ngày) và phieu_tra_loi (mã UUID ngẫu nhiên, không có mã sinh viên) tách rời.
//  - Điểm sinh ngẫu nhiên có hạt giống cố định nên chạy lại ra cùng kết quả.
//    Mỗi lớp có một "mức hài lòng" khác nhau để biểu đồ có sự khác biệt;
//    câu về tài liệu (2.1) thấp hơn một chút, giống khảo sát nhu cầu của đề tài.
//  - Lớp Chuyên đề Linux chỉ có 2 phiếu để thấy quy tắc ẩn danh (dưới 3 phiếu thì ẩn).
// =====================================================================
require('dotenv').config();
const crypto = require('crypto');
const pool = require('../../backend/db');

const TEN_DOT = '[DEMO] Khảo sát thử – dữ liệu giả lập';
const SO_NGAY = 14; // đợt kéo dài 14 ngày, kết thúc hôm qua

// Hồ sơ từng lớp: mã lớp → số phiếu, mức điểm trung bình mong muốn, độ lệch khối lượng
const HO_SO = {
  '2627-773': { soPhieu: 9, diem: 4.4, khoiLuong: 0.1 },  // Thống kê – gv001
  '2627-772': { soPhieu: 8, diem: 3.7, khoiLuong: 0.4 },  // Điện toán đám mây – gv002
  '2627-771': { soPhieu: 7, diem: 4.0, khoiLuong: 0.0 },  // Phân tích thiết kế – gv003
  '2627-770': { soPhieu: 6, diem: 3.2, khoiLuong: 0.9 },  // Lập trình Windows – gv004
  '2627-769': { soPhieu: 2, diem: 4.0, khoiLuong: 0.0 },  // Chuyên đề Linux – gv005 (chưa đủ 3 phiếu)
};
// Câu nào thấp/cao hơn mức chung của lớp (để biểu đồ không đều tăm tắp)
const LECH_CAU = { '1.6': -0.4, '2.1': -0.6, '2.2': -0.2, '1.9': 0.2, '1.13': 0.2 };

const Y_KIEN_TOT = [
  'Thầy cô giảng dễ hiểu, có nhiều ví dụ thực tế.',
  'Bài tập trên lớp giúp em hiểu bài nhanh hơn.',
  'Giảng viên nhiệt tình, trả lời câu hỏi qua nhóm lớp rất nhanh.',
  'Cách chấm điểm rõ ràng ngay từ buổi đầu.',
  'Thích phần thực hành trên máy.',
];
const Y_KIEN_GOP_Y = [
  'Mong có thêm tài liệu tiếng Việt và bài giải mẫu.',
  'Nên đưa slide lên LMS trước buổi học.',
  'Thời gian thực hành hơi ít so với lượng bài tập.',
  'Đề nghị có thêm buổi ôn tập trước khi thi.',
  'Âm thanh phòng học chưa tốt, khó nghe ở cuối lớp.',
];

// Số ngẫu nhiên có hạt giống (mulberry32) để chạy lại ra cùng dữ liệu
function taoRandom(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = taoRandom(20261205);
const chon = (arr) => arr[Math.floor(rnd() * arr.length)];

// Chọn mức 1–5 quanh giá trị trung bình mong muốn (phân phối chuông rời rạc)
function mucQuanh(tb, doLech = 0.85) {
  const w = [1, 2, 3, 4, 5].map((k) => Math.exp(-((k - tb) ** 2) / (2 * doLech * doLech)));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let k = 0; k < 5; k++) { r -= w[k]; if (r <= 0) return k + 1; }
  return 5;
}

// Ngày nộp: nhiều người nộp ngày đầu, rải rác giữa đợt, tăng lại sau 2 lần nhắc (ngày 10 và 12)
const TRONG_SO_NGAY = [6, 3, 2, 1, 1, 1, 0.5, 0.5, 0.5, 0.5, 4, 1, 3, 1];
function ngayNop() {
  let r = rnd() * TRONG_SO_NGAY.reduce((a, b) => a + b, 0);
  for (let d = 0; d < TRONG_SO_NGAY.length; d++) { r -= TRONG_SO_NGAY[d]; if (r <= 0) return d; }
  return 0;
}

async function xoaDemo(conn) {
  const [dots] = await conn.query('SELECT id FROM dot_khao_sat WHERE ten LIKE ?', ['[DEMO]%']);
  for (const { id } of dots) {
    await conn.query('DELETE FROM nhat_ky_email WHERE dot_khao_sat_id = ?', [id]);
    await conn.query('DELETE FROM luot_khao_sat WHERE dot_khao_sat_id = ?', [id]);
    await conn.query('DELETE FROM phieu_tra_loi WHERE dot_khao_sat_id = ?', [id]); // chi_tiet_tra_loi xóa theo (CASCADE)
    await conn.query('DELETE FROM dot_khao_sat WHERE id = ?', [id]); // dot_lop xóa theo (CASCADE)
  }
  await conn.query('DELETE FROM thong_bao WHERE tieu_de LIKE ?', ['%[DEMO]%']);
  return dots.length;
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Không tạo dữ liệu demo trên máy chủ thật (NODE_ENV=production).');
    process.exit(1);
  }
  const chiXoa = process.argv.includes('--xoa');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const daXoa = await xoaDemo(conn);
    if (chiXoa) {
      await conn.commit();
      console.log(daXoa ? 'Đã xóa dữ liệu demo.' : 'Không có dữ liệu demo để xóa.');
      return;
    }
    const [lops] = await conn.query(
      `SELECT l.id, l.ma_lop_hp, l.hoc_ky_id FROM lop_hoc_phan l WHERE l.ma_lop_hp IN (?)`, [Object.keys(HO_SO)]);
    if (!lops.length) throw new Error('Không thấy các lớp mẫu (2627-769 … 2627-773). Hãy nạp db/seed.sql trước.');
    const [caus] = await conn.query(
      'SELECT c.id, c.ma_cau, c.bat_buoc, p.loai, p.ma_phan FROM cau_hoi c JOIN phan_cau_hoi p ON p.id = c.phan_id ORDER BY p.thu_tu, c.thu_tu');

    const [r] = await conn.query(
      `INSERT INTO dot_khao_sat (ten, hoc_ky_id, ngay_bat_dau, han_chot, trang_thai, nguoi_tao_id)
       VALUES (?, ?, CURDATE() - INTERVAL ? DAY, TIMESTAMP(CURDATE() - INTERVAL 1 DAY, '23:59:59'), 'da_dong',
               (SELECT id FROM tai_khoan WHERE vai_tro = 'admin' ORDER BY id LIMIT 1))`, [TEN_DOT, lops[0].hoc_ky_id, SO_NGAY]);
    const dotId = r.insertId;
    await conn.query('INSERT INTO dot_lop (dot_khao_sat_id, lop_hoc_phan_id) VALUES ?', [lops.map((l) => [dotId, l.id])]);

    let tongPhieu = 0;
    for (const lop of lops) {
      const hs = HO_SO[lop.ma_lop_hp];
      const [svs] = await conn.query('SELECT sinh_vien_id FROM dang_ky_hoc_phan WHERE lop_hoc_phan_id = ? ORDER BY sinh_vien_id', [lop.id]);
      const nguoiNop = svs.slice(0, hs.soPhieu);
      // 1) AI đã nộp: chỉ ghi ngày
      for (const sv of nguoiNop) {
        await conn.query(
          'INSERT INTO luot_khao_sat (sinh_vien_id, dot_khao_sat_id, lop_hoc_phan_id, ngay_gui) VALUES (?, ?, ?, CURDATE() - INTERVAL ? DAY)',
          [sv.sinh_vien_id, dotId, lop.id, SO_NGAY - ngayNop()]);
      }
      // 2) ĐÃ TRẢ LỜI GÌ: không có mã sinh viên, mã phiếu ngẫu nhiên
      for (let i = 0; i < nguoiNop.length; i++) {
        const phieuId = crypto.randomUUID();
        await conn.query('INSERT INTO phieu_tra_loi (id, dot_khao_sat_id, lop_hoc_phan_id) VALUES (?, ?, ?)', [phieuId, dotId, lop.id]);
        const caNhan = (rnd() - 0.5) * 0.8; // mỗi người dễ tính / khó tính khác nhau
        const rows = [];
        for (const c of caus) {
          if (c.loai === 'sao') rows.push([phieuId, c.id, mucQuanh(hs.diem + caNhan + (LECH_CAU[c.ma_cau] || 0)), null]);
          else if (c.loai === 'khoi_luong') {
            if (!c.bat_buoc && rnd() < 0.3) continue; // câu không bắt buộc đôi khi bỏ trống
            rows.push([phieuId, c.id, mucQuanh(3 + hs.khoiLuong, 0.7), null]);
          } else if (rnd() < 0.6) {
            rows.push([phieuId, c.id, null, c.ma_cau === '4.1' ? chon(Y_KIEN_TOT) : chon(Y_KIEN_GOP_Y)]);
          }
        }
        await conn.query('INSERT INTO chi_tiet_tra_loi (phieu_id, cau_hoi_id, diem, noi_dung) VALUES ?', [rows]);
        tongPhieu++;
      }
    }

    // Nhật ký email giả lập để biểu đồ tiến độ có vạch "Mở đợt" (ngày 0) và 2 lần "Nhắc tự động" (ngày 10, 12)
    const [svTk] = await conn.query(
      `SELECT DISTINCT sv.tai_khoan_id FROM dot_lop dl JOIN dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = dl.lop_hoc_phan_id
         JOIN sinh_vien sv ON sv.id = dk.sinh_vien_id WHERE dl.dot_khao_sat_id = ?`, [dotId]);
    const ghiThu = (loai, ngay, ds) => ds.length && conn.query(
      'INSERT INTO nhat_ky_email (tai_khoan_id, loai, dot_khao_sat_id, trang_thai, created_at) VALUES ?',
      [ds.map((x) => [x.tai_khoan_id, loai, dotId, 'da_gui', new Date(Date.now() - (SO_NGAY - ngay) * 86400000)])]);
    await ghiThu('mo_dot', 0, svTk);
    await ghiThu('nhac_tu_dong', 10, svTk.slice(0, 8));
    await ghiThu('nhac_tu_dong', 12, svTk.slice(0, 6));

    await conn.commit();
    console.log(`Đã tạo đợt demo #${dotId}: ${lops.length} lớp, ${tongPhieu} phiếu.`);
    console.log(`Admin xem: /dotkhaosat/${dotId}   Giảng viên gv001 xem: Lớp của tôi → Kết quả`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch((err) => { console.error('Lỗi:', err.message); process.exit(1); });
