/* Pitaka service worker: precache on install, stale-while-revalidate at runtime. */
const VERSION = 'pitaka-v14';
const CACHE = `pitaka-cache-${VERSION}`;

// Icons are real files, not data URLs, so Chrome on Android can install a full app (WebAPK) instead of a shortcut.
const ICONS = ['./icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-192.png', './icons/maskable-512.png'];
// The shell is cached under './' only. Some hosts (Cloudflare) redirect ./index.html to ./,
// and a redirected response cannot answer a page load, so ./index.html is never cached.
const SHELL = './';
const CORE = [SHELL, './manifest.json', ...ICONS];

// Pinned CDN builds, identical to the URLs used in index.html.
const CDN = [
  'https://cdn.tailwindcss.com/3.4.16',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js',
  // QR tools for send-to-person: a generator, and a decoder for browsers without a built-in one.
  'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js',
];

const FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap';

const RUNTIME_HOSTS = new Set([
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
]);

async function cacheFonts(cache) {
  // Fetch the stylesheet with CORS so its font URLs can be read and cached up front.
  const res = await fetch(FONT_CSS, { mode: 'cors' });
  if (!res.ok) return;
  await cache.put(FONT_CSS, res.clone());
  const css = await res.text();
  const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
  await Promise.allSettled(
    [...new Set(urls)].map(async (url) => {
      const font = await fetch(url, { mode: 'cors' });
      if (font.ok) await cache.put(url, font);
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Bypass the HTTP cache so an update never precaches a stale copy of the app.
      await cache.addAll(CORE.map((url) => new Request(url, { cache: 'reload' })));
      // CDN and fonts are best effort: a slow CDN must not block installation.
      await Promise.allSettled([
        ...CDN.map(async (url) => {
          const res = await fetch(new Request(url, { mode: 'no-cors' }));
          if (res.ok || res.type === 'opaque') await cache.put(url, res);
        }),
        cacheFonts(cache),
      ]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('pitaka-cache-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

function cacheable(response) {
  return response && (response.ok || response.type === 'opaque');
}

async function staleWhileRevalidate(event, request, cacheKey) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(cacheKey || request, { ignoreSearch: request.mode === 'navigate' });
  const network = fetch(request)
    .then(async (response) => {
      if (cacheable(response)) await cache.put(cacheKey || request, response.clone());
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  if (request.mode === 'navigate') {
    const shell = await cache.match(SHELL);
    if (shell) return shell;
  }
  return new Response('Offline', { status: 503, statusText: 'Offline' });
}

/* ---------------------------------------------------------------------
   Bill reminders, with no server.
   Chrome wakes this worker about once a day through periodic background
   sync, even when the app is closed. It reads the bills from the phone's
   own database (read only) and shows a local notification. Timing is
   Chrome's choice, so this is a daily digest, not an alarm.
   --------------------------------------------------------------------- */
const REMINDER_TAG = 'pitaka-due-reminder';
const REMINDER_WINDOW_DAYS = 3;
// Outside these hours the notification still appears, but without sound or vibration.
const QUIET_FROM = 21, QUIET_UNTIL = 7;
// Reminder bookkeeping lives in its own cache so this worker never writes to the finance database.
const REMINDER_STATE = 'pitaka-reminder-state';
const REMINDER_STATE_KEY = './__reminder-state';

const pad2 = (n) => String(n).padStart(2, '0');
const ymdOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseYmdStr = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (from, to) => Math.round((dayStart(to) - dayStart(from)) / 86400000);
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
function nextDayOfMonth(day, from) {
  const f = dayStart(from);
  let y = f.getFullYear(), m = f.getMonth();
  let d = new Date(y, m, Math.min(day, daysIn(y, m)));
  if (d < f) { m += 1; if (m > 11) { m = 0; y += 1; } d = new Date(y, m, Math.min(day, daysIn(y, m))); }
  return d;
}
function prevDayOfMonth(day, from) {
  const f = dayStart(from);
  const on = (y, m) => new Date(y, m, Math.min(day, daysIn(y, m)));
  const d = on(f.getFullYear(), f.getMonth());
  if (d <= f) return d;
  const p = new Date(f.getFullYear(), f.getMonth() - 1, 1);
  return on(p.getFullYear(), p.getMonth());
}
const plusDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** What a transaction does to a card's debt. Mirrors applyTx() in index.html. */
function cardDelta(t, id) {
  const amt = Number(t.amount) || 0;
  if (t.type === 'transfer') return (t.accountId === id ? amt : 0) - (t.toAccountId === id ? amt : 0);
  if (t.accountId !== id) return 0;
  if (t.type === 'expense') return amt;
  if (t.type === 'income') return -amt;
  if (t.type === 'loan') return t.p2pDir === 'in' ? -amt : amt;
  if (t.type === 'adjust') return t.adjDir === 'in' ? -amt : amt;
  return 0;
}

/**
 * What a card wants paid now, and by when. Mirrors cardStatement() and cardDueNow() in index.html:
 * what is left of the last statement, or everything owed when the card has no statement day.
 * Installment months whose date passed since the app last ran count as billed here, with their
 * interest added, so a stale database does not hide them.
 */
function cardStatus(a, transactions, now) {
  const today = dayStart(now);
  const date = a.billingDay ? prevDayOfMonth(a.billingDay, now) : null;
  const cut = date ? plusDays(date, 1) : null;
  let owed = Number(a.balance) || 0;
  let charges = 0, credits = 0;
  const newCharges = new Map();
  if (cut) {
    for (const t of transactions) {
      if (new Date(t.date) < cut) continue;
      const d = cardDelta(t, a.id);
      if (d > 0) { charges += d; newCharges.set(t.id, d); } else credits -= d;
    }
  }
  for (const p of Array.isArray(a.installments) ? a.installments : []) {
    if (!(p.months >= 1) || !(p.principal > 0) || !p.firstBillDate) continue;
    const active = p.status === 'active';
    const first = parseYmdStr(p.firstBillDate);
    const anchor = first.getDate();
    const dateOf = (i) => { const y = first.getFullYear(), m = first.getMonth() + i; return new Date(y, m, Math.min(anchor, daysIn(y, m))); };
    const logged = Math.min(Math.max(p.billed || 0, 0), p.months);
    let billed = logged;
    while (active && billed < p.months && dateOf(billed) <= today) billed++;
    // Whole centavos each month, leftover on the last month: the same split as instSchedule() in index.html.
    const floorEach = (total) => Math.floor(Math.round(total * 100) / p.months) / 100;
    const v = Number(p.interestValue) || 0;
    const interestEach = p.interestMode === 'rate' ? round2((p.principal * v) / 100) : p.interestMode === 'total' ? floorEach(v) : round2(v);
    const totalInterest = p.interestMode === 'total' ? round2(v) : round2(interestEach * p.months);
    const each = floorEach(p.principal);
    if (newCharges.has(p.sourceTxId)) charges -= Math.min(p.principal, newCharges.get(p.sourceTxId));
    for (let i = 0; i < billed; i++) {
      const last = i === p.months - 1;
      const isNew = cut && dateOf(i) >= cut;
      if (isNew) charges += last ? p.principal - each * (p.months - 1) : each;
      if (i < logged) continue; // its interest is already in the balance
      const interest = last ? round2(totalInterest - interestEach * (p.months - 1)) : interestEach;
      owed += interest;
      if (isNew) charges += interest;
    }
    if (active && billed < p.months) owed -= p.principal - each * billed;
  }
  if (!date) return { remaining: round2(Math.max(0, owed)), due: a.dueDay ? nextDayOfMonth(a.dueDay, now) : null };
  const day = ymdOf(date);
  const total = a.statement && a.statement.date === day ? Number(a.statement.amount) || 0 : Math.max(0, owed - charges + credits);
  return {
    day, remaining: round2(Math.max(0, total - credits)),
    next: nextDayOfMonth(a.billingDay, cut),
    due: a.dueDay ? nextDayOfMonth(a.dueDay, cut) : null,
  };
}

/** When a bill is next due, or null when settled. Mirrors billDate() in index.html. */
function billDate(r, data, now) {
  if (r.type !== 'transfer' || !['monthly', 'once'].includes(r.frequency)) return r.nextDueDate;
  const a = data.accounts.find((x) => x.id === r.toAccountId);
  if (!a || a.type !== 'credit_card' || !a.billingDay) return r.nextDueDate;
  const st = cardStatus(a, data.transactions, now);
  const settledTo = st.remaining > 0 ? st.day : ymdOf(st.next);
  let d = r.nextDueDate;
  while (d && d <= settledTo) {
    if (r.frequency === 'once') return null;
    const cur = parseYmdStr(d);
    const first = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    d = ymdOf(new Date(first.getFullYear(), first.getMonth(), Math.min(r.dueDay || cur.getDate(), daysIn(first.getFullYear(), first.getMonth()))));
  }
  return d;
}
const amountFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Read the stores the reminder needs. Never creates or upgrades the database. */
function readFinanceData() {
  return new Promise((resolve) => {
    const req = indexedDB.open('pitaka-finance');
    // No database yet (the app has never run): cancel, so nothing is created here.
    req.onupgradeneeded = () => req.transaction.abort();
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      const names = ['settings', 'recurring', 'accounts', 'transactions'];
      if (!names.every((n) => db.objectStoreNames.contains(n))) { db.close(); resolve(null); return; }
      const t = db.transaction(names);
      const out = {};
      for (const n of names) {
        // Only transactions since the last statement matter, which is at most a month back.
        const r = n === 'transactions'
          ? t.objectStore(n).index('date').getAll(IDBKeyRange.lowerBound(plusDays(new Date(), -33).toISOString()))
          : t.objectStore(n).getAll();
        r.onsuccess = () => { out[n] = r.result; };
      }
      t.oncomplete = () => { db.close(); resolve(out); };
      t.onerror = t.onabort = () => { db.close(); resolve(null); };
    };
  });
}

/**
 * Bills and card payments that are overdue or due within the window. Mirrors upcomingItems() in index.html,
 * minus income (nothing to pay) and auto-logged items (nothing to do).
 */
function dueItems(data, now) {
  const items = [];
  for (const r of data.recurring) {
    if (r.autoLog || r.type === 'income' || !r.nextDueDate) continue;
    const day = billDate(r, data, now);
    if (!day) continue;
    const n = daysBetween(now, parseYmdStr(day));
    if (n <= REMINDER_WINDOW_DAYS) items.push({ name: r.title, amount: r.amount, n });
  }
  for (const a of data.accounts) {
    if (a.type !== 'credit_card' || !a.dueDay) continue;
    const { remaining, due } = cardStatus(a, data.transactions, now);
    if (!(remaining > 0)) continue;
    const hasPayment = data.recurring.some((r) => r.type === 'transfer' && r.toAccountId === a.id && r.nextDueDate && billDate(r, data, now)
      && daysBetween(now, parseYmdStr(billDate(r, data, now))) <= REMINDER_WINDOW_DAYS);
    if (hasPayment) continue;
    const n = daysBetween(now, due);
    if (n <= REMINDER_WINDOW_DAYS) items.push({ name: `${a.name} payment`, amount: remaining, n });
  }
  return items.sort((x, y) => x.n - y.n);
}

const whenText = (n) => (n < 0 ? `${-n}d overdue` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

function reminderText(items, currency, hideAmounts) {
  const overdue = items.filter((i) => i.n < 0).length;
  const dueToday = items.filter((i) => i.n === 0).length;
  let title;
  if (items.length === 1) {
    const i = items[0];
    title = i.n < 0 ? `${i.name} is overdue` : `${i.name} due ${whenText(i.n)}`;
  } else if (overdue === items.length) title = `${overdue} bills overdue`;
  else if (overdue) title = `${overdue} overdue, ${items.length - overdue} coming up`;
  else if (dueToday) title = `${dueToday} due today, ${items.length - dueToday} coming up`;
  else title = `${items.length} bills due soon`;
  const lines = items.slice(0, 4).map((i) => `${i.name}${hideAmounts ? '' : ` · ${currency}${amountFormat.format(Math.abs(i.amount))}`} · ${whenText(i.n)}`);
  if (items.length > 4) lines.push(`+${items.length - 4} more`);
  return { title, body: lines.join('\n') };
}

async function reminderIcon() {
  try {
    const res = (await caches.match('./manifest.json')) || (await fetch('./manifest.json'));
    const m = await res.json();
    return (m.icons || []).find((i) => i.sizes === '192x192' && (i.purpose || 'any').includes('any'))?.src;
  } catch (_) { return undefined; }
}

async function readReminderState() {
  try {
    const res = await (await caches.open(REMINDER_STATE)).match(REMINDER_STATE_KEY);
    return res ? await res.json() : {};
  } catch (_) { return {}; }
}
async function writeReminderState(s) {
  const cache = await caches.open(REMINDER_STATE);
  await cache.put(REMINDER_STATE_KEY, new Response(JSON.stringify(s), { headers: { 'Content-Type': 'application/json' } }));
}

/**
 * Show today's reminder. At most one a day; `test` skips that limit and
 * also confirms when nothing is due, so the person can see it works.
 */
async function checkDueReminders({ test = false } = {}) {
  const data = await readFinanceData();
  if (!data) return;
  const settings = Object.fromEntries(data.settings.map((r) => [r.key, r.value]));
  if (!test && !settings.reminders) return;
  if (self.Notification?.permission !== 'granted') return;

  const now = new Date();
  const today = ymdOf(now);
  const items = dueItems(data, now);
  const state = await readReminderState();
  if (!test && state.lastShown === today) return;

  if (!items.length) {
    // Clear yesterday's digest so it does not linger once the bills are paid.
    (await self.registration.getNotifications({ tag: REMINDER_TAG })).forEach((n) => n.close());
    if (!test) return;
  }
  const { title, body } = items.length
    ? reminderText(items, settings.currency || '₱', settings.hideAmounts)
    : { title: 'Reminders are on', body: `Nothing is due in the next ${REMINDER_WINDOW_DAYS} days.` };
  const hour = now.getHours();
  await self.registration.showNotification(title, {
    body,
    tag: REMINDER_TAG,
    renotify: true,
    silent: !test && (hour >= QUIET_FROM || hour < QUIET_UNTIL),
    icon: await reminderIcon(),
    data: { url: self.registration.scope },
  });
  if (!test) await writeReminderState({ ...state, lastShown: today });
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === REMINDER_TAG) event.waitUntil(checkDueReminders());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'reminder-test') event.waitUntil(checkDueReminders({ test: true }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const url = event.notification.data?.url || self.registration.scope;
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = wins.find((w) => w.url.startsWith(self.registration.scope));
      if (open) {
        await open.focus();
        open.postMessage({ type: 'show-home' });
      } else {
        await self.clients.openWindow(url);
      }
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    // Every in-scope navigation is the single-page shell.
    event.respondWith(staleWhileRevalidate(event, request, new URL(SHELL, self.registration.scope).href));
    return;
  }

  if (url.origin === self.location.origin || RUNTIME_HOSTS.has(url.hostname)) {
    event.respondWith(staleWhileRevalidate(event, request));
  }
});
