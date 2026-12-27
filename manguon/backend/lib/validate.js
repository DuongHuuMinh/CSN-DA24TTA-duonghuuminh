// Các hàm kiểm tra dữ liệu dùng chung. Mọi dữ liệu từ form đều kiểm tra lại ở server.
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// Mã id trên URL phải là số nguyên dương
const toId = (v) => (/^[1-9][0-9]{0,9}$/.test(String(v)) ? Number(v) : null);

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[0-9]{9,15}$/;
const USERNAME_RE = /^[A-Za-z0-9._-]{3,50}$/;

// Mật khẩu: ít nhất 6 ký tự, tối đa 72 byte (giới hạn của bcrypt).
// Cho phép mật khẩu chỉ gồm số (ví dụ 123456) theo yêu cầu ngày 15/12/2026.
// Chống dò mật khẩu dựa vào khóa tạm sau 5 lần sai và giới hạn 30 lần thử / 15 phút / IP.
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 6) return 'Mật khẩu phải có ít nhất 6 ký tự.';
  if (Buffer.byteLength(pw, 'utf8') > 72) return 'Mật khẩu quá dài (tối đa 72 byte).';
  return null;
}

// Chuỗi 'YYYY-MM-DDTHH:MM' từ ô datetime-local -> 'YYYY-MM-DD HH:MM:00' cho MySQL
function toSqlDateTime(v) {
  const s = str(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
  return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:00`;
}
// Date -> 'YYYY-MM-DDTHH:MM' để điền lại vào ô datetime-local
function toInputDateTime(d) {
  if (!d) return '';
  if (typeof d === 'string') return d.slice(0, 16).replace(' ', 'T');
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

module.exports = { str, toId, EMAIL_RE, PHONE_RE, USERNAME_RE, passwordProblem, toSqlDateTime, toInputDateTime };
