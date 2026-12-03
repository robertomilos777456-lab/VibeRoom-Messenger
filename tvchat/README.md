# TVChat — чат с телевизора

Мини-мессенджер «телевизор ↔ телефон»: APK для Google TV/Android TV и
веб-страница для друга. Сообщения, реакции-эмодзи, быстрые фразы для пульта,
история.

```
телевизор (Kotlin/Compose for TV)  ─┐
                                    ├─► Cloudflare Worker + Durable Object (WebSocket)
телефон друга (браузер, без установки) ─┘
```

> **Брату:** тебе сюда 👉 [БРАТУ.md](БРАТУ.md) — там пошагово с самого нуля:
> что установить, в каком порядке запускать, что уже проверено, а что нет.

## Состояние проекта (честно)

| Часть | Код | Проверено локально |
|---|---|---|
| Сервер (`server/`) | готов | ✅ 16 тестов, JS-синтаксис всех файлов, e2e WebSocket |
| Веб-клиент (`server/public/`) | готов | ✅ логика, экранирование XSS |
| Android TV (`android/`) | готов | ❌ **ни разу не компилировался** — здесь не было JDK 17 / Android SDK |
| Сборка APK (`.github/workflows/`) | готов | ❌ первый прогон GitHub Actions покажет |

**Список файлов для заливки в репозиторий** (полный, 57 файлов):

```
tvchat/
├── README.md
├── БРАТУ.md            ← инструкция для владельца репозитория
├── УСТАНОВКА.md        ← пошаговая установка с нуля
├── .gitignore
├── .github/workflows/build-apk.yml   ← скрытая папка! проверь, что залилась
├── server/
│   ├── package.json
│   ├── wrangler.jsonc
│   ├── dev-server.mjs
│   ├── src/  shared.mjs · room.mjs · index.mjs
│   ├── public/  index.html · app.js · style.css · manifest.webmanifest · icon.svg
│   └── test/  shared.test.mjs · room.test.mjs · fakes.mjs ·
│              cloudflare-workers.mjs · loader-hooks.mjs · loader-register.mjs
├── android/
│   ├── settings.gradle.kts · build.gradle.kts · gradle.properties
│   ├── gradlew · gradlew.bat
│   ├── gradle/wrapper/gradle-wrapper.properties
│   ├── gradle/bootstrap-wrapper.ps1 · bootstrap-wrapper.sh
│   └── app/
│       ├── build.gradle.kts · proguard-rules.pro
│       └── src/
│           ├── main/AndroidManifest.xml
│           ├── main/java/com/example/tvchat/
│           │   ├── MainActivity.kt · ChatViewModel.kt
│           │   ├── net/  ChatConnection.kt · ChatSettings.kt · ServerUrl.kt
│           │   ├── protocol/  Protocol.kt
│           │   └── ui/  ChatScreen.kt · JoinScreen.kt · TvChatTheme.kt · widgets.kt
│           ├── main/res/  drawable/ic_launcher_foreground.xml · drawable/tv_banner.xml ·
│           │              mipmap-anydpi/ic_launcher.xml · values/colors.xml ·
│           │              values/strings.xml · values/themes.xml ·
│           │              xml/network_security_config.xml
│           └── test/java/com/example/tvchat/  ProtocolTest.kt · MessageTest.kt ·
│                                              net/ServerUrlTest.kt
└── scripts/
    ├── mock-server.mjs · check-ws.mjs
    └── deploy-server.ps1 · deploy-server.sh
```

**Не добавлять в репозиторий** (уже в `.gitignore`): `.gradle/`, `build/`,
`node_modules/`, `.wrangler/`, `*.apk`, `*.keystore`, `*.jks`, `local.properties`,
`.dev.vars`.

## Что внутри

| Папка | Что это |
|---|---|
| `server/` | Сервер на Cloudflare Workers: комнаты (Durable Objects), история в SQLite, реакции, статика веб-клиента |
| `server/public/` | Веб-клиент для телефона: один HTML-файл + JS/CSS, без сборки |
| `android/` | Android TV-приложение на Kotlin + Jetpack Compose for TV |
| `scripts/` | `mock-server.mjs` (локальный тест без Cloudflare), `check-ws.mjs` (e2e), скрипты деплоя |
| `.github/workflows/build-apk.yml` | Сборка APK в облаке без установки Android SDK |

Подробная пошаговая инструкция по установке — в [УСТАНОВКА.md](УСТАНОВКА.md).

## Быстрый старт

### 1. Сервер

```bash
cd server
npm install
npx wrangler login
npx wrangler kv namespace create ROOM_CODES   # id вставить в wrangler.jsonc
npx wrangler deploy
```

Или одной командой: `pwsh -File scripts/deploy-server.ps1` (Windows) /
`bash scripts/deploy-server.sh` (macOS/Linux).

Локально без Cloudflare:

```bash
cd server
node dev-server.mjs          # http://localhost:8787
```

### 2. Телефон друга

Открой `https://<твой-воркер>.workers.dev/?room=КОД`. Всё.

### 3. Телевизор

Собрать APK (GitHub Actions → вкладка Actions → Build Android TV APK → Run workflow),
скачать артефакт и поставить на ТВ через ADB или флешку.
Сервер в приложении: `wss://<твой-воркер>.workers.dev/ws`.

## Протокол

Сервер и оба клиента говорят на одном JSON-протоколе.

**Клиент → сервер:** `hello`, `chat`, `react`, `typing`, `ping`

**Сервер → клиент:** `welcome` (история + список реакций + быстрые фразы),
`presence`, `message`, `reaction`, `typing`, `error`, `pong`

Единый источник правды для констант (эмодзи, заготовки, лимиты) —
[`server/src/shared.mjs`](server/src/shared.mjs); Kotlin-копия —
[`Protocol.kt`](android/app/src/main/java/com/example/tvchat/protocol/Protocol.kt).
Тесты на обоих концах проверяют, что они не разъехались.

Подключение: `ws(s)://<хост>/ws?code=КОД&name=ИМЯ&role=tv|phone&uid=...`

## Тесты

```bash
# сервер: валидация протокола + логика Durable Object
cd server
node --import ./test/loader-register.mjs test/shared.test.mjs
node --import ./test/loader-register.mjs test/room.test.mjs

# e2e (нужен запущенный scripts/mock-server.mjs)
node ../scripts/check-ws.mjs

# Android: unit-тесты протокола и построения URL
cd android && ./gradlew testDebugUnitTest
```

## Ограничения Free-плана Cloudflare

- 100k записей в БД в сутки — при «по приколу» переписке хватает с запасом.
- Durable Objects засыпают (Hibernation API), когда все молчат, — без
  блокировки соединений.
- История ограничена `MAX_HISTORY` (по умолчанию 200 сообщений) в
  `wrangler.jsonc`.

## Известное

- Release-APK подписывается только при наличии переменных окружения
  `TVC_RELEASE_*` (см. workflow). По умолчанию собирается debug-APK — он
  ставится на ТВ без возни с ключами.
- `android/gradle/wrapper/gradle-wrapper.jar` в репозитории нет (бинарники не
  храним). Запусти `android/gradle/bootstrap-wrapper.ps1` (или `.sh`), чтобы
  сгенерировать официальный wrapper.
- Пароли, ключи подписи и `.dev.vars` в репозиторий **не добавлять** — они в
  `.gitignore`.
