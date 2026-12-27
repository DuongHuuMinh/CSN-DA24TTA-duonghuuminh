// Tạo thông báo trong hệ thống (màn hình Thông báo). Email thông báo làm ở Giai đoạn 4.
const pool = require('../db');

// Gửi 1 thông báo tới mọi sinh viên thuộc các lớp của một đợt khảo sát
async function toStudentsOfRound(dotId, tieuDe, noiDung, conn = pool) {
  const [r] = await conn.query(
    `INSERT INTO thong_bao (tai_khoan_id, tieu_de, noi_dung)
     SELECT DISTINCT sv.tai_khoan_id, ?, ?
       FROM dot_lop dl JOIN dang_ky_hoc_phan dk ON dk.lop_hoc_phan_id = dl.lop_hoc_phan_id
       JOIN sinh_vien sv ON sv.id = dk.sinh_vien_id
      WHERE dl.dot_khao_sat_id = ?`, [tieuDe, noiDung, dotId]);
  return r.affectedRows;
}

function toAccount(taiKhoanId, tieuDe, noiDung, conn = pool) {
  return conn.query('INSERT INTO thong_bao (tai_khoan_id, tieu_de, noi_dung) VALUES (?, ?, ?)', [taiKhoanId, tieuDe, noiDung]);
}

module.exports = { toStudentsOfRound, toAccount };
