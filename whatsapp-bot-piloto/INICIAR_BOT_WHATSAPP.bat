@echo off
title Piloto WhatsApp Medico - Grupo Minero Bacis
cd /d "%~dp0"
echo ============================================================
echo   PILOTO WHATSAPP MEDICO - GRUPO MINERO BACIS (PURO WI-FI)
echo   Panel QR y Permisos: http://localhost:3099
echo ============================================================
echo.
"..\node-v20.11.1-win-x64\node.exe" bot.mjs
pause
