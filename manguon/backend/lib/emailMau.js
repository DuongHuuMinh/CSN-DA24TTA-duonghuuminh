// Mẫu nội dung email. Mỗi hàm trả về { subject, text, html }.
// Thư có cả bản HTML và bản chữ thường (text) cho trình đọc thư không hiện HTML.
// Mọi dữ liệu đưa vào HTML đều qua esc() để chống chèn mã (tên người dùng có thể chứa < >).
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const XANH = '#0b4f9c';

function khung(tieuDe, noiDungHtml) {
  return `<!DOCTYPE html><html lang="vi"><body style="margin:0;background:#f4f6f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;border-top:4px solid #ffc72c">
<tr><td style="padding:24px 28px">
<p style="margin:0 0 4px;font-size:13px;color:#5b6b80">Hệ thống khảo sát ý kiến sinh viên</p>
<h1 style="margin:0 0 16px;font-size:20px;color:${XANH}">${esc(tieuDe)}</h1>
${noiDungHtml}
</td></tr></table>
<p style="font-size:12px;color:#5b6b80;margin:12px 0 0">Thư gửi tự động, vui lòng không trả lời thư này.</p>
</td></tr></table></body></html>`;
}

const nut = (link, chu) => `<p style="margin:20px 0"><a href="${esc(link)}" style="display:inline-block;background:${XANH};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${esc(chu)}</a></p>
<p style="font-size:12px;color:#5b6b80">Nếu nút không bấm được, chép đường dẫn này vào trình duyệt: ${esc(link)}</p>`;

const p = (s) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5">${s}</p>`;

// Mở đợt khảo sát (gửi sinh viên)
function moDot({ hoTen, tenDot, loiNhan, batDau, hanChot, link }) {
  const subject = `Đã mở ${tenDot}`;
  const text = `Chào ${hoTen},\n\n${tenDot} đã mở. Thời gian làm phiếu: ${batDau} đến ${hanChot}.\n`
    + (loiNhan ? `\nLời nhắn: ${loiNhan}\n` : '')
    + `Phiếu ẩn danh, mỗi môn mất khoảng 3-4 phút.\n\nVào làm phiếu: ${link}\n`;
  const html = khung(subject,
    p(`Chào <b>${esc(hoTen)}</b>,`)
    + p(`${esc(tenDot)} đã mở. Thời gian làm phiếu: <b>${esc(batDau)}</b> đến <b>${esc(hanChot)}</b>.`)
    + (loiNhan ? p(`<i>${esc(loiNhan).replace(/\n/g, '<br>')}</i>`) : '')
    + p('Phiếu ẩn danh: giảng viên chỉ xem kết quả tổng hợp của cả lớp sau khi đợt kết thúc.')
    + nut(link, 'Vào làm phiếu'));
  return { subject, text, html };
}

// Nhắc sinh viên còn môn chưa đánh giá
function nhac({ hoTen, tenDot, soMon, hanChot, conNgay, link }) {
  const khi = conNgay > 1 ? `còn ${conNgay} ngày` : (conNgay === 1 ? 'còn 1 ngày' : 'sắp hết hạn');
  const subject = `Nhắc: bạn còn ${soMon} môn chưa khảo sát (${khi})`;
  const text = `Chào ${hoTen},\n\nBạn còn ${soMon} môn chưa khảo sát trong ${tenDot}. Hạn chót: ${hanChot}.\n\nVào làm phiếu: ${link}\n`;
  const html = khung('Nhắc làm phiếu khảo sát',
    p(`Chào <b>${esc(hoTen)}</b>,`)
    + p(`Bạn còn <b>${esc(soMon)} môn</b> chưa khảo sát trong ${esc(tenDot)}. Hạn chót: <b>${esc(hanChot)}</b> (${esc(khi)}).`)
    + nut(link, 'Làm phiếu ngay'));
  return { subject, text, html };
}

// Đặt lại mật khẩu
function datLaiMatKhau({ hoTen, link, phut }) {
  const subject = 'Đặt lại mật khẩu';
  const text = `Chào ${hoTen},\n\nCó yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Mở đường dẫn sau trong ${phut} phút để đặt mật khẩu mới (chỉ dùng được 1 lần):\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua thư này. Mật khẩu hiện tại vẫn giữ nguyên.\n`;
  const html = khung(subject,
    p(`Chào <b>${esc(hoTen)}</b>,`)
    + p(`Có yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Đường dẫn dưới đây có hiệu lực trong <b>${esc(phut)} phút</b> và chỉ dùng được 1 lần.`)
    + nut(link, 'Đặt mật khẩu mới')
    + p('Nếu bạn không yêu cầu, hãy bỏ qua thư này. Mật khẩu hiện tại vẫn giữ nguyên.'));
  return { subject, text, html };
}

// Báo giảng viên: kết quả các lớp đã xem được. lops = [{ ten_mon, ma_lop_hp, so_phieu, link }]
function ketQua({ hoTen, tenDot, lops }) {
  const subject = `Đã có kết quả ${tenDot}`;
  const text = `Chào ${hoTen},\n\n${tenDot} đã kết thúc. Kết quả các lớp sau đã xem được:\n`
    + lops.map((l) => `- ${l.ten_mon} (${l.ma_lop_hp}), ${l.so_phieu} phiếu: ${l.link}`).join('\n') + '\n';
  const html = khung(subject,
    p(`Chào <b>${esc(hoTen)}</b>,`)
    + p(`${esc(tenDot)} đã kết thúc. Kết quả tổng hợp các lớp sau đã xem được:`)
    + `<ul style="padding-left:20px;margin:0 0 12px">${lops.map((l) => `<li style="margin:0 0 8px;font-size:15px"><a href="${esc(l.link)}" style="color:${XANH}">${esc(l.ten_mon)}</a> · ${esc(l.ma_lop_hp)} · ${esc(l.so_phieu)} phiếu</li>`).join('')}</ul>`
    + p('Kết quả chỉ gồm số liệu gộp của cả lớp, không có thông tin người trả lời.'));
  return { subject, text, html };
}

module.exports = { esc, moDot, nhac, datLaiMatKhau, ketQua };
