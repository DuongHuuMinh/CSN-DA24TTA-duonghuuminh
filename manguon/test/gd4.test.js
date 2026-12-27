// Kiểm thử Giai đoạn 4: email (Nodemailer, chế độ json không gửi thật), quên mật khẩu,
// nhắc tự động, báo kết quả cho giảng viên, API dữ liệu biểu đồ.
// Chạy: npm test (dùng CSDL riêng khaosat_test).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const request = require('supertest');
const h = require('./helpers');

let app; let pool; let caus; let mailer; let guiEmail;
before(async () => {
  await h.resetDatabase();
  pool = require('../backend/db');
  mailer = require('../backend/lib/mailer');
  guiEmail = require('../backend/lib/guiEmail');
  app = require('../backend/app')({ forgotRateLimit: 100 });
  [caus] = await pool.query('SELECT c.id, p.loai FROM cau_hoi c JOIN phan_cau_hoi p ON p.id = c.phan_id ORDER BY c.id');
});
after(async () => {
  await mailer.flush();
  await app.locals.sessionStore.close();
  await pool.end();
});

const one = async (sql, p = []) => (await pool.query(sql, p))[0][0];
const count = async (sql, p = []) => Number((await one(sql, p)).n);
const thu = (loai) => mailer.outbox.filter((m) => m.loai === loai);
const daDoi = new Set();
async function as(username) {
  const a = request.agent(app);
  if (daDoi.has(username)) await h.login(a, username, h.NEW_PW, { changeTo: null });
  else { await h.login(a, username); daDoi.add(username); }
  return a;
}
function answers(diem, text) {
  const a = {};
  caus.forEach((c) => { if (c.loai === 'mo') { if (text) a[`q${c.id}`] = text; } else a[`q${c.id}`] = String(diem); });
  return a;
}
async function quenMatKhau(taiKhoan, host) {
  const a = request.agent(app);
  const token = await h.csrf(a, '/quen-mat-khau');
  const req = a.post('/quen-mat-khau').type('form');
  if (host) req.set('Host', host);
  const r = await req.send({ _csrf: token, tai_khoan: taiKhoan });
  await mailer.flush();
  return { a, r };
}
const linkTrong = (m) => /http:\/\/localhost:3000\/dat-lai-mat-khau\/([A-Za-z0-9_-]{43})/.exec(m.text);

// ------------------------------------------------------------ QUÊN MẬT KHẨU
test('Quên mật khẩu: trả lời giống nhau dù tài khoản có hay không, chỉ lưu bản băm của mã', async () => {
  const truoc = mailer.outbox.length;
  const { r: r1 } = await quenMatKhau('khong-ton-tai');
  const { r: r2 } = await quenMatKhau('110124109');
  assert.equal(r1.status, 200); assert.equal(r2.status, 200);
  const cau = 'Nếu thông tin bạn nhập khớp với một tài khoản đang hoạt động';
  assert.ok(r1.text.includes(cau) && r2.text.includes(cau));
  const moi = mailer.outbox.slice(truoc);
  assert.equal(moi.length, 1, 'chỉ tài khoản có thật mới nhận thư');
  assert.equal(moi[0].to, 'sv110124109@example.com');
  const token = linkTrong(moi[0])[1];
  const row = await one('SELECT token_hash, da_dung, het_han > NOW() AS con_han FROM dat_lai_mat_khau WHERE tai_khoan_id = 17');
  assert.equal(row.token_hash, crypto.createHash('sha256').update(token).digest('hex'));
  assert.notEqual(row.token_hash, token);
  assert.equal(Number(row.con_han), 1);
  assert.equal(await count("SELECT COUNT(*) n FROM nhat_ky_email WHERE tai_khoan_id = 17 AND loai = 'dat_lai_mat_khau' AND trang_thai = 'da_gui'"), 1);
});

