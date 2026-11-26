@echo off
setlocal
cd /d "%~dp0"
call build.bat
if errorlevel 1 exit /b 1
if not exist "backend\build-test" mkdir "backend\build-test"
javac --release 17 -encoding UTF-8 -cp "backend\build" -d "backend\build-test" backend\src\test\java\edu\os\scheduler\*.java
if errorlevel 1 (
  echo Test compilation failed.
  pause
  exit /b 1
)
java -cp "backend\build;backend\build-test" edu.os.scheduler.SchedulerTest
pause
endlocal
