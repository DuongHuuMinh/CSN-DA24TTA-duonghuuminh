@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Chay bo kiem thu tu dong (tao CSDL rieng khaosat_test, khong dung vao du lieu that)...
call npm test
pause
