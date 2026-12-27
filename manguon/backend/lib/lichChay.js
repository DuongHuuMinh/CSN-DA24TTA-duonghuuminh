// Việc chạy định kỳ bằng node-cron (chỉ bật trong server.js, kiểm thử không bật).
//  - CRON_NHAC    (mặc định 8 giờ sáng mỗi ngày): nhắc sinh viên chưa làm phiếu
//  - CRON_KET_QUA (mặc định phút 15 mỗi giờ)     : báo giảng viên khi đợt kết thúc
// Đặt CRON_TAT=true trong .env để tắt cả hai.
const cron = require('node-cron');
const guiEmail = require('./guiEmail');

const TZ = 'Asia/Ho_Chi_Minh';

function batDau() {
  if (process.env.CRON_TAT === 'true') { console.log('Đã tắt việc chạy định kỳ (CRON_TAT=true).'); return []; }
  const viec = [
    ['nhac-sinh-vien', process.env.CRON_NHAC || '0 8 * * *', async () => {
      const kq = await guiEmail.nhacTuDong();
      kq.forEach((d) => console.log(`[cron] Nhắc đợt ${d.dotId}: ${d.ok} thư gửi được, ${d.loi} lỗi.`));
    }],
    ['bao-ket-qua', process.env.CRON_KET_QUA || '15 * * * *', async () => {
      const kq = await guiEmail.baoKetQuaTatCa();
      kq.filter((d) => d.ok || d.loi).forEach((d) => console.log(`[cron] Báo kết quả đợt ${d.dotId}: ${d.ok} thư, ${d.loi} lỗi.`));
    }],
  ];
  return viec.map(([name, bieuThuc, fn]) => {
    if (!cron.validate(bieuThuc)) throw new Error(`Biểu thức cron không hợp lệ cho ${name}: ${bieuThuc}`);
    const task = cron.schedule(bieuThuc, async () => {
      try { await fn(); } catch (err) { console.error(`[cron] ${name} lỗi:`, err.message); }
    }, { name, timezone: TZ, noOverlap: true });
    console.log(`Lịch ${name}: "${bieuThuc}", lần chạy tới ${task.getNextRun()?.toLocaleString('vi-VN', { timeZone: TZ })}`);
    return task;
  });
}

module.exports = { batDau };
