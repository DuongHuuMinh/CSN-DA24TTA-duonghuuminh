@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Tao bo du lieu DEMO LON: 90 sinh vien gia lap, moi giang vien 6 lop, khoang 30 sinh vien moi lop.
echo Chay lai file nay se xoa bo DEMO LON cu va tao lai. Xoa han: npm run demo:lon:xoa
call npm run demo:lon
pause
