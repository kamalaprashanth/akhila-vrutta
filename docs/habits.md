# Habits

Its own tab (`app/modules/habits/`), drawn with Money's look. Agreed with the owner on 25 Nov 2026.

## Kinds
- **Done / not done**: tick it; optionally only on chosen weekdays (other days are skipped, not missed).
- **Amount**: − / + towards a daily target (8 glasses); done when the target is reached.
- **Times a week**: tick on any days; the week is met at the target.
- **Avoid**: every day is clean unless marked **Slipped**; the streak is days since the last slip.
- **A set number of days** (on done / amount habits): every day until it has been done that many days. A missed
  day moves the finish on by a day. When reached: "What next?" offers **Carry on daily** (it becomes an everyday
  habit, its days so far its streak) or **Finish** (kept under Stopped or finished).

## Data (`data.ts`, encrypted like everything else)
- `habits`: name, icon, kind, target/unit, days (0 = Monday), start, goal, completed, stopped, order.
- `habitLog`: `<habit>_<day>` → `v` (1 done, the amount, or 1 = slipped for avoid). No record: not done / clean. `off`: a
  day off and why (v is 0). `note`: a few words about the day.
- `repeat` (24 Dec 2026): `month` (days, `last`), `nth` (2nd Saturday; -1 last), `year` ("08-14"), `every` n days, `cycle` on/off.
  `late`: a missed one can be done until the next is due. `per`: so many times a month or a year instead of a week.
- `past`: the rules (kind, target, days, repeat, late, goal) before the current one, each for the days before its `until`.
  `ruleOn(h, day)` gives the one that judges a day; always use it, never `h.target` or `h.days` for a past day.
- `habitPrefs/prefs`: `nudge` "HH:MM" ("" = off; 21:00 when not set).

## Counting
- Streaks: days in a row over the days it's asked for; today not ticked yet doesn't break it. Weekly: weeks in a row.
- Week score (Monday to Sunday): done ÷ asked for, today left out until done; a weekly habit is asked its target
  spread over the days gone (so midweek isn't counted against it), extra times don't pass 100%.
- A day off is neither done nor missed: it doesn't break a streak or add to one, isn't in the score, and moves a set number of
  days on. "All my habits" leaves out habits with times (from Records: a tablet has no day off).
- A day a month doesn't have (31 in November) is left out that month; 29 Feb falls on 28 Feb in other years.
- Ticking: any day of this week or last week from today's list; older days from the habit's 6-month calendar.

## Evening nudge (`habitNotes`, via `app/core/reminders.ts`)
One phone notification at the chosen time for each of the next 7 days, only when something is left that day:
"2 habits left for today". Never names the habits. Avoid habits need nothing; weekly ones only when the rest of the
week needs every day.

## Tests
`tests/unit/habits.test.ts` (streaks, set number of days, score, nudge), `tests/e2e/hbflow.mjs` (phone and
laptop on a fixed day), and the cloud step (habit and tick stored as ciphertext, kept through a re-import and reload).
On the Android emulator: a reminder at its minute, Done and In 10 min tapped on it, a ringing alarm, the widgets, the timer away.
Not tested by CI: a real phone (its battery saver, its sound, after a restart).

## To-dos, groups, checklists (Part 2, 24 Dec 2026)

- To-dos are `hhItems` with `list: "todo"`: the one list Home and Household › Lists show too (`habits/todos.ts`). Added fields: `by`
  (the day is the last one), `imp`, `group`, `order`, `icon`; repeating: `rep` with `days`/`repeat`/`from`, `due` always its next
  day, `last` when it was last done, `was` what the tick replaced (to take it off). `doneOn` on a repeating one comes from a phone
  with an older version and is read as done that day (`settled`).
- To-dos never count in the score or a streak.
- `habits`: `imp`, `group`; kind `steps` with `steps` [{id, t}], `need` all/some/any, `target` = how many make it done. The day's
  record keeps the ticked ids in `s`. Changed steps count from today; earlier days keep the target they had.
- The order is `order` on the record, important ones first. Hold (450 ms) then move drags; let go without moving opens the day.

## Reminders, alarms, timer, widgets (Parts 3 and 5, 25 Dec 2026)

- `remind` on a habit or to-do: `times`, `days` (weekdays, none = all), `loud` (an alarm), `before` (a to-do: so many days before
  as well). `habitPrefs.hide`: reminders say only "A habit is waiting". `habitLog.m`: minutes timed that day; `timer` on a habit.
- `habits/alerts.ts` (`phonePlan`) works out two weeks of reminders, the nudge and the widgets' numbers; `habits/phone.ts` hands them
  to `HabitPhone.java` after any change (1.2 s later). Reminder words are in the app's own storage, not encrypted: the phone needs
  them while the app is locked. Widgets get numbers and ids only. Signing out clears it (`forgetDevice`).
- HabitPhone sets one alarm at a time (one for the next loud one) and again after a restart, an update or a changed clock.
- Done / Day off on a reminder is kept as a "tick" on the phone and saved at the next unlock (`tapOps`); the nudge and the widget
  count it at once. A tick made on another phone or the website is known here only once the app has opened.
- Alarms: the exact minute only with "Alarms & reminders" on (asked when an alarm is chosen); they ring up to 5 minutes, then stay
  silently. No full-screen page (owner, 1A, 25 Dec 2026).
- Timer (`timer.ts`, `timerpage.ts`): only clock times are kept (`av.habitTimer`), so leaving or locking loses nothing. The end rings
  from the app when it's on the screen, else from the phone. At its end it ticks; stopped early it saves only the minutes.

## Statistics, look back, Fill in from Money (Part 4, 25 Dec 2026)

- `habits/stats.ts`: `tally` (done and asked for between two days; a week of a weekly habit counts once, in the period it ends in),
  `statsOf` (the page), `weekOf` (the look back; offered on the list from Sunday 5 PM to Monday). Nothing worked out is stored.
- `habitPrefs`: `challenge` {h, n}; `note_YYYY-MM` {text}; `tip_<Monday>` {off} once the tip is taken or refused.
- `fill` on a habit to avoid, a tick or so many times: {cat, from}. `logsOf` adds a slip or tick for each day from `from` with a spend
  (`txns`, type expense) in that category of Money's or one under it. It's read, not written, so a deleted entry undoes it. A day set
  by hand to nothing keeps a record with `set`, which wins over Money. Amounts are never read.

## Pausing, and how long (approved 26 Dec 2026)
- `pauses: [{ from, to? }]` on the habit; no `to` = until it's resumed. Paused days are read like days off (`isOff`), so the days in a row, scores,
  statistics, reminders, nudge and widgets all leave them out; a day it was done on while paused still counts. Money fills nothing in on them.
- Paused habits leave the day's list and count and show under "Paused"; they come back by themselves. Never for ones with times from Records.
- From an earlier day (27 Dec 2026): any day since it started. One already over goes through `pastPause`, which leaves the other pauses alone.
- `ends`: its last day (Till a date, or Some days that keep their end date). `goal`: a set number of done days, a missed one adds a day.
- After the last day (or the goal) it asks What next: carry on, 10 more days, finish. The gap until you choose is kept as a pause, so nothing is missed.
