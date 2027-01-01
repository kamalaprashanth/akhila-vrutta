/**
 * Download your data (approved mockup, 13 Dec 2026): one sheet, three kinds of copy.
 *  - For a check-up (the default): the same records and amounts with names, notes and numbers taken out, safe to send.
 *  - Everything, readable: the whole file as it is. On the phone it's kept inside the app (not in Downloads, where
 *    other apps can read it) and handed on with the share sheet; it removes itself after 7 days unless kept.
 *  - Everything, locked: the encrypted backup, which only this account can open.
 * Excel offers the first two.
 */
import { html, raw } from "../../../core/dom.ts";
import { IDB } from "../../../core/idb.ts";
import { isNative } from "../../../core/native.ts";
import { backupNow } from "../../../core/backup-auto.ts";
import { fileName, logBackup } from "../../../core/backup.ts";
import { fileSize, saveBlob, shareCopy } from "../../../core/files.ts";
import { MoneyData } from "../calc/data.ts";
import { checkupCols, type Cols } from "../checkup.ts";
import { XL } from "./xlsxw.ts";
import { closeModal, openSheet, toast } from "./kit.ts";
import { E } from "./env.ts";
import { excelSheets, jsonFile, saveFile } from "./dataio.ts";

type Kind = "checkup" | "readable" | "locked";
type Copy = { id: string; name: string; mime: string; at: number; size: number; keep?: boolean };
const LIST = "exports", KEEP_MS = 7 * 864e5;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** The Money data with the check-up's changes (amounts and dates as they are). */
export function checkupData(d: MoneyData): MoneyData {
  const cols: Cols = {};
  for (const c of ["accounts", "categories", "txns", "recurring", "loans", "holdings", "payers", "snaps", "goals", "views", "trades", "props", "propItems", "settings"]) cols[c] = d.all(c);
  return new MoneyData(checkupCols(cols) as never, d.today);
}

/* ---------- readable copies kept in the app (phone) ---------- */
async function copies(): Promise<Copy[]> {
  const all = (await IDB.get<Copy[]>(LIST).catch(() => undefined)) ?? [];
  const now = Date.now(), keep = all.filter((c) => c.keep || now - c.at < KEEP_MS);
  if (keep.length !== all.length) { for (const c of all) if (!keep.includes(c)) await IDB.del("export:" + c.id).catch(() => undefined); await IDB.set(LIST, keep).catch(() => undefined); }
  return keep;
}
/** Clears old readable copies; called when Money starts. */
export const pruneCopies = (): void => { if (isNative()) void copies(); };
async function keepCopy(name: string, mime: string, b: Blob): Promise<Copy> {
  const c: Copy = { id: Date.now().toString(36), name, mime, at: Date.now(), size: b.size };
  await IDB.set("export:" + c.id, b);
  await IDB.set(LIST, [c, ...(await copies())]);
  return c;
}
async function share(c: Copy): Promise<void> {
  const b = await IDB.get<Blob>("export:" + c.id);
  if (!b) { toast("That copy is gone"); return; }
  try { await shareCopy({ name: c.name, mime: c.mime } as never, b); } catch (e) { toast(`Couldn't share: ${e instanceof Error ? e.message : String(e)}`); }
}

const left = (c: Copy): string => { if (c.keep) return "Kept"; const d = Math.max(0, Math.ceil((c.at + KEEP_MS - Date.now()) / 864e5)); return d <= 1 ? "Removed tomorrow" : `Removed in ${d} days`; };

