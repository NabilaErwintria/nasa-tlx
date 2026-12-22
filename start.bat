@echo off
title Kuesioner NASA-TLX (Mode Lokal / Preview Vercel)
cd /d "%~dp0"
echo Memulai server lokal...
echo   Form Responden  : http://localhost:3000/
echo   Dashboard Admin : http://localhost:3000/admin
node dev-server.js
pause
