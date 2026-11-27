' Запуск бота-каталога без окна. Остановить — кнопкой на странице http://localhost:8805
' Если бот упал (код выхода не 0) — перезапуск через 5 секунд; «Остановить бота» и повторный запуск выходят с кодом 0.
Set fileSystem = CreateObject("Scripting.FileSystemObject")
projectDir = fileSystem.GetParentFolderName(WScript.ScriptFullName)
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = projectDir
Do
  exitCode = shell.Run("node """ & projectDir & "\bot.mjs"" --no-browser", 0, True)
  If exitCode = 0 Then Exit Do
  WScript.Sleep 5000
Loop
