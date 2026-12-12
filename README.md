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

- **[HANDOVER_GUIDE.md](HANDOVER_GUIDE.md)** - sanitized step-by-step handover & token rotation cheat-sheet (changing owner, domain, Railway/Cloudflare/R2, 4 Google Cloud flows, Telegram bot/webhook, Monobank Plata, `age` backup keys).
- **[OPS_CHEATSHEET.md](OPS_CHEATSHEET.md)** - production ops reference, full environment registry, troubleshooting matrix, and cron schedule.
- **[ADMIN_MANUAL.md](ADMIN_MANUAL.md)** - detailed operations guide for kitchen & customer support managers (also available as [ADMIN_MANUAL.html](ADMIN_MANUAL.html) and [ADMIN_GUIDE.pdf](ADMIN_GUIDE.pdf)).

---

## 🇬🇧 English

### Overview

**FoodBalance** is a full-stack web application built for a healthy-meal delivery service operating in **Zaporizhzhia, Ukraine** ([@food.balance.zp](https://instagram.com/food.balance.zp)).

Customers choose a nutrition program (**2 страви** `440 ₴`, **Slim**, **Balance**, **Active**, **Sport Active+**, **Sushka XS/S/M**, or custom **Individual** meal builder), calculate daily macros in the built-in **Mifflin-St Jeor Calorie Calculator (`/calculator`)**, pick delivery days, customize dishes day-by-day (with repeats and Slim custom snacks) through a guided **Order Wizard**, assemble paired/family multi-ration carts to pay in one checkout, manage both primary and secondary Zaporizhzhia addresses (`primary / secondary` in profile + 1-click checkout switcher), and pay online via **Monobank acquiring (Plata)**, IBAN bank transfer (with receipt upload), cash, or prepaid **day-balances**.

---

### Key Features

- 🧙 **Order Wizard, 1.5x Portions & Paired/Family Multi-Ration Cart** - step-by-step package (`2 страви` at `440 ₴` straight in `+/-` free-pick, `Slim` custom snacks, `Active`/`Sport` automatic `(1.5)` lunch/dinner portions, `Sport` 5th dish & kcal boosters) -> days -> meals selection, plus paired/family cart support (`+ Додати ще один раціон`) paying multiple orders in a single checkout.
- ⚖️ **Mifflin-St Jeor Calorie Calculator (`/calculator`)** - interactive BMR/TDEE/macro calculator with SVG Donut & Spectrum Bar charts, **"Хочете посушиться?"** Sushka toggle, dismissible home banner, and `/profile` collapsible section linking directly into the Order Wizard.
- 🗺️ **Zaporizhzhia Delivery Zone Enforcement, Dual Profile Addresses & Interactive Map** - multi-sector polygon delivery boundary (`lib/zaporizhzhia-zone.ts`), local 1,600+ Zaporizhzhia street autocomplete + Nominatim, primary & secondary addresses stored as `Primary / Secondary` in `User.address` with 1-click switching at checkout (`lib/address-utils.ts`), browser geolocation, and manual free-text fallback.
- 💳 **Monobank Acquiring (Plata) & IBAN Verification** - online card / Apple Pay / Google Pay checkout with ECDSA webhook signature & amount/underpayment checks (`/api/plata/callback`), admin payment-link generator with multi-order bundling, and IBAN receipt uploads (`/admin/pending-payments`).
- 🎟️ **Prepaid Subscriptions & Multi-Package Checkout** - tiered day packages (`-5%`, `-10%`, `-15%`), multi-day order discounts (`5+ -3%`, `7+ -5%`, `14+ -10%`, `30+ -15%`), atomic balance deductions, and `CheckoutIdempotency` duplicate-submit protection.
- 📲 **Telegram Bot, Mini App (TMA) & Grouped Notifications** - native TMA integration (`@twa-dev/sdk`), passwordless deep-link login, 6-digit OTP merging, admin alerts, grouped same-`chatId` daily delivery notifications (`{orders}`), and broadcast recall/edit tooling (`/admin/broadcast`).
- 🔑 **Google Workspace Integrations & Non-Destructive 30-Min Sync** - customer Google OAuth, Gmail API v1 receipts, real-time Google Sheets sync + 30-minute `/api/cron/reconcile-sheets` missing-row sync (preserving manual Instagram rows & `S:W` courier zone), and automated monthly Drive workbook creation (20th of each month).
- ☁️ **S3-Compatible Object Storage (Cloudflare R2) & Admin Lightbox** - dish photos, flyers, review attachments, and IBAN receipts via `@aws-sdk/client-s3` with portal lightbox preview in admin (`/admin/tariffs`, `/admin/menu`, `/admin/feedback`).
- 🛡️ **Automated GitHub Actions Cron & Encrypted Postgres Backups** - daily encrypted PostgreSQL 18 backups (`age`), nightly archival, 30-min safe Google Sheets sync, monthly sheet check, and 5-min Outbox retries.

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

See [`.env.example`](.env.example), [`OPS_CHEATSHEET.md`](OPS_CHEATSHEET.md), and [`HANDOVER_GUIDE.md`](HANDOVER_GUIDE.md) for the complete annotated list:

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

Клієнти обирають раціон (**2 страви** `440 ₴`, **Slim**, **Balance**, **Active**, **Sport Active+**, **Сушка XS/S/M** або **Індивідуальний** конструктор), можуть розрахувати КБЖВ у **калькуляторі калорій Міффліна-Сан Жеора (`/calculator`)**, збирають меню по днях (із повторами страв, перекусами у `Slim` та порціями `(1.5)`), оформлюють **парні чи сімейні замовлення** (кілька раціонів для себе та близьких одним чеком), зберігають основну й додаткову адресу доставки (`Основна / Додаткова` у профілі з перемиканням в 1 клік при оформленні) та оплачують через **Monobank Plata**, **IBAN**, готівкою або **абонементом**.

---

### Ключові можливості

- 🧙 **Майстер замовлення, 1.5x порції та парні/сімейні замовлення** - тарифи `2 страви` (одразу вільний вибір `+/-`), `Slim` (відкриті перекуси у «Свій вибір»), `Active`/`Sport`/`Sushka M` з авто-позначкою `(1.5)` для обіду та вечері, окрема 5-та страва в `Sport`, допи калоражу та зручний мульти-кошик для замовлення на кількох людей в одному чеку.
- ⚖️ **Калькулятор калорій Міффліна-Сан Жеора (`/calculator`)** - інтерактивний розрахунок норми калорій і КБЖВ із SVG-діаграмами, перемикачем сушки та прямим переходом до обраного раціону (на окремій сторінці, у банері на головній і в профілі).
- 🗺️ **Зона доставки м. Запоріжжя, дві адреси у профілі та інтерактивна карта (Leaflet)** - полігональна межа міста, пошук по 1600+ вулицях + Nominatim, збереження основної та додаткової адрес через `/` у профілі з перемикачем в 1 клік у чекауті та ручний фоллбек **«Не можете знайти? Ввести вручну»**.
- 💳 **Еквайринг Monobank (Plata) та контроль IBAN** - оплата карткою / Apple Pay / Google Pay із перевіркою ECDSA-підпису та суми, генератор адмін-посилань, завантаження чеків у Cloudflare R2.
- 📲 **Telegram-бот, Mini App (TMA) та групові сповіщення** - вхід без пароля, 6-значний OTP для об'єднання профілів, групові повідомлення про час доставки за `chatId` (`{orders}`) та розсилки з редагуванням/відкликанням (`/admin/broadcast`).
- 🔑 **Екосистема Google і безпечний авто-синк таблиць кожні 30 хв** - Google OAuth, квитанції Gmail API v1, синхронізація у Google Таблиці + фоновий неруйнівний крон `/api/cron/reconcile-sheets` (не чіпає ручні рядки з Instagram і блок кур'єра `S:W`) та автостворення книги 20-го числа через Google Drive.
- 🛡️ **Зашифровані бекапи, адмін-лайтбокс і крони GitHub Actions** - щоденні бекапи PostgreSQL 18 із шифруванням `age`, перегляд фото в адмінці у модалці по кліку, нічне архівування та черга `OutboxJob`.

---

### Документація та перенос проєкту

- **[HANDOVER_GUIDE.md](HANDOVER_GUIDE.md)** - чит-шит для повної передачі проєкту новому власнику за 1-2 години (домен, Cloudflare, R2, 4 контури Google Cloud, Telegram-бот, Monobank, ключі бекапів та змінні Railway/GitHub).
- **[OPS_CHEATSHEET.md](OPS_CHEATSHEET.md)** - повний реєстр змінних оточення, розклад кронів і матриця швидкої діагностики збоїв.
- **[ADMIN_MANUAL.md](ADMIN_MANUAL.md)** - детальний посібник користувача для адміністратора та кухні (також [ADMIN_MANUAL.html](ADMIN_MANUAL.html) і [ADMIN_GUIDE.pdf](ADMIN_GUIDE.pdf)).

---

<div align="center">
<sub>FoodBalance · Next.js 16 · Prisma 7 · PostgreSQL 18 · Monobank Plata · Telegram · Google Workspace · Cloudflare · Railway</sub>
</div>
