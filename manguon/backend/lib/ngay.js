// Định dạng ngày giờ kiểu Việt Nam: 09/12/2026 23:59
function ngayGio(d) {
  if (!d) return '';
  const x = new Date(d); const p = (n) => String(n).padStart(2, '0');
  return `${p(x.getDate())}/${p(x.getMonth() + 1)}/${x.getFullYear()} ${p(x.getHours())}:${p(x.getMinutes())}`;
}
module.exports = { ngayGio };
