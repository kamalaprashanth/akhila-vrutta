# Working on Akhila Vrutta

- **Show it first.** Before building any feature or visual change, show the owner a design or
  screenshots and get a yes. Ask instead of assuming.
- **Look:** follow `DESIGN.md` (Sunrise: glass cards on the living sky, one FAB for "add", sheets for forms). Use the CSS variables, not
  literal colours; check it at large text. A change to the look itself goes into `DESIGN.md` in the same commit, after the owner
  approves it. A page's drawing never adds up money: sums live in `calc/`.
- Never paste or commit API keys. Never store bank account or folio numbers (last 4 only). ID numbers in Documents
  (Aadhaar, PAN, PRAN, passport…) are kept in full, encrypted, hidden until tapped (owner's decision, 27 Nov 2026).
  Never show the owner's email in the UI; show the UID only when needed.
- Money is paise (`app/core/money.ts`). Format with `formatINR` / `formatShort` (Indian grouping).
- All HTML goes through the `html` tagged template (escapes by default); use `raw()` only for markup you built.
- New area = new folder in `app/modules/` exporting a `Module`, added to `MODULES`.
- Firebase SDK comes from the gstatic CDN by dynamic import (pinned version in `app/core/firebase.ts`);
  keep runtime npm dependencies at zero.
- Before pushing: `npm run check` (typecheck, unit, build, page checks). Never commit real data. The old KP Money
  Planner is no longer a reference (owner, 10 Dec 2026): don't compare against it or run `test:parity` with real data.
- CI runs code, cloud tests and page checks side by side; `check` is all of them. The cloud test is in parts
  (`await part(name, needs, …)`): each runs even when one before it stopped, so read every ✗ before fixing.
- Work on a branch; CI runs the cloud tests (`tests/cloud`, Firebase emulators with the real firebase.json and
  rules) on every push. Merge to `main` only when green.
- `main` releases itself: preview channel → `tests/live` on the preview → that exact build cloned to live →
  `tests/live` on live → automatic rollback if it fails (rehearsed on every release).
- New cloud behaviour (unlock, saving, rules, sync) gets a step in `tests/cloud/cloud.mjs` in the same change.
- Tell the owner something works only after it has passed on the preview or live site, and say plainly what
  wasn't tested (for example anything that needs a real phone or a real Google sign-in).
- Commit as `Claude <noreply@anthropic.com>`.
