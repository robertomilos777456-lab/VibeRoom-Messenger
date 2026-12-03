@rem Тонкий лаунчер Gradle для Windows.
@rem Сам скачивает дистрибутив из gradle\wrapper\gradle-wrapper.properties
@rem и запускает его. Официальный wrapper: gradle\bootstrap-wrapper.ps1
@echo off
setlocal

set APP_HOME=%~dp0
set PROPS=%APP_HOME%gradle\wrapper\gradle-wrapper.properties

for /f "tokens=1,* delims==" %%A in ('findstr /b "distributionUrl=" "%PROPS%"') do set DIST_URL=%%B
set DIST_URL=%DIST_URL:\=%
for %%F in ("%DIST_URL%") do set DIST_NAME=%%~nxF

if "%GRADLE_USER_HOME%"=="" set GRADLE_USER_HOME=%USERPROFILE%\.gradle
set CACHE=%GRADLE_USER_HOME%\wrapper\dists\%DIST_NAME%
set ZIP=%CACHE%\%DIST_NAME%
set GRADLE_BIN=%CACHE%\gradle\bin\gradle.bat

if not exist "%GRADLE_BIN%" (
  if not exist "%CACHE%" mkdir "%CACHE%"
  if not exist "%ZIP%" (
    powershell -NoProfile -Command "Invoke-WebRequest -Uri '%DIST_URL%' -OutFile '%ZIP%' -UseBasicParsing"
  )
  powershell -NoProfile -Command "Expand-Archive -Path '%ZIP%' -DestinationPath '%CACHE%\tmp-extract' -Force; Move-Item '%CACHE%\tmp-extract\*' '%CACHE%\gradle'; Remove-Item -Recurse -Force '%CACHE%\tmp-extract'"
)

call "%GRADLE_BIN%" %*
endlocal
