# Fixes to include in the new design

The owner asked (31 Dec 2026) for these to go in with the new design (Today, Money, Wealth, Life), not before.
Tick each one off when it's built and tested.

- [ ] **Card page: days in one column, newest first.** On a laptop, Sunrise puts the days alternately in two columns
      (28 right, 27 left, 26 right), so an entry is easy to miss. Billed and Unbilled both. A working version is on this
      branch: `app/sun/group.ts` (`loose` leaves out sections with a `.dayhd`).
- [ ] **Card page: name the budget** an entry counts towards ("Broadband & mobile · Maintenance budget"), as Entries does.
      Also on this branch: `app/modules/money/views/card.ts`.
- [ ] **NPS: "this year" is too low.** `npsCalc().fyIn` (`calc/invest.ts`) adds up only entries of type `investment`, so
      payments kept as spending under an "NPS" category (older history), or missing from the app, are left out. The year
      heading in Contributions has the same fault (`views/nps.ts`).
      - Use the payments collected from Protean for that year (`holding.nps.years`), plus the owner's own newer entries that
        Protean doesn't show yet (`matchPaid` pairs them, so none counts twice). With no Protean year, keep today's sum.
      - NPS value, Invested and the entries themselves must not change.
      - Test: nine monthly payments in the year, seven of them kept as "NPS" spending, two as investments. All nine must
        count (today only two do). Not fixed yet; no code for it on this branch.

The current look stays too, with a switch in Settings, so check each fix in both.
