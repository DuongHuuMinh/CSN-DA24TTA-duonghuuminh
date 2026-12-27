// Tiện ích kiểm thử: tạo CSDL riêng "khaosat_test" từ schema.sql + seed.sql
// (không đụng vào CSDL thật), đăng nhập, lấy mã CSRF.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const TEST_DB = 'khaosat_test';
process.env.DB_NAME = TEST_DB;
process.env.SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');
process.env.MAIL_TRANSPORT = 'json'; // kiểm thử không bao giờ gửi email thật
process.env.APP_URL = 'http://localhost:3000';

async function resetDatabase() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '',
    multipleStatements: true, charset: 'utf8mb4',
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
  });
  for (const f of ['schema.sql', 'seed.sql']) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'db', f), 'utf8').replace(/khaosat_db/g, TEST_DB);
    await conn.query(sql);
  }
  // Tài khoản mẫu không bị buộc đổi mật khẩu, nhưng kiểm thử vẫn chạy luồng buộc đổi
  // (giống tài khoản do Admin tạo) nên bật lại cờ này trong CSDL kiểm thử.
  await conn.query(`UPDATE ${TEST_DB}.tai_khoan SET phai_doi_mat_khau = 1`);
  await conn.end();
}

const csrfOf = (html) => {
  const m = /name="_csrf" value="([0-9a-f]{64})"/.exec(html);
  if (!m) throw new Error('Không tìm thấy mã CSRF trong trang');
  return m[1];
};
async function csrf(agent, url = '/dang-nhap') {
  const r = await agent.get(url);
  return csrfOf(r.text);
}

const SEED_PW = '123456';
const NEW_PW = 'Matkhau2027';

// Đăng nhập; nếu bị buộc đổi mật khẩu thì đổi sang NEW_PW
async function login(agent, username, password = SEED_PW, { changeTo = NEW_PW } = {}) {
  const token = await csrf(agent, '/dang-nhap');
  const r = await agent.post('/dang-nhap').type('form').send({ _csrf: token, username, password });
  if (r.status !== 302) throw new Error(`Đăng nhập ${username} thất bại: ${r.status}`);
  if (changeTo) {
    const page = await agent.get('/doi-mat-khau');
    if (page.text.includes('Bạn cần đổi mật khẩu trước khi tiếp tục')) {
      const c = await agent.post('/doi-mat-khau').type('form')
        .send({ _csrf: csrfOf(page.text), mat_khau_cu: password, mat_khau_moi: changeTo, nhap_lai: changeTo });
      if (c.status !== 302) throw new Error(`Đổi mật khẩu ${username} thất bại: ${c.status}`);
    }
  }
  return r;
}

// Gửi form POST kèm mã CSRF lấy từ trang `from`
async function postForm(agent, url, data = {}, from = '/tai-khoan') {
  const token = await csrf(agent, from);
  return agent.post(url).type('form').send({ _csrf: token, ...data });
}

module.exports = { resetDatabase, csrf, csrfOf, login, postForm, SEED_PW, NEW_PW, TEST_DB };
