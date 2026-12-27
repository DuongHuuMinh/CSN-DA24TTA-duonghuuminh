// =============================================================
// GỬI EMAIL BẰNG NODEMAILER
//
// MAIL_TRANSPORT trong .env chọn cách gửi:
//   smtp     : gửi thật qua máy chủ SMTP (Gmail + mật khẩu ứng dụng)
//   ethereal : gửi vào hộp thư thử của Ethereal, không tới người nhận thật,
//              mở link in ra ở console để xem thư (dùng khi chạy thử)
//   json     : không gửi gì, chỉ dựng thư (dùng khi kiểm thử tự động)
// Nếu bỏ trống: đã điền SMTP_USER và SMTP_PASS thì dùng smtp, chưa điền thì dùng json.
//
// Với smtp, transporter dùng "pool": giữ sẵn vài kết nối SMTP và giới hạn
// số thư mỗi giây, để gửi hàng trăm thư nhắc mà không bị Gmail chặn.
//
// Mọi thư đều được ghi vào bảng nhat_ky_email (ai nhận, loại thư, thành công
// hay lỗi). KHÔNG lưu nội dung thư.
// =============================================================
const nodemailer = require('nodemailer');
const pool = require('../db');

const mode = () => {
  const m = (process.env.MAIL_TRANSPORT || '').trim();
  if (m) return m;
  return process.env.SMTP_USER && process.env.SMTP_PASS ? 'smtp' : 'json';
};

let transporterPromise = null;
function getTransporter() {
  if (transporterPromise) return transporterPromise;
  transporterPromise = (async () => {
    const m = mode();
    if (m === 'smtp') {
      return nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: Number(process.env.SMTP_PORT) || 465,
        secure: process.env.SMTP_SECURE !== 'false', // 465: true, 587: false (tự nâng lên TLS)
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        pool: true,
        // Chỉ 1 kết nối: Nodemailer xét rateLimit lúc một kết nối vừa rảnh, nên
        // kết nối khác đang rảnh sẵn vẫn nhận thư và vượt giới hạn. Đo 40 thư với
        // rateLimit 2: 1 kết nối 2,1 thư/giây; 3 kết nối 4,4 thư/giây. Thư gửi lần
        // lượt (sendMany) nên thêm kết nối cũng không nhanh hơn.
        maxConnections: 1,
        maxMessages: 100,
        rateDelta: 1000,
        rateLimit: Number(process.env.MAIL_RATE_PER_SEC) || 2, // tối đa N thư mỗi giây
      });
    }
    if (m === 'ethereal') {
      const acc = await nodemailer.createTestAccount();
      console.log(`Email đang gửi vào hộp thư thử Ethereal: ${acc.user}`);
      return nodemailer.createTransport({
        host: acc.smtp.host, port: acc.smtp.port, secure: acc.smtp.secure,
        auth: { user: acc.user, pass: acc.pass },
      });
    }
    if (m === 'json') return nodemailer.createTransport({ jsonTransport: true });
    throw new Error(`MAIL_TRANSPORT không hợp lệ: ${m}`);
  })();
  transporterPromise.catch(() => { transporterPromise = null; });
  return transporterPromise;
}

const from = () => process.env.MAIL_FROM || `"Hệ thống khảo sát" <${process.env.SMTP_USER || 'no-reply@localhost'}>`;

// Thư đã dựng ở chế độ json, giữ lại trong bộ nhớ cho kiểm thử đọc (tối đa 200 thư)
const outbox = [];

// Gửi 1 thư và ghi nhật ký. Không ném lỗi: trả về true/false để gửi hàng loạt không bị dừng giữa chừng.
async function send({ to, subject, text, html }, log = {}) {
  let ok = true; let loi = null;
  try {
    const t = await getTransporter();
    const info = await t.sendMail({ from: from(), to, subject, text, html });
    if (mode() === 'json') {
      outbox.push({ to, subject, text, html, loai: log.loai });
      if (outbox.length > 200) outbox.shift();
    }
    if (mode() === 'ethereal') console.log(`Xem thư gửi ${to}: ${nodemailer.getTestMessageUrl(info)}`);
  } catch (err) {
    ok = false; loi = String(err.message || err).slice(0, 500);
    console.error(`[email] Gửi tới ${to} lỗi:`, loi);
  }
  if (log.loai) {
    try {
      await pool.query(
        'INSERT INTO nhat_ky_email (tai_khoan_id, loai, dot_khao_sat_id, trang_thai, thong_bao_loi) VALUES (?, ?, ?, ?, ?)',
        [log.taiKhoanId || null, log.loai, log.dotId || null, ok ? 'da_gui' : 'loi', loi]);
    } catch (err) { console.error('[email] Không ghi được nhật ký:', err.message); }
  }
  return ok;
}

// Gửi lần lượt từng thư (mỗi người nhận một thư riêng, không thấy email của nhau)
async function sendMany(list) {
  let ok = 0; let loi = 0;
  for (const { msg, log } of list) {
    if (await send(msg, log)) ok++; else loi++;
  }
  return { ok, loi };
}

// Chạy việc gửi thư ở nền để trang web trả lời ngay, không chờ gửi xong.
// Kiểm thử gọi flush() để chờ mọi việc nền hoàn tất.
const pending = new Set();
function background(job) {
  const p = Promise.resolve().then(job)
    .catch((err) => console.error('[email] Việc gửi nền lỗi:', err.message))
    .finally(() => pending.delete(p));
  pending.add(p);
  return p;
}
async function flush() { while (pending.size) await Promise.all([...pending]); }

// Kiểm tra cấu hình: kết nối và đăng nhập thử vào máy chủ SMTP
async function verify() {
  const m = mode();
  if (m === 'json') return { ok: true, mode: m, message: 'Đang ở chế độ json: thư chỉ được dựng, không gửi đi.' };
  try {
    const t = await getTransporter();
    await t.verify();
    return { ok: true, mode: m, message: m === 'smtp' ? `Kết nối được máy chủ ${process.env.SMTP_HOST || 'smtp.gmail.com'}.` : 'Kết nối được hộp thư thử Ethereal.' };
  } catch (err) {
    return { ok: false, mode: m, message: `Không kết nối được: ${String(err.message || err).slice(0, 300)}` };
  }
}

// Đường dẫn gốc của trang web dùng trong thư. Lấy từ .env, KHÔNG lấy từ tiêu đề Host
// của yêu cầu (kẻ xấu có thể giả Host để link đặt lại mật khẩu trỏ sang trang của họ).
const appUrl = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');

module.exports = { send, sendMany, background, flush, verify, appUrl, outbox, mode };
