#!/usr/bin/env bash
# Установка сервера TVChat на Cloudflare (Linux/macOS).
# Что делает: проверяет wrangler, логинит (если надо), создаёт KV, подставляет
# id в wrangler.jsonc, деплоит и печатает адреса.

set -euo pipefail
cd "$(dirname "$0")/server"

echo "== Проверяем wrangler =="
if ! command -v wrangler >/dev/null 2>&1 && ! command -v npx >/dev/null 2>&1; then
  echo "Нет ни wrangler, ни npm/npx. Установи Node.js 18+ и выполни: npm i -g wrangler" >&2
  exit 1
fi
WR="wrangler"
command -v wrangler >/dev/null 2>&1 || WR="npx wrangler"

$WR --version

echo "== Логинимся в Cloudflare (если ещё не залогинены) =="
if ! $WR whoami >/dev/null 2>&1; then
  $WR login
fi

echo "== KV-хранилище ROOM_CODES =="
if grep -q 'REPLACE_WITH_KV_NAMESPACE_ID' wrangler.jsonc; then
  OUT=$($WR kv namespace create ROOM_CODES 2>&1)
  echo "$OUT"
  KV_ID=$(printf '%s' "$OUT" | grep -oE '"?id"?[ =:]+"?[0-9a-f]{32}' | grep -oE '[0-9a-f]{32}' | head -1 || true)
  if [ -z "${KV_ID:-}" ]; then
    echo "Не удалось разобрать id. Вставь его в wrangler.jsonc руками и запусти скрипт снова." >&2
    exit 1
  fi
  sed -i.bak "s/REPLACE_WITH_KV_NAMESPACE_ID/$KV_ID/" wrangler.jsonc && rm -f wrangler.jsonc.bak
  echo "KV id: $KV_ID"
else
  echo "KV уже настроен, пропускаем."
fi

echo "== Деплой =="
$WR deploy

URL=$($WR whoami 2>/dev/null | true)
echo
echo "== Готово =="
echo "Открой в браузере адрес из вывода 'wrangler deploy' (https://tvchat.<аккаунт>.workers.dev)."
echo "Адрес для телевизора: wss://<тот же хост>/ws"
echo
echo "Создать комнату:  https://<тот же хост>/api/room"
echo "Ссылка другу:     https://<тот же хост>/?room=КОД"
