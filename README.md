# Pitaka — Personal Finance

A private, offline-first personal finance tracker that runs as an installable web app (PWA). Every record lives in IndexedDB on the device. There is no account, no server and no sync: nothing leaves the phone unless you export it.

"Pitaka" is Filipino for *wallet*. The defaults (₱, GCash, Maya, credit cards with statement and due days) target a single person in the Philippines tracking their own money on an Android phone, but the currency symbol is configurable.

---

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Project structure](#project-structure)
- [Running locally](#running-locally)
- [Deploying](#deploying)
- [Installing on a phone](#installing-on-a-phone)
- [Data model](#data-model)
- [Money rules](#money-rules)
- [Hide amounts](#hide-amounts)
- [Send to person (QR codes)](#send-to-person-qr-codes)
- [Bill reminders](#bill-reminders)
- [Backups and export](#backups-and-export)
- [Offline support and updates](#offline-support-and-updates)
- [Releasing a new version](#releasing-a-new-version)
- [Browser support](#browser-support)
- [Known limitations](#known-limitations)

---

## Features

**Home**
- Net worth or Safe to spend at a glance (tap the header pill to switch), with money in and spent this month.
- **Hide amounts:** tap the eye in the header to show every amount as `₱••••` in public. It stays on until tapped again. See [Hide amounts](#hide-amounts).
- *Left to spend today* for each budget (daily allowance).
- Accounts rail with share of funds, card utilisation and due badges.
- Quick-add buttons: one tap logs a saved expense (coffee, commute, lunch).
- People: who owes you and whom you owe.
- *Due and upcoming*: bills and card payments in the next 7 days, with one-tap **Paid / Received**.
- Backup nudge when the last backup is stale.

**Accounts**
- Cash, bank, e-wallet and credit card.
- Cards track amount owed, credit limit, statement day and payment due day.
- **Check against bank balance** (reconcile): a difference is logged as a balance adjustment, never as spending or income.

**Transactions**
- Expense, income and transfer (including card payments).
- Split one purchase across several categories.
- Receipt photos from the camera or gallery, compressed to JPEG (max 800 px wide) and stored on the device. Pinch or double-tap to zoom.
- Search by note, person, category, account or amount; filter by type, category and account.
- **Log again** copies an earlier entry into a new one dated today.
- Undo on create, delete and most edits.

**Plan**
- Budgets: daily, weekly (Monday start) or monthly; for one category or all spending.
- 50/30/20 (or 50/20/30) calculator. It is standalone and saves nothing.
- Bills: one-time, weekly, monthly or yearly; expense, income or transfer. Optional auto-log on the due date. Skip once.
- Credit card installment plans (see [Money rules](#card-installments)).
- Sinking funds: earmark money for a goal, with a per-month pace to a target date.
- Calendar reminders: download an `.ics` file for any bill or card due date.

**Insights**
- Ranges: today, this week, this month, this year or a custom range.
- Spending by category (doughnut), cash flow (in vs out bars), spending trend or net worth over time (line).
- Preferences: light / dark / system theme, currency symbol, categories, quick-add buttons, bill reminders.
- Data: storage protection status, backup, restore, CSV export, demo data, clear all.

**People**
- Record money given to or received from another Pitaka user by exchanging QR codes, with no network involved.
- Gifts and payments count as spending or income; loans and repayments keep a running balance per person instead.

---

## How it works

- **No build step.** The whole app is one `index.html` (markup, styles and about 4,000 lines of vanilla JavaScript), plus `sw.js` and `manifest.json`.
- **Libraries from pinned CDN URLs:**
  - Tailwind CSS 3.4.16 (Play CDN, compiled in the browser)
  - Chart.js 4.4.7
  - qrcode-generator 1.4.4 and jsQR 1.4.0, loaded only when a QR code is shown or scanned (jsQR only when the browser has no `BarcodeDetector`)
  - Google Fonts: Plus Jakarta Sans and JetBrains Mono
- **Storage:** IndexedDB database `pitaka-finance`, wrapped by the small `FinanceDB` helper in `index.html`. Every change that touches a balance writes the transaction and the affected accounts in one IndexedDB transaction, so they cannot drift apart.
- **Rendering:** views are HTML strings rendered into `#view`. User text is escaped with `esc()`. One delegated click handler dispatches on `data-action`.
- **Sheets** (forms and dialogs) slide up from the bottom, close with a drag, Escape or the Android Back button (each sheet pushes a history entry).

---

## Project structure

```
.
├── index.html          The entire app: UI, styles, domain logic, IndexedDB layer
├── sw.js               Service worker: offline cache and daily bill reminders
├── manifest.json       PWA manifest (name, icons, "Add transaction" shortcut)
├── icons/              App icons, regular and maskable, 192 and 512 px
├── wrangler.jsonc      Cloudflare Workers config (static assets only)
├── .assetsignore       Repo files the Worker must not serve
├── PRODUCT.md          Product brief: users, principles and recorded decisions
├── .claude/launch.json Local dev server definitions
└── .impeccable/        Design-lint configuration
```

`index.html` is organised in banner-commented sections, in this order: utilities, icons, `FinanceDB`, app state, domain logic (balances, budgets, recurring bills), card installments, demo data, theme, layers (sheets), toasts, views (Home, Transactions, Plan, Insights), charts, receipts, forms, calendar export, backup and restore, storage protection, reminders, send to person, events, boot.

---

## Running locally

Any static file server works. The service worker needs `http://localhost` or HTTPS; opening the file with `file://` runs the app without offline support.

```powershell
python -m http.server 5173 --bind 127.0.0.1
```

Then open <http://127.0.0.1:5173>. This is the `pitaka` configuration in `.claude/launch.json`.

Tips:
- **Insights → Data → Load demo data** fills the app with 30 days of synthetic activity, bills, budgets, funds and a card installment plan.
- The service worker serves cached files first. After editing, reload twice, or tick *Update on reload* in DevTools → Application → Service workers.
- To start from zero, clear site data in DevTools → Application → Storage.

---

## Deploying

The repo root is the site. Deploy it to any static host (Cloudflare, GitHub Pages, Netlify). The app uses relative paths, so it also works from a sub-path.

**Cloudflare Workers (current setup).** `wrangler.jsonc` serves the repo root as static assets with no Worker script. `.assetsignore` keeps repo-only files (`.git`, `.claude`, `PRODUCT.md`, `README.md`, Wrangler config) from being served. Workers Builds deploys on push; non-production branches get preview URLs through the empty `previews` block.

```powershell
npx wrangler deploy
```

Before every deploy, follow [Releasing a new version](#releasing-a-new-version).

---

## Installing on a phone

1. Open the site in Chrome on Android.
2. Menu → **Install app** (or **Add to Home screen**).

Installing matters:
- Chrome grants **persistent storage** to installed apps, so Android will not clear the data to free space. Insights → Data shows *Protected* or *Not protected*.
- **Bill reminders** only work in the installed app.
- Long-press the icon for the **Add transaction** shortcut (`./?action=add`).

On iPhone or iPad:

1. Open the site in Safari (on iOS 16.4 or later, other browsers also offer it from their Share menu).
2. Share → **Add to Home Screen**.

Install on iOS too. Safari can erase the data of a site that has not been opened for 7 days; a Home Screen app is exempt. Insights → Data shows an *Add to Home Screen* hint until the app runs from the Home Screen. Bill reminders and the Add transaction shortcut are not available on iOS.

It also works in desktop browsers.

---

## Data model

IndexedDB `pitaka-finance`, version **2**. Upgrades are additive only.

| Store          | Key   | Holds |
| -------------- | ----- | ----- |
| `accounts`     | `id`  | `name`, `type` (`cash` / `bank` / `ewallet` / `credit_card`), `balance`, `color`, `order`; cards also `creditLimit`, `billingDay`, `dueDay`, `installments[]`, `statement` (`date`, `amount`; only when typed in); `reconciledAt` |
| `transactions` | `id`  | `type` (`expense` / `income` / `transfer` / `loan` / `adjust`), `amount`, `date` (ISO), `accountId`, `toAccountId`, `categoryId`, `splits[]`, `note`, `receiptImage` (data URL); links such as `recurringId`, `installmentId`, `peerId`, `p2pId`, `p2pDir`, `adjDir`. Indexed by `date` and `accountId` |
| `categories`   | `id`  | `name`, `type` (`expense` / `income`), `color`, `icon` |
| `budgets`      | `id`  | `categoryId` (or `overall`), `period` (`daily` / `weekly` / `monthly`), `amount` |
| `recurring`    | `id`  | Bills: `title`, `type`, `amount`, `frequency` (`once` / `weekly` / `monthly` / `yearly`), `nextDueDate`, `dueDay`, `autoLog`, accounts, category |
| `goals`        | `id`  | Sinking funds: `name`, `targetAmount`, `savedAmount`, `linkedAccountId`, `deadline` |
| `templates`    | `id`  | Quick-add buttons: `label`, `amount`, `categoryId`, `accountId`, `note` |
| `settings`     | `key` | `currency`, `theme`, `heroMode`, `hideAmounts`, `profile`, `reminders`, `lastBackupAt`, `backupSince`, `backupSnoozeUntil`, `seeded`, `storagePersisted` |
| `contacts`     | `id`  | People from QR codes: `name`, `accountId`, `accountName`, `currency`, `renamed` (added in v2) |

Balances are stored on accounts and updated with every transaction. Card balances hold **debt owed** (positive = you owe), so an expense on a card raises its balance and a payment lowers it.

The theme is also mirrored in `localStorage` (`pitaka-theme`) so it applies before first paint.

---

## Money rules

- **Spending and income** are only `expense` and `income` transactions. Transfers, card payments, loans and balance adjustments never count toward budgets, charts or the monthly totals.
- **Net worth** = cash, bank and e-wallet balances − card debt. Money people owe you is shown in People and is *not* added to net worth.
- **Safe to spend** = cash, bank and e-wallet balances − money set aside in sinking funds.
- **Budgets** count expense amounts per category, honouring splits.
- **Daily allowance** for a budget = (limit − spent before today) ÷ days left in the period, today included. It is fixed for the day; *left today* is that share minus today's spending.
- **Auto-logged bills** are recorded when the app opens or returns to the foreground on a new day. Missed occurrences are caught up (up to 60 per bill). A one-time bill is removed once logged.
- **Reconcile:** a balance typed into *Check against bank balance*, or into an existing account's form, is logged as an `adjust` transaction for the difference. Deleting it restores the old balance. Switching an account between card and money account replaces the balance instead, because the number changes meaning.

### Card statements

For a card with a statement day:

- Purchases up to and including the statement day are on that bill. Later ones are *Not billed yet* and go on the next bill.
- **Due now** = the last statement − money paid into the card since. It is due on the first due day after the statement day.
- A statement not fully paid by then shows as **overdue** until the next statement, which includes what is left.
- Tap *Due now* in Plan to enter the bank's figure when it differs. It is stored on the card (`account.statement`), applies to that statement only and does not change the balance.
- A monthly or one-time bill that transfers to the card follows its statement: once the statement is paid by any means, the bill moves to its next date (or shows *Settled*) and auto-log does not record a second payment. Deleting the payment brings the bill back.

A card without a statement day treats everything it owes as due on the next due day.

### Card installments

A card purchase, or part of what a card owes, can be converted into a monthly plan stored on the card (`account.installments`).

- The principal is already card debt, so creating a plan logs no transaction.
- Interest is an add-on **% per month** of the amount converted, a **total** for the term, or an amount **per month**. On each billing date, that month's interest is logged as an expense under *Interest & fees*. An optional processing fee is logged once.
- Amounts are split into whole centavos; leftovers go on the last month.
- Installment principal not billed yet is never part of **Due now**. Each month joins the statement that covers its billing date. Pay card, Upcoming and reminders use Due now; credit-limit use and net worth use the full balance.
- If the first billing date is in the past, months already billed are treated as part of the balance and their interest is not logged, unless you lower that count.
- Months, interest and amounts can be edited only before the first month is billed. After that a plan can be renamed, **paid off early** (remaining principal becomes due now, future interest is dropped, an optional pre-termination fee is logged) or deleted (which also removes the interest and fees it logged).
- While a purchase is on an active plan, its amount, account and type cannot be changed and it cannot be deleted.

---

## Hide amounts

The eye in the header masks amounts on every tab, sheet, message and chart, and leaves them out of bill reminders.

- `money()` does the masking, so any new amount on screen must go through it. Pass `{ reveal: true }` only for files and amounts that must be checked.
- Amount fields show dots until tapped, so editing still works.
- Percentages, bars, chart shapes and names or notes stay visible.
- An amount received by QR code stays visible on its confirmation sheet, because it must be checked before saving.
- Backups, CSV and calendar files keep the real amounts.
- The setting stays with the phone through restore and *Clear all data*. It is a screen mask, not a lock: anyone holding the phone can turn it off.

---

## Send to person (QR codes)

Two phones running Pitaka record the same exchange without a server:

1. The receiver opens **People → My code**. The code holds their display name, a random peer id and one receiving account's id and name. No balances.
2. The sender taps **Scan**, enters the amount and chooses *Gift or payment* or *Loan or repayment*. This records it on the sender's phone only; the money itself moves by cash, e-wallet or bank as usual.
3. The sender shows the **receipt code**. The receiver scans it and confirms, and it is recorded on their phone.

Notes:
- Codes are JSON with all non-ASCII characters escaped. Version 1 has the kinds `pay` and `rcpt`.
- Scanned codes are untrusted input: ids are checked against a strict pattern, text is cleaned and length-limited, amounts are range-checked and everything is escaped on display.
- Receipts are not signed, so the receiver always reviews before saving. A receipt can be recorded only once.
- Scanned people are saved as contacts. A name you set on your phone wins over the name in later codes.
- Each phone keeps its own peer id through restore and *Clear all data*, so contacts saved on other phones keep working.
- If the two phones use different currency symbols, a warning is shown; amounts are not converted.

---

## Bill reminders

There is no push server. When reminders are turned on (Insights → Preferences → Bill reminders):

- Chrome's **Periodic Background Sync** wakes `sw.js` roughly once a day, even with the app closed.
- The worker opens the database **read only**, finds bills and card payments that are overdue or due within 3 days (income and auto-logged bills are left out) and shows at most one notification a day.
- Between 21:00 and 07:00 the notification is silent.
- Chrome chooses the time and may skip days, so it is a daily digest, not an alarm.
- Once-a-day bookkeeping is stored in the `pitaka-reminder-state` cache, never in the finance database.
- Requirements: Chrome on Android, the app installed, notifications allowed and *Background sync* allowed in Chrome's site settings. The settings row shows which one is missing. **Send a test reminder now** checks the setup.

For an exact-time alarm, use the `.ics` calendar download on a bill or card instead.

---

## Backups and export

- **Back up now** creates a JSON file:
  ```json
  { "app": "pitaka", "format": 1, "exportedAt": "<ISO date>", "data": { "accounts": [], "transactions": [], "...": [] } }
  ```
  On phones that can share files, it opens the share sheet (Drive, email, chat). Chrome only shares plain text, so the file is shared as `.txt`; restore accepts `.json` and `.txt`. Otherwise it downloads `.json`.
- **Receipt photos are inside the backup**, so backups with many receipts can be large.
- **Restore** validates the file, shows record counts and then replaces everything on the phone in one transaction. The phone's own send-to-person identity is kept.
- A nudge appears on Home when transactions were added or edited since the last backup and it is 14+ days old or 30+ changes behind. *Later* hides it for 3 days.
- **CSV export** (all transactions, or the current filter) includes date, time, type, amount, signed amount, category, accounts, note, splits, receipt flag and person. Cells that start with `=`, `+`, `-` or `@` are prefixed to block spreadsheet formula injection.

---

## Offline support and updates

`sw.js` precaches the app shell, manifest and icons on install, and fetches the CDN libraries and fonts as a best effort. At runtime it uses **stale-while-revalidate** for same-origin files and the CDN hosts: the cached copy answers at once and the network refreshes the cache in the background.

- Every in-scope navigation is answered with the shell cached under `./`. `./index.html` is never cached, because some hosts (Cloudflare) redirect it to `./`, and a redirected response cannot answer a page load.
- A new service worker activates at once. Open pages show *A new version of Pitaka is ready* with a Reload button.
- If a newer page upgraded the database in another tab, older tabs are told to reload.

---

## Releasing a new version

1. **Bump `VERSION` in `sw.js`** (for example `pitaka-v10` → `pitaka-v11`). Without this, installed copies keep serving the old cached files.
2. **Database changes:** raise `FinanceDB.version` and keep `onupgradeneeded` additive (create missing stores and indexes; never drop or rename).
3. **Never roll back `FinanceDB.version`.** Once a phone has opened version *N*, a page built for an older version cannot open its data (`VersionError`). To undo a release, ship a fix that keeps the version at or above the highest one ever released.
4. If you change the CDN URLs in `index.html`, change the `CDN` list in `sw.js` to match.
5. The card statement logic (`cardStatement()` / `cardStatus()`), `billDate()` and the due-item logic exist in both `index.html` and `sw.js`. Keep them in step.

---

## Browser support

| Capability                         | Needs |
| ---------------------------------- | ----- |
| Core app                           | Any modern browser with IndexedDB and ES2020 |
| Offline use                        | Service workers (HTTPS or localhost) |
| Persistent storage                 | Chrome; most reliable when installed |
| Bill reminders                     | Chrome on Android, installed app, Periodic Background Sync |
| Sharing a backup file              | Web Share API with files (Android Chrome); others download |
| QR scanning                        | Camera access; `BarcodeDetector` or the jsQR fallback |

Private browsing modes may block IndexedDB; the app then shows *Storage is unavailable*.

---

## Known limitations

- **One device.** There is no sync. Moving to a new phone means backup and restore.
- **No encryption at rest.** Data is protected only by the device and browser profile.
- **The first visit must be online** to download Tailwind, Chart.js and the fonts. Charts and QR tools show a message if their library is not cached yet.
- **Tailwind runs from the Play CDN** and compiles styles in the browser on every load. It is simple, but slower than a prebuilt stylesheet.
- **Third-party scripts are not pinned with Subresource Integrity**, so the app trusts the CDNs it loads from.
- **Reminders are Android Chrome only** and arrive at a time Chrome chooses.
- **No automated tests.** Changes are checked by hand in the browser.

---

## Product notes

`PRODUCT.md` records the product brief, the brand commitments (tinted off-white and obsidian grounds, hairline borders, Plus Jakarta Sans with tabular figures, emerald / amber / rose for meaning, indigo as the single action colour) and the dated decisions behind each feature. Read it before changing behaviour.
