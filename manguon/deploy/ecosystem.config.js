// Cấu hình PM2: giữ ứng dụng luôn chạy, tự khởi động lại khi lỗi hoặc khi máy chủ khởi động lại.
// Dùng: pm2 start deploy/ecosystem.config.js && pm2 save
const path = require('path');

module.exports = {
  apps: [{
    name: 'khaosat',
    script: 'backend/server.js',
    cwd: path.join(__dirname, '..'),   // để đọc đúng file .env ở thư mục dự án
    instances: 1,                       // 1 tiến trình: bộ đếm đăng nhập sai nằm trong bộ nhớ
    exec_mode: 'fork',
    max_memory_restart: '300M',
    env: { NODE_ENV: 'production' },
    time: true,                         // ghi kèm thời gian vào log
  }],
};
