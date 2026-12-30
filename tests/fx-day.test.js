/* USD equivalents at the rate of the price's own date (js/fx.js) */
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load(fetchImpl) {
  const store = {};
  const sb = {
    asked: [],
    localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } },
    document: { getElementById: () => null },
  };
  sb.fetch = (u) => { sb.asked.push(u); return fetchImpl ? fetchImpl(u) : Promise.reject(new Error("offline")); };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "fx.js"), "utf8"), sb);
  sb.asked.length = 0;
  return sb;
}
const settle = () => new Promise((r) => setTimeout(r, 30));

test("dates: a day, a month alone, and no usable date", () => {
  const { fxDay } = load();
  assert.deepEqual({ ...fxDay("17 Apr 2026") }, { iso: "2026-04-17", month: false });
  assert.deepEqual({ ...fxDay("2025-01-01") }, { iso: "2025-01-01", month: false });
  assert.deepEqual({ ...fxDay("Jul 2026") }, { iso: "2026-07-15", month: true });
  for (const d of ["", null, "Sep\u2013Oct 2025", "2026", "3 Foo 2026"]) assert.equal(fxDay(d), null);
});

test("a kept date uses that day's rate without a request", () => {
  const sb = load(), r = sb.fxRateOn("IDR", "17 Apr 2026");
  assert.equal(Math.round(9580000 / r.rate), 558);
  assert.match(r.note, /on 17 Apr 2026$/);
  assert.equal(sb.fxRateOn("RMB", "30 Sep 2026").rate, 6.7052);
  assert.equal(sb.asked.length, 0);
});

test("no date, or older than the history: today's rate, and it says so", () => {
  const sb = load(); sb.FX.live = true;
  assert.match(sb.fxRateOn("RMB", "").note, /today's rate, no date/);
  assert.match(sb.fxRateOn("IDR", "5 Jan 2020").note, /today's rate\)/);
  assert.equal(sb.asked.length, 0);
});

test("a new date is fetched once; a missing day uses the day before", async () => {
  const sb = load((u) => u.includes("2026-03-07") ? Promise.resolve({ ok: true, json: () => Promise.resolve({ usd: { idr: 17000, cny: 6.9, sgd: 1.27, eur: 0.85 } }) }) : Promise.resolve({ ok: false, status: 404 }));
  sb.fxRateOn("IDR", "8 Mar 2026"); sb.fxRateOn("IDR", "8 Mar 2026");
  await settle();
  assert.equal(sb.fxRateOn("IDR", "8 Mar 2026").rate, 17000);
  assert.equal(sb.asked.length, 3);
  assert.ok(sb.asked.every((u) => !/IDR|price/i.test(u)));
});
