@echo off
rem Эмулятор бота: покупатель и владелец в браузере, без Telegram и токена
chcp 65001 >nul
cd /d "%~dp0"
node bot.mjs --emulator
pause
