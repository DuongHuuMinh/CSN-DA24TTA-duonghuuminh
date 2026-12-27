// Kết nối MySQL bằng "pool": giữ sẵn vài kết nối để dùng lại, nhanh hơn mở/đóng mỗi lần.
require('dotenv').config();
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'khaosat_db',
  charset: 'utf8mb4',
  connectionLimit: 10,
  // Chỉ bật khi dùng MySQL 8 trên cùng máy mà không có TLS (xem .env.example)
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
});

// Bật chế độ nghiêm ngặt cho mọi kết nối: giá trị sai (ENUM lạ, chuỗi quá dài)
// sẽ bị CSDL báo lỗi thay vì âm thầm cắt bớt.
pool.on('connection', (conn) => {
  conn.query("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
});

module.exports = pool;
