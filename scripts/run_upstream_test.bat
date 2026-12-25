@echo off
chcp 65001 >nul
rem Desktop JVM test for the Android UpstreamClient.java (same class shipped inside the APK)
cd /d "%~dp0.."
set "JDK=C:\Users\EDY\jdk-21.0.2\bin"
if not exist "scripts\lib\json-20240303.jar" (
  if not exist "scripts\lib" mkdir "scripts\lib"
  powershell -NoProfile -Command "Invoke-WebRequest -Uri 'https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar' -OutFile 'scripts\lib\json-20240303.jar'"
)
if not exist "scripts\out" mkdir "scripts\out"
"%JDK%\javac.exe" -encoding UTF-8 -cp "scripts\lib\json-20240303.jar" -d "scripts\out" "android-app\app\src\main\java\com\mix172\carplayer\UpstreamClient.java" "scripts\UpstreamTest.java"
if errorlevel 1 exit /b 1
"%JDK%\java.exe" -Dfile.encoding=UTF-8 -cp "scripts\out;scripts\lib\json-20240303.jar" com.mix172.carplayer.UpstreamTest "scripts\upstream-test.out"
type "scripts\upstream-test.out"
findstr /C:"UPSTREAM_JVM_TEST=PASS" "scripts\upstream-test.out" >nul
exit /b %ERRORLEVEL%
