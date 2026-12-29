# The Android app

The same site, packed into an Android app with Capacitor (`mobile/`). It ships no npm package at run time:
the web code calls the native side through `window.Capacitor` (`app/core/native.ts`).

## What the phone adds
- **Google sign-in** through Android's account picker (Credential Manager), since Google blocks its sign-in
  page inside apps. The ID token becomes a Firebase sign-in with the web SDK. Client: `mobile/google-client.json`
  (the project's web OAuth client; public).
- **Fingerprint unlock**: a 32-byte secret, encrypted under an Android Keystore key that only a strong
  fingerprint opens (never the phone's PIN) and that Android deletes when a fingerprint is added. It wraps the
  data key exactly as the WebAuthn secret does on the web. A deleted key: the app asks for the passphrase, then
  offers fingerprint again. Plugin: `mobile/android/app/src/main/java/in/kp/akhilavrutta/AkhilaNativePlugin.java`.
- **Bill reminders** (`app/modules/money/ui/phone.ts`): only for what's still to pay in the plan (not paid, skipped, missed or used up;
  27 Dec 2026). They're replaced 3 seconds after a change, or at once when the app is left. 9 AM the day before and on the due day, for bills,
  card dues, EMIs and SIPs, names only (no amounts), the next 45 days, rescheduled after every change.
- **Back**: closes an open sheet, then goes back a page; at Overview, twice within 2 seconds closes the app.
- **Auto-lock** after a minute away (choosing a file also leaves the app briefly).
- **Offline start**: the app carries the pinned Firebase SDK in `/firebase` (`mobile/prepare.mjs`).

- **Get from Protean** (approved 29 Dec 2026, mockups 49 to 54; only the owner, only this app: Money › Accounts › NPS; only for NPS accounts kept by
  Protean, not KFintech or CAMS): Protean's own NPS site, worked behind the app's screens the way EPFO's is (below), with the same plugin
  calls and `site: "nps"`. `ui/npssite.ts` has the steps and sheets, `res/raw/nps_drive.js` works the page (its names and addresses are
  Protean's as of 29 Dec 2026: when it stops working, look there first), `views/npsyears.ts` is every year's payments.
  - The PRAN and password have a key of their own, kept and wiped as EPFO's are. Only Protean's address over https opens.
  - Nothing on Protean's page calls its captcha that, so `nps_drive.js` finds it by its size and place beside its box; when it isn't a picture
    that can be handed over, the app photographs that part of the hidden page (`box`, `epfoPhoto`).
  - **The captcha is always typed by a person.** A wrong password stops at once; an answer that could be either gets one more go.
  - The statement is read from the page, not a PDF: every year since joining the first time, then this year (and a past year once more, if it was last read before 15 April after it ended).
  - Payments are matched with entries from 1 April 2026 (`MATCH_FROM`); older ones are history. A year whose units × NAV doesn't make the
    value beside them still gives its payments, but never changes the units.
- **Kite from his email** (approved 29 Dec 2026, mockups 55 to 63; the email part only the owner, only this app: Money › Accounts › Kite).
  Zerodha emails each deposit, each day's contract note (locked with the PAN) and the wallet's weekly statement. `ui/kitemail.ts` finds them
  in Gmail, the bin too (he deletes them; Gmail empties it after 30 days), `calc/kite.ts` reads and matches them, `views/kite.ts` has the pages.
  - Every step is an event with Zerodha's own figures (settings record `kite`), linked to one entry. Entries are added by themselves only from
    the wallet's first day in the app; a near miss is asked. Undo and Edit are kept: the next look never changes them back.
  - The wallet's statement is the last word on charges. Nothing is taken from a paper whose figures don't make each other.
  - The PAN is on the phone only, sealed with the data key. No Kite password, no key, no orders.
  - Zerodha's terms don't allow robots, so Console is only a window (`EpfoWeb.KITE`): he signs in and taps Download, the app takes the file.
    It never fills in, presses or reads anything there. Console's real download hasn't been seen: if it fails, download in Chrome and Load file.
- **Today's prices with his own Kite key** (approved 29 Dec 2026, mockups 64 to 67; only the owner, only this app). Kite Connect's free Personal
  key. `ui/kitekey.ts` keeps the key and a random lock on the phone, sealed; `functions/kite.js` keeps the secret in `kiteKey/{uid}`, sealed with
  that lock (no app can read the document), so neither side can use it alone. He signs in on Kite's page in a window (`EpfoWeb.KITEIN`); Kite's one-time
  word comes back to `/kite`, which is caught and never opened. The server then asks for `/trades`, `/user/margins/equity` and `/charges/orders`
  only, and ends the sign-in. Nothing is stored there. Entries are the same events as the email's: the night's note makes the charges final.
  Not tested with a real key.
- **Dividends from Console's file** (approved 29 Dec 2026, mockups 68 to 71; anyone, also on the website): `calc/kitediv.ts` matches each with an
  income entry as things stand, so nothing is written but his own choices. For tax the full amount counts once. The real file hasn't been seen:
  the columns are found by name, and a line whose shares × rate isn't its amount stops the whole file.
- **NPS from his email** (approved 28 Dec 2026, mockups 31 to 35; only the owner, only this app: Money › Accounts › NPS). Protean emails a
  locked statement each month. `ui/npsmail.ts` finds it in Gmail (`gmail.readonly`: Google has nothing smaller), opens it here and
  `calc/npsstmt.ts` reads it; units count only when units × NAV makes the value printed beside them.
  - Gmail is asked for one sender's emails and nothing else, straight from the phone; no email or statement is kept or sent on.
  - The statement's password is in this device's store, sealed with the data key; "remove from this device" deletes it.
  - Once a day it looks by itself, `quiet`: Android gives a token only if Google wouldn't have to ask. Any problem waits on the NPS page.
  - The Google Cloud project needs the Gmail API on. The app isn't verified for this permission (it is for one person), so Google warns.
    Never offer it to other users without Google's verification.
  - A layout it doesn't know changes nothing and gives a report with the figures and names masked (`masked`).
- **Get from EPFO** (approved 28 Dec 2026, mockups 15 to 22, 36 and 37; for everyone on 28 Dec 2026, only the owner again from 29 Dec 2026, only this app: Money › Accounts › EPF): EPFO's own passbook
  site, worked behind the app's screens. `ui/epfofetch.ts` has the steps and sheets, `res/raw/epfo_drive.js` works the page (its names and
  addresses are EPFO's as of 28 Dec 2026: when it stops working, look there first), `EpfoWeb` and the plugin's `epfo*` hold it.
  - The UAN and password are kept only on the phone, under a Keystore key that a strong fingerprint opens and a new fingerprint wipes;
    they go from the plugin into EPFO's page and never back to the app's. Not synced, not backed up, gone with "remove from this device".
  - **The captcha is always typed by a person.** The app shows the picture and never solves it. The OTP comes from Android's one-message
    box (SMS User Consent, no SMS permission) or is typed.
  - A wrong password is tried once, then the saved one is deleted. Only `*.epfindia.gov.in` over https opens; certificates are always checked;
    cookies and storage go at both ends. EPFO gives each file once only, so the app makes that one request itself.
  - Only what can be new is fetched (`yearsFor`). EPFO lists this year and last; older ones stay as loaded from PDFs. The way round is
    EPFO's page in a window of its own (`EpfoActivity`), or Load PDFs.

## Build and release (CI, `.github/workflows/ci.yml`, job `android`)
1. The site built with `AV_MOBILE=1` (config gets `sdkBase` and `googleClientId`).
2. `mobile/prepare.mjs` copies it into `mobile/www`, adds the SDK, draws the icon and splash from the logo
   (`@capacitor/assets`).
3. A test app (Money test page, made-up data) and the app are built and run on an emulator (`tests/android`).
4. On `main`: the release key from Secret Manager (`android-keystore`) signs the APK, which is attached to a
   GitHub release `android-1.<run>`. Open the release on the phone and tap the `.apk` to install or update.

The key was made once by a one-off workflow (removed 23 Dec 2026: nothing needs it any more), which also registered the Android app and the key's SHA-1/SHA-256 with Firebase. Lose the key and the app can
only be reinstalled, not updated.

## Not tested by CI
A real fingerprint, real Google sign-in, notifications actually appearing, and anything on the real phone.

## Google Play (internal and closed testing)
Package `in.kp.akhilavrutta`. Each release on `main` also builds the Play bundle (`.aab`), attaches it to the
GitHub release, and sends it to internal testing and the closed test together (`scripts/play-upload.mjs`, rules in `scripts/play.mjs`, as the deploy
service account, which has "Release apps to testing tracks" in Play Console). Google reviews the closed test's; with Managed publishing off it then goes
out by itself. While a review is running nothing is sent, since Google would start that review over; `.github/workflows/play.yml` looks every hour and
sends the newest version (owner, 29 Dec 2026). The first release of the app
had to be uploaded by hand. Play App Signing: Google holds the app signing key; ours is the upload key.
Bill and other reminders use Android's normal timing (around 9 AM). Habits set as alarms (25 Dec 2026) use the exact minute once
the person turns on "Alarms & reminders" in the phone's settings (`SCHEDULE_EXACT_ALARM`; `USE_EXACT_ALARM` and full-screen alarms
are for alarm apps, so not used). See `docs/habits.md`.
Privacy policy: https://kp-akhila-vrutta.web.app/privacy
