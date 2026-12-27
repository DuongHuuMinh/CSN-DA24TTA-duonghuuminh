@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo [1/2] Cai thu vien Node.js...
call npm install || goto loi
if not exist .env (copy .env.example .env >nul & echo [2/2] Da tao file .env tu .env.example) else (echo [2/2] File .env da co, giu nguyen)
echo.
echo Xong. Nho nap db\schema.sql va db\seed.sql bang phpMyAdmin neu chua lam.
pause
exit /b 0
:loi
echo Loi khi cai dat. Kiem tra da cai Node.js chua (go: node -v).
pause
