// =====================================================================
// TẠO BỘ DỮ LIỆU DEMO LỚN ĐỂ TRÌNH BÀY (chỉ dùng khi chạy thử trên máy)
//   npm run demo:lon        tạo (hoặc tạo lại) bộ dữ liệu
//   npm run demo:lon:xoa    xóa toàn bộ bộ dữ liệu này
//
// ĐÂY LÀ DỮ LIỆU GIẢ LẬP, không phải ý kiến của sinh viên thật.
//  - 90 sinh viên giả lập (MSSV 110124201 … 110124290, mật khẩu 123456, email @example.com),
//    chia 3 nhóm, mỗi nhóm 30 người học chung 6 lớp mỗi học kỳ. Không đụng tới sinh viên mẫu của seed.sql.
//  - Mỗi sinh viên học 12 môn: 6 môn HK1 2026–2027 (đã kết thúc) và 6 môn HK2 2026–2027 (đang khảo sát).
//    Mỗi giảng viên mẫu (gv001 … gv006) dạy 6 lớp: 3 lớp mỗi học kỳ.
//    Mỗi lớp 30 sinh viên. Mã nhóm có chữ D sau dấu gạch (2627-D01 … HK1, 2627-E01 … HK2).
//  - Đợt "[DEMO-LỚN] Khảo sát HK1 2026–2027": đã kết thúc (01/12 – 20/12/2026), khoảng 85% sinh viên đã nộp
//    → giảng viên xem được biểu đồ, ý kiến và xuất PDF.
//  - Đợt "[DEMO-LỚN] Khảo sát HK2 2026–2027": đang mở (hạn chót sau 20 ngày), khoảng 55% đã nộp
//    → sinh viên có môn đã làm và môn chưa làm. Sinh viên 110124201 đã làm 3/6 môn.
//  - Phiếu lưu đúng như khi nộp thật: luot_khao_sat (ai đã nộp, chỉ ngày) và
//    phieu_tra_loi (mã UUID, không có mã sinh viên) tách rời, không nối được với nhau.
//  - Không chạy được khi NODE_ENV=production. Không đụng tới các đợt, lớp, tài khoản khác.
// =====================================================================
require('dotenv').config();
const crypto = require('crypto');
const pool = require('../../backend/db');
const { hash } = require('../../backend/lib/password');

const DOT_CU = '[DEMO-LỚN] Khảo sát HK1 2026–2027 – dữ liệu giả lập';
const DOT_MOI = '[DEMO-LỚN] Khảo sát HK2 2026–2027 – dữ liệu giả lập';
const MSSV_DAU = 110124201; const SO_SV = 90;
const MON_MOI = [ // môn thêm cho bộ demo (mã bắt đầu bằng DM)
  ['DMCTDL', 'Cấu trúc dữ liệu và giải thuật', 4, 'Cơ sở ngành'], ['DMCSDL', 'Cơ sở dữ liệu', 3, 'Cơ sở ngành'],
  ['DMMMT', 'Mạng máy tính', 3, 'Cơ sở ngành'], ['DMWEB', 'Thiết kế web', 3, 'Chuyên ngành'],
  ['DMOOP', 'Lập trình hướng đối tượng', 3, 'Cơ sở ngành'], ['DMATTT', 'An toàn thông tin', 3, 'Chuyên ngành'],
  ['DMAVCN', 'Anh văn chuyên ngành CNTT', 2, 'Đại cương'], ['DMXSTK', 'Xác suất thống kê', 3, 'Đại cương'],
  ['DMCNPM', 'Công nghệ phần mềm', 3, 'Chuyên ngành'], ['DMTTNT', 'Trí tuệ nhân tạo', 3, 'Chuyên ngành'],
];
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Huỳnh', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý', 'Thạch', 'Kim', 'Sơn'];
const DEM = ['Văn', 'Thị', 'Minh', 'Ngọc', 'Hoàng', 'Thanh', 'Gia', 'Quốc', 'Bảo', 'Khánh', 'Hữu', 'Thu'];
const TEN = ['An', 'Bình', 'Châu', 'Dũng', 'Duyên', 'Giang', 'Hà', 'Hải', 'Hân', 'Hiếu', 'Hùng', 'Huy', 'Khoa', 'Lan', 'Linh',
  'Long', 'Mai', 'Nam', 'Nhi', 'Phúc', 'Quân', 'Quỳnh', 'Sang', 'Tâm', 'Thảo', 'Thịnh', 'Trang', 'Trí', 'Tú', 'Vy'];
