// =============================================================
// VẼ BIỂU ĐỒ BẰNG CHART.JS
// Dữ liệu không viết cứng trong trang: mỗi khung .bieu-do có thuộc tính data-api,
// script gọi API đó bằng fetch (máy chủ tính số liệu từ CSDL) rồi mới vẽ.
//
// Ba plugin tự viết (dùng các "móc" trong vòng đời vẽ của Chart.js):
//  - trongRong   (afterDraw)        : hiện chữ khi chưa có dữ liệu
//  - vachSuKien  (afterDatasetsDraw): vạch dọc đánh dấu ngày gửi email
//  - duongMucTieu(afterDatasetsDraw): đường ngang mức mục tiêu
// =============================================================
(function () {
  'use strict';
  if (!window.Chart) return;

  const CHU = '#334155'; const CHU_PHU = '#5b6b80'; const LUOI = '#e6eaef';
  Chart.defaults.font.family = "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  Chart.defaults.font.size = 12;
  Chart.defaults.color = CHU_PHU;
  Chart.defaults.animation = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 400 };

  // Thang Likert: 2 nhánh đỏ (không đồng ý) và xanh (đồng ý), giữa là xám (trung lập)
  const MAU_LIKERT = ['#c8393a', '#f2a09a', '#b8bec7', '#84b9f3', '#1b64be'];
  // Khối lượng: nhánh cam (ít) và tím (nhiều), giữa là xám ("Phù hợp")
  const MAU_KHOI_LUONG = ['#d9591c', '#f9b894', '#b8bec7', '#b3a5f0', '#6a4ce2'];
  const XANH = '#0b4f9c';

  const so = (x, k = 2) => (x == null ? '—' : x.toFixed(k).replace('.', ','));
  const ngayVN = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);

  // ---------------------------------------------------------- PLUGIN TỰ VIẾT
  const trongRong = {
    id: 'trongRong',
    afterDraw(chart, args, opts) {
      const coDuLieu = chart.data.datasets.some((d) => d.data.some((v) => Number(v) !== 0 && v != null));
      if (coDuLieu) return;
      const { ctx, chartArea: a } = chart;
      ctx.save();
      ctx.fillStyle = CHU_PHU; ctx.font = '500 14px ' + Chart.defaults.font.family;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(opts.text || 'Chưa có dữ liệu', (a.left + a.right) / 2, (a.top + a.bottom) / 2);
      ctx.restore();
    },
  };

  const vachSuKien = {
    id: 'vachSuKien',
    afterDatasetsDraw(chart, args, opts) {
      const items = opts.items || [];
      if (!items.length) return;
      const { ctx, chartArea: a, scales: { x } } = chart;
      ctx.save();
      items.forEach((it, i) => {
        const px = x.getPixelForValue(it.index);
        if (px < a.left || px > a.right) return;
        ctx.strokeStyle = it.color || '#a15c00'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = CHU; ctx.font = '600 11px ' + Chart.defaults.font.family;
        ctx.textAlign = px > a.right - 80 ? 'right' : 'left';
        ctx.fillText(it.label, px + (ctx.textAlign === 'right' ? -4 : 4), a.top + 12 + (i % 3) * 14);
      });
      ctx.restore();
    },
  };

  const duongMucTieu = {
    id: 'duongMucTieu',
    afterDatasetsDraw(chart, args, opts) {
      if (opts.value == null) return;
      const { ctx, chartArea: a, scales: { y } } = chart;
      const py = y.getPixelForValue(opts.value);
      ctx.save();
      ctx.strokeStyle = '#15803d'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#15803d'; ctx.font = '600 11px ' + Chart.defaults.font.family;
      ctx.textAlign = 'left'; ctx.fillText(opts.label || 'Mục tiêu', a.left + 4, py - 6);
      ctx.restore();
    },
  };

  // Nền trắng cho canvas (mặc định trong suốt), để ảnh PNG tải về không bị nền đen/trong
  Chart.register({
    id: 'nenTrang',
    beforeDraw(chart) {
      const { ctx, width, height } = chart;
      ctx.save(); ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, width, height); ctx.restore();
    },
  });

  // ---------------------------------------------------------- TIỆN ÍCH
  function canvasIn(khung, nhan, cao) {
    const wrap = document.createElement('div');
    wrap.className = 'chart-box';
    if (cao) wrap.style.height = cao + 'px';
    const c = document.createElement('canvas');
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', nhan);
    c.textContent = nhan; // nội dung dự phòng cho trình duyệt không vẽ được canvas
    wrap.appendChild(c);
    khung.appendChild(wrap);
    return c;
  }

  // Nút tải biểu đồ thành ảnh PNG (hàm toBase64Image của Chart.js)
  function nutTaiAnh(khung, chart, tenFile) {
    const a = document.createElement('a');
    a.className = 'btn btn-sm btn-light';
    a.textContent = 'Tải ảnh PNG';
    a.href = '#';
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const t = document.createElement('a');
      t.href = chart.toBase64Image('image/png', 1);
      t.download = tenFile + '.png';
      document.body.appendChild(t); t.click(); t.remove();
    });
    const bar = khung.querySelector('.chart-tools') || khung.appendChild(Object.assign(document.createElement('div'), { className: 'chart-tools' }));
    bar.appendChild(a);
  }

  function baoLoi(khung, msg) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = msg;
    khung.appendChild(p);
  }

  // ---------------------------------------------------------- BIỂU ĐỒ CỘT CHỒNG PHÂN KỲ
  // Cách trình bày thang Likert theo Heiberger & Robbins (2014): mức thấp sang trái,
  // mức cao sang phải, mức giữa chia đôi qua trục 0. Nhìn độ dài hai bên là thấy
  // câu nào được đồng ý nhiều, câu nào bị phản đối nhiều.
  function phanKy(khung, cauList, nhanMuc, mau, tieuDe, tenFile) {
    const pct = (c, k) => (c.n ? (c.dem[k] * 100) / c.n : 0);
    const ds = (k, dau, nua, an) => ({
      label: nhanMuc[k], mucIndex: k, nua,
      data: cauList.map((c) => dau * pct(c, k) * (nua ? 0.5 : 1)),
      backgroundColor: mau[k], borderColor: '#ffffff', borderWidth: 1, borderSkipped: false,
      barPercentage: 0.8, categoryPercentage: 0.9, hiddenLegend: an,
    });
    // Thứ tự dataset quyết định thứ tự chồng từ trục 0 ra ngoài: âm (3a, 2, 1), dương (3b, 4, 5)
    const datasets = [ds(2, -1, true, false), ds(2, 1, true, true), ds(1, -1), ds(3, 1), ds(0, -1), ds(4, 1)];
    const canvas = canvasIn(khung, tieuDe + '. Số liệu chi tiết ở bảng bên dưới.', 48 + cauList.length * 30);
    const chart = new Chart(canvas, {
      type: 'bar',
      data: { labels: cauList.map((c) => c.ma), datasets },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        scales: {
          x: { stacked: true, min: -100, max: 100, grid: { color: LUOI }, ticks: { callback: (v) => Math.abs(v) + '%' } },
          y: { stacked: true, grid: { display: false }, ticks: { color: CHU } },
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 12, boxHeight: 12, color: CHU,
              filter: (item, data) => !data.datasets[item.datasetIndex].hiddenLegend,
              sort: (a, b, data) => data.datasets[a.datasetIndex].mucIndex - data.datasets[b.datasetIndex].mucIndex,
            },
            // bấm chú giải mức 3 thì ẩn/hiện cả hai nửa
            onClick(e, item, legend) {
              const ch = legend.chart; const k = ch.data.datasets[item.datasetIndex].mucIndex;
              ch.data.datasets.forEach((d, i) => { if (d.mucIndex === k) ch.setDatasetVisibility(i, !ch.isDatasetVisible(i)); });
              ch.update();
            },
          },
          tooltip: {
            filter: (it) => !it.dataset.hiddenLegend,
            callbacks: {
              title: (items) => { const c = cauList[items[0].dataIndex]; return c.ma + ' ' + c.noi_dung; },
              label: (it) => {
                const c = cauList[it.dataIndex]; const k = it.dataset.mucIndex;
                return ` ${k + 1} – ${nhanMuc[k]}: ${c.dem[k]} người (${so(pct(c, k), 0)}%)`;
              },
              footer: (items) => { const c = cauList[items[0].dataIndex]; return `${c.n} trả lời · trung bình ${so(c.tb)}`; },
            },
          },
          trongRong: { text: 'Chưa có câu trả lời' },
        },
      },
      plugins: [trongRong],
    });
    nutTaiAnh(khung, chart, tenFile);
  }

  // ---------------------------------------------------------- RADAR NHÓM TIÊU CHÍ
  // Tách tên nhóm dài thành nhiều dòng (Chart.js vẽ mảng chuỗi thành nhiều dòng), tối đa 3 dòng
  function xuongDong(ten, rong) {
    const dong = []; let cur = '';
    ten.split(/\s+/).forEach((w) => {
      if (cur && (cur + ' ' + w).length > rong) { dong.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
    });
    if (cur) dong.push(cur);
    return dong.length > 3 ? [...dong.slice(0, 2), dong[2] + '…'] : dong;
  }
  function radarNhom(khung, nhom, tenFile) {
    const canvas = canvasIn(khung, 'Biểu đồ radar điểm trung bình theo nhóm tiêu chí: ' + nhom.map((g) => g.ten + ' ' + so(g.tb)).join('; '), 340);
    const chart = new Chart(canvas, {
      type: 'radar',
      data: {
        labels: nhom.map((g) => xuongDong(g.ten, 16)),
        datasets: [{ label: 'Điểm trung bình', data: nhom.map((g) => g.tb), borderColor: XANH, backgroundColor: 'rgba(11,79,156,0.15)', borderWidth: 2, pointRadius: 4, pointBackgroundColor: XANH }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        layout: { padding: 4 },
        scales: { r: { min: 1, max: 5, ticks: { stepSize: 1, backdropColor: 'transparent' }, grid: { color: LUOI }, angleLines: { color: LUOI }, pointLabels: { color: CHU, font: { size: 11 } } } },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { title: (it) => nhom[it[0].dataIndex].ten, label: (it) => ` Trung bình: ${so(it.raw)} / 5` } },
        },
      },
    });
    nutTaiAnh(khung, chart, tenFile);
  }

  // ---------------------------------------------------------- TRANG KẾT QUẢ
  async function veKetQua(khung) {
    let d;
    try {
      const r = await fetch(khung.dataset.api, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      d = await r.json();
      if (!r.ok) return baoLoi(khung, d.loi || 'Không tải được dữ liệu biểu đồ.');
    } catch (e) { return baoLoi(khung, 'Không tải được dữ liệu biểu đồ.'); }
    if (!d.hien) return baoLoi(khung, d.lyDo);
    const ten = 'ket-qua-' + d.lop.ma_lop_hp;
    const o = (cls, tieuDe, ghiChu) => {
      const sec = document.createElement('section'); sec.className = 'chart-card ' + cls;
      const h = document.createElement('h3'); h.textContent = tieuDe; sec.appendChild(h);
      if (ghiChu) { const p = document.createElement('p'); p.className = 'muted small'; p.textContent = ghiChu; sec.appendChild(p); }
      khung.appendChild(sec); return sec;
    };
    radarNhom(o('c-radar', 'Điểm trung bình theo nhóm tiêu chí', 'Thang 1–5, càng ra ngoài càng tốt.'), d.nhom, ten + '-radar');
    const sao = d.cau.filter((c) => c.loai === 'sao');
    phanKy(o('c-likert', 'Mức độ đồng ý từng câu (phần A, B)', 'Bên trái: không đồng ý. Bên phải: đồng ý. Mức trung lập chia đôi qua trục giữa.'),
      sao, d.mucSao, MAU_LIKERT, 'Biểu đồ mức độ đồng ý từng câu phần A và B', ten + '-dong-y');
    const kl = d.cau.filter((c) => c.loai === 'khoi_luong');
    if (kl.length) {
      phanKy(o('c-kl', 'Khối lượng học tập (phần C)', 'Bên trái: ít. Bên phải: nhiều. Ở giữa là "Phù hợp".'),
        kl, d.mucKhoiLuong, MAU_KHOI_LUONG, 'Biểu đồ khối lượng học tập phần C', ten + '-khoi-luong');
    }
  }

  // ---------------------------------------------------------- TIẾN ĐỘ ĐỢT (ADMIN)
  const TEN_SU_KIEN = { mo_dot: 'Mở đợt', nhac_thu_cong: 'Nhắc', nhac_tu_dong: 'Nhắc tự động' };
  async function veTienDo(khung) {
    let d;
    try {
      const r = await fetch(khung.dataset.api, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      d = await r.json();
      if (!r.ok) return baoLoi(khung, d.loi || 'Không tải được dữ liệu biểu đồ.');
    } catch (e) { return baoLoi(khung, 'Không tải được dữ liệu biểu đồ.'); }
    const tyLe = d.luyKe.map((n) => (d.canNop ? Math.round((n * 1000) / d.canNop) / 10 : 0));
    const suKien = d.suKien.map((s) => ({ index: d.ngay.indexOf(s.ngay), label: `${TEN_SU_KIEN[s.loai]} (${s.so} thư)`, color: s.loai === 'mo_dot' ? XANH : '#a15c00' }))
      .filter((s) => s.index >= 0);
    const mucTieu = Number(khung.dataset.mucTieu) || null;
    const canvas = canvasIn(khung, `Biểu đồ tỉ lệ sinh viên đã nộp theo ngày, hiện đạt ${tyLe[tyLe.length - 1] || 0}%`, 300);
    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: d.ngay.map(ngayVN),
        datasets: [{ label: 'Tỉ lệ đã nộp (lũy kế)', data: tyLe, borderColor: XANH, backgroundColor: 'rgba(11,79,156,0.10)', fill: true, borderWidth: 2, pointRadius: d.ngay.length > 31 ? 0 : 3, tension: 0.2 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          y: { min: 0, max: 100, grid: { color: LUOI }, ticks: { callback: (v) => v + '%' } },
          x: { grid: { display: false } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (it) => ` Đã nộp ${d.luyKe[it.dataIndex]}/${d.canNop} lượt (${so(it.raw, 1)}%)`,
              afterLabel: (it) => ` Trong ngày: ${d.soLuot[it.dataIndex]} lượt`,
            },
          },
          vachSuKien: { items: suKien },
          duongMucTieu: mucTieu ? { value: mucTieu, label: `Mục tiêu ${mucTieu}%` } : {},
          trongRong: { text: 'Chưa có sinh viên nộp phiếu' },
        },
      },
      plugins: [vachSuKien, duongMucTieu, trongRong],
    });
    nutTaiAnh(khung, chart, 'tien-do-dot-' + d.dot.id);
  }

  document.querySelectorAll('.bieu-do[data-loai="ket-qua"]').forEach(veKetQua);
  document.querySelectorAll('.bieu-do[data-loai="tien-do"]').forEach(veTienDo);
}());
