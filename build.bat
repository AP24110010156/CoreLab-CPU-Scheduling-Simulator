@echo off
setlocal
cd /d "%~dp0"
where javac >nul 2>nul
if errorlevel 1 (
  echo JDK 17 or newer is needed to rebuild. The included compiled classes can run using Java 17+.
  pause
  exit /b 1
)
if not exist "backend\build" mkdir "backend\build"
javac --release 17 -encoding UTF-8 -d "backend\build" backend\src\main\java\edu\os\scheduler\*.java
if errorlevel 1 (
  echo Build failed.
  pause
  exit /b 1
)
echo Build completed successfully.
endlocal
