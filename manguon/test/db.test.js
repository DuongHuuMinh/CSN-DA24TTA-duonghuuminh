// Kiểm thử ràng buộc CSDL (Giai đoạn 1).
// Chạy: npm run test:db   (cần đã nạp db/schema.sql và db/seed.sql)
// Mỗi ca chạy trong một transaction rồi ROLLBACK, không làm bẩn dữ liệu.
require('dotenv').config();
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

let conn;
before(async () => {
  conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'khaosat_db', charset: 'utf8mb4',
    // Chỉ bật khi CSDL MySQL 8 chạy trên cùng máy (localhost) mà không có TLS
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
  });
});
after(() => conn.end());

// Chạy fn trong transaction, luôn rollback
async function tx(fn) {
  await conn.beginTransaction();
  try { return await fn(); } finally { await conn.rollback(); }
}
// Mong đợi câu lệnh bị CSDL từ chối với mã lỗi cho trước
async function rejects(sql, params, codes) {
  await assert.rejects(conn.query(sql, params), (e) => {
    assert.ok(codes.includes(e.code) || codes.includes(e.errno), `mong đợi ${codes.join('/')} nhưng nhận ${e.code}: ${e.message}`);
    return true;
  });
}
const FK = ['ER_NO_REFERENCED_ROW_2', 'ER_NO_REFERENCED_ROW'];
// Vi phạm CHECK: MySQL 8 trả errno 3819, MariaDB trả errno 4025
const CHECK = [3819, 4025];
const NO_DELETE = ['ER_ROW_IS_REFERENCED_2', 'ER_ROW_IS_REFERENCED'];

test('Bộ câu hỏi: 24 câu, 21 câu bắt buộc, đúng 4 phần', async () => {
  const [[r]] = await conn.query('SELECT COUNT(*) n, SUM(bat_buoc) bb FROM cau_hoi');
  assert.equal(r.n, 24); assert.equal(Number(r.bb), 21);
  const [p] = await conn.query('SELECT ma_phan FROM phan_cau_hoi ORDER BY thu_tu');
  assert.deepEqual(p.map((x) => x.ma_phan), ['A', 'B', 'C', 'D']);
});

test('Ẩn danh: bảng phiếu không có cột nào về sinh viên hay thời gian', async () => {
  const [cols] = await conn.query(
    `SELECT table_name t, column_name c FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name IN ('phieu_tra_loi','chi_tiet_tra_loi')`);
  const names = cols.map((x) => `${x.t || x.TABLE_NAME}.${x.c || x.COLUMN_NAME}`).sort();
  assert.deepEqual(names, [
    'chi_tiet_tra_loi.cau_hoi_id', 'chi_tiet_tra_loi.diem', 'chi_tiet_tra_loi.noi_dung', 'chi_tiet_tra_loi.phieu_id',
    'phieu_tra_loi.dot_khao_sat_id', 'phieu_tra_loi.id', 'phieu_tra_loi.lop_hoc_phan_id',
  ]);
  const [fks] = await conn.query(
    `SELECT referenced_table_name r FROM information_schema.key_column_usage
     WHERE table_schema = DATABASE() AND table_name IN ('phieu_tra_loi','chi_tiet_tra_loi') AND referenced_table_name IS NOT NULL`);
  const refs = new Set(fks.map((x) => x.r || x.REFERENCED_TABLE_NAME));
  for (const bad of ['sinh_vien', 'tai_khoan', 'luot_khao_sat', 'dang_ky_hoc_phan']) assert.ok(!refs.has(bad), `phiếu không được tham chiếu ${bad}`);
});

test('Ẩn danh: phiếu chỉ nhận UUID v4 ngẫu nhiên, từ chối UUID() có thời gian của MySQL', () => tx(async () => {
  await conn.query('INSERT INTO phieu_tra_loi (id, dot_khao_sat_id, lop_hoc_phan_id) VALUES (?, 2, 2)', [crypto.randomUUID()]);
  await rejects('INSERT INTO phieu_tra_loi (id, dot_khao_sat_id, lop_hoc_phan_id) VALUES (UUID(), 2, 2)', [], CHECK);
}));

test('Chặn nộp lần 2: cùng SV, cùng đợt, cùng lớp bị từ chối', () => tx(async () => {
  await conn.query('INSERT INTO luot_khao_sat VALUES (1, 2, 2, CURDATE())');
  await rejects('INSERT INTO luot_khao_sat VALUES (1, 2, 2, CURDATE())', [], ['ER_DUP_ENTRY']);
}));

test('Không nộp được cho lớp mình không học', () => tx(async () => {
  await conn.query('DELETE FROM dang_ky_hoc_phan WHERE sinh_vien_id = 1 AND lop_hoc_phan_id = 3');
  await rejects('INSERT INTO luot_khao_sat VALUES (1, 2, 3, CURDATE())', [], FK);
}));