test('Đặt lại mật khẩu: kiểm tra mật khẩu, dùng 1 lần, đăng nhập được bằng mật khẩu mới', async () => {
  const { a } = await quenMatKhau('sv110124108@example.com'); // nhập email cũng được
  const token = linkTrong(mailer.outbox.at(-1))[1];
  const form = await a.get(`/dat-lai-mat-khau/${token}`);
  assert.equal(form.status, 200);
  assert.ok(form.text.includes('110124108'));
  const csrf = h.csrfOf(form.text);
  const yeu = await a.post(`/dat-lai-mat-khau/${token}`).type('form').send({ _csrf: csrf, mat_khau_moi: 'abc', nhap_lai: 'abc' });
  assert.equal(yeu.status, 400);
  const lech = await a.post(`/dat-lai-mat-khau/${token}`).type('form').send({ _csrf: csrf, mat_khau_moi: 'MoiMoi2026', nhap_lai: 'Khac2026x' });
  assert.equal(lech.status, 400);
  const ok = await a.post(`/dat-lai-mat-khau/${token}`).type('form').send({ _csrf: csrf, mat_khau_moi: 'MoiMoi2026', nhap_lai: 'MoiMoi2026' });
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.location, '/dang-nhap');
  // Đăng nhập bằng mật khẩu mới, không bị buộc đổi mật khẩu nữa
  const b = request.agent(app);
  await h.login(b, '110124108', 'MoiMoi2026', { changeTo: null });
  assert.equal((await b.get('/sv')).status, 200);
  // Dùng lại đường dẫn: không được
  const lai = await a.get(`/dat-lai-mat-khau/${token}`);
  assert.equal(lai.status, 400);
  assert.ok(lai.text.includes('Đường dẫn không dùng được'));
  const lai2 = await a.post(`/dat-lai-mat-khau/${token}`).type('form').send({ _csrf: csrf, mat_khau_moi: 'Khac2026x', nhap_lai: 'Khac2026x' });
  assert.equal(lai2.status, 400);
});

test('Đường dẫn hết hạn, mã sai dạng và yêu cầu quá 3 lần/giờ đều bị chặn', async () => {
  await quenMatKhau('110124107');
  const token = linkTrong(mailer.outbox.at(-1))[1];
  await pool.query('UPDATE dat_lai_mat_khau SET het_han = NOW() - INTERVAL 1 MINUTE WHERE tai_khoan_id = 15');
  const a = request.agent(app);
  assert.equal((await a.get(`/dat-lai-mat-khau/${token}`)).status, 400);
  assert.equal((await a.get("/dat-lai-mat-khau/' OR 1=1 --")).status, 400);
  assert.equal((await a.get(`/dat-lai-mat-khau/${'a'.repeat(43)}`)).status, 400);
  // đã có 1 yêu cầu, thêm 3 nữa: chỉ 2 yêu cầu sau được tạo mã và gửi thư
  const truoc = thu('dat_lai_mat_khau').length;
  for (let i = 0; i < 3; i++) await quenMatKhau('110124107');
  assert.equal(thu('dat_lai_mat_khau').length - truoc, 2);
  assert.equal(await count('SELECT COUNT(*) n FROM dat_lai_mat_khau WHERE tai_khoan_id = 15'), 3);
  // yêu cầu mới làm mã cũ hết hiệu lực: chỉ còn 1 mã chưa dùng
  assert.equal(await count('SELECT COUNT(*) n FROM dat_lai_mat_khau WHERE tai_khoan_id = 15 AND da_dung = 0'), 1);
});

test('Link trong thư lấy từ APP_URL, không theo tiêu đề Host giả mạo; tài khoản bị khóa không nhận thư', async () => {
  await quenMatKhau('110124106', 'evil.example');
  const m = mailer.outbox.at(-1);
  assert.equal(m.to, 'sv110124106@example.com');
  assert.ok(linkTrong(m));
  assert.ok(!m.text.includes('evil.example') && !m.html.includes('evil.example'));
  await pool.query("UPDATE tai_khoan SET trang_thai = 'khoa' WHERE id = 13");
  const truoc = mailer.outbox.length;
  const { r } = await quenMatKhau('110124105');
  assert.equal(r.status, 200);
  assert.equal(mailer.outbox.length, truoc);
  await pool.query("UPDATE tai_khoan SET trang_thai = 'hoat_dong' WHERE id = 13");
});

