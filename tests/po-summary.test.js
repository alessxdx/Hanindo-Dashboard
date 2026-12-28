/* The "Printers bought" chart above the Orders list (js/po.js): units and
   money as separate bars. Made-up orders. */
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
const widths = (h) => [...h.matchAll(/<i( class='top')? style='width:([\d.]+)%'/g)].map((m) => [+m[2], !!m[1]]);

test("units and spend have their own bars, the biggest of each marked", () => {
  const h = summary([["K80", 100, 10], ["VKP80III", 50, 40]]).html();
  assert.deepEqual(widths(h), [[100, true], [50, false], [50, false], [100, true]]);
  assert.match(h, /<b>K80<\/b> is the most bought \(67% of units\), but <b>VKP80III<\/b> costs the most in total \(67% of spend\)/);
});

test("one model leading both is said once", () => {
  assert.match(summary([["K80", 100, 10], ["TK180", 50, 10]]).html(), /<b>K80<\/b> leads both: 67% of units and 67% of spend/);
});

test("without prices there is no spend bar and no spend claim", () => {
  const h = summary([["K80", 100, null], ["TK180", 50, null]]).html();
  assert.equal(widths(h).length, 2);
  assert.doesNotMatch(h, /of spend/);
});

test("other currencies are compared in USD and say so", () => {
  const h = summary([["K80", 10, 10, "USD"], ["TK180", 5, 20, "EUR"]]).html();
  assert.deepEqual(widths(h).map((w) => w[0]), [100, 100, 50, 50]);
  assert.match(h, /compare in USD/);
});

test("models past the first six are added up in one row", () => {
  const names = ["K80", "VKP80III", "TG2460H", "KPM180H", "TG2480H", "TK180", "VKP60", "TL60III"];
  const { sb, html } = summary(names.map((n, i) => [n, 80 - i * 10, 1]));
  assert.match(html(), /2 other models[\s\S]*?po-sum-u'>30</);
  sb.PO_SUM_ALL = true;
  assert.match(html(), /TL60III[\s\S]*Show fewer/);
  assert.doesNotMatch(html(), /other models/);
});
