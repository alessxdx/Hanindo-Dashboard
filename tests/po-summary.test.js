/* The "Printers bought" chart above the Orders list (js/po.js): a ring of
   each model's share, with the list beside it. Made-up orders. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

/* lines: [model, qty, unit price, currency] */
function summary(lines) {
  const sb = {
    console,
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: () => null, addEventListener() {} },
    window: {},
    trkEsc: (s) => String(s),
    fxToUSD: (v, cur) => (cur === "USD" ? v : v / 2),
  };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "po.js"), "utf8"), sb);
  sb.PO_LIST = lines.map((l, i) => ({ _id: "p" + i, date: "2026-01-01", currency: l[3] || "USD", section: "" }));
  sb.PO_LINES = lines.map((l, i) => ({ poId: "p" + i, pn: "915AA" + i, description: l[0] + " printer", qty: l[1], unitPrice: l[2], sortOrder: 0 }));
  sb.PO_FYEAR = "2026";
  return { sb, html: () => sb.poSummaryHtml(sb.PO_LIST) };
}
/* the arcs: [share of the ring incl. its gap, color no.] */
const arcs = (h) => [...h.matchAll(/stroke:var\(--po-c(\d)\)' stroke-dasharray='([\d.]+) ([\d.]+)' stroke-dashoffset='(-?[\d.]+)'/g)].map((m) => ({ c: +m[1], len: +m[2], at: Math.abs(m[4]) }));

test("each model has an arc for its share of the units", () => {
  const a = arcs(summary([["K80", 75, 10], ["VKP80III", 25, 40]]).html());
  assert.deepEqual(a.map((x) => [x.c, Math.round(x.len), x.at]), [[1, 75, 0], [2, 25, 75]]);
});

test("a single model is a full ring", () => {
  assert.equal(arcs(summary([["K80", 75, 10]]).html())[0].len, 100);
});

test("models past the first six are one grey arc and one row", () => {
  const names = ["K80", "VKP80III", "TG2460H", "KPM180H", "TG2480H", "TK180", "VKP60", "TL60III"];
  const { sb, html } = summary(names.map((n, i) => [n, 80 - i * 10, 1]));
  assert.deepEqual(arcs(html()).map((x) => x.c), [1, 2, 3, 4, 5, 6, 0]);
  assert.match(html(), /2 others[\s\S]*?po-sum-u'>30 units</);
  sb.PO_SUM_ALL = true;
  assert.match(html(), /TL60III[\s\S]*Show fewer/);
  assert.doesNotMatch(html(), /2 others/);
});

test("a model keeps its color when the list is filtered", () => {
  const { sb } = summary([["K80", 100, 1], ["VKP80III", 50, 1], ["TK180", 20, 1]]);
  assert.deepEqual(arcs(sb.poSummaryHtml(sb.PO_LIST.slice(1))).map((x) => x.c), [2, 3]);
});

test("a model without prices shows a dash, not zero", () => {
  assert.match(summary([["K80", 100, null]]).html(), /po-sum-s po-cur-stack'>&mdash;</);
});
