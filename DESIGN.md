# Akhila Vrutta design

The app's look is **Sunrise** (owner-approved, Dec 2026). Every new screen follows this page.
Mockups live on the design canvas; nothing is built before the owner says yes to one (see CLAUDE.md).

The green and copper look (pine & copper, until 25 Dec 2026) was removed on 31 Dec 2026 (owner). Where "copper" or "pine" is said below
in Components and Patterns, read the app's colour and the glass card; what they say about order, wording and behaviour still holds.

**Two designs:** Sunrise, below, and the new one (Today, Money, Wealth, Life), chosen in Settings › Look: see "The new design".

## Sunrise (approved 24 Dec 2026)
Everyone's look since 25 Dec 2026. Mockups: "Akhila Vrutta Sunrise, every screen".
- **Kept apart:** `static/look.js` (before the first paint), `core/look.ts` (sky, city and colour, the sun), `app/sun/` (styles and
  pieces). Every rule in `sun/sun.css` starts at `html.sun` or a class starting `s-`/`lk`; `static/look.js` loads it. A page's drawing only draws: data, figures and what a tap does are in the page's
  own file (Home: `today/sun.ts` beside `today/index.ts`).
- **One theme**, no dark mode: the sky changes, cards stay light glass with dark words. Sunrise, day, evening, night follow the
  city's sunrise and sunset (worked out on the device), or one sky is fixed.
- **The living sky** (owner, 24 Dec 2026: "the animated one", on every page): painted hills (`/sun/hills-*.webp`), the sun and moon
  where they are at that hour, drifting clouds, birds by day, stars by night. `core/look.ts` places them, `sun.css` moves them. Still
  with "Lighter effects" or the phone's "remove animations". Never over a page: the lock is the one place it comes up over the app.
- **Colours** (tokens in `sun.css`): ink `#3B0F3A`, muted `#6B3560`, good `#06492E`, problem `#94102A`; six app colours in
  `core/look.ts` change the main buttons, charts and pictures. Words on glass have 4.5 to 1 or more on every sky (tested).
- **Font:** Bricolage Grotesque (its own copy in `/fonts`), Inter behind it.
- **Glass:** `--glass` over the sky, 1.5 px white edge, blur 18 px; 30 px corners on cards. "Lighter effects" (on by itself on
  phones with little memory): no blur, no movement.
- **Pictures:** the glass objects in `/sun/icons-a.webp`, `icons-b.webp` (`pic(name, size)`), always beside words, never alone.
  Home has open sky under
  the greeting (the lotus is gone: owner, 24 Dec 2026). No movement with the phone's "remove animations".
- **The bar:** Home, Money, Habits (the first three of the bar setting) and All; the round + sits beside it and never hides. A page
  with a + of its own keeps it, in the same place; elsewhere + is "Add something".
- **Large text** (`html.big`): amounts and buttons go below the words.
- **Pages on the sky (Part 2 on):** a section draws its page as always, and `sun/group.ts` gathers what it drew into glass cards
  (`.s-sec`): the heading inside the card it names, a note or button with the card above it; tabs and month arrows are glass bars
  (`.s-bar`). Elements are moved, never made again, so each button keeps what it does. A box inside a card lies flat. `ON_SKY` lists
  the sections done. Charts use the six colours `--v1`…`--v6` (checked for colour blindness).
- **Sizes** (owner, 24 Dec 2026: "too big", the first drawings were larger). Main amount 34, card heading 16, row
  name 15, second line 13, buttons 14, small print 12 or more; pictures 36 in rows, 26 in the bar; the + 56. Bigger text comes from the
  phone's own setting (`--ts`, `--cap`, `html.big`), never from the design.
- **One size in one line** (owner, 24 Dec 2026): an amount's rupee sign and paise are as big as its digits; Money's tabs have a line icon each and
  names of the same size as the pages inside a tab; a card's bill due and unbilled keep to their columns; words stay 6 px or more inside a rounded card.
- **Money:** its five tabs (Overview, Entries, Plan, Accounts, Insights) are at the top of each of its pages on a phone and a laptop
  (owner, 24 Dec 2026); Pay by Tuesday is a page of its own with a back arrow (a tab on a laptop): money to move first, then what to
  pay. Main buttons in cards are dark; the coloured one is for saving a form.
- **Your own icons and colours (Part 3, `sun/own.ts`):** habits, documents and their owners, records' names, headings and items, home
  jobs, appliances and vehicles. On its page or in its form a tap on the picture opens the picker: 1,595 3D icons (Microsoft Fluent,
  `/sun/f`), 1,512 two-tone (Phosphor, `/sun/p`), ten colours, search. Kept on the thing: `icon` (emoji), `pic`, `tint`. Without a pick, `guess(name)` finds one that fits. A picture loads only when it's shown.
