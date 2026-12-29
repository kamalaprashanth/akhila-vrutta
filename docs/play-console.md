# Google Play: going to production

Drafted 10 Dec 2026 for the owner. Check each answer against the Play Console wording on the day you fill it in;
Google changes the forms from time to time.

## 1. Closed test (start first: it can't be shortened)

- Personal developer accounts made after 13 Nov 2023 need a closed test with at least 12 testers opted in for
  14 days in a row before production access.
- Make a closed-testing track, add the testers' Google accounts (a Google Group is easiest), share the opt-in link.
- Ask them to use it for real: Money, Habits, Documents, a shared loan. Feedback: Settings › About › Send feedback.
- Keep them opted in for the whole 14 days; one dropping out restarts nothing, but the count must stay ≥ 12.

## 2. App content

| Form | What to answer |
|---|---|
| Privacy policy | `https://kp-akhila-vrutta.web.app/privacy` |
| Account deletion | Web link: `https://kp-akhila-vrutta.web.app/delete-account`. In the app: Settings › Your account › Delete account (immediate). |
| Ads | No ads. |
| Target audience | 18 and over. |
| Content rating | Utility / productivity; no violence, gambling, user-generated public content. The private chat is between invited people only (not public). |
| Financial features declaration | The app is a personal finance tracker: the user records their own transactions, budgets, loans and investments. It does not move money, give loans, hold deposits, trade, or offer crypto. Choose the option for apps without these financial services (personal budgeting/tracking only). |
| Health | The Play build has no Health area (it's website-only). |
| Government apps, news, COVID | Not a government app, and not affiliated with one. "Get from EPFO" and "Get from Protean" are shown only on the owner's own account (from 29 Dec 2026). |

## 3. Data safety (draft)

Everything a user enters is encrypted on their device (AES-256-GCM) before it's sent; the server stores ciphertext
it can't read. Google's help page says how end-to-end encrypted data is to be declared; check it, then declare:

| Data type | Collected | Shared | Why | Notes |
|---|---|---|---|---|
| Name, email address | Yes | No | Account management | From Google sign-in. Email is never shown to other users. |
| User IDs | Yes | No | Account management, app functionality | Firebase account ID. |
| Financial info (user-entered) | Yes, encrypted end to end | No | App functionality | Transactions, balances, loans. Only bank account numbers' last 4. |
| Photos and videos, files and docs, audio | Yes, encrypted end to end | No | App functionality | Documents, private chat media, voice notes. Files live in the user's own Google Drive. |
| Messages (private chat) | Yes, encrypted end to end | No | App functionality | Only between invited people. |
| Purchase history | Yes | No | App functionality | Which plan was bought (Google Play Billing). |
| Crash logs, diagnostics | Yes | No | Analytics (app stability) | The message and code location only; no personal data. |
| Device or other IDs | Yes | No | App functionality | Push notification token, only if notifications are on. |
| Approximate/precise location, contacts, SMS, call logs | No | | | |
| UAN, PRAN and their passwords | No | No | | Only on the owner's own account: kept only on the phone, sent only to EPFO's and Protean's sites. No user is asked for them. The same holds for the PAN that opens his Zerodha contract notes: it stays on the phone and is sent nowhere. His own Kite API secret is on the server, locked with a word only his phone has. SMS stays "No": the app has no SMS permission. |

- Data is encrypted in transit: **Yes**.
- Users can request deletion: **Yes** (in the app and the web link above).
- Data collection is required for the app to work (accounts); optional parts: notifications, documents, chat.

## 4. Permissions the app asks for

| Permission | When | Shown reason |
|---|---|---|
| Camera | Scanning a document; the owner's own photo at the private PIN and activity log | Owner-only features carry an in-app notice; Google may question these: if they do, leave them out of the Play build |
| Microphone | Recording a voice note in the private chat | A sheet explains it before Android asks |
| Alarms & reminders (`SCHEDULE_EXACT_ALARM`) | A habit or to-do set as an alarm rings at its minute | The phone's own setting, opened only when an alarm is chosen; without it alarms are near the minute |
| Start after a restart (`RECEIVE_BOOT_COMPLETED`) | Sets the reminders again | None |
| Notifications | Reminders, chat and request notifications | Android's own prompt (Android 13+) |
| Fingerprint | Unlocking | Android's own prompt |

## 5. Store listing

- App name, short description (80 characters), full description.
- Icon 512×512, feature graphic 1024×500, at least 2 phone screenshots (new look: Home, Money, Habits, Documents).
- Category: Finance. Contact email: akhilavrutta.support@gmail.com. Website: kp-akhila-vrutta.web.app.

## 6. Before you press Release

- Pre-launch report (Play's test phones): fix anything it flags.
- Android vitals: crashes and ANRs below Play's thresholds.
- The release notes say what's new.
