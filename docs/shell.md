# The shell (Calm redesign, approved 26 Nov 2026)

- **Side menu** (`#drawer`): every section; the open one lists its own pages under it (Money: Overview,
  Activity, Plan, Accounts, then Insights, Advisor, Money settings; Home: Due, Appliances, Vehicles, Lists).
  Today shows how many things today still needs. On a phone it opens from ☰ or a swipe in from the left edge,
  and closes on a tap outside, Escape, Android Back, or opening a page. From 900 px wide it's always open.
- **Section tabs** (`#nav`): the open section's own tabs at the bottom of a phone (a module's `subs()`; the open
  one from `sub()`). Today's bar has the main sections (Today, Money, Home, Health) and Menu; Health, Habits, Documents and Settings have no bottom bar.
- **Today** (`app/modules/today`): what's due today and in the next 7 days from every section (bills and EMIs,
  medicines and check-ups, habits, home jobs, warranties, vehicle renewals, papers). Medicines and daily habits
  are ticked in place.
- **Logo**: a six-petal lotus, one petal per part of the app (`app/core/logo.ts`); with icons where it's big (the
  unlock screen), plain where it's small (side menu, app icons). `node scripts/icons.mjs` remakes the web icons
  from `static/icons/logo.svg`; the Android icon and splash are made from the same file in CI.
- Tests: `tests/e2e/shellflow.mjs`; every page at seven widths in `tests/e2e/layout.mjs`.
- **Search everything** (`app/modules/search`): the 🔍 on every page (and the box on Today). Every word must
  appear, in any order; an amount (5000, 5,000, ₹5,000) finds Money entries of that amount. Results by
  section (Money, Home, Health, Papers, Habits) with the words marked; chips narrow it; a transaction or a
  document opens its form. It runs on the device over the decrypted records; recent searches are kept only
  until the app is closed. Tests: `tests/unit/search.test.ts`, `tests/e2e/searchflow.mjs`.

## Start-up (23 Dec 2026)
- `Store.open(…, atOnce)`: with data on the device the app opens on it; `caughtUp` / `whenCaughtUp` say when the cloud has
  answered (or 15 seconds have passed; 1.5 offline), `answered` when it really has. A device with no data waits, as before.
- The first page shows the latest amounts (28 Dec 2026): `fetchEarly` asks for what's newer while the lock is on screen (still locked; from
  `av.cur.<home>`, the newest server times the saved copy has), `joinSaved` joins the family space's saved copy before the first page, and the
  page waits up to 1.5 seconds (`HOLD_MS`) for both. A slower cloud doesn't hold it: it opens on what's here, with "Updating…".
- Anything that writes, asks or shares by itself (automatic Money entries, prices, the agreement, backups, moving names,
  family, requests) starts from `whenCaughtUp` in `app/main.ts`. Something new of that kind goes there too.
- Money's data and totals are kept until a record, the day or the hidden loans change (`dataNow` in `money/index.ts`, by
  the store's `rev`). Never change a record in place: write it through the store, or the totals stay old.

The new look's bar has three places of your choice, then All (27 Dec 2026). They're saved with a fourth behind them (`withFourth`), for the look before it.