- **Unlocking and the private space (Part 5):** the living sky comes up between the app and the lock, solid, so nothing of the app shows; one glass card.
  Private: each PIN digit lights a petal; messages are light glass (theirs) and the app's colour (yours, 4.5 to 1 or more).
- **Habits:** a flower with a petal for each habit, lit in the habit's own colour.
  Paused ones are a card of their own under the list, each with Resume. A habit's page has Pause, Edit and Stop in one row under its numbers (26 Dec 2026).
- **Documents:** your own headings come first, each a card with its two newest papers. A paper has a day tile (18 over Dec) on its heading's
  page and a round page icon at the end that opens it full screen; the eye stays for hidden numbers only (26 Dec 2026).
- **Hide details (Documents, approved 30 Dec 2026):** `documents/hide/`. Lays its own page out (`.hd.s-keep`, glass cards `.hdc`), with switches
  (`.hdsw`) for what to hide. On a phone the files, then each file to look at (a PDF full screen and dark, like an open paper; an Excel file as
  its cells), then the copies; on a laptop the files and switches at the left, the open file at the right. Black is hidden, yellow with a dashed
  edge is shown again, a pink edge is the one picked. A small box answers a tap near it.
- **On a laptop (Part 6):** the side list has the glass pictures; Search and Add sit at the top right of every page; Money's tabs have
  Pay by Tuesday; cards stand in two columns, left, right, left (`columns()` in `sun/group.ts`), and never change sides when one opens;
  the lock has the name at the left and its card at the right; the private space keeps your chats beside the open one.
- **Logo (C4, "Clear-cut glass", approved 24 Dec 2026):** `glassArt()` in `core/logo.ts`, its tile `static/icons/logo-sun.svg` (made by
  `scripts/logo-sun.mjs`). The phone's icon, the website's icons and the start-up
  picture are one for everyone: this logo, since 25 Dec 2026 (`scripts/icons.mjs`, `mobile/prepare.mjs`).
- **Pages not redesigned yet** lie on a light sheet over the sky, in the new colours, so every word stays readable at night.
- **Tested** by `tests/e2e/sunflow.mjs` (Home, the bar, sky and colour; 15 sizes), `tests/e2e/skyflow.mjs` (every page: all on a card,
  nothing cut off; nine sizes) and every other page check, which `tests/e2e/_sun.mjs` dresses as the app.

## The shell

