// Kiểm thử tự động Giai đoạn 2: đăng nhập, phiên, phân quyền, CSRF, SQL Injection, XSS,
// và các chức năng quản lý của Admin. Chạy: npm test
// Bộ test tự tạo CSDL riêng "khaosat_test" nên không ảnh hưởng dữ liệu thật.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('./helpers');

let app; let pool;
before(async () => {
  await h.resetDatabase();
  pool = require('../backend/db');
  app = require('../backend/app')();
  apps.push(app);
});
const apps = [];
after(async () => {
  await require('../backend/lib/mailer').flush(); // chờ các email gửi nền xong
  for (const x of apps) await x.locals.sessionStore.close();
  await pool.end();
});

const agent = () => request.agent(app);
const formOf = (a, url, data, from) => h.postForm(a, url, data, from);

// ----------------------------------------------------------------- ĐĂNG NHẬP
test('Chưa đăng nhập: mọi trang quản lý chuyển về trang đăng nhập', async () => {
  for (const url of ['/', '/admin', '/monhoc', '/giangvien', '/sinhvien', '/lophocphan', '/dotkhaosat', '/tai-khoan']) {
    const r = await request(app).get(url);
    assert.equal(r.status, 302, url);
    assert.match(r.headers.location, /^\/dang-nhap\?next=/);
  }
});

test('Sai mật khẩu và tên không tồn tại nhận cùng một thông báo', async () => {
  const a = agent();
  const t = await h.csrf(a);
  const r1 = await a.post('/dang-nhap').type('form').send({ _csrf: t, username: 'admin', password: 'sai-mat-khau1' });
  const r2 = await a.post('/dang-nhap').type('form').send({ _csrf: t, username: 'khongcoai', password: 'sai-mat-khau1' });
  assert.equal(r1.status, 401); assert.equal(r2.status, 401);
  assert.ok(r1.text.includes('Tên đăng nhập hoặc mật khẩu không đúng'));
  assert.ok(r2.text.includes('Tên đăng nhập hoặc mật khẩu không đúng'));
});

test('Sai 5 lần liên tiếp thì tài khoản bị khóa tạm, kể cả nhập đúng sau đó', async () => {
  const a = agent();
  const t = await h.csrf(a);
  let r;
  for (let i = 0; i < 5; i++) r = await a.post('/dang-nhap').type('form').send({ _csrf: t, username: '110124109', password: 'Sai12345' });
  assert.equal(r.status, 423);
  r = await a.post('/dang-nhap').type('form').send({ _csrf: t, username: '110124109', password: h.SEED_PW });
  assert.equal(r.status, 423);
  assert.ok(r.text.includes('tạm khóa'));
  const [[row]] = await pool.query("SELECT khoa_den > NOW() AS khoa FROM tai_khoan WHERE ten_dang_nhap = '110124109'");
  assert.equal(row.khoa, 1);
});

test('Đăng nhập lần đầu bị buộc đổi mật khẩu trước khi làm việc khác', async () => {
  const a = agent();
  const t = await h.csrf(a);
  const r = await a.post('/dang-nhap').type('form').send({ _csrf: t, username: 'admin', password: h.SEED_PW });
  assert.equal(r.status, 302);
  assert.equal((await a.get('/admin')).headers.location, '/doi-mat-khau');
  const page = await a.get('/doi-mat-khau');
  const tok = h.csrfOf(page.text);
  // POST vào chức năng quản lý khi chưa đổi mật khẩu bị chặn
  assert.equal((await a.post('/monhoc/them').type('form').send({ _csrf: tok, ma_mon: 'X1', ten_mon: 'abc', so_tin_chi: 3, loai_mon: 'Đại cương' })).status, 403);
  // Mật khẩu mới yếu / không khớp / sai mật khẩu cũ
  const bad = async (d) => (await a.post('/doi-mat-khau').type('form').send({ _csrf: tok, ...d })).status;
  assert.equal(await bad({ mat_khau_cu: h.SEED_PW, mat_khau_moi: 'abc', nhap_lai: 'abc' }), 400);
  assert.equal(await bad({ mat_khau_cu: h.SEED_PW, mat_khau_moi: '12345', nhap_lai: '12345' }), 400);
  assert.equal(await bad({ mat_khau_cu: h.SEED_PW, mat_khau_moi: h.SEED_PW, nhap_lai: h.SEED_PW }), 400);
  assert.equal(await bad({ mat_khau_cu: h.SEED_PW, mat_khau_moi: 'Matkhau2027', nhap_lai: 'Matkhau2028' }), 400);
  assert.equal(await bad({ mat_khau_cu: 'Sai123456', mat_khau_moi: 'Matkhau2027', nhap_lai: 'Matkhau2027' }), 400);
  const ok = await a.post('/doi-mat-khau').type('form').send({ _csrf: tok, mat_khau_cu: h.SEED_PW, mat_khau_moi: h.NEW_PW, nhap_lai: h.NEW_PW });
  assert.equal(ok.status, 302);
  assert.equal((await a.get('/admin')).status, 200);
  // Mật khẩu cũ không còn dùng được, mật khẩu mới được lưu dạng bcrypt
  const [[u]] = await pool.query("SELECT mat_khau_hash, phai_doi_mat_khau FROM tai_khoan WHERE ten_dang_nhap='admin'");
  assert.ok(u.mat_khau_hash.startsWith('$2b$12$')); assert.equal(u.phai_doi_mat_khau, 0);
});

