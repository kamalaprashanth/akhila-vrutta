# Security

What protects the data, and what was decided (25 Nov 2026, with the owner).

## In place
- End-to-end encryption: AES-256-GCM with a data key; the key wrapped by the passphrase, derived with Argon2id
  (128 MB, 3 passes, 1 lane, 16-byte salt, 32-byte key; about a second on a phone). Older PBKDF2-SHA256 locks
  (600,000 rounds) still open and are re-wrapped with Argon2id at the next passphrase unlock; backups carry their
  lock, so old ones keep opening. Argon2id is hash-wasm 4.13.0 (MIT), vendored in `app/vendor/hash-wasm` and built
  from its C source with clang 18 (`scripts/build-hash-wasm.sh`), checked against the published test vectors.
  The CSP allows WebAssembly ('wasm-unsafe-eval') for it. Firestore and Drive hold only ciphertext; the rules
  refuse anything else (`firestore.rules`, including the shape of the passphrase lock).
- Any Google account may sign up (since 26 Nov 2026); each reads and writes only its own home, a family space it belongs
  to, and what was sent to it (`firestore.rules`). Web and Family need a purchase, written only by the functions; Claude
  needs the owner's switch (`aiAccess`); Admin actions check the owner's account on the server.
- Web headers: strict CSP, X-Frame-Options, HSTS, nosniff, Referrer-Policy, Permissions-Policy (`firebase.json`).
- The site and the Android app carry their own copy of the Firebase SDK (`scripts/firebase-sdk.mjs`), so the page
  loads no script from Google's CDN; the CSP's script-src allows only the site and Google sign-in.
- Passphrase strength meter when choosing or changing it (`app/core/strength.ts`); weak ones are refused.
- After 5 wrong passphrases on a device: a wait (30 s, doubling to an hour) (`app/core/attempts.ts`). This slows
  guessing through the app only; offline guessing is slowed by the rounds and the passphrase's strength.
- Android: release WebView not debuggable, backups off, fingerprint key in the Keystore (invalidated on a new
  fingerprint), FLAG_SECURE (blank in recent apps, no screenshots), FileProvider limited to the camera's Pictures
  folder and cache/share.
- No bank account or folio numbers beyond the last 4. ID numbers in Documents (Aadhaar, PAN, PRAN, passport…) are kept in
  full, encrypted, hidden until tapped (owner's decision, 27 Nov 2026). Notifications name things, never amounts.
- The Android app's pages carry the same CSP as the site, in a meta tag (`scripts/app-csp.mjs`, 23 Dec 2026).
- What a shared loan sends is checked before it becomes income (`goodPay`); imported files are tidied (`tidy`).
- Deleting the account and downloading the Emergency Kit ask for the passphrase. Signing out also removes Firestore's own
  encrypted copy, at the next start.
- Someone removed from a family space can't rejoin with an old invite (`removed` on the home, 23 Dec 2026).
- Build tools, GitHub Actions and the release's Firebase tools are locked to exact versions (`package-lock.json`,
  `tools/`, commit SHAs in the workflows).

## Secret Key (owner's design, 25 Nov 2026)
- 128 random bits made on the device, written as `A1-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXX` (Crockford base32, 2 check
  characters catch typos). With it on, the passphrase key and the Secret Key are mixed with HKDF-SHA256 (salted with
  the wrap's salt) before opening the data key: the cloud's wrap (`sk: 1`) opens with neither alone.
- Each device keeps a copy (IndexedDB) after it's typed once; fingerprint and "stay unlocked" don't need it. A new
  device, a device that hasn't seen it, restoring a backup made with it on, changing the passphrase or turning it
  off there: the Secret Key is asked for (typed, or scanned from the kit's QR where the browser can read QR codes).
- Emergency Kit: a one-page PDF made on the device (`app/core/kit.ts`, QR by qrcode-generator, MIT, vendored).
- Settings › Secret Key: turn on (key shown, kit, confirm the last 4, passphrase), download the kit again, turn off.
- Backups made before it was turned on still open with the passphrase alone, and backups made before a passphrase change
  still open with the old one: changing it offers to replace the ones in Drive (23 Dec 2026).

## Decided against
- Root detection and certificate pinning: little gain with end-to-end encryption; pinning breaks on Google's
  certificate rotation.
- An in-app TOTP code: the passphrase is already the second lock after Google sign-in. Instead: 2-Step
  Verification (Authenticator or a passkey) on the Google account.

## App Check (enforced on Firestore since 3 Dec 2026, and on the functions)
- Providers registered: reCAPTCHA Enterprise for the website (site key
  made by the owner, domains kp-akhila-vrutta.web.app and .firebaseapp.com), Play Integrity for the Android app
  (Cloud project linked in Play Console by the owner).
- Website: `initializeAppCheck` with ReCaptchaEnterpriseProvider (APP_CHECK_SITE_KEY at build). Android: a
  CustomProvider asking our plugin (`AkhilaNative.appCheckToken`, Firebase App Check + Play Integrity natively,
  with the Android app's id and key read from Firebase in CI, never committed). Failures are only logged.
- Firestore: turned on or off with `.github/workflows/app-check.yml`. Functions: `APP_CHECK` in
  `functions/.env.akhila-vrutta`. The GitHub APK doesn't pass Play Integrity: install from Google Play.

## Known limits
- Hidden loans, the Admin secret key and the chat's word and PIN hide things on the screen; they aren't extra encryption.
- The chat's security code isn't remembered, so a later change of someone's key isn't warned about (needs a design).
- Record names are scrambled only in a person's own home, not in family spaces and chats.

## Next
- A professional penetration test once the app holds documents.
- Parked by the owner: an Authenticator (TOTP) or passkey check before a new device may read the data.

## Claude (Advisor, Read with Claude)

The only places where data leaves the device readable, and only when the person asks. Switched on for the
owner (OWNER_UID) and for accounts given `aiAccess/{uid}` = `{ on: true }` by hand in the Firebase console;
the app can't write that collection. `aiStatus` tells the app; it shows the Advisor and "Read with Claude"
only then, and askClaude refuses everyone else. Settings › Privacy & security mentions Claude only when it's on.

## SBI's dollar rate (30 Dec 2026)

US stocks need SBI's TT buying rate for many dates. The rates up to a release are in the app (`calc/sbi.ts`); for later days
it reads one public file from raw.githubusercontent.com (`ui/sbi.ts`, allowed in the CSP's `connect-src`). It is a plain
download of the whole list: no dates, amounts, account or sign-in are sent. When it can't be reached, the last known rate is used.
The broker's PDFs are read on the device and aren't kept; the name and account number in them are never stored. The CA's Excel and
PDF are made on the device and leave it only through the share sheet.
