# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static, from the user's brief: one self-contained `index.html` (Tailwind CSS via CDN, Chart.js via CDN, Google Fonts), plus `manifest.json` and `sw.js`. No build step, no backend. Hosted on any static host (GitHub Pages, Netlify, Cloudflare Pages).

## Users

One person tracking their own money on their own Android phone, installed from Chrome as a home-screen app. Default currency is the Philippine peso (₱), and accounts include cash, bank accounts, e-wallets (for example GCash, Maya) and credit cards. Logging happens in short moments during the day: after a coffee, on a commute, at the checkout.

## Product Purpose

Know where the money is and where it went, without handing financial data to any server. Success means logging an expense takes a tap or two, and the person can answer "how much can I safely spend?" and "what is due soon?" at a glance.

## Positioning

Local-first and private by construction: every record lives in IndexedDB on the device, the app works fully offline, and backups are files the person owns.

## Capabilities and Constraints

- Accounts: cash, bank, e-wallet, credit card (debt, limit, statement and due days).
- Transactions: expense, income, transfer; splits across categories; compressed receipt photos.
- Budgets (daily, weekly, monthly; per category or overall), recurring bills with auto-logging, sinking funds, quick-add templates.
- Insights over today, this week, this month, this year or a custom range.
- Backup: JSON export and import, CSV export, demo data, clear all data.
- Send to person (user decision, 2026-12-08): with no server, two copies of the app exchange QR codes. The receiver shows a "receive" code (display name + one receiving account, no balances); the sender scans it, records the amount, then shows a "receipt" code the receiver scans to record it on their phone. Each send is either a gift/payment (an expense/income under "Sent to people"/"From people" or another category) or a loan/repayment (`loan` type, never counted as spending or income; a running balance per contact). Scanned people are saved as contacts. Receipts are not signed, so the receiver always confirms before anything is saved.
- Bill reminders (user decision, 2026-12-09): no server, so no Web Push. When the person turns them on (Insights → Preferences), Chrome's periodic background sync wakes `sw.js` about once a day, even with the app closed. It reads the bills from IndexedDB (read only) and shows at most one local notification a day for bills and card payments overdue or due within 3 days. Income and auto-logged items are left out. It is silent between 21:00 and 07:00. Chrome picks the time and may skip days, so it is a digest, not an alarm. It needs the app installed from Chrome on Android. The once-a-day bookkeeping lives in the `pitaka-reminder-state` cache, not the finance database.
- Card installments (user decision, 2026-12-09): a card purchase, or any amount the card already owes, can be converted into a monthly installment plan. Plans live on the card's own record (`account.installments`), so no database version bump was needed. The principal is already card debt, so it creates no transaction. Interest is entered as an add-on % per month on the original amount, a ₱ total for the term, or ₱ per month. Each month on its billing date, that month's interest is logged as an expense under "Interest & fees"; an optional processing fee is logged once on the conversion date. Leftover centavos go on the last month. "Due now" = card balance − installment principal not yet billed; Pay card, Upcoming and reminders use it, while credit-limit use and net worth keep the full balance. The person always picks the first billing date. If it is in the past, months already billed are treated as part of the balance (their interest is not logged) unless the person lowers that number. Months, interest and amounts can be edited only before the first month is billed; after that a plan can only be renamed, paid off early (remaining principal becomes due now, future interest dropped, optional pre-termination fee) or deleted (which also removes the interest and fees it logged).
- Card statements (user decision, 2026-12-22): purchases after the statement day go on the next bill, so paying a statement and then buying something never shows the old bill as due again. The statement amount is worked out from logged transactions and can be overridden with the bank's figure for that statement. An unpaid statement shows as overdue until the next one, which absorbs it. Bills that transfer to a card follow its statement; this is derived on display, not stored, so deleting a payment restores the bill.
- Reconcile (user decision, 2026-12-09): "Check against bank balance" on an account compares Pitaka's balance with what the bank, e-wallet or card app shows. A difference is logged as an `adjust` transaction (`adjDir` in/out, like a loan's `p2pDir`), never spending or income; deleting it restores the old balance. Typing a new balance into an existing account's form also logs an adjustment, except when the account switches between card and money account. The account keeps `reconciledAt`.
- Backups (user decision, 2026-12-09): "Back up now" opens the share sheet where the phone supports it (Chrome only shares plain text, so the file is shared as `.txt`; restore accepts `.json` and `.txt`), otherwise it downloads `.json`. `lastBackupAt` is stored in settings. Home shows a nudge when transactions were added or edited since the last backup and it is 14+ days old or 30+ changes behind; "Later" hides it for 3 days. Restoring a file counts as a backup as of its `exportedAt`; loading demo data resets the count.
- Hide amounts (user decision, 2026-12-22): an eye in the header masks every amount for use in public, and drops amounts from bill reminders. It stays on until turned off. Percentages, bars and chart shapes stay visible. It is a screen mask, not a lock.
- Daily allowance: each budget's share for today = (budget − spent before today) ÷ days left including today, fixed for the day, minus today's spending. Shown on Home ("Left to spend today") and on Plan.
- Log again: copies a hand-made expense, income or transfer into a new entry dated today (no receipt, no bill link).
- Transfers, loans and balance adjustments never count as spending. Net worth = liquid balances − card debt (money others owe you is shown in People, not added to net worth). Safe-to-spend = liquid balances − earmarked sinking funds.
- Releases: bump `VERSION` in `sw.js` on every deploy so installed copies pick up the update and offer a reload. The IndexedDB version only goes up: once a phone has opened v2, a page built for v1 cannot open its data. Never roll back by redeploying an older `index.html` as-is; ship a fix that keeps `FinanceDB.version` at or above the highest version ever released.
- First launch starts empty, with prompts to add an account or load demo data (user decision, 2026-12-08).

## Brand Commitments

The user's brief pins the visual system: tinted off-white and obsidian grounds, hairline borders over shadows, Plus Jakarta Sans with tabular figures, semantic emerald / amber / rose, and Indigo as the single action accent (user decision, 2026-12-08). App name "Pitaka" (Filipino for wallet) is a working name chosen during the build, not a confirmed brand.

## Evidence on Hand

No real user data, testimonials or brand assets. Demo data is synthetic and must stay labelled as demo data.

## Product Principles

1. The phone is the source of truth; nothing leaves it unless the person exports it.
2. Logging must be faster than forgetting.
3. Numbers are the interface: aligned, legible and never ambiguous about sign.
4. Color means something (money in, warning, overspend, action) or it is not used.
