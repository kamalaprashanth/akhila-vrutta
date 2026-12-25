import test from "node:test";
import assert from "node:assert/strict";
import { CITIES, COLORS, readLook, skyBodies, skyMix, sunTimes } from "../../app/core/look.ts";

const ist = (ms: number): string => new Date(ms + 5.5 * 36e5).toISOString().slice(0, 16).replace("T", " ");
const mins = (t: string): number => +t.slice(11, 13) * 60 + +t.slice(14, 16);
const near = (ms: number, day: string, hm: string, what: string): void => { const s = ist(ms); assert.equal(s.slice(0, 10), day, what); assert.ok(Math.abs(mins(s) - mins(`${day} ${hm}`)) <= 4, `${what}: ${s}, expected about ${hm}`); };
const city = (id: string) => CITIES.find((c) => c.id === id)!;

test("the new look is on unless this device turned it off, and odd values go back to the usual", () => {
  for (const t of [null, "", "x", "[]", "1", "{}", '{"on":"yes"}']) assert.equal(readLook(t).on, true, String(t));
  assert.deepEqual(readLook('{"on":false,"sky":"eve","color":"leaf","city":"del"}'), { on: false, sky: "eve", color: "leaf", city: "del" }, "someone who went back stays there");
  assert.deepEqual(readLook('{"on":true,"sky":"noon","color":"red","city":"nyc"}'), { on: true, sky: "auto", color: "rose", city: "blr" });
  assert.deepEqual(readLook('{"on":true,"sky":"eve","color":"leaf","city":"del","calm":true}'), { on: true, sky: "eve", color: "leaf", city: "del", calm: true });
});
test("sunrise and sunset for the city, in winter and summer", () => {
  const dec = Date.UTC(2026, 11, 24, 6), jun = Date.UTC(2026, 5, 21, 6), b = city("blr"), d = city("del");
  near(sunTimes(dec, b.lat, b.lon).rise, "2026-12-24", "06:37", "Bengaluru sunrise, 24 Dec"); near(sunTimes(dec, b.lat, b.lon).set, "2026-12-24", "18:00", "Bengaluru sunset, 24 Dec");
  near(sunTimes(jun, b.lat, b.lon).rise, "2026-06-21", "05:54", "Bengaluru sunrise, 21 Jun"); near(sunTimes(jun, b.lat, b.lon).set, "2026-06-21", "18:48", "Bengaluru sunset, 21 Jun");
  near(sunTimes(dec, d.lat, d.lon).rise, "2026-12-24", "07:11", "Delhi sunrise, 24 Dec"); near(sunTimes(jun, d.lat, d.lon).set, "2026-06-21", "19:22", "Delhi sunset, 21 Jun");
});
test("the whole day goes by one sunrise (the day turns at midnight by the sun, 12:20 am in Bengaluru: night either way)", () => {
  const b = city("blr"); for (const h of [0.6, 5, 12, 23.8]) near(sunTimes(Date.UTC(2026, 11, 24, 0) + (h - 5.5) * 36e5, b.lat, b.lon).rise, "2026-12-24", "06:37", `at ${h}h`);
});
test("the skies follow each other through the day, and never leave a gap", () => {
  const b = city("blr"), s = sunTimes(Date.UTC(2026, 11, 24, 6), b.lat, b.lon), at = (h: number) => skyMix(Date.UTC(2026, 11, 24, 0) + (h - 5.5) * 36e5, s.rise, s.set);
  assert.equal(at(3).name, "night"); assert.equal(at(7).name, "dawn"); assert.equal(at(12.75).name, "day"); assert.equal(at(17.75).name, "eve"); assert.equal(at(21).name, "night");
  let was = at(0);
  for (let m = 1; m < 24 * 60; m++) { const x = at(m / 60); for (const k of ["dawn", "day", "eve", "night"] as const) { assert.ok(x[k] >= 0 && x[k] <= 1); assert.ok(Math.abs(x[k] - was[k]) < 0.05, `${k} jumps at ${m}`); assert.ok(x[k] >= was[k] - 1e-9, `${k} fades only at midnight`); } was = x; }
  assert.deepEqual({ ...at(23.9) }, { dawn: 1, day: 1, eve: 1, night: 1, name: "night" });
});
test("the sun crosses by day, the moon by night, and neither is up in the other's time", () => {
  const b = city("blr"), s = sunTimes(Date.UTC(2026, 11, 24, 6), b.lat, b.lon), at = (h: number) => skyBodies(Date.UTC(2026, 11, 24, 0) + (h - 5.5) * 36e5, s.rise, s.set), up = (p: number): boolean => p >= 0 && p <= 1;
  assert.ok(Math.abs(at(12.3).sun - 0.5) < 0.02); assert.ok(up(at(23).moon) && up(at(3).moon) && at(3).moon > 0.5 && at(23).moon < 0.5);
  for (const h of [8, 12, 16]) assert.ok(up(at(h).sun) && !up(at(h).moon), `${h}h`); for (const h of [1, 4, 20, 23]) assert.ok(!up(at(h).sun) && up(at(h).moon), `${h}h`);
});
test("white words on every colour's buttons are readable", () => {
  const lum = (h: string): number => { const f = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * f[0]! + 0.7152 * f[1]! + 0.0722 * f[2]!; };
  for (const c of COLORS) for (const x of [c.a, c.b, c.dark]) assert.ok(1.05 / (lum(x) + 0.05) >= 4.5, `${c.name} ${x}: ${(1.05 / (lum(x) + 0.05)).toFixed(2)}`);
});
