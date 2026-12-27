# Accounts (open to everyone since 26 Nov 2026)

- Anyone signed in with Google may create their own home (`firestore.rules`: `allowed()` is any signed-in
  account). A home is readable only by its members; nobody can read another account's home, key or records.
- First run: a welcome (what the app is, privacy, Terms and Privacy policy links, Continue with Google), then a
  passphrase, then the Secret Key: the Emergency Kit must be downloaded and the key's last 4 characters typed
  before going on (can't be skipped), then how the device unlocks.
- Settings › Account: first name only (never the e-mail), the user ID (copy, to ask the owner for Claude),
  Delete my account and data: the app deletes the encrypted files and backups in the person's Drive, then
  `deleteAccount` deletes every home they own (all records), their membership elsewhere, their account records
  and their sign-in. Google Play requires this.
- Settings › Admin (only the owner, OWNER_UID): accounts, active this week (from `seen/{uid}`, written by
  aiStatus at each unlock), Claude questions today; Claude access by user ID with a name only the owner sees
  (`adminAiList`, `adminAiSet` → `aiAccess/{uid}`). Counts only, never data.
- The owner's US ticker list (`priceWatch`) stays owner-only: the daily price job has a small free quota.
- `static/privacy.html` (/privacy) and `static/terms.html` (/terms) are linked from the welcome screen. They
  need the support e-mail filled in before the Play listing.
- App Check: Settings › Admin shows whether this device's calls carry a valid App Check token. Enforcing:
  Cloud Firestore through the "App Check" workflow (Actions › App Check › Run workflow › ENFORCED; UNENFORCED
  undoes it), the functions (askClaude, admin) with APP_CHECK=enforce in functions/.env.akhila-vrutta.
  aiStatus and deleteAccount are never refused for App Check (account deletion must always work).
- Not done yet: per-account storage limits.

## Dividends and the stock they came from (26 and 27 Dec 2026)
- As income in a Dividends category: `txns.divOf` is the stock picked ("" = not linked); without it, `clearMatch` links it when the note names exactly one holding.
- A US one kept in dollars: `settings` `udiv:<id>` { hold, date, usd, usTax, rate }; no balance changes. Tax counts usd × rate, with credit for the US tax.
- Both show on the stock's page (`stockDivs`), under Dividends and their stocks, and in Tax › Interest and dividends. The stock's form under Invest links there.
- Insights › Tax (`taxHub`) is the way in to all of it; search finds the pages by name.

## Match with bank (27 Dec 2026)

- Accounts › Banks › Match with bank statement. `ui/bankfile.ts` opens the file on the device (PDF, .xlsx, old .xls, CSV or text), `calc/bankread.ts`
  turns it into lines (money in or out comes from the running balance), `calc/bankmatch.ts` matches and works out the writes, `views/bank.ts` draws it.
- A matched entry carries `bank: { [accountId]: line key }` (several keys on lines of their own when a loan or SIP entry covers several).
- `settings`: `bankdraft:<account>` { lines, ch } while checking (dropped on save), `bankdone:<account>` { to, stamp, was, add } for Undo, `bankcats` { cats } the category
  remembered for each shop.
- Lines before the account's starting balance are added as `hist`, so today's balance never moves. Nothing is saved unless the balance on the statement's last day is the bank's.

## Get help from Claude (27 Dec 2026)

- Website only, for the owner: Match with bank › Get help from Claude. The Android build gets `views/claude.off.ts` instead (scripts/build.mjs). `views/claude.ts` draws it, `calc/hidewords.ts` hides, `calc/claudefile.ts` makes the Money copy and reads
  what comes back. Nothing is sent: the statement is read in the browser and both files are downloads.
- What's typed is kept in memory only and becomes "Hidden". UPI IDs, phones, references and long codes are taken out. A name not known as a shop is a person ("Person 1"); the page
  lists everyone hidden and every word still readable, so a wrong guess is a tap to put right.
- The Money copy is built from a short list of fields (entries of this tax year, names of accounts, categories and loans, balances) and tells Claude the format to answer in.
- `settings`: `claudehelp` { v } who the numbers stand for and each statement's last balance, `claudedone` { stamp, was, add } for Undo. Both, and bank checks, stay out of the check-up copy.
- The answer is a list of changes (edit, split, add, remove), never a whole backup. An entry changed since the copy was made is left alone; an account that wouldn't equal its bank is
  held back with everything that touches it; new entries have fixed ids, so the same file twice adds nothing.
