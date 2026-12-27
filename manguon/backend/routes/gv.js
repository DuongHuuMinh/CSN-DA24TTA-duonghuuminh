// GIẢNG VIÊN: các lớp mình dạy và tiến độ khảo sát của từng lớp.
// Giảng viên chỉ thấy số lượt đã nộp, không thấy sinh viên nào đã nộp.
const express = require('express');
const pool = require('../db');
const { DOT_KET_THUC_SQL, NGUONG_AN_DANH } = require('../lib/ketqua');
const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.id AS lop_id, l.ma_lop_hp, m.ten_mon, hk.ky, hk.nam_bat_dau,
              d.id AS dot_id, d.ten AS dot_ten, d.ngay_bat_dau, d.han_chot, d.trang_thai,
              ${DOT_KET_THUC_SQL} AS ket_thuc,
              (SELECT COUNT(*) FROM dang_ky_hoc_phan dk WHERE dk.lop_hoc_phan_id = l.id) AS si_so,
              (SELECT COUNT(*) FROM phieu_tra_loi p WHERE p.dot_khao_sat_id = d.id AND p.lop_hoc_phan_id = l.id) AS so_phieu
         FROM lop_hoc_phan l JOIN mon_hoc m ON m.id = l.mon_hoc_id JOIN hoc_ky hk ON hk.id = l.hoc_ky_id
         LEFT JOIN dot_lop dl ON dl.lop_hoc_phan_id = l.id
         LEFT JOIN dot_khao_sat d ON d.id = dl.dot_khao_sat_id AND d.trang_thai <> 'nhap'
        WHERE l.giang_vien_id = ?
        ORDER BY hk.nam_bat_dau DESC, hk.ky DESC, l.ma_lop_hp, d.ngay_bat_dau DESC`, [req.user.giang_vien_id]);
    res.render('gv/index', { title: 'Lớp của tôi', rows, NGUONG_AN_DANH });
  } catch (err) { next(err); }
});

module.exports = router;
