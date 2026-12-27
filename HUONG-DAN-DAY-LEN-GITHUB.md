# Đẩy thư mục này lên GitHub

1. Vào https://github.com/new, đặt tên repo `csn-da24tta-duonghuuminh-khaosat`, chọn Public, KHÔNG tick "Add a README", bấm Create repository.
2. Mở cmd trong thư mục `csn-da24tta-duonghuuminh-khaosat` (thư mục có file README.md này), gõ lần lượt
   (thay TEN-GITHUB bằng tên tài khoản GitHub của bạn):

```
git init
git add .
git commit -m "Nop do an co so nganh"
git branch -M main
git remote add origin https://github.com/TEN-GITHUB/csn-da24tta-duonghuuminh-khaosat.git
git push -u origin main
```

3. Mở trang repo kiểm tra: phải thấy README, thư mục baocao, manguon, tiendo, phanmem.
   KHÔNG được thấy file `.env` hay thư mục `node_modules` (đã chặn trong `.gitignore`).
4. Dán link repo vào form nộp của Khoa: https://forms.gle/9KYPLe8phyHrCyw57

Lưu ý: thư mục `tiendo/` có báo cáo tiến độ ghi số điện thoại và email cá nhân. Nếu không muốn công khai, xóa hai thông tin đó trong file trước khi đẩy, hoặc để repo ở chế độ Private và mời giảng viên vào xem.