test('Giới hạn số lần yêu cầu quên mật khẩu theo địa chỉ IP', async () => {
  const limited = require('../backend/app')({ forgotRateLimit: 2 });
  const a = request.agent(limited);
  const token = await h.csrf(a, '/quen-mat-khau');
  for (let i = 0; i < 2; i++) assert.equal((await a.post('/quen-mat-khau').type('form').send({ _csrf: token, tai_khoan: 'x' })).status, 200);
  const r = await a.post('/quen-mat-khau').type('form').send({ _csrf: token, tai_khoan: 'x' });
  assert.equal(r.status, 429);
  await limited.locals.sessionStore.close();
});

test('Nội dung email được lọc ký tự HTML (chống chèn mã)', () => {
  const mau = require('../backend/lib/emailMau');
  const m = mau.moDot({ hoTen: '<script>alert(1)</script>', tenDot: 'Đợt <b>x</b>', batDau: '1', hanChot: '2', link: 'http://localhost:3000/sv/khao-sat"><img src=x>' });
  assert.ok(!m.html.includes('<script>alert'));
  assert.ok(m.html.includes('&lt;script&gt;'));
  assert.ok(!m.html.includes('"><img'));
});

// ------------------------------------------------------------ EMAIL CỦA ĐỢT KHẢO SÁT
test('Mở đợt: mỗi sinh viên nhận 1 thư, mở lại không gửi trùng', async () => {
  const ad = await as('admin');
  assert.equal((await h.postForm(ad, '/dotkhaosat/2/dong', {}, '/dotkhaosat/2')).status, 302);
  const mo = await h.postForm(ad, '/dotkhaosat/2/mo', {}, '/dotkhaosat/2');
  assert.equal(mo.status, 302);
  await mailer.flush();
  assert.equal(thu('mo_dot').length, 10);
  assert.ok(thu('mo_dot').every((m) => m.html.includes('http://localhost:3000/sv/khao-sat')));
  assert.equal(await count("SELECT COUNT(*) n FROM nhat_ky_email WHERE dot_khao_sat_id = 2 AND loai = 'mo_dot' AND trang_thai = 'da_gui'"), 10);
  // Nhật ký email không có cột nội dung thư
  const [cols] = await pool.query('SHOW COLUMNS FROM nhat_ky_email');
  assert.deepEqual(cols.map((c) => c.Field).sort(), ['created_at', 'dot_khao_sat_id', 'id', 'loai', 'tai_khoan_id', 'thong_bao_loi', 'trang_thai']);
  await h.postForm(ad, '/dotkhaosat/2/dong', {}, '/dotkhaosat/2');
  await h.postForm(ad, '/dotkhaosat/2/mo', {}, '/dotkhaosat/2');
  await mailer.flush();
  assert.equal(thu('mo_dot').length, 10, 'không gửi lại cho người đã nhận');
  const trang = await ad.get('/dotkhaosat/2');
  assert.ok(trang.text.includes('Thư mở đợt'));
  assert.ok(trang.text.includes('data-api="/api/dot/2/tien-do"'));
});

