@echo off
rem Запуск бота-каталога в окне консоли (видно журнал). Без окна — start-bot-hidden.vbs
rem Если бот упал (код выхода не 0) — перезапуск через 5 секунд. Кнопка «Остановить бота» завершает без перезапуска.
chcp 65001 >nul
cd /d "%~dp0"
:start
node bot.mjs
if errorlevel 1 (
  echo Бот остановился с ошибкой — перезапуск через 5 секунд...
  timeout /t 5 /nobreak >nul
  goto start
)
pause
