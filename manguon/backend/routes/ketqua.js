// KẾT QUẢ KHẢO SÁT của 1 lớp trong 1 đợt: GET /ket-qua/:dot/:lop
// Admin xem mọi lớp; giảng viên chỉ xem lớp mình dạy; sinh viên không xem được (chặn ở app.js).
const express = require('express');
const kq = require('../lib/ketqua');
const ks = require('../lib/khaosat');
const { toId } = require('../lib/validate');
const { render403, render404 } = require('../middleware/errors');
const router = express.Router();

router.get('/:dot/:lop', async (req, res, next) => {
  try {
    const dotId = toId(req.params.dot); const lopId = toId(req.params.lop);
    const lop = dotId && lopId ? await kq.info(dotId, lopId) : null;
    if (!lop) return render404(res, 'Không tìm thấy lớp này trong đợt khảo sát.');
    if (req.user.vai_tro === 'giang_vien' && lop.giang_vien_id !== req.user.giang_vien_id) return render403(res, 'Bạn chỉ xem được kết quả các lớp mình giảng dạy.');

    const lyDo = kq.lyDoAn(lop, res.app.locals.ngayGio);
    const ketQua = lyDo ? null : await kq.aggregate(dotId, lopId);

    res.render('ketqua/show', {
      title: 'Kết quả khảo sát', back: req.user.vai_tro === 'admin' ? `/dotkhaosat/${dotId}` : '/gv',
      lop, ketQua, lyDo, phans: await ks.questionSet(), MUC_SAO: ks.MUC_SAO, MUC_KHOI_LUONG: ks.MUC_KHOI_LUONG, tenHocKy: ks.tenHocKy,
      scripts: lyDo ? [] : ['/vendor/chartjs/chart.umd.min.js', '/js/bieudo.js'],
    });
  } catch (err) { next(err); }
});

module.exports = router;
