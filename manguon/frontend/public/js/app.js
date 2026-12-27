// Script dùng chung (không viết script trực tiếp trong trang vì chính sách CSP chặn script nội tuyến).
(function () {
  var KHOA = 'banSaoPhieu'; // khóa sessionStorage của bản sao câu trả lời (xem cuối file)
  // Hộp xác nhận: <button data-confirm="/duong-dan" data-title="..." data-text="..." data-ok="Xóa">
  var dlg = document.getElementById('confirmDlg');
  document.querySelectorAll('[data-confirm]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!dlg) return;
      document.getElementById('confirmForm').action = btn.dataset.confirm;
      document.getElementById('confirmTitle').textContent = btn.dataset.title || 'Xác nhận';
      document.getElementById('confirmText').textContent = btn.dataset.text || '';
      var ok = document.getElementById('confirmOk');
      ok.textContent = btn.dataset.ok || 'Đồng ý';
      ok.className = 'btn ' + (btn.dataset.okClass || 'btn-danger');
      dlg.showModal();
    });
  });
  document.querySelectorAll('[data-close-dialog]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });

  // Ô chọn tự gửi form khi đổi (bộ lọc)
  document.querySelectorAll('select[data-autosubmit]').forEach(function (s) {
    s.addEventListener('change', function () { s.form.submit(); });
  });

  // Nhập CSV: đọc file người dùng chọn vào ô văn bản (vẫn dán tay được nếu không có JS)
  var file = document.getElementById('csvFile');
  if (file) {
    file.addEventListener('change', function () {
      var f = file.files[0];
      if (!f) return;
      if (f.size > 1024 * 1024) { alertBox('File lớn hơn 1 MB.'); file.value = ''; return; }
      var r = new FileReader();
      r.onload = function () { document.getElementById('csv').value = r.result; };
      r.readAsText(f, 'utf-8');
    });
  }
  function alertBox(msg) {
    var el = document.getElementById('csvMsg');
    if (el) el.textContent = msg;
  }

  // Form đợt khảo sát: chỉ hiện lớp thuộc học kỳ đang chọn, lọc thêm theo môn/giảng viên/từ khóa,
  // đếm số lớp và sinh viên đã chọn, đặt nhanh hạn chót, cập nhật phần "Xem lại". Server vẫn kiểm tra lại.
  var hk = document.getElementById('hoc_ky_id');
  var lopBox = document.getElementById('lopBox');
  if (hk && lopBox) {
    var rows = Array.prototype.slice.call(lopBox.querySelectorAll('[data-hk]'));
    var locMon = document.getElementById('locMon'), locGv = document.getElementById('locGv'), locQ = document.getElementById('locQ');
    var $ = function (id) { return document.getElementById(id); };
    ['lopLoc', 'lopNut', 'lopDem', 'hanNhanh', 'tomTat'].forEach(function (id) { if ($(id)) $(id).hidden = false; });
    var hienThi = function (d) { if (!d) return ''; var t = new Date(d); if (isNaN(t)) return '';
      var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
      return p2(t.getDate()) + '/' + p2(t.getMonth() + 1) + '/' + t.getFullYear() + ' ' + p2(t.getHours()) + ':' + p2(t.getMinutes()); };
    var tomTat = function () {
      var chon = rows.filter(function (r) { return !r.dataset.an && r.querySelector('input').checked; });
      var sv = chon.reduce(function (a, r) { return a + Number(r.dataset.si || 0); }, 0);
      $('lopSo').textContent = chon.length; $('svSo').textContent = sv;
      if (!$('tomTat')) return;
      var ten = document.getElementById('ten').value.trim();
      $('ttTen').textContent = ten || 'Chưa nhập';
      $('ttHk').textContent = hk.value ? hk.options[hk.selectedIndex].text : 'Chưa chọn';
      var bd = hienThi(document.getElementById('ngay_bat_dau').value), hc = hienThi(document.getElementById('han_chot').value);
      $('ttTg').textContent = bd && hc ? bd + ' đến ' + hc : 'Chưa chọn đủ ngày bắt đầu và hạn chót';
      $('ttLop').textContent = chon.length ? chon.length + ' lớp, ' + sv + ' sinh viên: ' + chon.map(function (r) { return r.dataset.ma; }).join(', ') : 'Chưa chọn lớp nào';
      var ln = document.getElementById('loi_nhan').value.trim();
      $('ttLn').textContent = ln || 'Không có';
    };
    var loc = function () {
      var q = (locQ.value || '').trim().toLowerCase(), hien = 0;
      rows.forEach(function (row) {
        var dungHk = row.dataset.hk === hk.value;
        // Lớp khác học kỳ: ẩn và bỏ chọn (server cũng chặn). Lớp không khớp bộ lọc: chỉ ẩn, vẫn giữ lựa chọn.
        if (!dungHk) { row.querySelector('input').checked = false; row.dataset.an = '1'; } else { delete row.dataset.an; }
        var khop = dungHk && (!locMon.value || row.dataset.mon === locMon.value) && (!locGv.value || row.dataset.gv === locGv.value)
          && (!q || (row.dataset.ma + ' ' + row.dataset.mon + ' ' + row.dataset.gv).toLowerCase().indexOf(q) >= 0);
        row.hidden = !khop; if (khop) hien++;
      });
      $('lopEmpty').hidden = hien > 0;
      var tong = rows.filter(function (r) { return !r.dataset.an; }).length;
      $('lopHien').textContent = hk.value ? 'Đang hiện ' + hien + '/' + tong + ' lớp của học kỳ' : 'Hãy chọn học kỳ ở mục 1';
      tomTat();
    };
    var datTatCa = function (v) { rows.forEach(function (r) { if (!r.hidden) r.querySelector('input').checked = v; }); tomTat(); };
    $('lopChonHet').addEventListener('click', function () { datTatCa(true); });
    $('lopBoHet').addEventListener('click', function () { datTatCa(false); });
    [hk, locMon, locGv].forEach(function (el) { el.addEventListener('change', loc); });
    locQ.addEventListener('input', loc);
    lopBox.addEventListener('change', tomTat);
    ['ten', 'loi_nhan', 'ngay_bat_dau', 'han_chot'].forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener('input', tomTat); });
    // Đặt nhanh hạn chót = ngày bắt đầu + N ngày, lúc 23:59
    document.querySelectorAll('#hanNhanh [data-ngay]').forEach(function (b) {
      b.addEventListener('click', function () {
        var bdEl = document.getElementById('ngay_bat_dau'), hcEl = document.getElementById('han_chot');
        var t = bdEl.value ? new Date(bdEl.value) : new Date();
        if (!bdEl.value) { t.setHours(0, 0, 0, 0); var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
          bdEl.value = t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate()) + 'T00:00'; }
        var h = new Date(t.getTime()); h.setDate(h.getDate() + Number(b.dataset.ngay)); h.setHours(23, 59, 0, 0);
        var q2 = function (n) { return (n < 10 ? '0' : '') + n; };
        hcEl.value = h.getFullYear() + '-' + q2(h.getMonth() + 1) + '-' + q2(h.getDate()) + 'T23:59';
        tomTat();
      });
    });
    loc();
  }

  // Phiếu đánh giá: đếm số câu bắt buộc đã trả lời, hiện mức của sao, báo câu còn thiếu trước khi gửi.
  // Server vẫn kiểm tra lại toàn bộ; tắt JavaScript thì phiếu vẫn gửi được.
  var survey = document.getElementById('surveyForm');
  if (survey) {
    var reqs = survey.querySelectorAll('.q[data-req]');
    var answered = function (q) { return !!q.querySelector('input:checked'); };
    var refresh = function () {
      var n = 0;
      reqs.forEach(function (q) { if (answered(q)) n++; });
      document.getElementById('cnt').textContent = n;
      document.getElementById('fbar').value = n;
      // Trả lời đủ thì ẩn dòng báo lỗi "còn thiếu câu"
      if (n === reqs.length) document.getElementById('formErr').hidden = true;
      survey.querySelectorAll('section[data-part]').forEach(function (sec) {
        var a = document.querySelector('.partnav a[data-part="' + sec.dataset.part + '"]');
        var qs = sec.querySelectorAll('.q[data-req]');
        if (!a || !qs.length) return;
        var d = 0;
        qs.forEach(function (q) { if (answered(q)) d++; });
        a.querySelector('.k').textContent = d + '/' + qs.length;
        a.classList.toggle('full', d === qs.length);
      });
    };
    survey.addEventListener('change', function (e) {
      var t = e.target;
      if (t.type !== 'radio') return;
      var q = t.closest('.q');
      q.classList.remove('miss');
      var txt = q.querySelector('.star-txt');
      if (txt) txt.textContent = t.dataset.text || '';
      refresh();
    });
    var sending = false;
    survey.addEventListener('submit', function (e) {
      var miss = [];
      reqs.forEach(function (q) { if (!answered(q)) { q.classList.add('miss'); miss.push(q); } });
      var err = document.getElementById('formErr');
      if (miss.length) {
        e.preventDefault();
        err.textContent = 'Còn ' + miss.length + ' câu bắt buộc chưa trả lời (tô đỏ nhạt).';
        err.hidden = false;
        miss[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      // Chặn bấm gửi 2 lần liên tiếp (server cũng chặn bằng khóa chính)
      if (sending) { e.preventDefault(); return; }
      sending = true;
      luuBanSao();
      var b = survey.querySelector('button[type=submit]');
      b.disabled = true; b.lastChild.textContent = 'Đang gửi...';
    });
    refresh();
    // Mở lại phiếu (lần đầu hoặc bị trả lại vì lỗi): bỏ bản sao cũ chưa dùng
    xoaBanSao();
  }

  // ===== Bản sao câu trả lời của sinh viên =====
  // Lúc bấm gửi, câu trả lời được chép vào sessionStorage của thẻ trình duyệt này (không gửi thêm gì lên máy chủ).
  // Sau khi gửi thành công, trang Đã làm hiện nút in bản sao ra PDF. Bản sao mất khi xóa, đăng xuất hoặc đóng thẻ.
  function xoaBanSao() { try { sessionStorage.removeItem(KHOA); } catch (e) { /* trình duyệt chặn lưu trữ */ } }
  function chu(el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function luuBanSao() {
    try {
      var m = survey.getAttribute('action').match(/\/(\d+)\/(\d+)$/);
      var head = document.querySelector('.form-head');
      var phan = [];
      survey.querySelectorAll('section.part').forEach(function (sec) {
        var cau = [];
        sec.querySelectorAll('.q').forEach(function (q) {
          var p = q.querySelector('p').cloneNode(true);
          var num = p.querySelector('.num'); var so = chu(num); if (num) num.remove();
          p.querySelectorAll('.req').forEach(function (r) { r.remove(); });
          var tl = '';
          var c = q.querySelector('input:checked');
          if (c) tl = c.dataset.text ? c.value + ' sao – ' + c.dataset.text : chu(q.querySelector('label[for="' + c.id + '"]'));
          var ta = q.querySelector('textarea'); if (ta) tl = ta.value.trim();
          cau.push({ so: so, hoi: chu(p), tl: tl });
        });
        phan.push({ ten: chu(sec.querySelector('.part-h b')), cau: cau });
      });
      var d = new Date();
      sessionStorage.setItem(KHOA, JSON.stringify({
        khoa: m[1] + '-' + m[2], mon: chu(head.querySelector('.fh-title')),
        dong: [].map.call(head.querySelectorAll('.muted.small'), chu).slice(0, 2),
        ngay: ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(), phan: phan,
      }));
    } catch (e) { /* không lưu được bản sao thì phiếu vẫn gửi bình thường */ }
  }
  var box = document.getElementById('banSaoBox');
  if (box) {
    var bs = null;
    try { bs = JSON.parse(sessionStorage.getItem(KHOA) || 'null'); } catch (e) { bs = null; }
    if (bs && box.dataset.done.split(',').indexOf(bs.khoa) >= 0) {
      document.getElementById('banSaoMon').textContent = bs.mon;
      box.hidden = false;
      document.getElementById('banSaoXoa').addEventListener('click', function () { xoaBanSao(); box.hidden = true; var v = document.getElementById('banSaoIn-vung'); if (v) v.remove(); });
      document.getElementById('banSaoIn').addEventListener('click', function () {
        var cu = document.getElementById('banSaoIn-vung'); if (cu) cu.remove();
        var v = document.createElement('section'); v.id = 'banSaoIn-vung'; v.className = 'ban-sao-in';
        var el = function (tag, txt, cls) { var e = document.createElement(tag); e.textContent = txt; if (cls) e.className = cls; v.appendChild(e); return e; };
        el('h1', 'Bản sao câu trả lời khảo sát');
        el('p', bs.mon, 'bs-mon');
        bs.dong.forEach(function (t) { el('p', t, 'bs-phu'); });
        el('p', 'Ngày gửi: ' + bs.ngay, 'bs-phu');
        el('p', 'Bản sao do trình duyệt của sinh viên tạo lúc gửi phiếu. Hệ thống không lưu liên kết giữa người gửi và câu trả lời.', 'bs-chu-y');
        bs.phan.forEach(function (ph) {
          el('h2', ph.ten);
          ph.cau.forEach(function (c) {
            var dv = document.createElement('div'); dv.className = 'bs-cau';
            var h = document.createElement('p'); h.className = 'bs-hoi'; h.textContent = c.so + '. ' + c.hoi;
            var t = document.createElement('p'); t.className = 'bs-tl' + (c.tl ? '' : ' bs-trong'); t.textContent = c.tl || '(bỏ trống)';
            dv.appendChild(h); dv.appendChild(t); v.appendChild(dv);
          });
        });
        document.body.appendChild(v);
        document.body.classList.add('dang-in-ban-sao');
        window.print();
      });
      window.addEventListener('afterprint', function () { document.body.classList.remove('dang-in-ban-sao'); });
    }
  }
  // Đăng xuất: bỏ bản sao để người dùng sau trên cùng máy không thấy
  document.querySelectorAll('form[action="/dang-xuat"]').forEach(function (f) { f.addEventListener('submit', xoaBanSao); });

  // ===== Xuất PDF trang kết quả (giảng viên, Admin) bằng hộp thoại in của trình duyệt =====
  var nutPdf = document.getElementById('btnXuatPdf');
  if (nutPdf) nutPdf.addEventListener('click', function () { window.print(); });
  // Vẽ lại biểu đồ theo khổ giấy trước khi in, rồi trả lại sau khi in
  var veLai = function () { if (window.Chart && window.Chart.instances) Object.keys(window.Chart.instances).forEach(function (k) { window.Chart.instances[k].resize(); }); };
  window.addEventListener('beforeprint', veLai);
  window.addEventListener('afterprint', veLai);
})();
