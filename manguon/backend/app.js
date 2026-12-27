// Tạo ứng dụng Express: cấu hình bảo mật, phiên đăng nhập, các nhóm đường dẫn.
// File backend/server.js gọi hàm này rồi mới mở cổng (tách ra để kiểm thử tự động được).
require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const helmet = require('helmet');
const pool = require('./db');
const csrf = require('./middleware/csrf');
const { loadUser, requireLogin, requirePasswordChanged, requireRole, homeOf } = require('./middleware/auth');
const { render404 } = require('./middleware/errors');
const { svTodoCount } = require('./lib/khaosat');

const isProd = process.env.NODE_ENV === 'production';

function sessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) return process.env.SESSION_SECRET;
  if (isProd) throw new Error('Thiếu SESSION_SECRET (ít nhất 32 ký tự) trong file .env');
  console.warn('Cảnh báo: chưa đặt SESSION_SECRET trong .env, dùng khóa tạm. Mọi phiên sẽ mất khi khởi động lại.');
  return crypto.randomBytes(32).toString('hex');
}

// Số đếm hiện trên menu: môn chưa làm (SV), thông báo chưa đọc, liên hệ chờ xử lý (Admin)
async function navCounts(req, res, next) {
  const nav = { todo: 0, unread: 0, lienHe: 0 };
  res.locals.nav = nav;
  try {
    const u = req.user;
    if (u.vai_tro === 'admin') {
      [[{ n: nav.lienHe }]] = await pool.query("SELECT COUNT(*) n FROM lien_he WHERE trang_thai = 'dang_xu_ly'");
    } else {
      [[{ n: nav.unread }]] = await pool.query('SELECT COUNT(*) n FROM thong_bao WHERE tai_khoan_id = ? AND da_xem = 0', [u.id]);
      if (u.vai_tro === 'sinh_vien') nav.todo = await svTodoCount(u.sinh_vien_id);
    }
    next();
  } catch (err) { next(err); }
}

function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Khi chạy sau Nginx (HTTPS), tin địa chỉ IP và giao thức do Nginx chuyển tới
  if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

  app.set('view engine', 'ejs');
  // Định dạng ngày giờ kiểu Việt Nam: 09/12/2026 23:59
  app.locals.ngayGio = require('./lib/ngay').ngayGio;
  app.set('views', path.join(__dirname, '..', 'frontend', 'views'));

  // Tiêu đề bảo mật HTTP. CSP chỉ cho chạy script/CSS từ chính máy chủ (chặn XSS chèn script lạ).
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: isProd ? [] : null,
      },
    },
  }));

  app.use(express.static(path.join(__dirname, '..', 'frontend', 'public'), { maxAge: isProd ? '7d' : 0 }));
  // Thư viện Chart.js cài bằng npm, phục vụ thẳng từ node_modules (không cần Internet khi chạy)
  app.use('/vendor/chartjs', express.static(path.join(__dirname, '..', 'node_modules', 'chart.js', 'dist'), { maxAge: isProd ? '7d' : 0 }));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));

  // Phiên đăng nhập lưu trong bảng sessions của MySQL
  const store = options.sessionStore || new MySQLStore({
    createDatabaseTable: false,
    clearExpired: true,
    endConnectionOnClose: false, // pool dùng chung với cả ứng dụng, không đóng theo store
    expiration: 8 * 60 * 60 * 1000,
  }, pool);
  app.locals.sessionStore = store;
  app.use(session({
    name: 'ks.sid',
    secret: options.sessionSecret || sessionSecret(),
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true, // JavaScript trên trang không đọc được cookie
      sameSite: 'lax',
      secure: isProd && process.env.COOKIE_SECURE !== 'false', // chỉ gửi cookie qua HTTPS khi triển khai
      maxAge: 8 * 60 * 60 * 1000, // 8 giờ không hoạt động thì phải đăng nhập lại
    },
  }));

  // Giá trị mặc định cho giao diện, đặt trước mọi bước có thể hiện trang lỗi
  app.use((req, res, next) => {
    res.locals.currentPath = req.path;
    res.locals.user = null;
    res.locals.csrfToken = '';
    res.locals.flash = null;
    res.locals.nav = { todo: 0, unread: 0, lienHe: 0 };
    next();
  });
  app.use(csrf);
  app.use(loadUser);
  app.use((req, res, next) => {
    res.locals.flash = req.session.flash || null;
    delete req.session.flash;
    next();
  });

  // Không cần đăng nhập
  app.use(require('./routes/auth')(options));

  // API JSON cho biểu đồ (tự kiểm tra đăng nhập, trả lỗi dạng JSON)
  app.use('/api', require('./routes/api'));

  // Từ đây trở xuống phải đăng nhập
  app.use(requireLogin, requirePasswordChanged);
  app.get('/', (req, res) => res.redirect(homeOf(req.user.vai_tro)));
  app.use(navCounts);
  app.use('/tai-khoan', require('./routes/taikhoan'));

  // Sinh viên, giảng viên
  const lienHe = require('./routes/lienhe');
  app.use('/sv', requireRole('sinh_vien'), require('./routes/sv'));
  app.use('/gv', requireRole('giang_vien'), require('./routes/gv'));
  app.use('/thong-bao', requireRole('sinh_vien', 'giang_vien'), require('./routes/thongbao'));
  app.use('/lien-he', requireRole('sinh_vien', 'giang_vien'), lienHe.user);
  // Kết quả: Admin và giảng viên dạy lớp đó (kiểm tra trong route). Sinh viên không xem được.
  app.use('/ket-qua', requireRole('admin', 'giang_vien'), require('./routes/ketqua'));

  // Chỉ Admin
  const admin = requireRole('admin');
  app.use('/admin', admin, require('./routes/admin'));
  app.use('/monhoc', admin, require('./routes/monhoc'));
  app.use('/giangvien', admin, require('./routes/giangvien'));
  app.use('/sinhvien', admin, require('./routes/sinhvien'));
  app.use('/hocky', admin, require('./routes/hocky'));
  app.use('/lophocphan', admin, require('./routes/lophocphan'));
  app.use('/dotkhaosat', admin, require('./routes/dotkhaosat'));
  app.use('/cauhoi', admin, require('./routes/cauhoi'));
  app.use('/lienhe', admin, lienHe.admin);

  app.use((req, res) => render404(res));

  // Bắt lỗi chung: ghi lỗi ở server, người dùng chỉ thấy thông báo chung.
  // Không ghi req.body vào log để không lộ mật khẩu hay nội dung phiếu khảo sát.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') {
      return res.status(413).render('error', { title: 'Dữ liệu quá lớn', message: 'Dữ liệu gửi lên vượt quá giới hạn cho phép.' });
    }
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.path}:`, err.code || '', err.message);
    res.status(500).render('error', { title: 'Có lỗi xảy ra', message: 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau ít phút.' });
  });

  return app;
}

module.exports = createApp;
