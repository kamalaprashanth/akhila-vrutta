/** Loading a US broker's monthly statements (approved mockups 87 to 89, 30 Dec 2026): what they say, what the dollars cost, anything bought out; then all of it at once, with Undo. */
import { esc } from "../../../core/dom.ts";
import { balances } from "../calc/accounts.ts";
import { MoneyData, num, type Paise, type Rec, type Txn } from "../calc/data.ts";
import { feeCat } from "../calc/insights.ts";
import { sbiRate } from "../calc/sbi.ts";
import { addMonths, depKey, depRate, monthsOf, OTHERS, putUs, readDivs, readUs, usCheck, usRec, usSite, work, type UsDep, type UsDiv, type UsIssue, type UsLine, type UsMonth, type UsRec, type UsSite, type UsTrade, type UsWork } from "../calc/us.ts";
import { money } from "../views/txlist.ts";
import { E, uid } from "./env.ts";
import { closeModal, field, openSheet, toast, val } from "./kit.ts";
import { on, TICK } from "./kitefiles.ts";
import { long } from "./npsset.ts";
import { pdfRows } from "./pdf.ts";
import { xlsxRows } from "./trades.ts";
import { sbiUpTo } from "./sbi.ts";

const N = (id: string): number => { const v = parseFloat(val(id).replace(/,/g, "")); return isFinite(v) ? v : 0; };
type Op = { c: string; r: Rec };
type Acc = Rec & { name?: string; type?: string; opening?: Paise };
type T1 = Txn & Rec & { hist?: boolean; toAccountId?: string };
export const usd = (v: number): string => `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const FULL = "January February March April May June July August September October November December".split(" "), month = (day: string): string => `${FULL[+day.slice(5, 7) - 1]} ${day.slice(0, 4)}`;
const n = (c: number, a: string): string => `${c} ${a}${c === 1 ? "" : "s"}`, row = (left: string, t: string, s: string, right = ""): string => `<div class="row">${left}<div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${right}</div>`;
const LOOK = '<span class="pill warn">Look</span>', kv = (...L: [string, string, string?][]): string => `<div class="kv" style="margin-top:0">${L.map(([a, b, s]) => `<span>${a}${s ? `<small>${s}</small>` : ""}</span><b>${b}</b>`).join("")}</div>`;
export const issueText = (x: UsIssue): [string, string] => x.what === "gap" ? [`A statement is missing: ${month(x.from || x.to)}${x.from && month(x.from) !== month(x.to) ? ` to ${month(x.to)}` : ""}`, `${usd(Math.abs(x.off))} ${x.off > 0 ? "came in" : "went out"} in between`]
  : x.what === "units" ? [`${month(x.from) === month(x.to) ? month(x.to) : `Between ${month(x.from)} and ${month(x.to)}`}: ${esc(x.sym)} changed`, month(x.from) === month(x.to) ? "Its lines don't say why. Check it against the PDF" : "Load the statements in between to see why"] : [`${month(x.to)} doesn't add up`, `By ${usd(Math.abs(x.off))}`];

