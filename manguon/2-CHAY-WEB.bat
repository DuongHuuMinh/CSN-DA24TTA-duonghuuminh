@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Dang chay web tai http://localhost:3000  (dong cua so nay de tat web)
start "" /min cmd /c "timeout /t 4 >nul & start http://localhost:3000"
call npm run dev
pause