export function exportSheet(excel = false): void {
  const native = isNative();
  const opt = (k: Kind, title: string, line: string, on = false): string => html`<label class="xopt"><input type="radio" name="xk" value="${k}" ${raw(on ? "checked" : "")}><div><b>${title}</b><span>${line}</span></div></label>`;
  openSheet(excel ? "Download as Excel" : "Download your data", html`
    <p class="note">Choose what the file holds.</p>
    ${raw(opt("checkup", "For a check-up", "The same amounts and dates, with names, notes and numbers taken out. Safe to send to someone looking into a problem.", true))}
    ${raw(opt("readable", "Everything, readable", native ? "Your full data as it is, saved to Downloads, in the Akhila Vrutta folder. Anyone who opens the file can read it, and it stays there until you delete it. You can also share it from here for 7 days." : "Your full data as it is. Anyone who gets the file can read it."))}
    ${raw(excel ? "" : opt("locked", "Everything, locked", "An encrypted backup that only your account can open. Use this to keep or restore your data."))}
    <div class="btns"><button type="button" class="btn pri" id="xGo">${native ? "Make the file" : "Download"}</button><button type="button" class="btn" id="xNo">Cancel</button></div>
    <div id="xList"></div>`, (s) => {
    const list = s.querySelector<HTMLElement>("#xList")!;
    const draw = async (): Promise<void> => {
      if (!native) return;
      const cs = await copies();
      list.innerHTML = cs.length ? html`<h4 class="xh">Readable copies in the app</h4>${raw(cs.map((c) => html`<div class="xrow" data-id="${c.id}"><div><b>${c.name}</b><span>${fileSize(c.size)} · ${left(c)}</span></div>
        <button type="button" class="lnk" data-a="share">Share</button><button type="button" class="lnk" data-a="keep">${c.keep ? "Don't keep" : "Keep"}</button><button type="button" class="lnk" data-a="del">Delete</button></div>`).join(""))}` : "";
    };
    list.addEventListener("click", async (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[data-a]"); if (!b) return;
      const id = b.closest<HTMLElement>(".xrow")!.dataset.id!, cs = await copies(), c = cs.find((x) => x.id === id); if (!c) return;
      if (b.dataset.a === "share") await share(c);
      else if (b.dataset.a === "keep") { c.keep = !c.keep; if (!c.keep) c.at = Date.now(); await IDB.set(LIST, cs); }
      else { await IDB.del("export:" + id); await IDB.set(LIST, cs.filter((x) => x.id !== id)); toast("Deleted"); }
      void draw();
    });
    void draw();
    s.querySelector("#xNo")!.addEventListener("click", closeModal);
    s.querySelector("#xGo")!.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement, k = (s.querySelector<HTMLInputElement>("input[name=xk]:checked")?.value ?? "checkup") as Kind;
      btn.disabled = true;
      try {
        const d = E().data(), at = new Date(), hm = `${d.today}_${String(at.getHours()).padStart(2, "0")}${String(at.getMinutes()).padStart(2, "0")}`;   // the time too: two copies of a day are told apart (owner, 1 Jan 2027)
        if (k === "locked") {
          const bytes = await backupNow(), name = fileName();
          const where = await saveBlob(name, "application/octet-stream", new Blob([bytes]));
          logBackup(bytes.length, "file", name); closeModal(); toast(`${where} · ${fileSize(bytes.length)}`); return;
        }
        const src = k === "checkup" ? checkupData(d) : d, tag = k === "checkup" ? " check-up" : "";
        const [name, mime, body]: [string, string, BlobPart] = excel
          ? [`Akhila Vrutta Money${tag} ${hm.replace("_", " ")}.xlsx`, XLSX, XL.book(excelSheets(src)) as BlobPart]
          : [`Akhila_Vrutta_Money${tag.replace(" ", "_")}_${hm}.json`, "application/json", jsonFile(src, k === "checkup")];
        if (k === "readable" && native) {
          // into Downloads, where it can be picked (owner, 1 Jan 2027); the copy here is for Share. Android 9 and older can't save there: the share sheet
          const b = new Blob([body], { type: mime }), c = await keepCopy(name, mime, b);
          await draw();
          try { toast(await saveBlob(name, mime, b)); } catch { await share(c); }
          return;
        }
        closeModal(); await saveFile(name, body, mime);
      } catch (e) { toast(`Couldn't make the file: ${e instanceof Error ? e.message : String(e)}`); }
      finally { btn.disabled = false; }
    });
  });
}