const Y_KIEN_TOT = [
  'Thầy cô giảng dễ hiểu, có nhiều ví dụ thực tế.', 'Bài tập trên lớp giúp em hiểu bài nhanh hơn.',
  'Giảng viên nhiệt tình, trả lời câu hỏi qua nhóm lớp rất nhanh.', 'Cách chấm điểm rõ ràng ngay từ buổi đầu.',
  'Thích phần thực hành trên máy, làm theo từng bước dễ theo kịp.', 'Thầy hay liên hệ bài học với công việc sau khi ra trường.',
  'Cô chuẩn bị slide kỹ, có tóm tắt cuối buổi.', 'Không khí lớp thoải mái, dám đặt câu hỏi.',
  'Bài tập nhóm giúp em học được cách làm việc với bạn bè.', 'Đề cương và lịch kiểm tra được đưa lên LMS đầy đủ.',
];
const Y_KIEN_GOP_Y = [
  'Mong có thêm tài liệu tiếng Việt và bài giải mẫu.', 'Nên đưa slide lên LMS trước buổi học.',
  'Thời gian thực hành hơi ít so với lượng bài tập.', 'Đề nghị có thêm buổi ôn tập trước khi thi.',
  'Âm thanh phòng học chưa tốt, khó nghe ở cuối lớp.', 'Tốc độ giảng hơi nhanh ở các buổi đầu.',
  'Mong thầy cô trả bài kiểm tra sớm hơn để biết mình sai ở đâu.', 'Phòng máy có vài máy hỏng, nên kiểm tra trước buổi học.',
  'Nên có thêm ví dụ trên dữ liệu thật.', 'Bài tập về nhà nhiều vào tuần thi giữa kỳ.',
];
const LECH_CAU = { '1.6': -0.4, '2.1': -0.5, '2.2': -0.2, '1.9': 0.2, '1.13': 0.2 };

function taoRandom(seed) { // mulberry32: chạy lại ra cùng dữ liệu
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = taoRandom(20261227);
const chon = (arr) => arr[Math.floor(rnd() * arr.length)];
function mucQuanh(tb, doLech = 0.85) {
  const w = [1, 2, 3, 4, 5].map((k) => Math.exp(-((k - tb) ** 2) / (2 * doLech * doLech)));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let k = 0; k < 5; k++) { r -= w[k]; if (r <= 0) return k + 1; }
  return 5;
}