test('Không nộp được cho lớp không thuộc đợt khảo sát', () => tx(async () => {
  // lớp 1 (HK2 2025–2026) không thuộc đợt 2
  await rejects('INSERT INTO luot_khao_sat VALUES (1, 2, 1, CURDATE())', [], FK);
  await rejects('INSERT INTO phieu_tra_loi (id, dot_khao_sat_id, lop_hoc_phan_id) VALUES (?, 2, 1)', [crypto.randomUUID()], FK);
}));

test('Điểm chỉ từ 1 đến 5, câu trả lời không được rỗng', () => tx(async () => {
  const id = crypto.randomUUID();
  await conn.query('INSERT INTO phieu_tra_loi (id, dot_khao_sat_id, lop_hoc_phan_id) VALUES (?, 2, 2)', [id]);
  await conn.query('INSERT INTO chi_tiet_tra_loi (phieu_id, cau_hoi_id, diem) VALUES (?, 1, 5)', [id]);
  await rejects('INSERT INTO chi_tiet_tra_loi (phieu_id, cau_hoi_id, diem) VALUES (?, 2, 6)', [id], CHECK);
  await rejects('INSERT INTO chi_tiet_tra_loi (phieu_id, cau_hoi_id, diem) VALUES (?, 3, 0)', [id], CHECK);
  await rejects('INSERT INTO chi_tiet_tra_loi (phieu_id, cau_hoi_id) VALUES (?, 4)', [id], CHECK);
  await rejects('INSERT INTO chi_tiet_tra_loi (phieu_id, cau_hoi_id, diem) VALUES (?, 1, 4)', [id], ['ER_DUP_ENTRY']);
}));

test('Đợt khảo sát: hạn chót phải sau ngày bắt đầu', () => tx(async () => {
  await rejects(`INSERT INTO dot_khao_sat (ten, hoc_ky_id, ngay_bat_dau, han_chot) VALUES ('x', 2, '2026-12-10', '2026-12-01')`, [], CHECK);
}));

test('Không xóa được môn học, giảng viên đang có lớp học phần', () => tx(async () => {
  await rejects('DELETE FROM mon_hoc WHERE id = 1', [], NO_DELETE);
  await rejects('DELETE FROM giang_vien WHERE id = 1', [], NO_DELETE);
  await rejects('DELETE FROM tai_khoan WHERE id = 2', [], NO_DELETE);
}));

test('Không xóa được lớp học phần đã có phiếu trả lời', () => tx(async () => {
  await conn.query('INSERT INTO phieu_tra_loi (id, dot_khao_sat_id, lop_hoc_phan_id) VALUES (?, 2, 2)', [crypto.randomUUID()]);
  await rejects('DELETE FROM lop_hoc_phan WHERE id = 2', [], NO_DELETE);
}));

test('Tài khoản: trùng tên đăng nhập, trùng email, tên sai định dạng bị từ chối', () => tx(async () => {
  const h = '$2b$12$' + 'a'.repeat(53);
  await rejects(`INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email) VALUES ('admin', ?, 'admin', 'X', 'x1@example.com')`, [h], ['ER_DUP_ENTRY']);
  await rejects(`INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email) VALUES ('newuser', ?, 'admin', 'X', 'admin@example.com')`, [h], ['ER_DUP_ENTRY']);
  await rejects(`INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email) VALUES ('a b', ?, 'admin', 'X', 'x2@example.com')`, [h], CHECK);
  await rejects(`INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email) VALUES ('khac', ?, 'hacker', 'X', 'x3@example.com')`, [h], ['WARN_DATA_TRUNCATED', 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD', 'ER_DATA_TOO_LONG']);
}));

test('Liên hệ: đánh dấu đã xử lý thì phải có phản hồi', () => tx(async () => {
  await rejects(`INSERT INTO lien_he (tai_khoan_id, loai, noi_dung, trang_thai) VALUES (8, 'khac', 'Nội dung đủ dài để hợp lệ', 'da_xu_ly')`, [], CHECK);
  await rejects(`INSERT INTO lien_he (tai_khoan_id, loai, noi_dung) VALUES (8, 'khac', 'ngắn')`, [], CHECK);
}));

test('Dữ liệu mẫu: mật khẩu được băm bằng bcrypt và khớp mật khẩu mẫu', async () => {
  const [rows] = await conn.query('SELECT mat_khau_hash h, phai_doi_mat_khau d FROM tai_khoan');
  assert.equal(rows.length, 17);
  assert.ok(rows.every((r) => r.h.startsWith('$2b$12$') && r.d === 0));
  assert.ok(await bcrypt.compare('123456', rows[0].h));
  assert.ok(!(await bcrypt.compare('sai-mat-khau', rows[0].h)));
});
