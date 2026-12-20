@echo off
cd /d "%~dp0"
if not exist out mkdir out
if not exist data mkdir data
javac -encoding UTF-8 -d out src\main\java\id\cardarena\Main.java
if errorlevel 1 (
  echo Java compilation failed. Check that JDK 17 or newer is installed.
  pause
  exit /b 1
)
java -cp out id.cardarena.Main %*
pause
