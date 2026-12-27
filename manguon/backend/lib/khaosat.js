// Truy vấn dùng chung cho phần khảo sát: trạng thái từng môn của sinh viên, bộ câu hỏi.
const pool = require('../db');

// Trạng thái của 1 môn (lớp học phần trong 1 đợt) đối với 1 sinh viên, tính bằng giờ của CSDL:
//   done     đã gửi phiếu
//   todo     đợt đang mở, đang trong thời gian làm, chưa gửi
//   upcoming đợt đã mở nhưng chưa đến ngày bắt đầu
//   late     đợt đã đóng hoặc đã qua hạn chót mà chưa gửi
// Đợt ở trạng thái nháp không hiện với sinh viên.
const STATUS_SQL = `CASE
    WHEN lk.sinh_vien_id IS NOT NULL THEN 'done'
    WHEN d.trang_thai = 'dang_mo' AND NOW() BETWEEN d.ngay_bat_dau AND d.han_chot THEN 'todo'
    WHEN d.trang_thai = 'dang_mo' AND NOW() < d.ngay_bat_dau THEN 'upcoming'
    ELSE 'late' END`;

const BASE_FROM = `
  FROM dang_ky_hoc_phan dk
  JOIN dot_lop dl ON dl.lop_hoc_phan_id = dk.lop_hoc_phan_id
  JOIN dot_khao_sat d ON d.id = dl.dot_khao_sat_id AND d.trang_thai <> 'nhap'
  JOIN lop_hoc_phan l ON l.id = dk.lop_hoc_phan_id
  JOIN mon_hoc m ON m.id = l.mon_hoc_id
  JOIN hoc_ky hk ON hk.id = d.hoc_ky_id
  JOIN giang_vien gv ON gv.id = l.giang_vien_id
  JOIN tai_khoan tgv ON tgv.id = gv.tai_khoan_id
  LEFT JOIN luot_khao_sat lk ON lk.sinh_vien_id = dk.sinh_vien_id
       AND lk.dot_khao_sat_id = d.id AND lk.lop_hoc_phan_id = l.id`;

async function svItems(svId, { dotId, lopId } = {}) {
  const where = ['dk.sinh_vien_id = ?']; const params = [svId];
  if (dotId) { where.push('d.id = ?'); params.push(dotId); }
  if (lopId) { where.push('l.id = ?'); params.push(lopId); }
  const [rows] = await pool.query(
    `SELECT d.id AS dot_id, d.ten AS dot_ten, d.loi_nhan AS dot_loi_nhan, d.ngay_bat_dau, d.han_chot, d.hoc_ky_id, hk.ky, hk.nam_bat_dau,
            l.id AS lop_id, l.ma_lop_hp, m.ten_mon, tgv.ho_ten AS giang_vien, gv.hoc_vi, lk.ngay_gui,
            ${STATUS_SQL} AS st, DATEDIFF(d.han_chot, NOW()) AS con_ngay
       ${BASE_FROM}
      WHERE ${where.join(' AND ')}
      ORDER BY d.han_chot, m.ten_mon`, params);
  return rows;
}

async function svTodoCount(svId) {
  const [[r]] = await pool.query(`SELECT COUNT(*) n ${BASE_FROM} WHERE dk.sinh_vien_id = ? AND ${STATUS_SQL} = 'todo'`, [svId]);
  return r.n;
}

// Bộ câu hỏi: [{ id, ma_phan, tieu_de, loai, ghi_chu, cau: [...] }]
async function questionSet() {
  const [phans] = await pool.query('SELECT * FROM phan_cau_hoi ORDER BY thu_tu');
  const [caus] = await pool.query('SELECT * FROM cau_hoi ORDER BY phan_id, thu_tu');
  phans.forEach((p) => { p.cau = caus.filter((c) => c.phan_id === p.id).map((c) => ({ ...c, loai: p.loai })); });
  return phans;
}

const tenHocKy = (x) => `HK${x.ky} ${x.nam_bat_dau}–${x.nam_bat_dau + 1}`;
// Chữ viết tắt môn: 2 chữ cái đầu của 2 từ đầu ("Thống kê ..." -> "TK")
const vietTatMon = (ten) => ten.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const MUC_SAO = ['', 'Hoàn toàn không đồng ý', 'Không đồng ý', 'Phân vân / Trung lập', 'Đồng ý', 'Hoàn toàn đồng ý'];
const MUC_KHOI_LUONG = ['', 'Quá ít', 'Hơi ít', 'Phù hợp', 'Khá nhiều', 'Quá nhiều'];

module.exports = { svItems, svTodoCount, questionSet, tenHocKy, vietTatMon, MUC_SAO, MUC_KHOI_LUONG, STATUS_SQL };
