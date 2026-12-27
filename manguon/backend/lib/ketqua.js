// Tổng hợp kết quả khảo sát của 1 lớp trong 1 đợt.
// Quy tắc ẩn danh khi xem kết quả:
//  1. Chỉ hiện khi đợt đã kết thúc (đã đóng hoặc qua hạn chót). Nếu xem được kết quả
//     trong lúc đợt đang mở, người xem có thể so kết quả trước và sau khi một sinh viên
//     cụ thể nộp để đoán ra câu trả lời của sinh viên đó.
//  2. Lớp phải có ít nhất NGUONG_AN_DANH phiếu.
//  3. Chỉ hiện số liệu gộp; ý kiến mở hiện theo thứ tự ngẫu nhiên, tách rời từng câu.
const crypto = require('crypto');
const pool = require('../db');

const NGUONG_AN_DANH = 3;
const DOT_KET_THUC_SQL = "(d.trang_thai = 'da_dong' OR (d.trang_thai = 'dang_mo' AND NOW() > d.han_chot))";

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function info(dotId, lopId) {
  const [rows] = await pool.query(
    `SELECT d.id AS dot_id, d.ten AS dot_ten, d.ngay_bat_dau, d.han_chot, d.trang_thai, ${DOT_KET_THUC_SQL} AS ket_thuc,
            l.id AS lop_id, l.ma_lop_hp, l.giang_vien_id, m.ten_mon, tk.ho_ten AS giang_vien, gv.hoc_vi, hk.ky, hk.nam_bat_dau,
            (SELECT COUNT(*) FROM dang_ky_hoc_phan dk WHERE dk.lop_hoc_phan_id = l.id) AS si_so,
            (SELECT COUNT(*) FROM phieu_tra_loi p WHERE p.dot_khao_sat_id = d.id AND p.lop_hoc_phan_id = l.id) AS so_phieu
       FROM dot_lop dl JOIN dot_khao_sat d ON d.id = dl.dot_khao_sat_id
       JOIN lop_hoc_phan l ON l.id = dl.lop_hoc_phan_id JOIN mon_hoc m ON m.id = l.mon_hoc_id
       JOIN giang_vien gv ON gv.id = l.giang_vien_id JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id
       JOIN hoc_ky hk ON hk.id = d.hoc_ky_id
      WHERE dl.dot_khao_sat_id = ? AND dl.lop_hoc_phan_id = ? AND d.trang_thai <> 'nhap'`, [dotId, lopId]);
  return rows[0];
}

// Phân bố điểm từng câu: { cau_hoi_id: { n, tb, dem: [_,c1..c5] } } và ý kiến mở đã xáo trộn
async function aggregate(dotId, lopId) {
  const [dist] = await pool.query(
    `SELECT ct.cau_hoi_id, ct.diem, COUNT(*) AS n
       FROM chi_tiet_tra_loi ct JOIN phieu_tra_loi p ON p.id = ct.phieu_id
      WHERE p.dot_khao_sat_id = ? AND p.lop_hoc_phan_id = ? AND ct.diem IS NOT NULL
      GROUP BY ct.cau_hoi_id, ct.diem`, [dotId, lopId]);
  const stats = {};
  dist.forEach((r) => {
    const s = stats[r.cau_hoi_id] || (stats[r.cau_hoi_id] = { n: 0, tong: 0, dem: [0, 0, 0, 0, 0, 0] });
    s.n += r.n; s.tong += r.diem * r.n; s.dem[r.diem] = r.n;
  });
  Object.values(stats).forEach((s) => { s.tb = s.n ? s.tong / s.n : null; });
  const [texts] = await pool.query(
    `SELECT ct.cau_hoi_id, ct.noi_dung
       FROM chi_tiet_tra_loi ct JOIN phieu_tra_loi p ON p.id = ct.phieu_id
      WHERE p.dot_khao_sat_id = ? AND p.lop_hoc_phan_id = ? AND ct.noi_dung IS NOT NULL`, [dotId, lopId]);
  const yKien = {};
  texts.forEach((t) => { (yKien[t.cau_hoi_id] = yKien[t.cau_hoi_id] || []).push(t.noi_dung); });
  Object.values(yKien).forEach(shuffle);
  return { stats, yKien };
}

// Lý do chưa được xem kết quả (null = xem được). Dùng chung cho trang kết quả và API biểu đồ.
function lyDoAn(lop, ngayGio) {
  if (!lop.ket_thuc) return `Kết quả hiện sau khi đợt kết thúc (hạn chót ${ngayGio(lop.han_chot)}). Như vậy không ai so được kết quả trước và sau khi một sinh viên nộp phiếu.`;
  if (lop.so_phieu < NGUONG_AN_DANH) return `Lớp chỉ có ${lop.so_phieu} phiếu, chưa đủ ${NGUONG_AN_DANH} phiếu tối thiểu. Kết quả không được hiện để tránh đoán ra người trả lời.`;
  return null;
}

// Dữ liệu cho biểu đồ (Chart.js): chỉ số liệu gộp, KHÔNG có ý kiến mở.
//  cau : từng câu có điểm (phần A, B, C): số trả lời, trung bình, số người chọn mỗi mức 1–5
//  nhom: điểm trung bình theo nhóm tiêu chí I–IV của phần A và cả phần B (cho biểu đồ radar)
function bieuDo(phans, stats) {
  const cau = []; const nhom = new Map();
  phans.filter((p) => p.loai !== 'mo').forEach((p) => {
    p.cau.forEach((c) => {
      const s = stats[c.id] || { n: 0, tong: 0, tb: null, dem: [0, 0, 0, 0, 0, 0] };
      cau.push({ ma: c.ma_cau, phan: p.ma_phan, loai: p.loai, noi_dung: c.noi_dung, n: s.n, tb: s.tb, dem: s.dem.slice(1) });
      if (p.loai !== 'sao') return; // phần C là khối lượng, "Phù hợp" (3) là tốt nhất nên không tính trung bình chung
      const ten = p.ma_phan === 'A' ? (c.nhom || 'Phần A') : `Phần ${p.ma_phan}`;
      const g = nhom.get(ten) || { ten, n: 0, tong: 0 };
      g.n += s.n; g.tong += s.tong || 0; nhom.set(ten, g);
    });
  });
  return { cau, nhom: [...nhom.values()].map((g) => ({ ten: g.ten, tb: g.n ? g.tong / g.n : null })) };
}

module.exports = { NGUONG_AN_DANH, DOT_KET_THUC_SQL, info, aggregate, lyDoAn, bieuDo };
