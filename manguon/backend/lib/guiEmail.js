// =============================================================
// CÁC LOẠI EMAIL CỦA HỆ THỐNG (dùng Nodemailer qua lib/mailer.js)
//  - moDot(dotId)          : báo sinh viên khi Admin mở đợt
//  - nhac(dotId, loai)     : nhắc sinh viên CHƯA làm hết phiếu (thủ công hoặc tự động)
//  - nhacTuDong()          : node-cron gọi mỗi sáng, nhắc khi còn 3 ngày và 1 ngày
//  - baoKetQua(dotId)      : báo giảng viên khi kết quả lớp đã xem được
//
// Ẩn danh: danh sách "chưa làm" lấy từ bảng luot_khao_sat (chỉ biết AI đã nộp,
// không có nội dung). Không thư nào đọc bảng phieu_tra_loi theo từng sinh viên.
// =============================================================
const pool = require('../db');
const mailer = require('./mailer');
const mau = require('./emailMau');
const tb = require('./thongbao');
const { ngayGio } = require('./ngay');
const { NGUONG_AN_DANH, DOT_KET_THUC_SQL } = require('./ketqua');

// Các mốc nhắc tự động: số ngày còn lại tới hạn chót (mặc định 3 và 1)
const mocNhac = () => String(process.env.NHAC_TRUOC_NGAY || '3,1')
  .split(',').map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x >= 0);

// Đợt đang trong thời gian làm phiếu
const DOT_DANG_LAM_SQL = "d.trang_thai = 'dang_mo' AND NOW() BETWEEN d.ngay_bat_dau AND d.han_chot";

async function getDot(dotId) {
  const [[dot]] = await pool.query(
    `SELECT d.id, d.ten, d.loi_nhan, d.ngay_bat_dau, d.han_chot, d.trang_thai,
            (${DOT_DANG_LAM_SQL}) AS dang_lam, ${DOT_KET_THUC_SQL} AS ket_thuc,
            DATEDIFF(DATE(d.han_chot), CURDATE()) AS con_ngay
       FROM dot_khao_sat d WHERE d.id = ?`, [dotId]);
  return dot;
}

// Báo mở đợt cho mọi sinh viên của đợt (bỏ qua người đã nhận thư mở đợt này)
async function moDot(dotId) {
  const dot = await getDot(dotId);
  if (!dot) return { ok: 0, loi: 0 };
  const [svs] = await pool.query(
    `SELECT DISTINCT tk.id, tk.ho_ten, tk.email
       FROM dot_lop dl JOIN dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = dl.lop_hoc_phan_id
       JOIN sinh_vien sv ON sv.id = dk.sinh_vien_id JOIN tai_khoan tk ON tk.id = sv.tai_khoan_id
      WHERE dl.dot_khao_sat_id = ? AND tk.trang_thai = 'hoat_dong'
        AND NOT EXISTS (SELECT 1 FROM nhat_ky_email e WHERE e.tai_khoan_id = tk.id AND e.dot_khao_sat_id = dl.dot_khao_sat_id
                          AND e.loai = 'mo_dot' AND e.trang_thai = 'da_gui')`, [dotId]);
  const link = `${mailer.appUrl()}/sv/khao-sat`;
  return mailer.sendMany(svs.map((s) => ({
    msg: { to: s.email, ...mau.moDot({ hoTen: s.ho_ten, tenDot: dot.ten, loiNhan: dot.loi_nhan, batDau: ngayGio(dot.ngay_bat_dau), hanChot: ngayGio(dot.han_chot), link }) },
    log: { taiKhoanId: s.id, loai: 'mo_dot', dotId },
  })));
}

// Sinh viên còn môn chưa làm trong đợt, kèm số môn còn thiếu
async function chuaLam(dotId, chiNguoiChuaNhacHomNay = false) {
  const [rows] = await pool.query(
    `SELECT tk.id, tk.ho_ten, tk.email, COUNT(*) AS so_mon
       FROM dot_lop dl JOIN dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = dl.lop_hoc_phan_id
       JOIN sinh_vien sv ON sv.id = dk.sinh_vien_id JOIN tai_khoan tk ON tk.id = sv.tai_khoan_id
       LEFT JOIN luot_khao_sat x ON x.sinh_vien_id = dk.sinh_vien_id
             AND x.dot_khao_sat_id = dl.dot_khao_sat_id AND x.lop_hoc_phan_id = dl.lop_hoc_phan_id
      WHERE dl.dot_khao_sat_id = ? AND x.sinh_vien_id IS NULL AND tk.trang_thai = 'hoat_dong'
        ${chiNguoiChuaNhacHomNay ? `AND NOT EXISTS (SELECT 1 FROM nhat_ky_email e WHERE e.tai_khoan_id = tk.id
              AND e.dot_khao_sat_id = dl.dot_khao_sat_id AND e.loai = 'nhac_tu_dong' AND e.trang_thai = 'da_gui'
              AND e.created_at >= CURDATE())` : ''}
      GROUP BY tk.id, tk.ho_ten, tk.email`, [dotId]);
  return rows;
}

