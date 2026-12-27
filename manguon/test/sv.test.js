// Kiểm thử tự động Giai đoạn 3: sinh viên làm phiếu ẩn danh, giảng viên xem lớp và kết quả,
// thông báo, liên hệ. Chạy: npm test (dùng CSDL riêng khaosat_test).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('./helpers');

let app; let pool; let caus;
before(async () => {
  await h.resetDatabase();
  pool = require('../backend/db');
  app = require('../backend/app')();
  [caus] = await pool.query('SELECT c.id, p.loai, c.bat_buoc FROM cau_hoi c JOIN phan_cau_hoi p ON p.id = c.phan_id ORDER BY c.id');
});
after(async () => {
  await require('../backend/lib/mailer').flush(); // chờ các email gửi nền xong
  await app.locals.sessionStore.close();
  await pool.end();
});

const agent = () => request.agent(app);
const one = async (sql, p = []) => (await pool.query(sql, p))[0][0];
const count = async (sql, p = []) => Number((await one(sql, p)).n);

// Phiếu hợp lệ: mọi câu điểm = diem, câu mở = text
function answers(diem = 4, text = '') {
  const a = {};
  caus.forEach((c) => {
    if (c.loai === 'mo') { if (text) a[`q${c.id}`] = text; } else a[`q${c.id}`] = String(diem);
  });
  return a;
}
const submit = (a, dot, lop, data) => h.postForm(a, `/sv/khao-sat/${dot}/${lop}`, data, '/sv/khao-sat');
// Đăng nhập; lần đầu đổi mật khẩu mẫu sang NEW_PW, các lần sau dùng NEW_PW
const daDoi = new Set();
async function as(username) {
  const a = agent();
  if (daDoi.has(username)) await h.login(a, username, h.NEW_PW, { changeTo: null });
  else { await h.login(a, username); daDoi.add(username); }
  return a;
}
const sv = as;