async function xoa(conn) {
  const [dots] = await conn.query('SELECT id FROM dot_khao_sat WHERE ten LIKE ?', ['[DEMO-LỚN]%']);
  for (const { id } of dots) {
    await conn.query('DELETE FROM nhat_ky_email WHERE dot_khao_sat_id = ?', [id]);
    await conn.query('DELETE FROM luot_khao_sat WHERE dot_khao_sat_id = ?', [id]);
    await conn.query('DELETE FROM phieu_tra_loi WHERE dot_khao_sat_id = ?', [id]);
    await conn.query('DELETE FROM dot_khao_sat WHERE id = ?', [id]);
  }
  const [lops] = await conn.query("SELECT id FROM lop_hoc_phan WHERE ma_lop_hp LIKE '2627-D%' OR ma_lop_hp LIKE '2627-E%' OR ma_lop_hp LIKE '2526-D%'");
  if (lops.length) {
    const ids = lops.map((l) => l.id);
    // lớp demo có thể đã được Admin thêm vào đợt khác khi thử: chỉ xóa khi không còn phiếu ở đợt khác
    await conn.query('DELETE FROM dot_lop WHERE lop_hoc_phan_id IN (?) AND lop_hoc_phan_id NOT IN (SELECT lop_hoc_phan_id FROM luot_khao_sat)', [ids]);
    await conn.query('DELETE FROM dang_ky_hoc_phan WHERE lop_hoc_phan_id IN (?)', [ids]);
    await conn.query('DELETE FROM lop_hoc_phan WHERE id IN (?)', [ids]);
  }
  const [svs] = await conn.query('SELECT id, tai_khoan_id FROM sinh_vien WHERE mssv BETWEEN ? AND ?', [String(MSSV_DAU), String(MSSV_DAU + SO_SV - 1)]);
  if (svs.length) {
    await conn.query('DELETE FROM sinh_vien WHERE id IN (?)', [svs.map((s) => s.id)]);
    const tk = svs.map((s) => s.tai_khoan_id);
    for (const t of ['nhat_ky_email', 'lien_he', 'dat_lai_mat_khau']) {
      await conn.query(`DELETE FROM ${t} WHERE tai_khoan_id IN (?)`, [tk]).catch(() => {});
    }
    await conn.query('DELETE FROM tai_khoan WHERE id IN (?)', [tk]); // thong_bao xóa theo (CASCADE)
  }
  await conn.query("DELETE FROM mon_hoc WHERE ma_mon LIKE 'DM%' AND id NOT IN (SELECT mon_hoc_id FROM lop_hoc_phan)");
  // HK2 2026–2027 do bộ demo thêm: xóa nếu không còn lớp hay đợt nào dùng
  await conn.query(`DELETE FROM hoc_ky WHERE ky = 2 AND nam_bat_dau = 2026
    AND id NOT IN (SELECT hoc_ky_id FROM lop_hoc_phan) AND id NOT IN (SELECT hoc_ky_id FROM dot_khao_sat)`);
  return dots.length + lops.length + svs.length;
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Không tạo dữ liệu demo trên máy chủ thật (NODE_ENV=production).');
    process.exit(1);
  }
  const chiXoa = process.argv.includes('--xoa');
  const matKhau = chiXoa ? null : await hash('123456');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const daXoa = await xoa(conn);
    if (chiXoa) { await conn.commit(); console.log(daXoa ? 'Đã xóa bộ dữ liệu demo lớn.' : 'Không có dữ liệu demo lớn để xóa.'); return; }

    const [[hkCu]] = await conn.query('SELECT id FROM hoc_ky WHERE ky = 1 AND nam_bat_dau = 2026');
    await conn.query('INSERT IGNORE INTO hoc_ky (ky, nam_bat_dau) VALUES (2, 2026)'); // HK2 2026–2027 (seed chưa có)
    const [[hkMoi]] = await conn.query('SELECT id FROM hoc_ky WHERE ky = 2 AND nam_bat_dau = 2026');
    const [gvs] = await conn.query("SELECT gv.id FROM giang_vien gv JOIN tai_khoan tk ON tk.id = gv.tai_khoan_id WHERE gv.ma_gv IN ('GV001','GV002','GV003','GV004','GV005','GV006') ORDER BY gv.ma_gv");
    if (!hkCu || !hkMoi || gvs.length < 6) throw new Error('Thiếu học kỳ hoặc giảng viên mẫu. Hãy nạp db/seed.sql trước.');
    const [[admin]] = await conn.query("SELECT id FROM tai_khoan WHERE vai_tro = 'admin' ORDER BY id LIMIT 1");

    // Môn học: 8 môn có sẵn + 10 môn demo
    for (const [ma, ten, tc, loai] of MON_MOI) {
      await conn.query('INSERT IGNORE INTO mon_hoc (ma_mon, ten_mon, so_tin_chi, loai_mon) VALUES (?, ?, ?, ?)', [ma, ten, tc, loai]);
    }
    const [mons] = await conn.query('SELECT id FROM mon_hoc ORDER BY id');

    // 90 sinh viên giả lập
    const tenDaDung = new Set();
    for (let i = 0; i < SO_SV; i++) {
      let ten; do { ten = `${chon(HO)} ${chon(DEM)} ${chon(TEN)}`; } while (tenDaDung.has(ten)); tenDaDung.add(ten);
      const mssv = String(MSSV_DAU + i);
      const [r] = await conn.query(
        "INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, ho_ten, email, phai_doi_mat_khau) VALUES (?, ?, 'sinh_vien', ?, ?, 0)",
        [mssv, matKhau, ten, `sv${mssv}@example.com`]);
      await conn.query('INSERT INTO sinh_vien (mssv, lop_sinh_hoat, tai_khoan_id) VALUES (?, ?, ?)', [mssv, ['DA24TTA', 'DA24TTB', 'DA24TTC'][i % 3], r.insertId]);
    }
    const [svDemo] = await conn.query('SELECT id, mssv FROM sinh_vien WHERE mssv BETWEEN ? AND ? ORDER BY mssv', [String(MSSV_DAU), String(MSSV_DAU + SO_SV - 1)]);
    // 3 nhóm, mỗi nhóm 30 sinh viên giả lập (110124201 ở nhóm 0)
    const nhom = [[], [], []];
    svDemo.forEach((s, i) => nhom[Math.floor(i / 30)].push(s));

    // Lớp: mỗi học kỳ 18 lớp = 6 GV × 3 lớp; nhóm g học 6 lớp k = 6g … 6g+5 (mỗi GV dạy nhóm đó 1 lớp)
    const taoLop = async (hk, tienTo, monLech) => {
      const out = [];
      for (let k = 0; k < 18; k++) {
        const gv = gvs[k % 6].id; const mon = mons[(k + monLech) % mons.length].id;
        const ma = `${tienTo}${String(k + 1).padStart(2, '0')}`;
        const [r] = await conn.query('INSERT INTO lop_hoc_phan (ma_lop_hp, mon_hoc_id, giang_vien_id, hoc_ky_id) VALUES (?, ?, ?, ?)', [ma, mon, gv, hk]);
        const ds = nhom[Math.floor(k / 6)];
        await conn.query('INSERT INTO dang_ky_hoc_phan (sinh_vien_id, lop_hoc_phan_id) VALUES ?', [ds.map((s) => [s.id, r.insertId])]);
        out.push({ id: r.insertId, ds, diem: 3.2 + rnd() * 1.4, khoiLuong: (rnd() - 0.3) * 1.0 });
      }
      return out;
    };
    const lopCu = await taoLop(hkCu.id, '2627-D', 0);
    const lopMoi = await taoLop(hkMoi.id, '2627-E', 7);

    const [caus] = await conn.query(
      'SELECT c.id, c.ma_cau, c.bat_buoc, p.loai FROM cau_hoi c JOIN phan_cau_hoi p ON p.id = c.phan_id ORDER BY p.thu_tu, c.thu_tu');
    let tongPhieu = 0;
    // Nộp phiếu: luot_khao_sat (ai, ngày) và phieu_tra_loi (gì) ghi riêng; thứ tự phiếu bị xáo trộn
    const nop = async (dotId, lop, nguoiNop, ngayDau, soNgay) => {
      for (const sv of nguoiNop) {
        await conn.query('INSERT INTO luot_khao_sat (sinh_vien_id, dot_khao_sat_id, lop_hoc_phan_id, ngay_gui) VALUES (?, ?, ?, ? + INTERVAL ? DAY)',
          [sv.id, dotId, lop.id, ngayDau, Math.floor(rnd() * soNgay)]);
      }
      for (let i = 0; i < nguoiNop.length; i++) {
        const phieuId = crypto.randomUUID();
        await conn.query('INSERT INTO phieu_tra_loi (id, dot_khao_sat_id, lop_hoc_phan_id) VALUES (?, ?, ?)', [phieuId, dotId, lop.id]);
        const caNhan = (rnd() - 0.5) * 0.8; const rows = [];
        for (const c of caus) {
          if (c.loai === 'sao') rows.push([phieuId, c.id, mucQuanh(lop.diem + caNhan + (LECH_CAU[c.ma_cau] || 0)), null]);
          else if (c.loai === 'khoi_luong') {
            if (!c.bat_buoc && rnd() < 0.3) continue;
            rows.push([phieuId, c.id, mucQuanh(3 + lop.khoiLuong, 0.7), null]);
          } else if (rnd() < 0.5) rows.push([phieuId, c.id, null, c.ma_cau === '4.1' ? chon(Y_KIEN_TOT) : chon(Y_KIEN_GOP_Y)]);
        }
        await conn.query('INSERT INTO chi_tiet_tra_loi (phieu_id, cau_hoi_id, diem, noi_dung) VALUES ?', [rows]);
        tongPhieu++;
      }
    };
    const laMinh = (s) => s.mssv === String(MSSV_DAU); // tài khoản dùng để trình bày

    // Đợt HK1: đã kết thúc (01/12 – 20/12/2026), ~85% nộp, 110124201 nộp đủ
    const [r1] = await conn.query("INSERT INTO dot_khao_sat (ten, loi_nhan, hoc_ky_id, ngay_bat_dau, han_chot, trang_thai, nguoi_tao_id) VALUES (?, ?, ?, '2026-12-01 00:00:00', '2026-12-20 23:59:59', 'da_dong', ?)",
      [DOT_CU, 'Dữ liệu giả lập để trình bày hệ thống.', hkCu.id, admin.id]);
    await conn.query('INSERT INTO dot_lop (dot_khao_sat_id, lop_hoc_phan_id) VALUES ?', [lopCu.map((l) => [r1.insertId, l.id])]);
    for (const lop of lopCu) await nop(r1.insertId, lop, lop.ds.filter((s) => laMinh(s) || rnd() < 0.85), '2026-12-01', 20);
    // Đánh dấu đã báo kết quả cho giảng viên để lịch chạy không gửi thư cho đợt giả lập này
    await conn.query("INSERT INTO nhat_ky_email (tai_khoan_id, loai, dot_khao_sat_id, trang_thai, created_at) SELECT DISTINCT gv.tai_khoan_id, 'ket_qua', ?, 'da_gui', '2026-12-21 08:15:00' FROM giang_vien gv WHERE gv.id IN (?)",
      [r1.insertId, gvs.map((g) => g.id)]);

    // Đợt HK2: đang mở (bắt đầu 5 ngày trước, hạn chót sau 20 ngày), ~55% nộp, 110124201 làm 3/6 môn
    const [r2] = await conn.query(
      `INSERT INTO dot_khao_sat (ten, loi_nhan, hoc_ky_id, ngay_bat_dau, han_chot, trang_thai, nguoi_tao_id)
       VALUES (?, ?, ?, CURDATE() - INTERVAL 5 DAY, TIMESTAMP(CURDATE() + INTERVAL 20 DAY, '23:59:59'), 'dang_mo', ?)`,
      [DOT_MOI, 'Dữ liệu giả lập để trình bày hệ thống. Mỗi môn mất khoảng 3–4 phút.', hkMoi.id, admin.id]);
    await conn.query('INSERT INTO dot_lop (dot_khao_sat_id, lop_hoc_phan_id) VALUES ?', [lopMoi.map((l) => [r2.insertId, l.id])]);
    const [[ngayMo]] = await conn.query('SELECT DATE(ngay_bat_dau) d FROM dot_khao_sat WHERE id = ?', [r2.insertId]);
    let minhDaLam = 0;
    for (const lop of lopMoi) {
      const ds = lop.ds.filter((s) => (laMinh(s) ? (minhDaLam++ < 3) : rnd() < 0.55));
      await nop(r2.insertId, lop, ds, ngayMo.d, 5);
    }

    await conn.commit();
    console.log(`Đã tạo bộ demo lớn: ${SO_SV} sinh viên giả lập, ${lopCu.length + lopMoi.length} lớp (mỗi GV 6 lớp), ${tongPhieu} phiếu.`);
    console.log(`Đợt đã kết thúc #${r1.insertId} (giảng viên xem kết quả), đợt đang mở #${r2.insertId}.`);
    console.log('Đăng nhập thử: gv001 / 123456 (giảng viên), 110124201 / 123456 (sinh viên), admin / 123456.');
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch((err) => { console.error('Lỗi:', err.message); process.exit(1); });