- Bottom bar: **three places you choose (Home, Money, Habits at first) and All**. Laptop: every place in the side list.
- A module says where it lives with `place()`, its back arrow with `back()` and its title with `title()` (app/modules/types.ts).
- Top tabs (`#subnav`) only when a module has sections (Money's five). The open tab scrolls into view.
- Sub-pages get a back arrow and their own title; the bar keeps the parent place lit.

## Components

- **Card**: `--surface`, 16 px radius, 16 px padding. One idea per card.
- **Row** (`.row`): icon tile · title + second line · right side (amount, badge or chevron). Rows in a card are split by a 1 px `--line`.
- **Grouped rows** (Settings, More): a small heading (`.sh h3`) above a card of rows; each row opens its own page.
- **Badge** (`.due`): small round label; `warn` for due soon, `bad` for overdue.
- **FAB**: the one "add" on a list page: 56 px, copper, bottom right above the bar. No "+ Add …" buttons under lists.
- **Sheet**: forms open as a bottom sheet (`openSheet`), primary button first, Cancel second.
- **Hero card**: dark pine (`#163A30`) for the one headline per page (a total, a lock, the privacy promise).
- **Ring / progress**: copper on `--accent-soft`; `--good` when complete.
- **Empty state**: one sentence on what goes here, and the FAB.

- **FAB with choices**: when a page adds several kinds of thing (Health), the one + opens a small menu above it.
- **Select mode**: a visible Select button (24 Dec 2026: press and hold alone wasn't found) or long-press to pick; the picked row gets a light accent band across it; the top bar shows ✕, the count, then icons (reply when one is picked, copy, delete), like WhatsApp. Swipe left deletes one row.
- **Security code**: 12 digits in groups of 4 on a pine card, compared once between two people.

## Patterns

- Money: green for in, coral for out; amounts right-aligned.
- Due things: badge on the right; what's due now also gets an outlined **Done**.
- Private space: full screen (no bar), dark pine top, no previews of content anywhere else.
- Long explanations fold into one row ("How it works") instead of a wall of text.
- Calendar: month grid with dots (copper bills, green family days, blue home jobs); tap a day for its list.
- Settings pages with many parts (Settings, Admin, Money settings) are grouped rows; each row opens its own page.
- Lock screen: pine top with the lotus, a light sheet below, one big copper Unlock, the passphrase as a link.
- Admin-only things sit in one "Only you" group in Settings; normal users never see them.
- Invitations (loans, family, chats) are by sign-up email and accepted in Settings › Requests.
- Copy is plain and short: say what happens, not how. No owner email in the UI.
- Chat headers keep two icons (lock, ⋮); everything else (People, Media & files, Search, Clear chat, Delete chat) is in the ⋮ menu.
- Private Settings: plain rows with no icons or descriptions; a row with more than a switch opens its own page (Secret word, Notifications). Forms there sit on a full page, never a sheet over the phone's buttons.
- Photos at the PIN (24 Dec 2026): three in a row; a tap opens one; Select or press and hold ticks several, Select all, "Delete 3", asked once.
- The PIN screen fits one screen: nothing scrolls, nothing sits under the status bar.
- Money's hero: today's balance large, and one line for the month's end ("Left in HDFC on 31 January: ₹X ›"); the working sits behind the tap.
- Summaries that grow (Transactions) show one line and fold the rest under "More ▾"; the choice is remembered on the phone.
- Shared loans show the other person only what's still owed and each payment (date, amount, an optional purpose).
- Admin › Accounts: two count tiles (Android app, Website only) above the list; each person has a small tag (Android, Website, Android + web).
- A page reached from a settings row doesn't repeat its title as a heading inside it.
- On phones, label–value lists (About) stack the label above the value.
- Checking the look: `node tests/e2e/tour.mjs` screenshots every screen at phone size, into test-results/tour/.
- Private photos and videos: the bubble shows at once with its picture; a copper ring with the percent while it sends; "Sending…" on the other phones until it has all arrived; a video shows ▶, its length and size.
- Records: a list of names; a name's page has Coming up (copper-tinted card), Timeline and Summary buttons, then its headings as icon rows (kind · count). A heading page has a small line with its kind and Edit, then its rows; adding is the + button (or "+ Add …" for Details). Values show a sparkline and the latest value, in red with ▲/▼ outside the owner's own range; a value's page has a chart with that range shaded. Events are a timeline with copper dots. No wording of the app's own names what a record is about.
- Drive copies: Admin › Drive copies (attached files by area, ✓ or ! with what's missing) and Private › Settings › Drive copies (your copies, still in the relay, a Copy now link, a copper note for anything not sent).
- Drive links (Admin › Drive copies): a second group with ✓/! rows (other phones can read a link, family files waiting in Firebase, fetched by link here) and one Test Drive link button that shows each step's result in the same rows.
- Admin › Firebase usage: two tiles (so far this month, forecast by month end) and a note that it's an estimate; then grouped cards: busiest day against the free daily allowance (thin copper bars, red past the allowance) with a bar per day and a dashed line at the free level; Cloud Functions calls; what's waiting in Firebase; Claude counted separately (billed by Anthropic).
- Chat ticks: a small line clock while a message isn't in the cloud yet, then ✓ (in the cloud), ✓✓ (reached their phone: the notification arrived, or their app opened), blue ✓✓ (read).
- Habits with times (a Records routine item's): each time is a pill under the name, filled with a tick when done, an empty circle when not; the same pills on Home's Habits card.
- Records › Routine item form: quick-pick time chips, your own times as filled chips with ×, a dashed "+ Add a time"; an icon row like Habits'.
- Records › Routine history: a card per item (icon tile, name, Running/Stopped badge, its times now), then a waterfall: date on the left, a copper dot on a line, what changed on the right (old struck through → new). Stopped items fold to one line.
- Money › Loans: full amounts everywhere (list and loan tiles, never ₹10.33L); Money's pages end with room for the + button on a phone.
- A loan's History: one card, a waterfall (date, copper dot on a line, what happened, amount on the right): EMIs paid, part payments, borrowing/repaying, rate changes (old struck through → new), statement matches, and "Loan started" (filled dot).
- What if I pay extra / Payoff plan: short labels, the two boxes level at the bottom; results always show Interest saved, Ends (and how much sooner), Each month (EMI + extra), Interest still to pay, and a folded "Month by month" table.
- Download your data: a sheet of radio cards (`.xopt`, the chosen one accent-tinted): For a check-up (default; names, notes and numbers taken out), Everything, readable (on the phone kept inside the app, shared from the sheet, removed after 7 days unless kept), Everything, locked (the encrypted backup). Excel offers the first two.
- Settings › Privacy: one switch row, "Let people find me by email", off until switched on; an email that finds no one says how to turn it on.
- Delete account: the confirm lists what goes, as a short bulleted list, then the family-space note and the typed DELETE.
- Claude: Settings › Privacy › Ask Claude, off until turned on (the owner included); turning it on shows one sheet, "Before you turn on Claude" (what's sent, that nothing else is), Turn on / Not now. While off, the Advisor's questions are disabled with a copper note saying where to turn it on.
- Before you start: once per account after the first unlock (and when the policy version changes): three points with line icons on copper tiles (encrypted; what the owner can see; not financial/medical advice), an "I agree" tick card with the Privacy policy and Terms links, Continue (does nothing until ticked) and Sign out. Settings › Privacy › Privacy policy and terms shows the same points and the date agreed.
- Advice lines: one quiet note under What-if, Payoff plan ("A guide to check, not financial advice") and at the foot of Health ("not medical advice").
- Make it a normal transfer: a full-width secondary button above Save on a parked or set-aside transfer's form; it opens a confirm sheet (what stays, what comes off, an unticked "Also stop parking bills in …" option card when the account parks).
- Account form: "Count money coming in here as income" option card, ticked by default; when an account is set not to, Insights shows one quiet note under the month's figures ("Not counted as income: ₹… into …").
- Phone edges: every inset uses `--sa-top/bottom/left/right` (Capacitor's `--safe-area-inset-*`, falling back to `env()`), never `env()` alone: Android 16 draws under the system bars.
- Sheets close by pulling down from their top (when not scrolled), besides tapping outside.
- Money: swipe left or right for the next or previous page (it follows the finger and settles): through the pages inside Plan, Accounts and Insights, then on to the next tab; a swipe on the row of tabs goes a whole tab (24 Dec 2026); each tab keeps its scroll; Money reopens on the last tab used.
- Records history: every item's card is folded, with "Last: date · what changed · N entries"; opened, the last 3 entries and "Show N older".
- Touch areas: a control smaller than 44px gets an invisible 44px area (an absolutely placed ::after, or padding with a matching negative margin); its look doesn't change.
- A sheet's last button row is sticky and padded by `--sa-bottom`, painted down to the screen's edge, inside Money's layer too; button rows go last in a sheet.
- The Records history waterfall is `.rcwf` (with `.rctl`); the timeline and visits lists are plain `.rctl`, one column.
- Park card: "earns ≈ ₹X till Tue D" counts to the Tuesday each parked bill comes back. When the main account can't spare any of it until then, the card shows the reason in the warning style, the bills in one line, "Nothing to move" and only "Not this month"; when it can spare part, what doesn't fit starts unticked with a note. "Not this month" is on every Park card.
- Records values: "What you note" chips (One number / Two numbers / Worked out). Two numbers sit side by side with a "/" (shown 128/84; the chart draws the second as a dashed muted line); tags are chips under the value; a worked-out field has no + and says its formula.
- Records: a Details heading can be pinned as a hero-pine card at the top of its name's page (filled-in fields inline, Show for a sheet in large text).
- Records routines: the line says "18 left · 9 days"; an open history card starts with a bordered box of label/value rows (Stock with a copper bar of what's left, Refill reminder with its date, Ends, Skipped this month with the missed times).
- Records entries: "Remind me a day before too" under the next step; the entry line adds "remind 1 day before".
- Records Due: rows with the name left and when right ("overdue 3 days" in --neg, "in 5 days", "at 5 yrs · Mar 2031", "every year · Jun", "done 4 Mar"); soonest first; the form picks On a date / At an age / Every so often with chips.
- Records episodes: an open episode is a card on top of its Events heading (label/value rows: readings "first → last · N readings", the same amount each time "5 ml · 8am, 2pm"), with + Add, End episode and Save as PDF; ended, it joins the timeline with its summary.
- Records timeline: a From/To card at the top with "Save this period as a PDF".
- Read values with Claude (Records files): only for the owner with Claude on; the note says what's sent; values land in the inputs to check before saving.
- Dashboard Money (approved mockup, 17 Dec 2026): the pine card keeps the balance and month-end; below it, white cards for Pay by Tuesday (count to pay, Move rows), Park, and To confirm (Paid/Missed), using Money's own buttons. Every suggested amount is a dotted-underlined button: a tap shows its "why" in a soft box under the row, a second tap hides it.
- Start-up screen (approved mockup, 18 Dec 2026): the hero pine with the logo, "Akhila Vrutta" and "Starting…" ("Slow network · still connecting" after 4 s) covers everything until the lock screen; the header, search and Dashboard never show behind it.
- Sync line (approved mockup, 18 Dec 2026): a full-width line under the header, hidden while everything is sent; --warn-soft "Waiting for network · N changes not sent yet" offline, --pos-soft "Syncing… N changes" after 10 s online, --neg-soft "Not synced for 2 hours · pull down to try now" after 30 min.
- Shared loan, the other person's page (approved mockup, 19 Dec 2026): the hero adds "Next: ₹X in Mon YYYY" under a hairline; then You gave (date, purpose, amount), Repayment plan (the next month, the whole plan folded in "Whole plan · N months"; tags Paid d Mon / Missed / Due in --pos/--neg/--warn soft), Missed (planned repayments in --neg; bank EMIs they paid, with "repaid d Mon"), then Payments.
- Insights › month › Everything planned: income into an account not counted as income sits in its own "Not counted as income" group after Income (21 Dec 2026), so the Income group adds up to the month's Income figure.
- Shared loan taken on the borrower's behalf (hybrid; approved mockup, 21 Dec 2026): the lender's hero shows the full amount owed with a breakdown under a hairline (bank loan left · you gave · EMIs you paid, not yet repaid) and the next EMI; then "<Bank> loan in your name" (loan, interest, EMI on the Nth, term, left) and EMIs (latest four, older folded; tags Due / To repay you / Repaid d Mon / Paid by <first name>). No "Missed" for EMIs the lender pays: that's the arrangement.
- Big bills (approved mockup, 21 Dec 2026): Move money on the reserve's account lists Free, Big bills and atoms as From/To, plus the main account as a To (a real transfer); a note under the amount says how this month's set-aside changes. A transfer into the reserve's account has "Count it as big-bills money" (all or part) beside "Make it a normal transfer". A big bill paid for more than the reserve held is asked for again over the months ahead.
- Big bills in Plan (21 Dec 2026): each bill's "a month" is from next month, from what's held now; the card adds "Next month (from what it holds now)".
- Moves inside a savings account (21 Dec 2026): listed in Transactions as "<Account>: Free → Big bills · inside <Account> · no money moved" (swap icon, muted amount) and as "Recent moves" (last 3, each with Undo) in the account's box on Banks; Undo only when the place it went to still holds it, otherwise the sheet says so.
- Secret key (21 Dec 2026): Admin › Privacy › Secret key. Once set, Admin is gone from Settings until the key is typed in Search (opens Admin; hidden again on leaving it). Loans with "Hide this loan" show as "Other loan" (no lender, not openable, name scrubbed from notes, out of Search) until the key is typed, and again after leaving Money; they're still counted everywhere.
- Chat photos and videos full screen (21 Dec 2026): black screen; top bar Back · who/when/"n of N" · Save · ⋮; the chat's photos and videos as a strip of thumbnails; bottom Reply · Save · Share · Delete. Pinch or double-tap to zoom (up to 5×), drag when zoomed, swipe or ← → for the next one, Esc closes. ⋮: Show in chat, Forward to another chat, Star, Rotate, Info (size, sent, seen by), Delete for me / for both. Save and Share ask first ("a readable copy goes outside the private space"). View-once: zoom only — no Save, Share, Forward or Star. Starred messages show a copper ★ before the time.
- Cashback in "where the money goes" (owner, 2 Jan 2027): when only card cashback lowers the spending, the last line is "Card cashback", with "Already taken off your card bills" under it. Anything else that lowers it stays "Money back".
- Card statements (owner, 22 Dec 2026): only real payments (money moved in) reduce Payable. Refunds and cashback lower what's owed and count towards the next statement; the card's line reads "Bill ₹X on <date> · paid ₹Y · refunds ₹Z (next statement) · unbilled ₹W".
- Recent moves (22 Dec 2026): folded at first as one row "Recent moves · N ›"; tap to open (chevron turns), stays open across redraws until tapped closed.
- Big bills, later months (22 Dec 2026): Insights' later months and Plan's "Next month" are one figure — worked out as next month would see it (this month's set-aside taken as done, bills due this month paid and come round again).
- Records › noting with times (approved mockups, 22 Dec 2026), general words only (the owner names things): a routine item can "Note an amount each time" ("Counted in" his word) and "Note together" (per time: another item's time of the same name, and a value asked before). A Values field can have "Planned checks" (his own names, chips with ×) with "Remind … after <item · time>, N hours", and show in Habits. Tapping such a pill (Habits, Home, or the item's pills on its heading) opens a sheet: the time chips on top, a row per thing (tick, amount with its word and "last N", time), the value before, Date, Save/Cancel(/Delete), then "Skipped this one" folding out reason chips (Forgot, Not at home, Unwell, Ran out, Other). A pill shows what was noted ("Lunch · 8 u", "142", "skipped").
- Records › Day · Week · Month (a name's page button, only once something is noted with times): a segmented control; "Add a past day" and "Save as PDF" links; Day: a card with ‹ date ›, the timeline (the main value as a copper line over the pine range band, values outside it in --neg; each heading's items as a lane of marks, coloured per item, with amounts), a key, and plain facts (times and gaps, never advice); then the list by time: done (value right, ▲/▼ outside the range), skipped · reason, ○ not noted (past days), due (today). Week/Month: three tiles (Checks noted N / M, In your range %, Times noted), the average day (dot = average, faint line = lowest to highest, usual times), then Checks and Times lists with readings, skipped and not noted. Nothing is ever filled in; averages use real readings only.
- Records › Add a past day: date (starts yesterday), a row per planned check (value, unit, time, Skipped) and per item time (amount or Done, time); blank = not noted; "Save and next day ›".
- Opening at once (approved mockup, 23 Dec 2026): the app opens on what the device has. If the cloud hasn't answered after 1 second, the sync line says "Updating… · showing 10:42am" (--pos-soft), or "No internet · showing 10:42am" (--warn-soft); it goes when the cloud has answered. Figures show normally meanwhile. Changes not sent yet come first on that line.
- Signed out on a device (approved mockup, 22 Dec 2026): when the device knows the account but Google has signed it out, the lock shows "Signed out on this device" (why, in one line), "Sign in with Google" (primary), "Then your passphrase as usual…", and "Use another Google account" (starts this device again). It never opens the old copy. If it happens while open, the sync line turns red: "Signed out · not syncing · showing 18 Dec" with Sign in; Settings › Account says "Not signed in on this device".

## Any text size (Phase 4, approved 23 Dec 2026)
- The app follows the phone's own text size; it has no setting of its own. `core/textsize.ts` measures it and sets `--ts` (the scale), `--cap` and `html.big`.
- Android multiplies **every** font size by it, also ones in `vw` or `cqw`: a size tied to a width divides by `var(--ts,1)`.
- Headline amounts are never cut off: `font-size:min(36px, calc(10.5cqw/var(--ts,1)))` inside a card with `container-type:inline-size`.
- `html.big` (large text, or a very narrow phone): what sat side by side goes one below the other, amounts and buttons under the text; names keep whole words, nothing gets "…".
- Labels that must fit side by side (the bottom bar) stop growing at 1.15: `font-size:calc(12px*var(--cap,1))`.
- While the keyboard is up, a sheet's Save and Cancel are at its top.
- `tests/e2e/layout.mjs` checks all pages at 1.3 and 2 times the text size, and typing in a form at those sizes.
- Home's money card: the balance on its own line, then "At month end" and "Spent this month", each with its amount at the right (below, if there's no room).

## One look everywhere (Phase 4, approved 23 Dec 2026)
- Side margin 16 px on every page: `main` gives it, `.wrap` adds nothing. Cards: one 1 px `--line` border, 16 px radius, no shadow. Dark `--line` is `#33443D`, so cards and plain buttons have an edge to see.
- Adding: the round + for the page's main thing; anything else is a full-width outlined `.btn.addw` ("+ Add loan"), or a small text button in a heading.
- The round + goes away while scrolling down; it's back on scrolling up, at the page's end and on a new page.
- A loan, card, property, EPF, PPF or NPS page has its own name and the back arrow in the header, and no Money tabs. A loan starts with a pine card: what's left, then EMI and end date as lines.
- The ₹ sign and paise are smaller, never faint (contrast 4.5 or more).
- Descriptions under Settings and More wrap; they never end in "…".

## Home, Money's tabs, Back and landscape (Phase 4, approved 23 Dec 2026)
- Home: greeting, the pine money card, Pay by Tuesday (each bill with Pay), To confirm (Paid / Missed), Also today, Habits, To do, Next up. A bill shown in a Money card isn't listed again below.
- Money's five tabs are icons with small labels, all in view on every phone. Other sections keep text tabs.
- Back: the page's own arrow, then Home, then (twice) closes the app.
- A phone on its side: the bottom bar is at the left; a section with tabs has no title row.

## The new design (Today, Money, Wealth, Life)
Approved 31 Dec 2026. It stays beside Sunrise for good: picked in Settings › Look, off by default, kept on the device
(`av.look` `design: "new"`). Pages are drawn place by place; one not drawn yet shows Sunrise's cards as white panels in the new
colours and type.
- **Where**: `html.sun.orb`, `/orbit.css` (`app/orbit/orbit.css`) after `/sun.css`. Parts in `app/orbit/parts.ts`, line icons in
  `icons.ts`, the frame in `frame.ts`. A drawn page is a `.o-pg`; `gather()` leaves it alone. Code asks `isNew()`.
- **Same figures**: a page's drawing takes its amounts from `calc/`, as Sunrise's does, and never adds up. Every amount shows its
  paise (`rs`, `signed`, `plain`).
- **Four places**, always in the same spot: a bar with the gold + on a phone, a rail from 900 px. A place's pages are its tabs.
  Bills and plan (This month, Regular items, Cash flow, Goals) and Insights (Month, Trends, By year, By home) have a second row of tabs under them,
  at the top of each of their pages (`row2`; owner, 1 Jan 2027): never links at the page's end. It scrolls sideways at large text.
  The gold + leads with the page's own add button.
- **One coloured panel** on a main page (the ring, a legend, a gold button), only on Today, Money, Wealth, Investments and Tax.
  Everything else is white panels on a light page. Endless movement stays, and rests while it's out of sight or with Lighter effects.
- **Colours**: ink #14163A, soft #565B7E, page #F5F5FC, links #4636D9. Each place takes one of six colours (`colors.ts`). Due amber,
  overdue and loss red, done green never change.
- **Type**: Anek Latin (`/fonts/anek.woff2`, OFL). At large text amounts and buttons go below the words; the ring keeps its size.
- **Words**: the app never sends money, so a button says "Mark paid", "Mark moved" or "Mark set aside", never Pay. Paid, Moved and Done are only for
  what's done (owner, 31 Dec 2026). Green, and a tick in a circle, mean done: a button or an empty circle still to press is never green.
- **Entries, the list first** (owner's pick, 2 Jan 2027): one row with the month, Search and Filters as round buttons (Filters shows how many are on), the kinds in a row that slides, then the list. On a phone the month's totals and "By category" come after the list; on a laptop they stay beside it. Clean up and Download are under More.
- **File it yourself** (approved 2 Jan 2027): the parts are ITR-2's, in its order, with "Income that isn't taxed" and "Questions"; the running year can be opened too ("Your return so far", under Tax). Words (an ISIN, a TAN, a date) have Copy like amounts. What only a paper knows is added on the part it belongs to. "Everything in one file" gives the Excel and PDF. Gifts are never in the tax, and the file says so.
- **Left in <bank> on <date>** (`endOn`) is the one name for the month's end, on Today, Money, Entries, Insights and By year. It's the main account's, the same figure as Today's, after the money his other accounts
  still need from it this month (`movesOut`, the moves the app asks for; owner, 1 Jan 2027). Insights counts only that account too (`calc/mainbank.ts`): what came
  into it, what left it (another account's bills as far as it sent the money), and what's left, so every page shows the same amount. A coming month starts
  with what was left before it; an old month with no bank lines says Not known; a shortage is red with a minus; loans and other moves have their own line.
  Wealth and Tax count every account. Months before it was the main bank count every account, as before.
- **Wealth** (`app/orbit/wealth.ts`): the net worth ring is owed out of owned; Investments is a ring with a piece for each kind, largest first, in the
  colour of its row. Loans shows what is owed now and after this month's payments, the second being net worth's figure.
- **Life**: its first page is a ring of today's habits, the week, what's coming up, then everything in Life. Household's appliances, vehicles and lists,
  and Calendar's family days, are pages of their own with a name and an arrow. A page's own add button is in the page, and first in the + menu.
- **Paise** on every amount, ".00" too, also in the parts not drawn again (`paiseAlways` in `core/money.ts`).
- **A bank's own page** (`bank.ts`, sums in `calc/inside.ts`): what its money is for always adds up to its balance. **Money for big bills**
  (`bigbills.ts`) uses Cash flow's own figures. **Update this month** (`updates.ts`, rule in `calc/updates.ts`) lists each source, what still needs its file first.
- **Pages with their own parts** (not drawn one by one) are wrapped by `views/pages.ts` in `.o-pg.o-one > .o-old`; Settings, Help, Profile and Family use
  `.s-sec`. Both put the heading above a white panel.
- **Forms and menus**: `openSheet` adds a round ✕ (`.o-x`). Title 22 px, labels 16 px, fields with 14 px corners, the main button gold, the others outlined,
  deleting in red outline. The + opens a list, each with a line saying what it's for. The page behind is darkened, not blurred.
- **Year in review** (`yearreview.ts`, sums in `calc/yearreview.ts`): By year's totals without the months to come. A line shows only when there's something
  to say, and this year is set against the same months of last year. Sunrise has it in its own parts (`sunReview`).
- **As filed** (approved 2 Jan 2027): once the tax office has accepted a return, its figures show on that year's page with the app's own below each where they differ, and the app's "about" figures step back. Losses it carries forward come off the next year's gains. Interest only the AIS knows is added under Other income and never touches a balance.
- **A tax year that has ended** (`taxfile.ts`, `calc/taxfile.ts`): the return's parts in the tax site's order, each saying what's missing. Copy gives whole rupees.
  A new year is offered only after its slabs are checked with the tax site.
- **Match with bank** (`app/orbit/match.ts`): eight steps, each with the same top panel (Step n of 8, its name, eight segments, one line, "App and bank differ by"), then
  its lists and one gold button. Between steps, a list of what's left. An entry kept near the statement's end is "Waiting at the bank" (`calc/bankmatch.ts`).
- **Advisor** (`app/orbit/advisor.ts`): the month's check-up in short (Good / Have a look), quick questions, then the chat in one panel with its box at the end.
- **Settings** (`app/orbit/setpages.ts`, `moneyset.ts`): one list of places, each its own page; a step (a passphrase, deleting) opens in the
  page, not over it. The user ID stays hidden until tapped. **Help** (`help.ts`) uses the new places' names. **Search** (`searchui.ts`).
- **Habits** (`habitpages.ts`): Statistics opens on the best run; Your week is a line of marks a habit: a tick done, a ring not done, a dash a day off.
- **Records** (`records.ts`): a visit list is what's next, then the past ones; a detail is its small label over its bold answer; a place
  says its visits, and its address and number wait until it's opened (Call is on the row).
- **A person's, home's or policy's papers** (`docs.ts`, `newPapers`): how many main papers are in place, what's still to add (Add, Not
  needed), those in place with a green tick, then what isn't needed. An ID number stays hidden until Show number.
- **An appliance's own page** (`household.ts`, `newAppliance`; `#/household/appl/<id>`): its warranty, its repeating jobs, then all that was
  done to it and what that came to (`serviceOf` in Household's `data.ts`). A service without a cost says so; it is never called free.
- **A detail's pin** (Records): its own switch; until it has been used, a detail follows its heading's pin.
- **Messages** (`messages.ts`): the line under the title shows only while something isn't sent, and says it in plain words. A page that breaks
  says so with Try again, and what broke still goes to Admin's errors.
- **A habit's own page**: its streak, then its month (a tick under each day done), what can be done, then the look back.
- **Admin, the plan page, the activity log** (`admin.ts`): Admin says what's wrong first. Emails show only when a person is opened.
- **Lock** (`core/lock.ts`): the same forms in both looks; only the picture and colours change. **Chats**: the PIN is six dots; the list
  never shows a message, since each chat has its own PIN; your own messages are light violet.
- **Back** (1 Jan 2027, `app/core/steps.ts`): the arrow, the browser's Back and the phone's Back return to the page this one was opened
  from; a page opened straight from its address uses its fixed parent. Going up to a parent never leads back down.
- **Say what a total covers** (1 Jan 2027): a figure for the month's end, with what's still due, or for one account says so beside it, and
  money left from the month before has its own line. A graph over months has "See every month" under it, with the table. An old card bill shows
  the day it was really due.
- **Check**: `tests/e2e/newlook.mjs`, the longer jobs in `newflows.mjs`, Life in `newlife.mjs`, Admin in `newadmin.mjs`.

## Keyboard and screen reader (Phase 5, approved 23 Dec 2026)
- A sheet takes the focus, keeps Tab inside, and gives the focus back to its button when it closes (`openSheet` does this).
- One main heading a page (the title bar's); a section heading is level 2 (`<h3 aria-level="2">` in a `.sh` row).
- Every button has a name to read out, an emoji one through `aria-label`. No control inside another: a tappable row with its own button makes the row's name the button.
- `tests/e2e/layout.mjs` checks these, and `scripts/looks.mjs` shows which screens a change makes look different (the `looks` download of a CI run).