// ------------------------------------------------------------ SINH VIÊN
test('Trang chủ và danh sách của sinh viên lấy đúng dữ liệu từ CSDL', async () => {
  const a = await sv('110124122');
  const home = await a.get('/sv');
  assert.equal(home.status, 200);
  assert.match(home.text, /Bạn còn <b>5 môn<\/b> chưa khảo sát/);
  const list = await a.get('/sv/khao-sat');
  assert.equal((list.text.match(/class="course/g) || []).length, 5);
  assert.ok(list.text.includes('href="/sv/khao-sat/2/2"'));
  const late = await a.get('/sv/khao-sat?tab=late');
  assert.equal((late.text.match(/class="course/g) || []).length, 1); // lớp 2526-4359 của đợt đã đóng
  assert.ok(late.text.includes('Hết hạn'));
  const search = await a.get('/sv/khao-sat?q=' + encodeURIComponent('đám mây'));
  assert.equal((search.text.match(/class="course/g) || []).length, 1);
  // Từ khóa có ký tự SQL vẫn chạy bình thường
  const inj = await a.get('/sv/khao-sat?q=' + encodeURIComponent("' OR 1=1 -- "));
  assert.equal(inj.status, 200);
  assert.ok(inj.text.includes('Không có môn nào khớp bộ lọc'));
});

test('Đợt nháp không hiện với sinh viên, lớp không thuộc đợt trả về 404', async () => {
  await pool.query("INSERT INTO dot_khao_sat (id, ten, hoc_ky_id, ngay_bat_dau, han_chot, trang_thai, nguoi_tao_id) VALUES (50, 'Đợt nháp thử', 2, NOW(), NOW() + INTERVAL 3 DAY, 'nhap', 1)");
  await pool.query('INSERT INTO dot_lop VALUES (50, 2)');
  const a = await sv('110124101');
  const list = await a.get('/sv/khao-sat');
  assert.ok(!list.text.includes('Đợt nháp thử'));
  assert.equal((await a.get('/sv/khao-sat/50/2')).status, 404);
  assert.equal((await a.get('/sv/khao-sat/2/1')).status, 404); // lớp 1 không thuộc đợt 2
  assert.equal((await a.get('/sv/khao-sat/999/2')).status, 404);
  assert.equal((await a.get('/sv/khao-sat/abc/2')).status, 404);
  assert.equal((await submit(a, 50, 2, answers())).status, 404);
});

test('Đợt đã đóng: không mở được phiếu, không gửi được', async () => {
  const a = await sv('110124102');
  const r = await a.get('/sv/khao-sat/1/1');
  assert.equal(r.status, 403);
  assert.ok(r.text.includes('Đợt khảo sát đã kết thúc'));
  assert.equal((await submit(a, 1, 1, answers())).status, 403);
  assert.equal(await count('SELECT COUNT(*) n FROM phieu_tra_loi WHERE dot_khao_sat_id = 1'), 0);
});

test('Phiếu thiếu câu bắt buộc hoặc giá trị sai bị từ chối, không ghi gì vào CSDL', async () => {
  const a = await sv('110124103');
  const form = await a.get('/sv/khao-sat/2/2');
  assert.equal(form.status, 200);
  assert.equal((form.text.match(/type="radio"/g) || []).length, 22 * 5);

  const thieu = answers(); delete thieu[`q${caus[0].id}`]; delete thieu[`q${caus[5].id}`];
  const r1 = await submit(a, 2, 2, thieu);
  assert.equal(r1.status, 400);
  assert.ok(r1.text.includes('Còn 2 câu bắt buộc chưa trả lời'));
  assert.equal((r1.text.match(/class="q miss"/g) || []).length, 2);
  assert.ok(r1.text.includes('value="4" checked'), 'giữ lại câu đã chọn');

  const sai = answers(); sai[`q${caus[0].id}`] = '6';
  assert.equal((await submit(a, 2, 2, sai)).status, 400);
  const la = { ...answers(), q99999: '3' };
  assert.equal((await submit(a, 2, 2, la)).status, 400);
  const dai = answers(4, 'x'.repeat(2001));
  assert.equal((await submit(a, 2, 2, dai)).status, 400);
  // Câu 3.4 (không bắt buộc) bỏ trống vẫn gửi được: kiểm ở test sau
  assert.equal(await count('SELECT COUNT(*) n FROM luot_khao_sat WHERE sinh_vien_id = 4'), 0);
  assert.equal(await count('SELECT COUNT(*) n FROM phieu_tra_loi'), 0);
});

test('Gửi phiếu thiếu mã CSRF bị chặn', async () => {
  const a = await sv('110124104');
  const r = await a.post('/sv/khao-sat/2/2').type('form').send(answers());
  assert.equal(r.status, 403);
  assert.equal(await count('SELECT COUNT(*) n FROM luot_khao_sat WHERE sinh_vien_id = 5'), 0);
});

test('Gửi phiếu hợp lệ: lưu tách rời người gửi và nội dung, không gửi được lần 2', async () => {
  const a = await sv('110124122');
  const data = answers(5, 'Thầy dạy dễ hiểu');
  delete data[`q${caus.find((c) => !c.bat_buoc && c.loai !== 'mo').id}`]; // bỏ trống câu 3.4
  const r = await submit(a, 2, 2, data);
  assert.equal(r.status, 302);
  assert.equal(r.headers.location, '/sv/khao-sat?tab=done');

  const luot = await one('SELECT * FROM luot_khao_sat WHERE sinh_vien_id = 1 AND dot_khao_sat_id = 2 AND lop_hoc_phan_id = 2');
  assert.ok(luot);
  assert.deepEqual(Object.keys(luot).sort(), ['dot_khao_sat_id', 'lop_hoc_phan_id', 'ngay_gui', 'sinh_vien_id']);
  const phieu = await one('SELECT * FROM phieu_tra_loi WHERE dot_khao_sat_id = 2 AND lop_hoc_phan_id = 2');
  // Bảng câu trả lời không có cột nào chỉ người gửi hay thời điểm gửi
  assert.deepEqual(Object.keys(phieu).sort(), ['dot_khao_sat_id', 'id', 'lop_hoc_phan_id']);
  assert.match(phieu.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(await count('SELECT COUNT(*) n FROM chi_tiet_tra_loi WHERE phieu_id = ?', [phieu.id]), 23); // 21 câu có điểm (bỏ trống 3.4) + 2 câu mở
  // Thông báo cảm ơn không chứa nội dung đánh giá
  const tb = await one("SELECT * FROM thong_bao WHERE tai_khoan_id = 8 AND tieu_de LIKE 'Cảm ơn%'");
  assert.ok(tb && !tb.noi_dung.includes('dễ hiểu'));

  const done = await a.get('/sv/khao-sat?tab=done');
  assert.ok(done.text.includes('Đã khảo sát'));
  assert.equal((await a.get('/sv/khao-sat/2/2')).status, 409);
  const lan2 = await submit(a, 2, 2, answers(1));
  assert.equal(lan2.status, 409);
  assert.equal(await count('SELECT COUNT(*) n FROM phieu_tra_loi WHERE dot_khao_sat_id = 2 AND lop_hoc_phan_id = 2'), 1);
  const home = await a.get('/sv');
  assert.match(home.text, /Bạn còn <b>4 môn<\/b>/);
});

test('Bấm gửi 2 lần cùng lúc chỉ lưu đúng 1 phiếu', async () => {
  const a = await sv('110124105');
  const t = h.csrfOf((await a.get('/sv/khao-sat')).text);
  const send = () => a.post('/sv/khao-sat/2/3').type('form').send({ _csrf: t, ...answers(3) });
  const rs = await Promise.all([send(), send(), send()]);
  const ok = rs.filter((r) => r.status === 302).length;
  assert.equal(ok, 1, rs.map((r) => r.status).join(','));
  rs.filter((r) => r.status !== 302).forEach((r) => assert.equal(r.status, 409));
  assert.equal(await count('SELECT COUNT(*) n FROM luot_khao_sat WHERE sinh_vien_id = 6 AND lop_hoc_phan_id = 3'), 1);
  assert.equal(await count('SELECT COUNT(*) n FROM phieu_tra_loi WHERE dot_khao_sat_id = 2 AND lop_hoc_phan_id = 3'), 1);
});

// ------------------------------------------------------------ GIẢNG VIÊN, KẾT QUẢ
test('Kết quả: chỉ hiện khi đợt đã kết thúc và đủ 3 phiếu; giảng viên chỉ xem lớp mình', async () => {
  // Lớp 2 (gv001) đã có 1 phiếu từ test trước; thêm 2 phiếu nữa có ý kiến chứa mã độc
  for (const mssv of ['110124106', '110124107']) {
    const a = await sv(mssv);
    assert.equal((await submit(a, 2, 2, answers(mssv === '110124106' ? 2 : 3, '<script>alert(1)</script>'))).status, 302);
  }
  const gv = await as('gv001');
  const home = await gv.get('/gv');
  assert.equal(home.status, 200);
  assert.ok(home.text.includes('3/10 phiếu'));
  assert.ok(!home.text.includes('110124'), 'không hiện MSSV');

  // Đợt đang mở: chưa xem được dù đã đủ 3 phiếu
  let r = await gv.get('/ket-qua/2/2');
  assert.equal(r.status, 200);
  assert.ok(r.text.includes('Kết quả hiện sau khi đợt kết thúc'));
  assert.ok(!r.text.includes('Trung bình'));

  // Giảng viên khác, sinh viên: không có quyền
  const gv2 = await as('gv002');
  assert.equal((await gv2.get('/ket-qua/2/2')).status, 403);
  const s = await sv('110124108');
  assert.equal((await s.get('/ket-qua/2/2')).status, 403);

  // Đóng đợt: lớp 2 có 3 phiếu thì hiện kết quả, lớp 3 có 1 phiếu thì không
  await pool.query("UPDATE dot_khao_sat SET trang_thai = 'da_dong' WHERE id = 2");
  r = await gv.get('/ket-qua/2/2');
  assert.ok(r.text.includes('Trung bình'));
  assert.ok(r.text.includes('3,33'), 'trung bình (5 + 2 + 3) / 3');
  assert.ok(r.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!r.text.includes('<script>alert(1)</script>'));
  assert.ok(r.text.includes('Thầy dạy dễ hiểu'));
  const admin = await as('admin');
  r = await admin.get('/ket-qua/2/3');
  assert.ok(r.text.includes('chưa đủ 3 phiếu'));
  assert.equal((await admin.get('/ket-qua/2/1')).status, 404);
  // Đợt đã đóng thì sinh viên không gửi được nữa
  const s2 = await sv('110124109');
  assert.equal((await submit(s2, 2, 4, answers())).status, 403);
  await pool.query("UPDATE dot_khao_sat SET trang_thai = 'dang_mo' WHERE id = 2");
});

test('Quá hạn chót thì không gửi được, kể cả khi đợt vẫn ở trạng thái đang mở', async () => {
  const a = await sv('110124109');
  const t = h.csrfOf((await a.get('/sv/khao-sat')).text);
  await pool.query('UPDATE dot_khao_sat SET han_chot = NOW() - INTERVAL 1 MINUTE WHERE id = 2');
  try {
    const r = await a.post('/sv/khao-sat/2/4').type('form').send({ _csrf: t, ...answers() });
    assert.equal(r.status, 403);
    assert.equal(await count('SELECT COUNT(*) n FROM luot_khao_sat WHERE sinh_vien_id = 10'), 0);
    const late = await a.get('/sv/khao-sat?tab=late');
    assert.equal((late.text.match(/class="course/g) || []).length, 6);
  } finally {
    await pool.query("UPDATE dot_khao_sat SET han_chot = TIMESTAMP(DATE_ADD(DATE(NOW()), INTERVAL 5 DAY), '23:59:59') WHERE id = 2");
  }
});

// ------------------------------------------------------------ THÔNG BÁO, LIÊN HỆ
test('Mở đợt tạo thông báo cho sinh viên; xem trang Thông báo thì đánh dấu đã đọc', async () => {
  await pool.query("INSERT INTO dot_khao_sat (id, ten, hoc_ky_id, ngay_bat_dau, han_chot, trang_thai, nguoi_tao_id) VALUES (51, 'Đợt bổ sung', 2, NOW(), NOW() + INTERVAL 3 DAY, 'nhap', 1)");
  await pool.query('INSERT INTO dot_lop VALUES (51, 5)');
  const admin = await as('admin');
  const r = await h.postForm(admin, '/dotkhaosat/51/mo', {}, '/dotkhaosat/51');
  assert.equal(r.status, 302);
  assert.equal(await count("SELECT COUNT(*) n FROM thong_bao WHERE tieu_de = 'Đã mở đợt Đợt bổ sung'"), 10);

  const a = await sv('110124108');
  const home = await a.get('/sv');
  assert.match(home.text, /class="dot">\d+</);
  const page = await a.get('/thong-bao');
  assert.ok(page.text.includes('Đã mở đợt Đợt bổ sung'));
  assert.equal(await count('SELECT COUNT(*) n FROM thong_bao WHERE tai_khoan_id = 16 AND da_xem = 0'), 0);
});

test('Liên hệ: kiểm tra dữ liệu, Admin trả lời, người gửi nhận thông báo', async () => {
  const a = await sv('110124108');
  let r = await h.postForm(a, '/lien-he', { loai: 'thieu_mon', noi_dung: 'ngắn' }, '/lien-he');
  assert.equal(r.status, 400);
  r = await h.postForm(a, '/lien-he', { loai: 'khong_co', noi_dung: 'Nội dung đủ dài để gửi' }, '/lien-he');
  assert.equal(r.status, 400);
  r = await h.postForm(a, '/lien-he', { loai: 'thieu_mon', noi_dung: 'Thiếu môn <b>Mạng</b> trong danh sách' }, '/lien-he');
  assert.equal(r.status, 302);
  const lh = await one('SELECT * FROM lien_he WHERE tai_khoan_id = 16');
  assert.equal(lh.trang_thai, 'dang_xu_ly');

  const admin = await as('admin');
  const list = await admin.get('/lienhe');
  assert.ok(list.text.includes('Thiếu môn &lt;b&gt;Mạng&lt;/b&gt;'));
  assert.match(list.text, /Liên hệ<span class="nav-count">1</);
  assert.equal((await h.postForm(admin, `/lienhe/${lh.id}`, { phan_hoi: '' }, `/lienhe/${lh.id}`)).status, 400);
  r = await h.postForm(admin, `/lienhe/${lh.id}`, { phan_hoi: 'Đã thêm môn vào danh sách' }, `/lienhe/${lh.id}`);
  assert.equal(r.status, 302);
  assert.equal((await one('SELECT trang_thai FROM lien_he WHERE id = ?', [lh.id])).trang_thai, 'da_xu_ly');
  // Trả lời lần 2 bị từ chối
  assert.equal((await h.postForm(admin, `/lienhe/${lh.id}`, { phan_hoi: 'Lần 2' }, `/lienhe/${lh.id}`)).status, 400);

  const mine = await a.get('/lien-he');
  assert.ok(mine.text.includes('Đã thêm môn vào danh sách'));
  assert.ok(mine.text.includes('Đã xử lý'));
  assert.equal(await count("SELECT COUNT(*) n FROM thong_bao WHERE tai_khoan_id = 16 AND tieu_de = 'Liên hệ của bạn đã được xử lý'"), 1);
});

// ------------------------------------------------------------ PHÂN QUYỀN
test('Mỗi vai trò chỉ vào được trang của mình', async () => {
  const s = await sv('110124122');
  for (const url of ['/gv', '/lienhe', '/admin', '/ket-qua/2/2', '/dotkhaosat']) assert.equal((await s.get(url)).status, 403, 'SV ' + url);
  assert.equal((await s.get('/')).headers.location, '/sv');
  const gv = await as('gv003');
  for (const url of ['/sv', '/sv/khao-sat', '/lienhe', '/admin']) assert.equal((await gv.get(url)).status, 403, 'GV ' + url);
  assert.equal((await gv.get('/')).headers.location, '/gv');
  assert.equal((await gv.get('/thong-bao')).status, 200);
  assert.equal((await gv.get('/lien-he')).status, 200);
  const admin = await as('admin');
  for (const url of ['/sv', '/gv', '/thong-bao', '/lien-he']) assert.equal((await admin.get(url)).status, 403, 'Admin ' + url);
  // Chưa đăng nhập
  for (const url of ['/sv', '/gv', '/ket-qua/2/2', '/thong-bao', '/lien-he', '/lienhe']) {
    assert.equal((await request(app).get(url)).status, 302, url);
  }
  assert.equal((await request(app).post('/sv/khao-sat/2/2').type('form').send(answers())).status, 403); // không có CSRF
});
