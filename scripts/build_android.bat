@echo off
chcp 65001 >nul
set "JAVA_HOME=C:\Users\EDY\jdk-21.0.2"
set "ANDROID_HOME=C:\Users\EDY\AppData\Local\Android\Sdk"
set "GRADLE_BIN=C:\Users\EDY\.gradle\wrapper\dists\gradle-8.10-bin\6kumu7oldsafui08lakapy4xt\gradle-8.10\bin\gradle.bat"
cd /d "%~dp0..\android-app"
call "%GRADLE_BIN%" --no-daemon --console=plain %* assembleDebug > "%~dp0gradle-build.log" 2>&1
set "RC=%ERRORLEVEL%"
echo GRADLE_EXIT=%RC% >> "%~dp0gradle-build.log"
if "%RC%"=="0" (
  if not exist "%~dp0..\dist" mkdir "%~dp0..\dist"
  copy /Y "app\build\outputs\apk\debug\app-debug.apk" "%~dp0..\dist\172Mix-CarPlayer-debug.apk" >nul
  echo APK_COPIED=%~dp0..\dist\172Mix-CarPlayer-debug.apk >> "%~dp0gradle-build.log"
)
exit /b %RC%