test('Nhắc thủ công: chỉ gửi người chưa làm xong, đúng số môn còn thiếu, chặn nhắc lại trong 12 giờ', async () => {
  // 3 sinh viên nộp phiếu lớp 2 (điểm 4, có ý kiến mở)
  for (const u of ['110124101', '110124102', '110124103']) {
    const a = await as(u);
    const r = await h.postForm(a, '/sv/khao-sat/2/2', answers(4, 'Ý kiến bí mật ZQX'), '/sv/khao-sat');
    assert.equal(r.status, 302);
  }
  const ad = await as('admin');
  const r = await h.postForm(ad, '/dotkhaosat/2/nhac', {}, '/dotkhaosat/2');
  assert.equal(r.status, 302);
  await mailer.flush();
  const nhac = thu('nhac_thu_cong');
  assert.equal(nhac.length, 10); // ai cũng còn môn chưa làm
  assert.match(nhac.find((m) => m.to === 'sv110124101@example.com').subject, /còn 4 môn/);
  assert.match(nhac.find((m) => m.to === 'sv110124104@example.com').subject, /còn 5 môn/);
  // Không thư nào chứa nội dung đánh giá
  assert.ok(mailer.outbox.every((m) => !m.html.includes('ZQX')));
  // Bấm lại ngay: bị từ chối, không có thư mới
  await h.postForm(ad, '/dotkhaosat/2/nhac', {}, '/dotkhaosat/2');
  await mailer.flush();
  assert.equal(thu('nhac_thu_cong').length, 10);
  const trang = await ad.get('/dotkhaosat/2');
  assert.ok(trang.text.includes('vừa được nhắc trong 12 giờ qua'));
  // Đợt đã đóng thì không nhắc được
  assert.equal(await count("SELECT COUNT(*) n FROM nhat_ky_email WHERE dot_khao_sat_id = 1 AND loai LIKE 'nhac%'"), 0);
  await h.postForm(ad, '/dotkhaosat/1/nhac', {}, '/dotkhaosat/1');
  await mailer.flush();
  assert.equal(await count("SELECT COUNT(*) n FROM nhat_ky_email WHERE dot_khao_sat_id = 1 AND loai LIKE 'nhac%'"), 0);
});

test('Nhắc tự động (node-cron gọi): chỉ chạy đúng mốc ngày, không gửi trùng trong ngày', async () => {
  await pool.query("UPDATE dot_khao_sat SET han_chot = TIMESTAMP(CURDATE() + INTERVAL 2 DAY, '23:59:59') WHERE id = 2");
  assert.deepEqual(await guiEmail.nhacTuDong(), []); // còn 2 ngày: không phải mốc 3 hay 1
  await pool.query("UPDATE dot_khao_sat SET han_chot = TIMESTAMP(CURDATE() + INTERVAL 3 DAY, '23:59:59') WHERE id = 2");
  const lan1 = await guiEmail.nhacTuDong();
  assert.equal(lan1.length, 1);
  assert.equal(lan1[0].ok, 10);
  assert.match(thu('nhac_tu_dong')[0].subject, /còn 3 ngày/);
  const lan2 = await guiEmail.nhacTuDong();
  assert.equal(lan2[0].ok, 0, 'chạy lại trong ngày không gửi trùng');
  assert.equal(thu('nhac_tu_dong').length, 10);
});

// ------------------------------------------------------------ API BIỂU ĐỒ VÀ BÁO KẾT QUẢ
test('API kết quả: chưa đăng nhập 401, sinh viên và giảng viên khác lớp 403, đợt chưa kết thúc thì không có số liệu', async () => {
  const r0 = await request(app).get('/api/ket-qua/2/2');
  assert.equal(r0.status, 401);
  assert.match(r0.headers['content-type'], /json/);
  const sv = await as('110124104');
  assert.equal((await sv.get('/api/ket-qua/2/2')).status, 403);
  const gv2 = await as('gv002');
  assert.equal((await gv2.get('/api/ket-qua/2/2')).status, 403);
  assert.equal((await gv2.get('/api/ket-qua/2/999')).status, 404);
  const gv1 = await as('gv001');
  const r = await gv1.get('/api/ket-qua/2/2');
  assert.equal(r.status, 200);
  assert.equal(r.body.hien, false);
  assert.equal(r.body.cau, undefined);
  assert.match(r.body.lyDo, /sau khi đợt kết thúc/);
  // Biểu đồ tiến độ theo ngày chỉ Admin xem được
  assert.equal((await gv1.get('/api/dot/2/tien-do')).status, 403);
});

