<div align="center">

# 🥗 FoodBalance

**Сервіс підписки та доставки збалансованого харчування у м. Запоріжжя**  
**Healthy meal subscription & delivery platform with an interactive Zaporizhzhia delivery map, Order Wizard, prepaid day-balances, Monobank Plata acquiring, Gmail API receipts, Telegram & Google Workspace integrations, and an admin back office.**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-7-2d3748?logo=prisma)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-38bdf8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Monobank](https://img.shields.io/badge/Payment-Monobank%20Plata-ff4b4b)](https://www.monobank.ua/)
[![Deploy: Railway](https://img.shields.io/badge/Deploy-Railway-black?logo=railway)](https://railway.app/)

**🇬🇧 [English](#-english)  ·  🇺🇦 [Українська](#-українська)**

</div>

---

## 📚 Documentation / Документація

- **[docs/HANDOVER_GUIDE.md](docs/HANDOVER_GUIDE.md)** — sanitized step-by-step handover & token rotation cheat-sheet (changing owner, domain, Railway/Cloudflare/R2, 4 Google Cloud flows, Telegram bot/webhook, Monobank Plata, `age` backup keys).
- **[OPS_CHEATSHEET.md](OPS_CHEATSHEET.md)** — production ops reference, full environment registry, troubleshooting matrix, and cron schedule.
- **[ADMIN_MANUAL.md](ADMIN_MANUAL.md)** — detailed operations guide for kitchen & customer support managers.

---

## 🇬🇧 English

### Overview

**FoodBalance** is a full-stack web application built for a healthy-meal delivery service operating in **Zaporizhzhia, Ukraine** ([@food.balance.zp](https://instagram.com/food.balance.zp)).

Customers choose a nutrition program (**Slim**, **Balance**, **Active**, **Sport Active+**, **Sushka XS/S**, or custom **Individual** meal builder), pick delivery days, customize dishes day-by-day through a guided **Order Wizard**, select their address via Zaporizhzhia-scoped **Leaflet interactive map / street autocomplete** (with manual free-text fallback), and pay online via **Monobank acquiring (Plata)**, IBAN bank transfer (with receipt upload), cash, or prepaid **day-balances**.

---

### Key Features

- 🧙 **Order Wizard & Normalized `OrderDay` Fulfilment** — step-by-step package → days → meals selection with dynamic tariff add-ons (`Sport Active+` kcal boosters) and per-day independent statuses, delivery times, and self-service cancellation before midnight (`Europe/Kyiv` DST-aware) with automatic balance-day restoration.
- 🗺️ **Zaporizhzhia Delivery Zone Enforcement & Interactive Map** — multi-sector polygon delivery boundary covering Zaporizhzhia districts + Soniachne (`lib/zaporizhzhia-zone.ts`: 27 verified sectors dissolved into 4 gap-free Leaflet outlines), local 1,600+ Zaporizhzhia street autocomplete with historical decommunized street aliases + Nominatim reverse/forward search, browser geolocation (`Permissions-Policy: geolocation=(self)`), explicit **"Not found? Enter manually"** free-text fallback, and client/server out-of-city rejection.
- 💳 **Monobank Acquiring (Plata) & IBAN Verification** — online card / Apple Pay / Google Pay checkout with ECDSA webhook signature & amount/underpayment checks (`/api/plata/callback`), admin payment-link generator with multi-order bundling, and IBAN receipt uploads (`/admin/pending-payments`).
- 🎟️ **Prepaid Subscriptions & Multi-Package Cart** — tiered day packages (`-5%`, `-10%`, `-15%`), atomic balance deductions, and `CheckoutIdempotency` duplicate-submit protection.
- 📲 **Telegram Bot, Mini App (TMA) & Admin Broadcasts** — native TMA integration (`@twa-dev/sdk`), passwordless deep-link login, 6-digit Telegram OTP account/phone linking with rate limiting, admin alerts, and broadcast recall/edit tooling (`/admin/broadcast`).
- 🔑 **Google Workspace Integrations** — separate Google OAuth 2.0 customer sign-in, Gmail API v1 transactional email receipts (`lib/email.ts` with RFC 2047 UTF-8 sender headers), real-time monthly Google Sheets kitchen sync via Service Account, and monthly automated Google Drive workbook provisioning (20th of each month) using AES-256-GCM encrypted refresh tokens.
- ☁️ **S3-Compatible Object Storage (Cloudflare R2)** — dish photos, flyers, review attachments, and payment receipts via `@aws-sdk/client-s3`.
- 🛡️ **Automated GitHub Actions Cron & Encrypted Postgres Backups** — daily encrypted PostgreSQL 18 backups (`age` SSH Ed25519 key in `.github/backup-recipient.pub`) uploaded to private S3/R2 with optional automated restore verification, nightly order archival, monthly sheet provisioning check, and 5-minute Outbox queue retries.

---

### Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Actions, Turbopack) |
| UI | React 19, Tailwind CSS 4, Lucide React, react-icons |
| Language | TypeScript 5 |
| Database | PostgreSQL 18 via Prisma 7 (`@prisma/adapter-pg`) |
| Maps & Geocoding | Leaflet + OpenStreetMap / Nominatim + local Zaporizhzhia polygons |
| Payments | Monobank Acquiring (Plata API) + IBAN transfer |
| Storage & Email | Cloudflare R2 / S3 (`@aws-sdk/client-s3`), Gmail API v1 (`googleapis`) |
| Auth & Crypto | `jose` HS256 JWT sessions, Telegram Deep-Link / TMA / OTP, Google OAuth 2.0, AES-256-GCM |
| Testing | Node.js 22 built-in test runner (`node --experimental-strip-types --test lib/**/*.test.ts`) |
| Hosting & Automation | Railway (primary host), Cloudflare (DNS + R2), GitHub Actions (cron + encrypted DB backups) |

---

### Database Schema (`prisma/schema.prisma`)

- **`User` & `UserBalance`** — profiles, phone/Google/Telegram auth identifiers, saved delivery defaults, and per-package day balances.
- **`Order`, `OrderDay`, `CheckoutIdempotency`** — multi-day orders, per-delivery-date dishes/statuses/cancellations, and idempotent checkout guards.
- **`SubscriptionPurchase`** — prepaid package purchases (`PENDING`, `CREDITED_PENDING_CONFIRMATION`, `PAID`, `FAILED`, `CANCELLED`).
- **`Menu` & `Tariff`** — weekly ration menus and package metadata stored in PostgreSQL.
- **`SheetConfig` & `GoogleDriveConnection`** — monthly spreadsheet mapping (`MM.YYYY`) and AES-256-GCM encrypted Drive OAuth state.
- **`AuthToken` & `MergeToken`** — short-lived Telegram deep-link login and OTP phone-merge tokens.
- **`OutboxJob`** — durable retry queue for Telegram alerts and Google Sheets sync.
- **`SystemSetting`, `SupportTicket`, `Review`, `BroadcastMessage`, `BroadcastRecipient`** — dynamic site/payment/ordering-mode settings, support requests, moderated photo reviews, and Telegram broadcast logs.

---

### Getting Started

**Prerequisites:** Node.js **22.12+** and a PostgreSQL database.

```bash
# 1. Install dependencies (runs `prisma generate` via postinstall)
npm install

# 2. Configure environment variables
cp .env.example .env

# 3. Push schema to PostgreSQL
npx prisma db push

# 4. (Optional) Seed baseline tariffs, template menus, and default settings
npx tsx prisma/seed.ts

# 5. Run unit tests
npm test

# 6. Run production verification build
npm run build

# 7. Start development server
npm run dev            # http://localhost:3000
```

### Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Compile Next.js production bundle & TypeScript check |
| `npm run start` | Serve production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run Node.js native TypeScript unit test suite (`lib/**/*.test.ts`) |
| `npm run db:backfill-order-days` | Backfill normalized `OrderDay` records (`scripts/backfill-order-days.mjs`) |

---

### Environment Variables Summary

See [`.env.example`](.env.example), [`OPS_CHEATSHEET.md`](OPS_CHEATSHEET.md), and [`docs/HANDOVER_GUIDE.md`](docs/HANDOVER_GUIDE.md) for the complete annotated list:

- **Core:** `DATABASE_URL`, `AUTH_SECRET`, `APP_BASE_URL`, `NEXT_PUBLIC_APP_URL`, `CRON_SECRET`
- **Telegram:** `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_BOT_USERNAME` *(build-time!)*, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_ADMIN_CHAT_ID`
- **Payments:** `MONOBANK_API_TOKEN`, `PLATA_FEE_PERCENT` *(decimal fraction, default `0.013`)*, `MONOBANK_TEST_MODE`
- **Google (Sign-In + Gmail API):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `SMTP_EMAIL`, `GOOGLE_OAUTH_REFRESH_TOKEN`
- **Google (Sheets Service Account + Drive OAuth):** `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SHEET_ID`, `EXTERNAL_SHEET_ID`, `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REDIRECT_URI`, `GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY`
- **Storage (R2/S3):** `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL`, `S3_REGION`, `S3_FORCE_PATH_STYLE`
- **GitHub Actions Secrets:** `APP_BASE_URL`, `CRON_SECRET`, `DATABASE_PUBLIC_URL`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`

---

### Project Structure

```
app/              Next.js App Router pages, API routes (`/api/*`), and Server Actions (`app/actions/*`)
components/       UI components (checkout map & address picker, support widget, modals, admin UI)
docs/             Operational & handover documentation (`HANDOVER_GUIDE.md`)
lib/              Business logic, PostgreSQL/Prisma client, Monobank, Google APIs, Telegram, Zaporizhzhia zone, tests (`*.test.ts`)
prisma/           Prisma schema (`schema.prisma`) and database seed (`seed.ts`)
public/           Static images, ration previews, and brand icons
scripts/          Encrypted Postgres backup/restore scripts & data backfill tools
tests/            Manual smoke-test scripts (`test-db.js`, `test-gmail-api.js`, `test-sheets.js`, `test-telegram.js`)
```

---

## 🇺🇦 Українська

### Огляд

**FoodBalance** — повноцінна вебплатформа та Telegram Mini App для сервісу доставки збалансованого харчування **в межах м. Запоріжжя** ([@food.balance.zp](https://instagram.com/food.balance.zp)).

Клієнти обирають раціон (**Slim**, **Balance**, **Active**, **Sport Active+**, **Сушка XS/S** або **Індивідуальний** конструктор), налаштовують страви на кожен день у **майстрі замовлення**, вказують адресу на інтерактивній **карті Запоріжжя** чи через локальний пошук вулиць (з помітним перемикачем ручного вводу) та оплачують карткою через **Monobank Plata**, переказом на **IBAN**, готівкою або днями з передплаченого **абонемента**.

---

### Ключові можливості

- 🧙 **Майстер замовлення та модель `OrderDay`** — гнучке складання меню на кожну дату, модульні допи калоражу (`Sport Active+`), скасування конкретного дня доставки до півночі (`Europe/Kyiv`) із поверненням дня на баланс.
- 🗺️ **Зона доставки м. Запоріжжя + інтерактивна карта (Leaflet)** — точна полігональна межа по всіх районах міста (включно з повною Бабуркою, Бородинським, Осипенківським, Космічним, Дослідною Станцією, Криничками біля аеропорту та с-щем Сонячне, з виключенням с. Бабурка, Балабиного, смуг аеропорту та інших передмість), локальний пошук по 1600+ вулицях зі старими/новими назвами + Nominatim, кнопка геолокації браузера (`Permissions-Policy`) і зрозумілий фоллбек **«Не можете знайти? Ввести вручну»**.
- 💳 **Еквайринг Monobank (Plata) та контроль IBAN** — оплата карткою / Apple Pay / Google Pay із перевіркою ECDSA-підпису та суми, генератор адмін-посилань із об'єднанням рахунків, завантаження чеків у Cloudflare R2.
- 📲 **Telegram-бот, Mini App (TMA) та розсилки** — вхід без пароля, 6-значний OTP для об'єднання профілів, миттєві алерти команді й інструмент розсилок із редагуванням/відкликанням (`/admin/broadcast`).
- 🔑 **Екосистема Google** — окремий Google OAuth вхід для клієнтів, відправка email-квитанцій через **Gmail API v1** (із RFC 2047 UTF-8 заголовками), синхронізація замовлень у Google Таблиці та автостворення книги наступного місяця 20-го числа через шифрований AES-256-GCM токен Google Drive.
- 🛡️ **Зашифровані бекапи та крони GitHub Actions** — щоденні дампи PostgreSQL 18 із шифруванням `age` (`.github/backup-recipient.pub`) у приватний S3/R2 бакет, нічне архівування, перевірка таблиці наступного місяця та повторна обробка черги `OutboxJob` кожні 5 хвилин.

---

### Документація та перенос проєкту

- **[docs/HANDOVER_GUIDE.md](docs/HANDOVER_GUIDE.md)** — чит-шит для повної передачі проєкту новому власнику за 1–2 години (домен, Cloudflare, R2, 4 контури Google Cloud, Telegram-бот, Monobank, ключі бекапів та змінні Railway/GitHub — без чутливих даних).
- **[OPS_CHEATSHEET.md](OPS_CHEATSHEET.md)** — повний реєстр змінних оточення, розклад кронів і матриця швидкої діагностики збоїв.
- **[ADMIN_MANUAL.md](ADMIN_MANUAL.md)** — детальний посібник користувача для адміністратора та кухні.

---

<div align="center">
<sub>FoodBalance · Next.js 16 · Prisma 7 · PostgreSQL 18 · Monobank Plata · Telegram · Google Workspace · Cloudflare · Railway</sub>
</div>
