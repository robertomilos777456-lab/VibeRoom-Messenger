# Bootstrap Gradle Wrapper (Windows).
#
# Зачем: бинарник gradle/wrapper/gradle-wrapper.jar не хранится в репозитории
# (бинарники в git — плохая практика и неудобно для не-разработчиков).
# Этот скрипт один раз скачивает официальный Gradle и генерирует wrapper.
#
# Запуск из папки android:
#   pwsh -File gradle/bootstrap-wrapper.ps1
#
# Нужен установленный JDK 17+.

$ErrorActionPreference = "Stop"
$GradleVersion = "8.14.3"
$ExpectedSha256 = "bd71102213493060956ec229d946beee57158dbd89d0e62b91bca0fa2c5f3531"

$root = Split-Path -Parent $PSScriptRoot   # папка android
$distUrl = "https://services.gradle.org/distributions/gradle-$GradleVersion-bin.zip"
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) "gradle-$GradleVersion-bin.zip"
$extract = Join-Path ([System.IO.Path]::GetTempPath()) "gradle-$GradleVersion"

if (-not (Test-Path $tmp)) {
    Write-Host "Скачиваю Gradle $GradleVersion..."
    Invoke-WebRequest -Uri $distUrl -OutFile $tmp -UseBasicParsing
}

$hash = (Get-FileHash $tmp -Algorithm SHA256).Hash.ToLower()
if ($hash -ne $ExpectedSha256) {
    throw "Контрольная сумма не совпадает: $hash (ожидалось $ExpectedSha256)"
}
Write-Host "Контрольная сумма OK."

if (Test-Path $extract) { Remove-Item -Recurse -Force $extract }
Expand-Archive -Path $tmp -DestinationPath $extract -Force

$gradleBat = Join-Path $extract "gradle-$GradleVersion\bin\gradle.bat"
Write-Host "Генерирую wrapper..."
Push-Location $root
try {
    & $gradleBat wrapper --gradle-version $GradleVersion --distribution-type bin
} finally {
    Pop-Location
}

$props = Join-Path $root "gradle\wrapper\gradle-wrapper.properties"
if (Test-Path $props) {
    $text = Get-Content $props -Raw
    if ($text -notmatch "distributionSha256Sum") {
        $text = $text -replace "(?m)^distributionUrl=.*$", "`$0`ndistributionSha256Sum=$ExpectedSha256"
        Set-Content -Path $props -Value $text -NoNewline
    }
}

Write-Host ""
Write-Host "Готово. Теперь:" -ForegroundColor Green
Write-Host "  cd android"
Write-Host "  .\gradlew.bat assembleRelease -PtvchatServer=wss://ВАШ-ВОРКЕР.workers.dev/ws"