test('Đóng đợt: giảng viên lớp đủ 3 phiếu nhận 1 thư báo kết quả, lớp chưa đủ không được nêu', async () => {
  const ad = await as('admin');
  await h.postForm(ad, '/dotkhaosat/2/dong', {}, '/dotkhaosat/2');
  await mailer.flush();
  const kq = thu('ket_qua');
  assert.equal(kq.length, 1);
  assert.equal(kq[0].to, 'gv001@example.com');
  assert.ok(kq[0].text.includes('http://localhost:3000/ket-qua/2/2'));
  assert.ok(!kq[0].text.includes('/ket-qua/2/3'));
  assert.equal(await count("SELECT COUNT(*) n FROM thong_bao WHERE tai_khoan_id = 2 AND tieu_de LIKE 'Đã có kết quả%'"), 1);
  // node-cron chạy lại: không gửi trùng
  await guiEmail.baoKetQuaTatCa();
  assert.equal(thu('ket_qua').length, 1);
  assert.equal(await count("SELECT COUNT(*) n FROM thong_bao WHERE tai_khoan_id = 2 AND tieu_de LIKE 'Đã có kết quả%'"), 1);
});

test('API kết quả sau khi đợt kết thúc: số liệu gộp đúng, không có ý kiến mở', async () => {
  const gv1 = await as('gv001');
  const r = await gv1.get('/api/ket-qua/2/2');
  assert.equal(r.status, 200);
  assert.equal(r.body.hien, true);
  assert.equal(r.body.lop.so_phieu, 3);
  assert.equal(r.body.cau.length, 22); // 14 câu A + 4 câu B + 4 câu C
  r.body.cau.forEach((c) => { assert.equal(c.n, 3); assert.deepEqual(c.dem, [0, 0, 0, 3, 0]); assert.equal(c.tb, 4); });
  assert.deepEqual(r.body.nhom.map((g) => g.ten.slice(0, 3)), ['I. ', 'II.', 'III', 'IV.', 'Phầ']);
  assert.ok(!JSON.stringify(r.body).includes('ZQX'), 'API không trả ý kiến mở');
  const trang = await gv1.get('/ket-qua/2/2');
  assert.ok(trang.text.includes('data-api="/api/ket-qua/2/2"'));
  assert.ok(trang.text.includes('/vendor/chartjs/chart.umd.min.js'));
});

test('API tiến độ (Admin): đủ các ngày, lũy kế khớp số lượt, có ngày gửi email', async () => {
  const ad = await as('admin');
  const r = await ad.get('/api/dot/2/tien-do');
  assert.equal(r.status, 200);
  assert.equal(r.body.canNop, 50);
  assert.equal(r.body.ngay.length, r.body.luyKe.length);
  assert.ok(r.body.ngay.length >= 3);
  assert.equal(r.body.luyKe.at(-1), 3);
  assert.equal(r.body.soLuot.reduce((x, y) => x + y, 0), 3);
  const loai = r.body.suKien.map((s) => s.loai).sort();
  assert.deepEqual(loai, ['mo_dot', 'nhac_thu_cong', 'nhac_tu_dong']);
  assert.equal((await ad.get('/api/dot/abc/tien-do')).status, 404);
});

test('Admin kiểm tra cấu hình email; giảng viên không gọi được', async () => {
  const ad = await as('admin');
  const r = await h.postForm(ad, '/admin/kiem-tra-email', {}, '/admin');
  assert.equal(r.status, 302);
  assert.ok((await ad.get('/admin')).text.includes('Đang ở chế độ json'));
  const gv = await as('gv001');
  assert.equal((await h.postForm(gv, '/admin/kiem-tra-email', {}, '/gv')).status, 403);
});

test('Thư viện Chart.js được phục vụ từ máy chủ, trang đăng nhập có link quên mật khẩu', async () => {
  const js = await request(app).get('/vendor/chartjs/chart.umd.min.js');
  assert.equal(js.status, 200);
  assert.match(js.headers['content-type'], /javascript/);
  assert.ok(js.text.includes('Chart.js v4'));
  const login = await request(app).get('/dang-nhap');
  assert.ok(login.text.includes('href="/quen-mat-khau"'));
});
