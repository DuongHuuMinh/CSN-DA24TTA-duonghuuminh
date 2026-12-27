// Điểm khởi động: kiểm tra kết nối CSDL rồi mở cổng.
require('dotenv').config();
const createApp = require('./app');
const pool = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

pool.query('SELECT 1')
  .then(() => {
    console.log('Đã kết nối MySQL.');
    createApp().listen(PORT, HOST, () => {
      console.log(`Server chạy tại http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
      require('./lib/lichChay').batDau(); // nhắc email, báo kết quả (node-cron)
    });
  })
  .catch((err) => {
    console.error('Không kết nối được MySQL. Kiểm tra XAMPP đã bật MySQL và file .env chưa.');
    console.error(err.message);
    process.exit(1);
  });
