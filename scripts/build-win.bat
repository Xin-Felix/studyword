@echo off
rem Packages StudyWord for Windows (x64). Run it from a terminal in any folder:
rem   scripts\build-win.bat [-NoMirror] [-SkipInstall] [-DirOnly]
rem The real work is in build-win.ps1; this wrapper only lifts the PowerShell
rem execution policy for this one run, so the script can start on a default setup.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-win.ps1" %*
exit /b %ERRORLEVEL%
