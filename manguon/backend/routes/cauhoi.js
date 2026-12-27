// Bộ câu hỏi: cố định theo phiếu chính thức của trường, Admin chỉ xem.
// (Sửa câu hỏi giữa chừng sẽ làm sai số liệu thống kê của các đợt đã có.)
const express = require('express');
const pool = require('../db');
const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const [phans] = await pool.query('SELECT * FROM phan_cau_hoi ORDER BY thu_tu');
    const [caus] = await pool.query('SELECT * FROM cau_hoi ORDER BY phan_id, thu_tu');
    phans.forEach((p) => { p.cau = caus.filter((c) => c.phan_id === p.id); });
    res.render('cauhoi/index', { title: 'Bộ câu hỏi', phans, tong: caus.length, batBuoc: caus.filter((c) => c.bat_buoc).length });
  } catch (err) { next(err); }
});

module.exports = router;
