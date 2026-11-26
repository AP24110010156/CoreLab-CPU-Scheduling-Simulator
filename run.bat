@echo off
setlocal
cd /d "%~dp0"
where java >nul 2>nul
if errorlevel 1 (
  echo Java 17 or newer is required. Install Java, then run this file again.
  pause
  exit /b 1
)
if not exist "backend\build\edu\os\scheduler\Main.class" (
  call build.bat
  if errorlevel 1 exit /b 1
)
echo Starting CoreLab Scheduling Studio...
echo Open http://127.0.0.1:8765 if the browser does not open automatically.
java -cp "backend\build" edu.os.scheduler.Main
echo.
echo The simulator has stopped.
pause
endlocal