test('Cookie phiên có HttpOnly, SameSite; mã phiên đổi sau khi đăng nhập', async () => {
  const a = agent();
  const r0 = await a.get('/dang-nhap');
  const before = /ks\.sid=([^;]+)/.exec(r0.headers['set-cookie'][0])[1];
  assert.match(r0.headers['set-cookie'][0], /HttpOnly/);
  assert.match(r0.headers['set-cookie'][0], /SameSite=Lax/);
  const r = await a.post('/dang-nhap').type('form').send({ _csrf: h.csrfOf(r0.text), username: 'admin', password: h.NEW_PW });
  const afterId = /ks\.sid=([^;]+)/.exec(r.headers['set-cookie'][0])[1];
  assert.notEqual(before, afterId);
});

test('Đăng xuất hủy phiên; chuyển hướng sau đăng nhập chỉ nhận đường dẫn nội bộ', async () => {
  const a = agent();
  const r0 = await a.get('/dang-nhap?next=//evil.example.com');
  assert.ok(!r0.text.includes('evil.example.com'));
  const t = h.csrfOf(r0.text);
  const r = await a.post('/dang-nhap').type('form').send({ _csrf: t, username: 'admin', password: h.NEW_PW, next: 'https://evil.example.com' });
  assert.equal(r.headers.location, '/admin');
  assert.equal((await formOf(a, '/dang-xuat', {}, '/admin')).status, 302);
  assert.equal((await a.get('/admin')).status, 302);
});

// ----------------------------------------------------------------- CSRF
test('CSRF: POST thiếu mã hoặc sai mã bị từ chối (403)', async () => {
  const a = agent();
  await h.login(a, 'admin', h.NEW_PW);
  const data = { ma_mon: 'CSRF01', ten_mon: 'Môn thử CSRF', so_tin_chi: 3, loai_mon: 'Đại cương' };
  assert.equal((await a.post('/monhoc/them').type('form').send(data)).status, 403);
  assert.equal((await a.post('/monhoc/them').type('form').send({ ...data, _csrf: 'a'.repeat(64) })).status, 403);
  assert.equal((await request(app).post('/dang-nhap').type('form').send({ username: 'admin', password: h.NEW_PW })).status, 403);
  const [[{ n }]] = await pool.query("SELECT COUNT(*) n FROM mon_hoc WHERE ma_mon='CSRF01'");
  assert.equal(n, 0);
});

// ----------------------------------------------------------------- PHÂN QUYỀN
let sv; let gv;
test('Sinh viên và giảng viên không vào được trang của Admin (403)', async () => {
  sv = agent(); gv = agent();
  await h.login(sv, '110124122');
  await h.login(gv, 'gv001');
  for (const a of [sv, gv]) {
    for (const url of ['/admin', '/monhoc', '/giangvien', '/sinhvien', '/hocky', '/lophocphan', '/dotkhaosat', '/cauhoi', '/monhoc/1', '/giangvien/1']) {
      assert.equal((await a.get(url)).status, 403, url);
    }
    const r = await formOf(a, '/monhoc/them', { ma_mon: 'HACK01', ten_mon: 'Hack', so_tin_chi: 3, loai_mon: 'Đại cương' });
    assert.equal(r.status, 403);
    assert.equal((await formOf(a, '/giangvien/1/xoa')).status, 403);
    assert.equal((await a.get('/tai-khoan')).status, 200);
  }
  const [[{ n }]] = await pool.query("SELECT COUNT(*) n FROM mon_hoc WHERE ma_mon='HACK01'");
  assert.equal(n, 0);
});

