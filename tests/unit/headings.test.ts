// Your own headings in Documents: papers by date, whose they are, their order (26 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { attention, byMonth, datesOf, docNotes, groups, headingsOf, labelOf, mergePlan, moveHeading, papersFor, papersOf, search, usedTitles, type Doc, type DocOwner, type Reader } from "../../app/modules/documents/data.ts";

const rd = (d: Record<string, unknown[]>): Reader => ({ all: (c: string) => (d[c] ?? []) as never[], get: (c: string, id: string) => (d[c] ?? []).find((x) => (x as { id: string }).id === id) as never });
const own = (id: string, group: string, name: string, x: object = {}): DocOwner => ({ id, group, name, ...x }) as DocOwner;
const paper = (id: string, h: string, x: Partial<Doc> = {}): Doc => ({ id, owner: { c: "docOwners", id: h }, type: "other", added: "2026-12-01", ...x }) as Doc;
const D = {
  docOwners: [own("p1", "people", "Asha"), own("p2", "people", "Ravi"), own("h1", "other", "Papers"), own("h2", "other", "Bills", { order: 1 }), own("h3", "other", "Album", { order: 0, dates: "none" }), own("h4", "other", "Gone", { deleted: true })],
  docs: [
    paper("a", "h1", { title: "Visit", date: "2026-10-27", who: "p1" }), paper("b", "h1", { title: "Bill", date: "2026-12-18", who: "p1", validTo: "2026-12-30" }), paper("c", "h1", { title: "Visit", date: "2026-12-04", who: "p2" }),
    paper("d", "h1"), paper("e", "h2", { title: "Bill", date: "2025-12-18", who: "p1" }), paper("f", "h1", { title: "Card", date: "2026-12-20", validTo: "2027-12-30" }), paper("g", "h1", { na: true }),
  ],
};
const r = rd(D);

test("headings go in your order, new ones by name after them; removed ones don't show", () => {
  assert.deepEqual(headingsOf(r).map((x) => x.id), ["h3", "h2", "h1"]);
  assert.deepEqual(groups(r).at(-1)![0], "Your headings"); assert.deepEqual(groups(r).at(-1)![1].map((x) => x.name), ["Album", "Bills", "Papers"]);
  assert.equal(datesOf(D.docOwners[2]), "date"); assert.equal(datesOf(D.docOwners[4]), "none");
});
test("moving a heading saves every changed place, and stops at the ends", () => {
  assert.deepEqual(moveHeading(r, "h1", -1).map((x) => [x.id, x.order]), [["h1", 1], ["h2", 2]]);
  assert.deepEqual(moveHeading(r, "h3", 1).map((x) => [x.id, x.order]), [["h2", 0], ["h3", 1], ["h1", 2]]); assert.deepEqual(moveHeading(r, "h2", -1).map((x) => [x.id, x.order]), [["h2", 0], ["h3", 1], ["h1", 2]]);
  assert.deepEqual(moveHeading(r, "h3", -1), []); assert.deepEqual(moveHeading(r, "h1", 1), []); assert.deepEqual(moveHeading(r, "zz", 1), []);
});
test("papers: newest date first, without a date last, by month", () => {
  assert.deepEqual(papersOf(r, "h1").map((x) => x.id), ["f", "b", "c", "a", "d"]);
  assert.deepEqual(byMonth(papersOf(r, "h1")).map(([m, l]) => [m, l.length]), [["December 2026", 3], ["October 2026", 1], ["No date", 1]]);
});
test("a person's papers, by heading; what was used before, the most used first", () => {
  assert.deepEqual(papersFor(r, "p1").map((x) => [x.h.id, x.l.map((d) => d.id)]), [["h2", ["e"]], ["h1", ["b", "a"]]]); assert.deepEqual(papersFor(r, "h1"), []);
  assert.deepEqual(usedTitles(rd({ ...D, docs: [paper("1", "h1", { title: "A" }), ...["2", "3", "4"].map((i) => paper(i, "h1", { title: "B" })), paper("5", "h1", { title: "C" }), paper("6", "h1", { title: "C" })] }), "h1", 2), ["B", "C"]);
  assert.equal(usedTitles(r, "h1")[0], "Visit"); assert.equal(usedTitles(r, "h1").length, 3);
});
test("a date never expires; a valid till does, by the paper's own name, and another paper doesn't stand in for it", () => {
  assert.deepEqual(attention(r, "2026-12-26").map((x) => x.title), ["Bill · Papers"]);
  const n = docNotes(r, new Date(2026, 11, 26, 8)).map((x) => x.title); assert.deepEqual(n, ["Bill (Papers) expires today"]);
  const newer = rd({ ...D, docs: [...D.docs, paper("b2", "h1", { title: "Bill", who: "p1", validTo: "2027-12-30" })] }); assert.deepEqual(attention(newer, "2026-12-26"), []);
  const other = rd({ ...D, docs: [...D.docs, paper("b2", "h1", { title: "Bill", who: "p2", validTo: "2027-12-30" })] }); assert.equal(attention(other, "2026-12-26").length, 1, "someone else's isn't its newer one");
});
test("search: what it is, whose, and its date in words", () => {
  const f = (q: string): string => search(r, q, () => []).map((x) => x.doc.id).sort().join();
  assert.equal(f("asha october"), "a"); assert.equal(f("visit"), "a,c"); assert.equal(f("18 december 2025"), "e"); assert.equal(f("ravi visit"), "c");
  assert.equal(labelOf("other", D.docs[0]!), "Visit"); assert.equal(labelOf("other", D.docs[3]!), "Other document");
});
test("merging a person takes their papers under headings along, where they are", () => {
  const ops = mergePlan(r, "p1", "p2"), docs = ops.filter((o) => o.c === "docs");
  assert.deepEqual(docs.map((o) => [o.id, (o.r as Doc).who, (o.r as Doc).owner.id]).sort(), [["a", "p2", "h1"], ["b", "p2", "h1"], ["e", "p2", "h2"]]);
  assert.equal(ops.at(-1)!.r, null);
});