// Gửi thư nhắc. loai = 'nhac_thu_cong' (Admin bấm nút) hoặc 'nhac_tu_dong' (node-cron)
async function nhac(dotId, loai) {
  const dot = await getDot(dotId);
  if (!dot || !dot.dang_lam) return { ok: 0, loi: 0, soNguoi: 0 };
  const svs = await chuaLam(dotId, loai === 'nhac_tu_dong');
  const link = `${mailer.appUrl()}/sv/khao-sat`;
  const kq = await mailer.sendMany(svs.map((s) => ({
    msg: { to: s.email, ...mau.nhac({ hoTen: s.ho_ten, tenDot: dot.ten, soMon: Number(s.so_mon), hanChot: ngayGio(dot.han_chot), conNgay: Number(dot.con_ngay), link }) },
    log: { taiKhoanId: s.id, loai, dotId },
  })));
  return { ...kq, soNguoi: svs.length };
}

// node-cron gọi mỗi sáng: nhắc các đợt đang mở có số ngày còn lại đúng một mốc nhắc
async function nhacTuDong() {
  const moc = mocNhac();
  if (!moc.length) return [];
  const [dots] = await pool.query(
    `SELECT d.id FROM dot_khao_sat d WHERE ${DOT_DANG_LAM_SQL} AND DATEDIFF(DATE(d.han_chot), CURDATE()) IN (?)`, [moc]);
  const out = [];
  for (const d of dots) out.push({ dotId: d.id, ...(await nhac(d.id, 'nhac_tu_dong')) });
  return out;
}

// Báo giảng viên khi đợt đã kết thúc: mỗi giảng viên 1 thư liệt kê các lớp đủ phiếu.
// Lớp dưới NGUONG_AN_DANH phiếu không được nêu vì kết quả lớp đó không hiện.
async function baoKetQua(dotId) {
  const dot = await getDot(dotId);
  if (!dot || !dot.ket_thuc) return { ok: 0, loi: 0 };
  const [lops] = await pool.query(
    `SELECT tk.id AS tk_id, tk.ho_ten, tk.email, l.id AS lop_id, l.ma_lop_hp, m.ten_mon,
            (SELECT COUNT(*) FROM phieu_tra_loi p WHERE p.dot_khao_sat_id = dl.dot_khao_sat_id AND p.lop_hoc_phan_id = l.id) AS so_phieu,
            EXISTS (SELECT 1 FROM nhat_ky_email e WHERE e.tai_khoan_id = tk.id AND e.dot_khao_sat_id = dl.dot_khao_sat_id AND e.loai = 'ket_qua') AS da_bao
       FROM dot_lop dl JOIN lop_hoc_phan l ON l.id = dl.lop_hoc_phan_id JOIN mon_hoc m ON m.id = l.mon_hoc_id
       JOIN giang_vien gv ON gv.id = l.giang_vien_id JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id
      WHERE dl.dot_khao_sat_id = ? AND tk.trang_thai = 'hoat_dong'
        AND NOT EXISTS (SELECT 1 FROM nhat_ky_email e WHERE e.tai_khoan_id = tk.id AND e.dot_khao_sat_id = dl.dot_khao_sat_id
                          AND e.loai = 'ket_qua' AND e.trang_thai = 'da_gui')
      ORDER BY tk.id, m.ten_mon`, [dotId]);
  const theoGv = new Map();
  lops.filter((l) => Number(l.so_phieu) >= NGUONG_AN_DANH).forEach((l) => {
    if (!theoGv.has(l.tk_id)) theoGv.set(l.tk_id, { ...l, lops: [] });
    theoGv.get(l.tk_id).lops.push({ ...l, link: `${mailer.appUrl()}/ket-qua/${dotId}/${l.lop_id}` });
  });
  const list = [];
  for (const g of theoGv.values()) {
    // Thông báo trong hệ thống chỉ tạo lần đầu (lần sau là gửi lại thư bị lỗi)
    if (!Number(g.da_bao)) await tb.toAccount(g.tk_id, `Đã có kết quả ${dot.ten}`, `Kết quả ${g.lops.length} lớp của bạn đã xem được trong mục Lớp của tôi.`);
    list.push({ msg: { to: g.email, ...mau.ketQua({ hoTen: g.ho_ten, tenDot: dot.ten, lops: g.lops }) }, log: { taiKhoanId: g.tk_id, loai: 'ket_qua', dotId } });
  }
  return mailer.sendMany(list);
}

// node-cron gọi định kỳ: báo kết quả cho mọi đợt đã kết thúc mà còn giảng viên chưa được báo
async function baoKetQuaTatCa() {
  const [dots] = await pool.query(`SELECT d.id FROM dot_khao_sat d WHERE ${DOT_KET_THUC_SQL} AND d.han_chot > NOW() - INTERVAL 60 DAY`);
  const out = [];
  for (const d of dots) out.push({ dotId: d.id, ...(await baoKetQua(d.id)) });
  return out;
}

module.exports = { moDot, nhac, nhacTuDong, baoKetQua, baoKetQuaTatCa, chuaLam, mocNhac };