interface Run { site: UsSite; rec: UsRec; was: UsRec | undefined; n: number; bad: number; work: UsWork; issues: UsIssue[]; pick: Record<string, string>; /** One payment opened from the page, not a load. */ one?: boolean }
/** Statements read but not saved yet, because a month between them is missing: the next files are added to them. */
const held = new Map<string, UsRec>();
export async function loadUs(files: File[], key: string): Promise<void> {
  if (!files.length) return; const site = usSite(key), M: UsMonth[] = []; let bad = 0, other = ""; if (files.some((f) => !/\.xlsx$/i.test(f.name))) toast("Reading the statements…");
  let divs: UsDiv[] | null = null, wrong = "";
  const X = files.filter((f) => /\.xlsx$/i.test(f.name)); if (X.length) {
    files = files.filter((f) => !X.includes(f));
    for (const f of X) try { const rows = await xlsxRows(f), v = readDivs(rows); if (v) divs = [...(divs ?? []), ...v]; else wrong = /Holdings/i.test(rows.slice(0, 3).flat().join(" ")) ? "the Holdings report" : /Total Trades/i.test(rows.slice(0, 3).flat().join(" ")) ? "the Trades report" : "another file"; } catch (e) { console.warn("us report", (e as Error).message); wrong = "a file the app can't read"; }
    if (key !== "ind") { toast(`${site.name}'s statements are PDFs. This Excel isn't one the app needs.`); return; }
    if (!divs) { toast(`That's ${wrong}. The one needed here is INDmoney's Dividends Report.`); return; }
    const base = held.get(key) ?? usRec(E().data(), key); if (!files.length) { if (base && Object.keys(base.months).length && !held.has(key)) divSheet(site, base, divs); else toast("Load the statements first, then the Dividends Report."); return; }
  }
  for (const f of files) try { const m = readUs(await pdfRows(f)); if (m?.by && m.by !== key) { other = usSite(m.by).name; bad++; } else if (m) M.push(m); else bad++; } catch (e) { console.warn("us statement", (e as Error).message); bad++; }
  if (!M.length && other) { toast(`That's ${/^[AEIOU]/.test(other) ? "an" : "a"} ${other} statement. Load it on ${other}'s page.`); return; }
  if (!M.length) { toast(files.length === 1 ? `That isn't a ${site.name} account statement the app can read.` : `None of these are ${site.name} account statements the app can read.`); return; }
  await sbiUpTo(M.reduce((a, m) => (m.to > a ? m.to : a), ""));
  const d = E().data(), was = usRec(d, key), from = held.get(key) ?? was ?? { id: `us:${key}`, name: site.name, months: {}, dep: {} }, rec = addMonths(divs ? { ...from, divs: allDivs(from.divs, divs) } : from, M);
  held.set(key, rec); readSheet({ site, rec, was, n: M.length, bad, work: work(d, rec, key), issues: usCheck(rec), pick: {} });
}
const allDivs = (a: UsDiv[] = [], b: UsDiv[] = []): UsDiv[] => [...new Map([...a, ...b].map((v) => [`${v.d}|${v.sym}|${v.g}`, v])).values()].sort((x, y) => x.d.localeCompare(y.d));
/** The Dividends Report by itself (approved 30 Dec 2026): which dividends the statements' unexplained amounts are, before anything is saved. */
function divSheet(site: UsSite, was: UsRec, L: UsDiv[]): void {
  const d = E().data(), rec = addMonths({ ...was, divs: allDivs(was.divs, L) }, []), Q = monthsOf(rec).map((m) => [was.months[m.from], m] as const).filter(([a]) => a?.lines.some((l) => l.text === OTHERS)), and = (x: string[]): string => (x.length > 1 ? `${x.slice(0, -1).join(", ")} and ${x.at(-1)}` : x[0] ?? "");
  const now = Q.map(([a, m]) => { const o = a!.lines.find((l) => l.text === OTHERS)!, old = new Set(a!.lines.map((l) => `${l.k}|${l.d}|${l.sym}`)), D = m.lines.filter((l) => /^(div|tax)$/.test(l.k) && !old.has(`${l.k}|${l.d}|${l.sym}`)); return { o, D, left: m.lines.some((l) => l.text === OTHERS) }; });
  const all = now.flatMap((x) => x.D), g = all.filter((l) => l.k === "div").reduce((a, l) => a + l.amt, 0), t = -all.filter((l) => l.k === "tax").reduce((a, l) => a + l.amt, 0), good = now.some((x) => !x.left);
  openSheet("Dividends report read", `<div class="list">${now.map((x) => { const S = x.D.filter((l) => l.k === "div"); return x.left ? row("", `${month(x.o.d)}'s ${usd(x.o.amt)}`, "No dividends in the report come to this", LOOK) : row(TICK, `${month(x.o.d)}'s ${usd(x.o.amt)} is ${and(S.map((l) => esc(l.sym ?? "")))}`, S.map((l) => `${esc(l.sym ?? "")}, ${long(l.d)}, ${usd(l.amt)}`).join(". ")); }).join("") || row(TICK, "Nothing to explain", "The statements already have every dividend")}</div>
    ${good ? `<div class="card kgap">${kv(["Dividends", usd(g)], ["US tax", usd(t), "Counts against your tax in India"], ["Wallet and banks", "No change"])}</div>` : ""}
    <div class="btns"><button class="btn${good ? "" : " pri"}" type="button" id="vN">${good ? "Cancel" : "OK"}</button>${good ? '<button class="btn pri" type="button" id="vY">Save</button>' : ""}</div>`, (s) => {
    on(s, "vN", () => closeModal()); if (good) on(s, "vY", () => { const X = usOps(d, rec, site, {}, uid); write(X.ops); openSheet("Dividends saved", `<div class="list">${row(TICK, `${n(all.filter((l) => l.k === "div").length, "dividend")}, ${usd(g)}`, `US tax ${usd(t)}`)}</div><div class="btns"><button class="btn" type="button" id="zU">Undo</button><button class="btn pri" type="button" id="zD">Done</button></div>`, (q) => { on(q, "zD", () => closeModal()); on(q, "zU", () => { closeModal(); write(X.back); toast("Undone. It's as it was."); }); }); });
  });
}
function readSheet(R: Run): void {
  const d = E().data(), W = R.work, M = monthsOf(R.rec), P = putUs(d, R.rec, R.site, uid), b = W.trades.filter((t) => t.side === "buy").length, pay = W.trades.filter((t) => t.payout).length, sold = W.trades.length - b - pay;
  const seen = new Set<string>(), iss = R.issues.filter((x) => { const k = `${x.from}|${x.to}`; return seen.has(k) ? false : !!seen.add(k); }).slice(0, 6), first = P.differ.filter((x) => x.was < 1e-9).length, off = P.differ.filter((x) => x.was >= 1e-9);
  const extra = W.bonus.filter((l) => !W.odd.includes(l)), small = [W.fees.length ? n(W.fees.length, "fee") : "", extra.length ? `${extra.length} ${extra.length === 1 ? "bonus" : "bonuses"}` : "", W.ints.length ? n(W.ints.length, "interest payment") : "", pay ? n(pay, "payout") : ""].filter(Boolean);
  // purchases that are in the app now would be lost if a month between is missing: nothing is saved until it's here
  const odd = R.work.odd, lastM = new Date(Date.UTC(+d.today.slice(0, 4), +d.today.slice(5, 7) - 1, 0)).toISOString().slice(0, 10), early = !R.was && W.to < lastM && off.length > 0;
  const wait = early || R.issues.some((x) => x.what === "gap" || (x.what === "units" && month(x.from) !== month(x.to)));
  openSheet(`${n(M.length, "statement")} read`, `<p class="note" style="margin-top:0">${month(M[0]!.from)}${M.length > 1 ? ` to ${month(M.at(-1)!.to)}` : ""}.${R.bad ? ` ${n(R.bad, "file")} couldn't be read.` : ""} ${iss.length ? "" : "Each month's lines add up to its closing balance."}</p><div class="list">
    ${iss.length ? iss.map((x) => { const [t, s] = issueText(x); return row("", t, s, LOOK); }).join("") : early ? row("", `Up to ${month(W.to)} only`, `The app has later purchases. Load up to ${month(lastM)}`, LOOK) : row(TICK, "No month is missing", "If one is, it's named here")}
    ${P.match.length ? row(TICK, `${n(P.match.length, "stock")} ${P.match.length === 1 ? "matches" : "match"}`, "Same shares as in the app") : ""}${first ? row(TICK, `${n(first, "stock")} new in the app`, P.differ.filter((x) => x.was < 1e-9).map((x) => esc(x.sym)).join(", ")) : ""}
    ${off.map((x) => row("", `${esc(x.sym)}: ${x.now ? "other shares" : "not held now"}`, `${+x.was.toFixed(6)} in the app, ${+x.now.toFixed(6)} in the statement`, LOOK)).join("")}
    ${odd.length ? row("", `${n(odd.length, "amount")} ${odd.every((l) => l.text === OTHERS) ? "the statement doesn't explain" : "the app doesn't know"}`, `${odd.slice(0, 4).map((l) => `${month(l.d)}, ${l.text === OTHERS ? "" : `${esc(l.text || l.sym || "no words")}, `}${usd(l.amt)}`).join(". ")}. Counted as other income${odd.some((l) => l.text === OTHERS) ? ". INDmoney's Dividends Report can name them: load it after this" : ""}`, LOOK) : ""}
    ${row(TICK, [n(b, "purchase"), sold ? n(sold, "sale") : "", n(W.divs.length, "dividend")].filter(Boolean).join(", "), "With the US tax taken")}${small.length ? row(TICK, small.join(", "), usd([...W.fees, ...extra, ...W.ints].reduce((a, l) => a + l.amt, 0) + W.trades.filter((t) => t.payout).reduce((a, t) => a + t.amt, 0)) + " in all") : ""}</div>
    <div class="card kgap">${kv([`${R.site.name} in the app`, "Replaced", "By what the statements say. You can undo it"], ["Your banks and everything else", "No change"])}</div>
    ${wait ? `<p class="cnote"><b>Nothing is saved yet.</b> Add the missing months to these, and the app carries on from here.</p>` : iss.length ? `<p class="cnote">You can carry on. Check that month against the PDF.</p>` : ""}
    <div class="btns"><button class="btn" type="button" id="uN">Cancel</button>${wait ? `<label class="btn pri" for="uMore" tabindex="0" role="button">Add statements</label><input type="file" id="uMore" accept=".pdf,application/pdf" multiple hidden>` : `<button class="btn pri" type="button" id="uY">Next</button>`}</div><p class="cnote">After this, load one new statement a month. Lines already in are skipped.</p>`, (s) => { on(s, "uN", () => { held.delete(R.site.key); closeModal(); }); if (!wait) on(s, "uY", () => next(R)); s.querySelector<HTMLInputElement>("#uMore")?.addEventListener("change", (e) => { void loadUs([...((e.target as HTMLInputElement).files ?? [])], R.site.key); }); });
}
const undone = (R: Run): UsLine[] => R.work.deps.filter((l) => !R.rec.dep[depKey(l)]);
function next(R: Run): void {
  const l = undone(R)[0]; if (l) { depSheet(R, l); return; }
  const old = new Set(R.was ? work(E().data(), R.was, R.site.key).trades.map((t) => t.id) : []), P = work(E().data(), R.rec, R.site.key).trades.filter((t) => t.payout && !old.has(t.id)); paySheet(R, P, 0);
}
/** The first day the bank's balance is counted from: what's before it is in the balance already. */
const since = (d: MoneyData, id: string): string => d.live<T1>("txns").reduce((m, t) => (!t.hist && t.date && (t.accountId === id || t.toAccountId === id) && (!m || t.date < m) ? t.date : m), "");
/** An entry of his that may be the same money: near the day, about the amount. */
const likely = (d: MoneyData, l: UsLine): T1[] => { const v = l.amt * (sbiRate(d, l.d)?.rate ?? 0) * 100; return d.live<T1>("txns").filter((t) => (t.type === "expense" || t.type === "investment") && t.date && Date.parse(l.d) - Date.parse(t.date) <= 7 * 864e5 && Date.parse(l.d) - Date.parse(t.date) >= -2 * 864e5 && Math.abs(num(t.amount) - v) <= v * 0.05).slice(0, 4); };
function depSheet(R: Run, l: UsLine): void {
  const d = E().data(), B = d.live<Acc>("accounts").filter((a) => a.type === "bank"), day = sbiRate(d, l.d)?.rate ?? 0, own = likely(d, l).filter((t) => !Object.values(R.pick).includes(t.id)), last = Object.values(R.rec.dep).at(-1)?.bank, start = B.find((a) => a.id === last) ?? B.find((a) => /hdfc/i.test(String(a.name))) ?? B[0], who = R.site.name;
  // only one that says it's for stocks is taken by itself; the others are there to pick
  const about = own.filter((t) => /\bstocks?\b|\bshares?\b|invest/i.test([d.byId<Rec & { name?: string }>("categories", String(t.categoryId ?? ""))?.name, t.note, t.type].join(" ")) || R.site.re.test(String(t.note ?? ""))), sure = about.length === 1 ? about[0] : undefined;
  const fee = R.work.fees.find((f) => Math.abs(Date.parse(f.d) - Date.parse(l.d)) <= 3 * 864e5);
  openSheet(`What did the ${usd(l.amt)} cost you?`, `<p class="note" style="margin-top:0">Reached ${who} on ${long(l.d)}. It's on your bank or ${who} receipt.</p>
    ${own.length ? field(["upre", "Is it already in your entries?", "select", { value: sure ? sure.id : "", options: [["", "No, add it"], ...own.map((t): [string, string] => [t.id, `${money(num(t.amount))} on ${long(t.date!)}${t.note || t.categoryId ? `, ${t.note || d.byId<Rec & { name?: string }>("categories", String(t.categoryId))?.name || ""}` : ""}`])] }]) : ""}
    ${field(["ubank", "Paid from", "select", { value: start?.id ?? "", options: B.map((a): [string, string] => [a.id, String(a.name)]) }])}
    <div class="grid2">${field(["uinr", "Rupees exchanged (₹)", "number", { value: "", step: "0.01" }])}${field(["ugst", "GST (₹)", "number", { value: "", step: "0.01" }])}</div>
    <div class="card gsum" id="uS" aria-live="polite"></div>
    <div class="btns"><button class="btn" type="button" id="dB">Back</button><button class="btn pri" type="button" id="dN">Next</button></div><button class="lnk kgap" type="button" id="dX">I don't have the receipt, use that day's rate</button>`, (s) => {
    const mine = (): T1 | undefined => own.find((t) => t.id === s.querySelector<HTMLSelectElement>("#f_upre")?.value);
    const draw = (): void => {
      const o = mine(), i = N("uinr"), g = N("ugst") || 0, bank = val("ubank"), nm = esc(B.find((a) => a.id === bank)?.name ?? "the bank"), st = since(d, bank), before = !o && (!st || l.d < st), rate = i > 0 ? i / l.amt : 0;
      s.querySelector("#uS")!.innerHTML = i > 0 ? `${kv(["Your rate", `₹${rate.toFixed(2)} a dollar`, day && Math.abs(rate / day - 1) > 0.08 ? `SBI's was ₹${day.toFixed(2)}. Check the amount` : undefined], [`Left ${nm}`, money(Math.round((i + g) * 100)), o ? `Your entry of ${long(o.date!)}` : undefined], [`Into the ${who} wallet`, usd(l.amt)], ["Charges, kept apart", money(Math.round((g + (fee ? -fee.amt * rate : 0)) * 100)), [g ? `GST ${money(Math.round(g * 100))}` : "", fee ? `${who}'s fee ${usd(-fee.amt)}` : ""].filter(Boolean).join(", ") || undefined])}<p class="cnote">${o ? "Your entry becomes a move to the wallet, so it isn't counted twice. Its amount and your balance stay the same." : before ? `This was before your ${nm} balance began in the app, so today's balance doesn't change.` : `${nm} goes down by ${money(Math.round((i + g) * 100))}.`}</p>` : `<p class="note" style="margin:0">Type the rupees to see your rate.</p>`;
    };
    // an entry of his has the whole payment: the GST typed is taken out of it
    const fill = (): void => { const o = mine(); if (o) s.querySelector<HTMLInputElement>("#f_uinr")!.value = String(Math.round(num(o.amount) - (N("ugst") || 0) * 100) / 100); };
    s.addEventListener("input", (e) => { if ((e.target as HTMLElement).id === "f_ugst") fill(); draw(); }); s.addEventListener("change", (e) => { if ((e.target as HTMLElement).id === "f_upre") { fill(); const o = mine(), b = s.querySelector<HTMLSelectElement>("#f_ubank"); if (o?.accountId && b) b.value = o.accountId; } draw(); }); fill(); draw();
    const put = (x: UsDep): void => { R.rec = { ...R.rec, dep: { ...R.rec.dep, [depKey(l)]: x } }; R.work = work(d, R.rec, R.site.key); next(R); };
    on(s, "dB", () => { if (R.one) { closeModal(); return; } R.pick = {}; R.rec = { ...R.rec, dep: { ...(R.was?.dep ?? {}) } }; R.work = work(d, R.rec, R.site.key); readSheet(R); }); on(s, "dX", () => put({ none: true }));
    on(s, "dN", () => { const i = N("uinr"), g = N("ugst") || 0; if (!(i > 0)) { toast("Type the rupees exchanged, or use that day's rate."); return; } if (!val("ubank")) { toast("Choose the bank."); return; } const o = mine(); if (o) R.pick[depKey(l)] = o.id; put({ bank: val("ubank"), inr: Math.round(i * 100), gst: Math.round(g * 100) }); });
  });
}
function paySheet(R: Run, P: UsTrade[], i: number): void {
  const t = P[i]; if (!t) { save(R); return; } const d = E().data(), W = work(d, R.rec, R.site.key), got = t.amt * t.rate * 100, F = W.trades.filter((x) => x.sym === t.sym && x.side === "buy" && x.d <= t.d), usdIn = F.reduce((a, x) => a + x.amt, 0), paid = F.reduce((a, x) => a + x.amt * x.rate, 0) * 100, whole = Math.abs(F.reduce((a, x) => a + x.q, 0) - t.q) < 1e-5, v = got - paid, young = F.every((x) => Date.parse(t.d) - Date.parse(x.d) <= 730 * 864e5);
  openSheet(`${esc(t.sym)}: paid out in cash`, `<p class="note" style="margin-top:0">From ${month(t.d)}'s statement. The company was bought and left the market.</p><div class="card">${kv(["Day", long(t.d)], ["Shares", `${+t.q.toFixed(4)} at ${usd(t.p)}`], [`Into the ${R.site.name} wallet`, usd(t.amt), `${money(Math.round(got))} at SBI's rate, ₹${t.rate.toFixed(2)}`], ...(whole ? [["You paid", usd(usdIn), money(Math.round(paid))], [v < 0 ? "Loss" : "Profit", money(Math.round(Math.abs(v))), young ? "Held under 24 months, so short-term" : "Some held over 24 months"]] as [string, string, string][] : []))}</div><p class="cnote">It goes into that year's tax${young ? " at your slab rate" : ""}. No bank balance changes.</p>
    <div class="btns"><button class="btn" type="button" id="pB">Back</button><button class="btn pri" type="button" id="pY">Add it</button></div>`, (s) => { on(s, "pB", () => readSheet(R)); on(s, "pY", () => paySheet(R, P, i + 1)); });
}
/** All the writes at once: the broker's own, the wallet, and what each deposit moved. */
export function usOps(d: MoneyData, rec0: UsRec, site: UsSite, pick: Record<string, string>, id: () => string): { ops: Op[]; back: Op[] } {
  const was = usRec(d, site.key), ops: Op[] = [], back: Op[] = [], W = work(d, rec0, site.key), wid = rec0.wallet && d.byId<Acc>("accounts", rec0.wallet) && !d.byId<Acc>("accounts", rec0.wallet)!.deleted ? rec0.wallet : id(), old = d.byId<Acc>("accounts", wid), dep = { ...rec0.dep }; let add = 0;
  const put = (c: string, r: Rec, o?: Rec): void => { ops.push({ c, r }); back.push({ c, r: o ?? ({ id: r.id, deleted: true } as unknown as Rec) }); };
  for (const l of W.deps) {
    const k = depKey(l), x = dep[k]; if (!x || x.none || x.tx || was?.dep?.[k]?.tx) continue;
    const mine = pick[k] ? d.byId<T1>("txns", pick[k]!) : undefined;
    if (mine) { const { categoryId: _c, instrument: _i, units: _u, invType: _t, ...rest } = mine as T1 & Record<string, unknown>; put("txns", { ...rest, type: "transfer", toAccountId: wid, note: mine.note || `To ${site.name}` } as unknown as Rec, mine); dep[k] = { ...x, tx: mine.id, bank: mine.accountId ?? x.bank }; if (!mine.hist) add += num(mine.amount); continue; }
    const st = since(d, x.bank ?? ""), h = !st || l.d < st ? { hist: true } : {}, a = id(), g = num(x.gst);
    put("txns", { id: a, type: "transfer", date: l.d, amount: x.inr, accountId: x.bank, toAccountId: wid, note: `${usd(l.amt)} at ₹${depRate(x, l).toFixed(2)}`, ...h } as unknown as Rec); if (!("hist" in h)) add += num(x.inr);
    if (g > 0) { const f = id(); put("txns", { id: f, type: "expense", date: l.d, amount: g, accountId: x.bank, categoryId: feeCat(d) ?? undefined, note: "GST on buying dollars", ...h } as unknown as Rec); dep[k] = { ...x, tx: a, fee: f }; } else dep[k] = { ...x, tx: a };
  }
  const rec: UsRec = { ...rec0, wallet: wid, dep }, P = putUs(d, rec, site, id); ops.push(...P.ops); back.push(...P.back);
  // the wallet shows the statement's dollars at today's rate
  const fx = d.live<Rec & { type?: string; fx?: number }>("holdings").find((h) => h.type === "US Stocks" && num(h.fx) > 0)?.fx ?? sbiRate(d, d.today)?.rate ?? 0, now = old ? balances(d).get(wid) ?? 0 : 0;
  put("accounts", { ...(old ?? { id: wid, name: `${site.name} wallet`, type: "wallet" }), opening: num(old?.opening) + Math.round(W.cash * num(fx) * 100) - now - add } as unknown as Rec, old); return { ops, back };
}
/** One payment corrected later (approved 30 Dec 2026): its rupees, charges and bank. The entries it made follow, and so does the cost of what it bought. */
export function depOps(d: MoneyData, was: UsRec, site: UsSite, k: string, v: { bank: string; inr: Paise; gst: Paise }, id: () => string): { ops: Op[]; back: Op[]; left: Paise } {
  const x = was.dep[k]!, l = work(d, was, site.key).deps.find((q) => depKey(q) === k)!, tx = d.byId<T1>("txns", x.tx ?? ""), fee = x.fee ? d.byId<T1>("txns", x.fee) : undefined, made = /^\$[\d.,]+ at ₹/.test(String(tx?.note ?? "")), h = tx?.hist ? { hist: true } : {}, ops: Op[] = [], back: Op[] = [], dep: UsDep = { ...x, bank: v.bank, inr: v.inr, gst: v.gst }; let more = 0;
  const put = (r: Rec, o?: Rec): void => { ops.push({ c: "txns", r }); back.push({ c: "txns", r: o ?? ({ id: r.id, deleted: true } as unknown as Rec) }); };
  if (tx && !tx.deleted) {
    // his own entry holds the whole payment; one the app made has the charges beside it
    const amount = made || fee ? v.inr : v.inr + v.gst; if (!tx.hist) more = amount - num(tx.amount); put({ ...tx, amount, accountId: v.bank, ...(made ? { note: `${usd(l.amt)} at ₹${depRate(dep, l).toFixed(2)}` } : {}) } as Rec, tx);
    if (fee && !fee.deleted) put({ ...fee, amount: v.gst, accountId: v.bank, ...(v.gst > 0 ? {} : { deleted: true }) } as Rec, fee); else if (made && v.gst > 0) { const f = id(); put({ id: f, type: "expense", date: l.d, amount: v.gst, accountId: v.bank, categoryId: feeCat(d) ?? undefined, note: "GST on buying dollars", ...h } as unknown as Rec); dep.fee = f; } if (!(v.gst > 0)) delete dep.fee;
  }
  const X = usOps(d, { ...was, dep: { ...was.dep, [k]: dep } }, site, {}, id), w = X.ops.find((o) => o.c === "accounts" && o.r.id === was.wallet); if (w && more) w.r = { ...w.r, opening: num((w.r as Acc).opening) - more } as Rec;
  const bal = (id0: string): Paise => [...ops].reduce((a, o, i) => { const n = o.r as T1, p = back[i]!.r as T1; const out = (t: T1): number => (t.deleted || t.hist || t.accountId !== id0 ? 0 : num(t.amount)); return a + out(n) - out(p); }, 0);
  return { ops: [...ops, ...X.ops], back: [...back, ...X.back], left: bal(v.bank) };
}
export function editDep(key: string, k: string): void {
  const d = E().data(), site = usSite(key), was = usRec(d, key), l = was && work(d, was, key).deps.find((q) => depKey(q) === k); if (!was || !l) return; const x = was.dep[k];
  if (!x?.inr) { const { [k]: _, ...dep } = was.dep, rec = { ...was, dep }; void _; depSheet({ site, rec, was, n: 0, bad: 0, work: work(d, rec, key), issues: [], pick: {}, one: true }, l); return; }
  const B = d.live<Acc>("accounts").filter((a) => a.type === "bank" || a.id === x.bank), old = depRate(x, l), R0 = (p: Paise): string => String(num(p) / 100);
  openSheet(`What did the ${usd(l.amt)} cost you?`, `<p class="note" style="margin-top:0">Reached ${site.name} on ${long(l.d)}.</p>${field(["ubank", "Paid from", "select", { value: x.bank ?? "", options: B.map((a): [string, string] => [a.id, String(a.name)]) }])}
    <div class="grid2">${field(["uinr", "Rupees exchanged (₹)", "number", { value: R0(x.inr), step: "0.01" }])}${field(["ugst", "GST and charges (₹)", "number", { value: R0(num(x.gst)), step: "0.01" }])}</div><div class="card gsum" id="uS" aria-live="polite"></div>
    <div class="btns"><button class="btn" type="button" id="eN">Cancel</button><button class="btn pri" type="button" id="eY">Save</button></div>`, (s) => {
    const v = (): { bank: string; inr: Paise; gst: Paise } => ({ bank: val("ubank"), inr: Math.round(N("uinr") * 100), gst: Math.max(0, Math.round((N("ugst") || 0) * 100)) }), same = (a = v()): boolean => a.bank === x.bank && a.inr === num(x.inr) && a.gst === num(x.gst);
    const draw = (): void => { const a = v(), nm = esc(B.find((b) => b.id === a.bank)?.name ?? "Bank"), rate = a.inr / 100 / l.amt, left = a.inr > 0 ? depOps(d, was, site, k, a, () => "x").left : 0; s.querySelector("#uS")!.innerHTML = a.inr > 0 ? kv(["Your rate", `₹${rate.toFixed(2)} a dollar`, rate.toFixed(2) === old.toFixed(2) ? undefined : `Was ₹${old.toFixed(2)}`], [`Left ${nm}`, money(a.inr + a.gst), a.inr + a.gst === num(x.inr) + num(x.gst) ? undefined : `Was ${money(num(x.inr) + num(x.gst))}`], [`${nm} balance today`, left ? `${left > 0 ? "Down" : "Up"} ${money(Math.abs(left))}` : "No change"]) : `<p class="note" style="margin:0">Type the rupees to see your rate.</p>`; };
    s.addEventListener("input", draw); s.addEventListener("change", draw); draw(); on(s, "eN", () => closeModal());
    on(s, "eY", () => { const a = v(); if (!(a.inr > 0)) { toast("Type the rupees exchanged."); return; } if (same(a)) { closeModal(); return; } const X = depOps(d, was, site, k, a, uid); write(X.ops);
      openSheet("Payment corrected", `<div class="list">${row(TICK, `${usd(l.amt)} at ₹${(a.inr / 100 / l.amt).toFixed(2)}`, "The shares it bought have their new cost")}</div><div class="btns"><button class="btn" type="button" id="zU">Undo</button><button class="btn pri" type="button" id="zD">Done</button></div>`, (q) => { on(q, "zD", () => closeModal()); on(q, "zU", () => { closeModal(); write(X.back); toast("Undone. It's as it was."); }); }); });
  });
}
const write = (L: Op[]): void => { const at = Date.now(); E().write(L.map((o) => ({ c: o.c, r: { ...o.r, updatedAt: at } }))); E().refresh(); };
function save(R: Run): void {
  held.delete(R.site.key);
  const X = usOps(E().data(), R.rec, R.site, R.pick, uid); write(X.ops); const d = E().data(), W = R.work;
  openSheet(`${R.site.name} is up to date`, `<div class="list">${row(TICK, `Up to ${month(W.to)}`, `${n(Object.keys(W.hold).length, "stock")}, ${usd(W.cash)} in the wallet`)}</div>${R.work.noRate ? `<p class="cnote">SBI's rate for some days isn't here yet. Load again when you're online.</p>` : ""}<div class="btns"><button class="btn" type="button" id="zU">Undo</button><button class="btn pri" type="button" id="zD">Done</button></div>`, (s) => {
    on(s, "zD", () => closeModal()); on(s, "zU", () => { closeModal(); write(X.back); toast("Undone. It's as it was."); });
  }); void d;
}
