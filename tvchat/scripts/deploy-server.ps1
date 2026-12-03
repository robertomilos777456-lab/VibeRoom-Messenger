# Установка сервера TVChat на Cloudflare (Windows).
# Проверяет wrangler, логинит, создаёт KV, подставляет id в wrangler.jsonc, деплоит.

$ErrorActionPreference = "Stop"
$serverDir = Join-Path (Split-Path -Parent $PSScriptRoot) "server"
Set-Location $serverDir

Write-Host "== Проверяем wrangler ==" -ForegroundColor Cyan
$wranglerCmd = Get-Command wrangler -ErrorAction SilentlyContinue
if ($wranglerCmd) { $WR = "wrangler" } else { $WR = "npx"; $WRArgs = @("wrangler") }
if (-not $wranglerCmd) {
    try { npx --yes wrangler --version | Out-Null } catch {
        Write-Host "wrangler не найден. Установи Node.js 18+ и выполни: npm i -g wrangler" -ForegroundColor Red
        exit 1
    }
}
function Wr { if ($wranglerCmd) { & wrangler @args } else { & npx --yes wrangler @args } }

Wr --version

Write-Host "== Проверяем вход в Cloudflare ==" -ForegroundColor Cyan
try { Wr whoami | Out-Null; Write-Host "Уже залогинены." } catch {
    Write-Host "Нужен вход: откроется браузер, нажми Allow." -ForegroundColor Yellow
    Wr login
}

Write-Host "== KV-хранилище ROOM_CODES ==" -ForegroundColor Cyan
$config = Get-Content "wrangler.jsonc" -Raw
if ($config -match "REPLACE_WITH_KV_NAMESPACE_ID") {
    $out = Wr kv namespace create ROOM_CODES 2>&1 | Out-String
    Write-Host $out
    $m = [regex]::Match($out, '(\"?id\"?\s*[:=]\s*\"?)([0-9a-f]{32})')
    if (-not $m.Success) {
        Write-Host "Не удалось разобрать id из вывода. Вставь его в wrangler.jsonc вручную." -ForegroundColor Red
        exit 1
    }
    $kvId = $m.Groups[2].Value
    $config = $config -replace "REPLACE_WITH_KV_NAMESPACE_ID", $kvId
    Set-Content "wrangler.jsonc" -Value $config -NoNewline
    Write-Host "KV id: $kvId" -ForegroundColor Green
} else {
    Write-Host "KV уже настроен, пропускаем." -ForegroundColor Green
}

Write-Host "== Деплой ==" -ForegroundColor Cyan
Wr deploy

Write-Host ""
Write-Host "== Готово ==" -ForegroundColor Green
Write-Host "Адрес из вывода выше (https://tvchat.<аккаунт>.workers.dev) — открывай в браузере."
Write-Host "Для телевизора адрес сервера: wss://<тот же хост>/ws"
Write-Host "Новая комната:  https://<хост>/api/room"
Write-Host "Ссылка другу:   https://<хост>/?room=КОД"