test('Tài khoản: người dùng sửa được email của mình, không sửa được của người khác', async () => {
  const r = await formOf(sv, '/tai-khoan', { email: 'minh.moi@example.com', so_dien_thoai: '0912345678' });
  assert.equal(r.status, 302);
  const dup = await formOf(sv, '/tai-khoan', { email: 'gv001@example.com' });
  assert.equal(dup.status, 400);
  assert.ok(dup.text.includes('đã được tài khoản khác sử dụng'));
  const [[u]] = await pool.query("SELECT email FROM tai_khoan WHERE ten_dang_nhap='110124122'");
  assert.equal(u.email, 'minh.moi@example.com');
});

// ----------------------------------------------------------------- ADMIN
let ad;
test('Admin: SQL Injection trong ô tìm kiếm và trên URL không có tác dụng', async () => {
  ad = agent();
  await h.login(ad, 'admin', h.NEW_PW);
  const r = await ad.get('/monhoc').query({ q: "' OR 1=1 -- " });
  assert.equal(r.status, 200);
  assert.ok(r.text.includes('Không có môn học nào'));
  assert.equal((await ad.get('/sinhvien').query({ q: "x' UNION SELECT mat_khau_hash FROM tai_khoan -- " })).status, 200);
  assert.equal((await ad.get('/giangvien/1%20OR%201=1')).status, 404);
  assert.equal((await ad.get('/monhoc/abc')).status, 404);
  // Đăng nhập kiểu "admin' -- " không vượt qua được
  const a = agent();
  const t = await h.csrf(a);
  assert.equal((await a.post('/dang-nhap').type('form').send({ _csrf: t, username: "admin' -- ", password: 'x' })).status, 401);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM tai_khoan');
  assert.equal(n, 17);
});

