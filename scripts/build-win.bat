@echo off
rem Packages StudyWord for Windows (x64). Run it from a terminal in any folder:
rem   scripts\build-win.bat [-NoMirror] [-SkipInstall] [-DirOnly]
rem The real work is in build-win.ps1; this wrapper only lifts the PowerShell
rem execution policy for this one run, so the script can start on a default setup.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-win.ps1" %*
set "CODE=%ERRORLEVEL%"
rem On failure, wait for a key so the message stays readable when the file was double-clicked.
if not "%CODE%"=="0" pause
exit /b %CODE%
