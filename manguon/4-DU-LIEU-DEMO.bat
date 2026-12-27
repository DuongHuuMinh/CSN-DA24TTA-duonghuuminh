@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Tao dot khao sat [DEMO] voi phieu gia lap de xem bieu do (chi dung khi chay thu).
echo Chay lai file nay se xoa dot DEMO cu va tao lai.
call npm run demo
pause
