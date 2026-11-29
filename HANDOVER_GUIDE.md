# Чит-шит переноса FoodBalance: смена владельца, домена и токенов (1–2 часа)

> Практическая инструкция по полному переносу и ротации ключей для `Next.js 16 + Prisma 7 + PostgreSQL 18 + Railway + Cloudflare + GitHub Actions`.  
> Все значения ниже даны без реальных секретов, телефонов, реквизитов и ID.

---

## Выбор сценария перед стартом

- **Сценарий А — Передача проекта как есть (~30–60 мин):**  
  Домен, бренд и Telegram-бот сохраняются (бот передаётся новому владельцу через `@BotFather -> Transfer Ownership`). Меняются: приём оплат (**Monobank + IBAN**), админские `chatId`, Google-аккаунт (почта/Drive/Sheets), R2/бэкап-ключи, `AUTH_SECRET`.
- **Сценарий Б — Полный переезд на новые аккаунты / домен / клон (~1.5–2 часа):**  
  Новый GitHub-репозиторий, новый проект Railway + PostgreSQL, новый Cloudflare (домен + R2), новый Google Cloud проект, новый Telegram-бот и новый мерчант Monobank.

---

## Этап 1. Подготовка новых ключей и доступов (~35–45 мин)

### 1. Telegram (`@BotFather`)

1. **Бот (выбрать один вариант):**
   - **Передать существующего бота (рекомендуется для сохранения клиентской базы):** в `@BotFather` -> `/mybots` -> выбрать бота -> **Transfer Ownership** (у обеих сторон должна быть включена 2FA минимум 7 дней). Сразу после передачи нажать **API Token -> Revoke current token** и сохранить новый `TELEGRAM_BOT_TOKEN`.
   - **Создать нового бота:** `@BotFather` -> `/newbot`, сохранить `TELEGRAM_BOT_TOKEN` и `username` (без символа `@`).
2. **Настроить домен бота и Mini App:** в `@BotFather -> Bot Settings` обновить домен для Login / Menu Button Web App URL (`https://<YOUR_DOMAIN>`).
3. **Узнать Telegram ID новых админов:** каждый администратор может получить свой числовой ID через `@userinfobot` (вписываются через запятую в `TELEGRAM_ADMIN_CHAT_ID`).
4. **Сгенерировать секрет вебхука:** случайная строка `32+` символов для `TELEGRAM_WEBHOOK_SECRET` (в Railway). Без неё `/api/telegram-webhook` отвечает `503`.

---

### 2. Cloudflare (DNS, SSL и 2 бакета R2)

1. **DNS и SSL/TLS:**
   - В **DNS** направить корневой домен (`@`, `www`) CNAME/ALIAS-записью на публичный домен сервиса в Railway.
   - В **SSL/TLS -> Overview** поставить строго **`Full (Strict)`** (режим `Flexible` вызывает `ERR_TOO_MANY_REDIRECTS`).