test('XSS: nội dung người dùng nhập được mã hóa khi hiển thị; có tiêu đề CSP', async () => {
  const xss = '<script>alert(1)</script>';
  const r = await formOf(ad, '/monhoc/them', { ma_mon: 'XSS01', ten_mon: xss, so_tin_chi: 3, loai_mon: 'Đại cương' }, '/monhoc/them');
  assert.equal(r.status, 302);
  const list = await ad.get('/monhoc').query({ q: 'script' });
  assert.ok(!list.text.includes(xss));
  assert.ok(list.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.match(list.headers['content-security-policy'], /script-src 'self'/);
  assert.equal(list.headers['x-powered-by'], undefined);
});

test('Môn học: xóa môn đang có lớp bị chặn với thông báo dễ hiểu, không lộ lỗi SQL', async () => {
  const r = await formOf(ad, '/monhoc/1/xoa', {}, '/monhoc');
  assert.equal(r.status, 302);
  const page = await ad.get('/monhoc');
  assert.ok(page.text.includes('đang có lớp học phần'));
  assert.ok(!/foreign key|constraint|ER_/i.test(page.text));
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM mon_hoc WHERE id = 1');
  assert.equal(n, 1);
});

test('CSDL chạy ở chế độ nghiêm ngặt (STRICT_ALL_TABLES)', async () => {
  const [[r]] = await pool.query('SELECT @@SESSION.sql_mode m');
  assert.match(r.m, /STRICT_ALL_TABLES/);
});

let gvMoiId;
test('Giảng viên: thêm (kèm tài khoản), báo trùng email, sửa, đăng nhập bằng tài khoản mới', async () => {
  const data = { ma_gv: 'gv007', hoc_vi: 'TS.', ho_ten: 'Lê Văn Mới', email: 'gv007@example.com', mat_khau: 'BanDau2026' };
  const dup = await formOf(ad, '/giangvien/them', { ...data, email: 'gv001@example.com' }, '/giangvien/them');
  assert.equal(dup.status, 400);
  assert.ok(dup.text.includes('Email này đã được tài khoản khác sử dụng'));
  const weak = await formOf(ad, '/giangvien/them', { ...data, mat_khau: '123' }, '/giangvien/them');
  assert.equal(weak.status, 400);
  const r = await formOf(ad, '/giangvien/them', data, '/giangvien/them');
  assert.equal(r.status, 302);
  const [[g]] = await pool.query("SELECT gv.id, tk.ten_dang_nhap, tk.vai_tro, tk.phai_doi_mat_khau FROM giang_vien gv JOIN tai_khoan tk ON tk.id=gv.tai_khoan_id WHERE ma_gv='GV007'");
  assert.deepEqual([g.ten_dang_nhap, g.vai_tro, g.phai_doi_mat_khau], ['gv007', 'giang_vien', 1]);
  gvMoiId = g.id;
  const e = await formOf(ad, `/giangvien/${g.id}/sua`, { ...data, ho_ten: 'Lê Văn Mới Sửa' }, `/giangvien/${g.id}/sua`);
  assert.equal(e.status, 302);
  const a = agent();
  await h.login(a, 'gv007', 'BanDau2026');
  assert.ok((await a.get('/tai-khoan')).text.includes('Lê Văn Mới Sửa'));
});

test('Giảng viên: khóa tài khoản thì phiên đang mở bị đăng xuất ngay và không đăng nhập lại được', async () => {
  // gv đang đăng nhập (gv001, id giảng viên 1)
  assert.equal((await gv.get('/tai-khoan')).status, 200);
  assert.equal((await formOf(ad, '/giangvien/1/khoa', {}, '/giangvien/1')).status, 302);
  assert.equal((await gv.get('/tai-khoan')).status, 302);
  const a = agent();
  const t = await h.csrf(a);
  const r = await a.post('/dang-nhap').type('form').send({ _csrf: t, username: 'gv001', password: h.NEW_PW });
  assert.equal(r.status, 403);
  assert.ok(r.text.includes('đã bị khóa'));
  await formOf(ad, '/giangvien/1/khoa', {}, '/giangvien/1'); // mở khóa lại
  await h.login(agent(), 'gv001', h.NEW_PW);
});

test('Giảng viên: đặt lại mật khẩu buộc đổi lại; không xóa được GV đang dạy; xóa được GV chưa có lớp', async () => {
  assert.equal((await formOf(ad, '/giangvien/2/mat-khau', { mat_khau: 'TamThoi2026' }, '/giangvien/2')).status, 302);
  const [[u]] = await pool.query('SELECT phai_doi_mat_khau FROM tai_khoan WHERE id = 3');
  assert.equal(u.phai_doi_mat_khau, 1);
  await formOf(ad, '/giangvien/1/xoa', {}, '/giangvien/1');
  assert.ok((await ad.get('/giangvien/1')).text.includes('đang phụ trách lớp học phần'));
  await formOf(ad, `/giangvien/${gvMoiId}/xoa`, {}, `/giangvien/${gvMoiId}`);
  const [[{ n }]] = await pool.query("SELECT COUNT(*) n FROM tai_khoan WHERE ten_dang_nhap='gv007'");
  assert.equal(n, 0);
});

test('Sinh viên: nhập CSV có lỗi thì không nhập dòng nào; CSV đúng thì nhập đủ và đăng nhập được', async () => {
  const bad = 'mssv,ho_ten,email,lop_sinh_hoat,so_dien_thoai\n110124150,Nguyễn Văn A,a150@example.com,DA24TTA,\n110124151,B,khong-phai-email,DA24TTA,\n110124150,Trùng MSSV,c@example.com,DA24TTA,';
  const r1 = await formOf(ad, '/sinhvien/nhap', { csv: bad, mat_khau: 'BanDau2026' }, '/sinhvien/nhap');
  assert.equal(r1.status, 400);
  assert.ok(r1.text.includes('Dòng 3'));
  assert.ok(r1.text.includes('trùng MSSV với dòng 2'));
  const exist = 'mssv,ho_ten,email,lop_sinh_hoat\n110124122,Đã có,moi@example.com,DA24TTA';
  const r2 = await formOf(ad, '/sinhvien/nhap', { csv: exist, mat_khau: 'BanDau2026' }, '/sinhvien/nhap');
  assert.equal(r2.status, 400);
  assert.ok(r2.text.includes('đã có trong hệ thống'));
  const [[{ n0 }]] = await pool.query('SELECT COUNT(*) n0 FROM sinh_vien');
  assert.equal(n0, 10);
  const good = '\uFEFFmssv,ho_ten,email,lop_sinh_hoat,so_dien_thoai\n110124150,Nguyễn Văn A,a150@example.com,DA24TTB,0912000150\n110124151,Trần Thị B,b151@example.com,DA24TTB,';
  const r3 = await formOf(ad, '/sinhvien/nhap', { csv: good, mat_khau: 'BanDau2026' }, '/sinhvien/nhap');
  assert.equal(r3.status, 302);
  const [[{ n1 }]] = await pool.query("SELECT COUNT(*) n1 FROM sinh_vien WHERE lop_sinh_hoat = 'DA24TTB'");
  assert.equal(n1, 2);
  await h.login(agent(), '110124151', 'BanDau2026');
});

test('Sinh viên: thêm thủ công, báo trùng MSSV', async () => {
  const data = { mssv: '110124160', lop_sinh_hoat: 'DA24TTA', ho_ten: 'Phan Văn C', email: 'c160@example.com', mat_khau: 'BanDau2026' };
  assert.equal((await formOf(ad, '/sinhvien/them', data, '/sinhvien/them')).status, 302);
  const dup = await formOf(ad, '/sinhvien/them', { ...data, email: 'khac@example.com' }, '/sinhvien/them');
  assert.equal(dup.status, 400);
  assert.ok(dup.text.includes('MSSV'));
});

let lopMoi;
test('Lớp học phần: thêm, thêm sinh viên theo MSSV (báo MSSV không có), bỏ sinh viên', async () => {
  const r = await formOf(ad, '/lophocphan/them', { ma_lop_hp: '2627-800', mon_hoc_id: 5, giang_vien_id: 2, hoc_ky_id: 2 }, '/lophocphan/them');
  assert.equal(r.status, 302);
  lopMoi = Number(/\/lophocphan\/(\d+)/.exec(r.headers.location)[1]);
  const dup = await formOf(ad, '/lophocphan/them', { ma_lop_hp: '2627-800', mon_hoc_id: 5, giang_vien_id: 2, hoc_ky_id: 2 }, '/lophocphan/them');
  assert.equal(dup.status, 400);
  await formOf(ad, `/lophocphan/${lopMoi}/sinhvien`, { mssv: '110124150, 110124151\n999999999' }, `/lophocphan/${lopMoi}`);
  const page = await ad.get(`/lophocphan/${lopMoi}`);
  assert.ok(page.text.includes('Đã thêm 2 sinh viên'));
  assert.ok(page.text.includes('Không tìm thấy MSSV: 999999999'));
  const [[{ id: svId }]] = await pool.query("SELECT id FROM sinh_vien WHERE mssv='110124151'");
  await formOf(ad, `/lophocphan/${lopMoi}/sinhvien/${svId}/xoa`, {}, `/lophocphan/${lopMoi}`);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM dang_ky_hoc_phan WHERE lop_hoc_phan_id = ?', [lopMoi]);
  assert.equal(n, 1);
});

let dotMoi;
test('Đợt khảo sát: chặn lớp khác học kỳ, chặn hạn chót trước ngày bắt đầu; tạo, mở, đóng, xóa', async () => {
  const base = { ten: 'Đợt thử nghiệm', hoc_ky_id: 2, ngay_bat_dau: '2026-12-01T08:00', han_chot: '2027-01-15T23:59' };
  let r = await formOf(ad, '/dotkhaosat/them', { ...base, lop: ['1'] }, '/dotkhaosat/them'); // lớp 1 thuộc HK2 2025
  assert.equal(r.status, 400);
  assert.ok(r.text.includes('Chỉ chọn các lớp thuộc đúng học kỳ'));
  r = await formOf(ad, '/dotkhaosat/them', { ...base, han_chot: '2026-11-01T08:00', lop: [String(lopMoi)] }, '/dotkhaosat/them');
  assert.equal(r.status, 400);
  assert.ok(r.text.includes('Hạn chót phải sau ngày bắt đầu'));
  r = await formOf(ad, '/dotkhaosat/them', { ...base, lop: [] }, '/dotkhaosat/them');
  assert.equal(r.status, 400);
  r = await formOf(ad, '/dotkhaosat/them', { ...base, lop: [String(lopMoi)] }, '/dotkhaosat/them');
  assert.equal(r.status, 302);
  dotMoi = Number(/\/dotkhaosat\/(\d+)/.exec(r.headers.location)[1]);
  const st = async () => (await pool.query('SELECT trang_thai FROM dot_khao_sat WHERE id = ?', [dotMoi]))[0][0].trang_thai;
  assert.equal(await st(), 'nhap');
  await formOf(ad, `/dotkhaosat/${dotMoi}/mo`, {}, `/dotkhaosat/${dotMoi}`);
  assert.equal(await st(), 'dang_mo');
  // Lớp đang thuộc đợt thì không xóa được lớp
  await formOf(ad, `/lophocphan/${lopMoi}/xoa`, {}, `/lophocphan/${lopMoi}`);
  assert.ok((await ad.get(`/lophocphan/${lopMoi}`)).text.includes('đang thuộc một đợt khảo sát'));
  await formOf(ad, `/dotkhaosat/${dotMoi}/dong`, {}, `/dotkhaosat/${dotMoi}`);
  assert.equal(await st(), 'da_dong');
  await formOf(ad, `/dotkhaosat/${dotMoi}/xoa`, {}, `/dotkhaosat/${dotMoi}`);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM dot_khao_sat WHERE id = ?', [dotMoi]);
  assert.equal(n, 0);
});

test('Đợt khảo sát: không mở được đợt đã qua hạn chót', async () => {
  const r = await formOf(ad, '/dotkhaosat/them', { ten: 'Đợt đã qua hạn', hoc_ky_id: 2, ngay_bat_dau: '2026-01-01T08:00', han_chot: '2026-01-02T08:00', lop: [String(lopMoi)] }, '/dotkhaosat/them');
  const id = Number(/\/dotkhaosat\/(\d+)/.exec(r.headers.location)[1]);
  await formOf(ad, `/dotkhaosat/${id}/mo`, {}, `/dotkhaosat/${id}`);
  const page = await ad.get(`/dotkhaosat/${id}`);
  assert.ok(page.text.includes('Hạn chót đã qua'));
  const [[d]] = await pool.query('SELECT trang_thai FROM dot_khao_sat WHERE id = ?', [id]);
  assert.equal(d.trang_thai, 'nhap');
});

test('Các trang của Admin đều hiển thị được với dữ liệu mẫu', async () => {
  for (const url of ['/admin', '/monhoc', '/giangvien', '/giangvien/2', '/giangvien/2/sua', '/sinhvien', '/sinhvien/1', '/sinhvien/1/sua',
    '/sinhvien/nhap', '/hocky', '/lophocphan', '/lophocphan/2', '/lophocphan/2/sua', '/dotkhaosat', '/dotkhaosat/2', '/dotkhaosat/2/sua', '/cauhoi']) {
    const r = await ad.get(url);
    assert.equal(r.status, 200, url);
    assert.ok(!r.text.includes('href="#"'), `${url} có liên kết giả`);
  }
  const q = await ad.get('/cauhoi');
  assert.ok(q.text.includes('24 câu') && q.text.includes('21 câu bắt buộc'));
  assert.equal((await ad.get('/khong-ton-tai')).status, 404);
});

test('Giới hạn số lần đăng nhập sai theo địa chỉ IP', async () => {
  const limited = require('../backend/app')({ loginRateLimit: 3 });
  apps.push(limited);
  const a = request.agent(limited);
  const t = await h.csrf(a);
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await a.post('/dang-nhap').type('form').send({ _csrf: t, username: 'khongco' + i, password: 'Sai12345' })).status);
  assert.deepEqual(codes, [401, 401, 401, 429]);
});

test('Quy tắc mật khẩu: từ 6 ký tự, cho phép chỉ gồm số, tối đa 72 byte', () => {
  const { passwordProblem } = require('../backend/lib/validate');
  assert.equal(passwordProblem('123456'), null);
  assert.equal(passwordProblem('Matkhau2027'), null);
  assert.ok(passwordProblem('12345'));
  assert.ok(passwordProblem(''));
  assert.ok(passwordProblem(undefined));
  assert.ok(passwordProblem('a'.repeat(73)));
});