2. **Публичный бакет R2 для медиа (`S3_BUCKET`, например `foodbalance-media`):**
   - Подключить публичный домен/поддомен (например `https://media.<YOUR_DOMAIN>`) -> пойдёт в `S3_PUBLIC_BASE_URL`.
   - В **R2 -> Manage R2 API Tokens** создать токен с правами **Object Read & Write** для этого бакета -> сохранить `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT` (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`).
   - При переезде между разными аккаунтами Cloudflare скопировать файлы из старого бакета в новый (`rclone` или `aws s3 sync`). Если меняется `S3_PUBLIC_BASE_URL`, обновить URL сохранённых картинок/чеков в БД (`Menu.photoUrl`, `Tariff`, `Review`, `Order`, `SubscriptionPurchase`, `SystemSetting`).
3. **Приватный бакет R2 для бэкапов (`BACKUP_S3_BUCKET`, например `foodbalance-backups`):**
   - **Public Access — ВЫКЛЮЧЕН.**
   - Выпустить отдельный R2 API Token (Read & Write только на бакет бэкапов) -> уйдёт в GitHub Secrets (`BACKUP_S3_*`).

---

### 3. Google Cloud Console — 4 отдельных контура

> [!IMPORTANT]
> В приложении используются **4 разных контура учётных данных Google**. Не объединяйте клиентский OAuth-логин и админский Google Drive OAuth в один Client ID (`lib/google-drive.ts`).

В новом проекте Google Cloud Console:
1. Включить API: **Google Sheets API**, **Google Drive API**, **Gmail API**.
2. В разделе **OAuth consent screen** обязательно нажать **Publish App** (статус **In production**).  
   *(Если оставить статус `Testing`, refresh-токен почты протухнет через 7 дней, а сторонние клиенты не смогут входить через Google.)*

Дальше настроить все 4 контура:

1. **Контур A — Вход клиентов на сайт (`OAuth 2.0 Web Client #1`):**
   - Создать OAuth Client ID -> `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
   - В **Authorized redirect URIs** добавить **оба** адреса:
     - `https://<YOUR_DOMAIN>/api/auth/google/callback`
     - `https://developers.google.com/oauthplayground` *(нужен для Контура B)*
2. **Контур B — Отправка email-квитанций через Gmail API (`lib/email.ts`):**
   > [!NOTE]
   > Отправка почты работает через **Gmail API OAuth2**, а не по SMTP-паролю (`SMTP_PASSWORD` кодом не используется).
   - Указать Gmail отправителя в `SMTP_EMAIL`.
   - Открыть `https://developers.google.com/oauthplayground`:
     1. В настройках (шестерёнка) включить **Use your own OAuth credentials** и вставить `GOOGLE_CLIENT_ID` и `GOOGLE_CLIENT_SECRET` из Контура A.
     2. Авторизовать scope `https://www.googleapis.com/auth/gmail.send` под почтой `SMTP_EMAIL`.
     3. На шаге обмена кода на токены скопировать **`Refresh token`** -> записать в `GOOGLE_OAUTH_REFRESH_TOKEN`.
3. **Контур C — Запись заказов в Google Sheets и импорт CRM (`Service Account`):**
   - **IAM & Admin -> Service Accounts -> Create** -> создать JSON-ключ.
   - `client_email` -> `GOOGLE_CLIENT_EMAIL`
   - `private_key` -> `GOOGLE_PRIVATE_KEY` (одной строкой с `\n`).
   - Выдать `GOOGLE_CLIENT_EMAIL` права **Редактор** на CRM-таблицу (`GOOGLE_SHEET_ID`) и при необходимости на `EXTERNAL_SHEET_ID`.
4. **Контур D — Ежемесячное автосоздание таблиц на 20-е число (`OAuth 2.0 Web Client #2`):**
   - Создать **отдельный** OAuth Client ID -> `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`.
   - В **Authorized redirect URIs** указать: `https://<YOUR_DOMAIN>/api/admin/google-drive/callback`.
   - Сгенерировать 32-байтный AES-ключ шифрования `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY`:
     - Linux / macOS / Git Bash: `openssl rand -base64 32`
     - PowerShell: `[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))`

---

### 4. Оплата — Monobank Acquiring (`Plata by Mono`)

1. Из мерчант-кабинета нового юрлица/ФОП (`web.monobank.ua`) получить `X-Token` -> записать в `MONOBANK_API_TOKEN`.
2. `MONOBANK_TEST_MODE` выставить в `"false"` (или не задавать).
3. **`PLATA_FEE_PERCENT`:** в коде (`lib/monobank.ts`) ожидается **десятичная доля** `0.013` (1.3%), а **не** `"1.3"`. Если переменную не задавать, используется дефолт `0.013`.

---

### 5. Ключ шифрования бэкапов PostgreSQL (`age`)

Скрипт `scripts/backup-postgres.sh` шифрует ежедневные дампы под публичный SSH-ключ в [`.github/backup-recipient.pub`](.github/backup-recipient.pub).

- При передаче проекта старый владелец либо передаёт приватный `ed25519`-ключ от существующего `.pub`, либо новый владелец генерирует новую пару:
  ```bash
  ssh-keygen -t ed25519 -C "foodbalance-backup-encryption" -f ./fb_backup_key
  ```
- Публичный ключ (`fb_backup_key.pub`) коммитится в `.github/backup-recipient.pub`.
- Приватный ключ (`fb_backup_key`) сохраняется в безопасный менеджер паролей вне репозитория.

---

## Этап 2. Переменные окружения (Railway и GitHub Actions) (~15–20 мин)

### А. Railway (`Variables`)

> Переменные `NEXT_PUBLIC_*` вшиваются в клиентский бандл **во время сборки** — после их изменения нужен повторный деплой/билд.

| Переменная | Назначение |
|---|---|
| `DATABASE_URL` | Подключение к PostgreSQL (Railway internal/private URL) |
| `AUTH_SECRET` | Секрет подписи JWT-сессий (`openssl rand -hex 32`); смена разлогинит всех текущих пользователей |
| `APP_BASE_URL` | Публичный origin сайта без `/` в конце (`https://<YOUR_DOMAIN>`) |
| `NEXT_PUBLIC_APP_URL` | Публичный origin для SEO/метаданных/редиректов (`https://<YOUR_DOMAIN>`) |
| `CRON_SECRET` | Общий секрет для `/api/cron/*` (должен совпадать с GitHub Secrets) |
| `TELEGRAM_BOT_TOKEN` | Токен бота от `@BotFather` |
| `NEXT_PUBLIC_BOT_USERNAME` | Юзернейм бота **без `@`** (иначе используется fallback из `components/TelegramDeepLinkAuth.tsx`) |
| `TELEGRAM_WEBHOOK_SECRET` | Секретный токен заголовка вебхука Telegram |
| `TELEGRAM_ADMIN_CHAT_ID` | Числовые Telegram Chat ID админов через запятую |
| `MONOBANK_API_TOKEN` | Токен мерчанта Monobank Plata |
| `PLATA_FEE_PERCENT` | `0.013` (дефолт 1.3%) |
| `MONOBANK_TEST_MODE` | `"false"` для продакшена |
| `GOOGLE_CLIENT_ID` | Web OAuth Client #1 ID (вход + Gmail API) |
| `GOOGLE_CLIENT_SECRET` | Web OAuth Client #1 Secret |
| `GOOGLE_REDIRECT_URI` | Опционально: `${APP_BASE_URL}/api/auth/google/callback` |
| `SMTP_EMAIL` | Адрес Gmail-отправителя писем |
| `GOOGLE_OAUTH_REFRESH_TOKEN` | Refresh token из OAuth Playground для `SMTP_EMAIL` |
| `GOOGLE_CLIENT_EMAIL` | Email Service Account для Google Sheets |
| `GOOGLE_PRIVATE_KEY` | Приватный ключ Service Account с `\n` |
| `GOOGLE_SHEET_ID` | ID основной CRM-таблицы (вкладка `Info`) |
| `EXTERNAL_SHEET_ID` | Опционально: ID таблицы ручного экспорта для кухни |
| `GOOGLE_DRIVE_CLIENT_ID` | Отдельный Web OAuth Client #2 ID для Google Drive |
| `GOOGLE_DRIVE_CLIENT_SECRET` | Web OAuth Client #2 Secret |
| `GOOGLE_DRIVE_REDIRECT_URI` | Опционально: `${APP_BASE_URL}/api/admin/google-drive/callback` |
| `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY` | 32-байтный Base64-ключ AES-256-GCM |
| `S3_ENDPOINT` | Endpoint S3/R2 хранилища |
| `S3_BUCKET` | Имя публичного медиа-бакета |
| `S3_ACCESS_KEY_ID` | Ключ доступа к медиа-бакету |
| `S3_SECRET_ACCESS_KEY` | Секретный ключ медиа-бакета |
| `S3_PUBLIC_BASE_URL` | Публичный домен раздачи загруженных фото |
| `S3_REGION` | `auto` (для R2) |
| `S3_FORCE_PATH_STYLE` | `true` |
| `NEXT_PUBLIC_CONTACT_PHONE` | Дефолтный телефон до чтения из БД (`/admin/settings`) |
| `NEXT_PUBLIC_PAYMENT_IBAN_DETAILS` | Дефолтный текст IBAN до чтения из БД (`/admin/settings`) |
| `GAS_WEBAPP_URL` | Опционально: проксирование прочих апдейтов бота в Google Apps Script |
| `ENABLE_LOCAL_DEV_ADMIN` | В prod **никогда** не включать (`false` или не задавать) |

### Б. GitHub Actions (`Settings -> Secrets and variables -> Actions`)

| Секрет | Назначение |
|---|---|
| `APP_BASE_URL` | Публичный origin сайта без `/` в конце |
| `CRON_SECRET` | Идентичен `CRON_SECRET` в Railway |
| `DATABASE_PUBLIC_URL` | Публичный PostgreSQL URL (без пробелов/переносов строки) |
| `BACKUP_S3_ENDPOINT` | S3/R2 endpoint для бакета бэкапов |
| `BACKUP_S3_BUCKET` | Имя приватного бакета бэкапов |
| `BACKUP_S3_REGION` | `auto` (или регион S3) |
| `BACKUP_S3_ACCESS_KEY_ID` | Ключ доступа бэкап-бакета |
| `BACKUP_S3_SECRET_ACCESS_KEY` | Секрет бэкап-бакета |

---

## Этап 3. База данных, админка и кроны (~15 мин)

1. **При поднятии новой пустой БД:**
   ```bash
   npx prisma db push
   npx tsx prisma/seed.ts
   ```
   *(Либо перенести дамп через `pg_dump` / `pg_restore` и при необходимости накатить изменения схемы.)*  
   Сразу после `seed` обновить `ibanDetails` через `/admin/settings`, так как `seed.ts` создаёт стартовое шаблонное значение.
2. **Первичная активация Telegram Webhook (сразу после деплоя):**
   ```bash
   curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook?url=https://<YOUR_DOMAIN>/api/telegram-webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
   ```
3. **Вход нового владельца в админку:**
   - Войти на сайт через Telegram-бота (чтобы в таблице `User` создался пользователь с нужным `chatId`).
   - Убедиться, что этот `chatId` есть в `TELEGRAM_ADMIN_CHAT_ID` в Railway -> открыть `/admin/settings`.
4. **Настройки в `/admin/settings`:**
   - Нажать **«Оновити Webhook Telegram»** и убедиться в статусе `ok`.
   - Заполнить актуальные **IBAN-реквизиты**, **контактный телефон** и ссылки соцсетей (сохраняются в таблице `SystemSetting` поверх код-дефолтов).
   - При клонировании с тестовой базы при необходимости очистить тестовые заказы/клиентов через блок **Danger Zone** внизу страницы.
5. **Подключение Google Drive в `/admin/settings/sheets`:**
   - Нажать подключение Google Drive и авторизоваться под рабочим Google-аккаунтом нового владельца.
   - Система создаст/привяжет папку и шаблон, выдаст права на `GOOGLE_CLIENT_EMAIL` и сохранит зашифрованный токен в таблице `GoogleDriveConnection`.
   - При смене `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY` старая строка в `GoogleDriveConnection` расшифровываться не будет — повторное подключение через UI просто перезапишет её.
6. **Ручной тест кронов в GitHub -> Actions:**
   - Запустить **Encrypted PostgreSQL backup** (с опцией `verify_restore: true`).
   - Запустить **Scheduled cron jobs** (`process-outbox`, `archive-orders`).

---

## Этап 4. Где в коде искать дефолты (только при смене бренда / домена / соцсетей)

Если переносится существующий бренд с теми же контактами и доменом — править код не требуется (достаточно ENV + `/admin/settings`).  
Если же **меняются домен, название бренда или дефолтные соцсети/реквизиты**, проверьте следующие места в коде:

- `lib/site-config.ts` — дефолтный телефон, соцсети, `ibanDetails` и fallback production URL.
- `next.config.ts` — список `allowedOrigins` для Server Actions (`APP_BASE_URL` также добавляется автоматически).
- `app/layout.tsx`, `app/robots.ts`, `app/sitemap.ts` — канонический URL, OpenGraph, `FoodEstablishment` JSON-LD.
- `lib/email.ts` — `EMAIL_SENDER_NAME` в заголовке `From:`.
- `lib/email-templates.ts` — ссылки и телефон в футере HTML-писем.
- `components/Footer.tsx` — отображаемые подписи соцсетей в подвале сайта.
- `app/admin/broadcast/BroadcastClient.tsx` — готовые шаблоны/сниппеты рассылок.
- `components/TelegramDeepLinkAuth.tsx` — fallback `BOT_USERNAME`, если не задан `NEXT_PUBLIC_BOT_USERNAME`.
- `app/api/address/reverse/route.ts` и `app/api/address/search/route.ts` — контакт в заголовке `User-Agent` для Nominatim.
- `prisma/seed.ts` — дефолтное значение `ibanDetails` при первичном сидировании.

---

## Дымовой чеклист после запуска (10 мин)

1. `GET https://<YOUR_DOMAIN>/api/health` -> `{ "status": "ok", "database": "reachable" }`.
2. Вход через Telegram (deep-link вернул обратно и авторизовал) и вход в `/admin`.
3. Вход через Google OAuth (без `redirect_uri_mismatch`).
4. Загрузка изображения в `/admin/menu` (проверка R2 и отдачи по `S3_PUBLIC_BASE_URL`).
5. Тестовый заказ: уведомление админам в Telegram, письмо-квитанция через Gmail API, строка в таблице текущего месяца и тестовая оплата/отмена в Monobank.
6. Зелёные ручные прогоны `Encrypted PostgreSQL backup` и `Scheduled cron jobs` в GitHub Actions.
