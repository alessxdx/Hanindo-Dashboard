/* The spend card and the Ordered column on Purchase Orders (js/po.js).
   Made-up orders. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

/* orders: { date, total?, section?, lines: [[pn, description, qty, unit price]] } */
function load(orders, year = "2026") {
  const sb = {
    console,
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: () => null, addEventListener() {} },
    window: {},
    trkEsc: (s) => String(s).replace(/</g, "&lt;"),
    fxToUSD: (v, cur) => (cur === "USD" ? v : v / 2),
  };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "po.js"), "utf8"), sb);
  sb.PO_LINES = orders.flatMap((o, i) => o.lines.map((l, j) => ({ poId: "p" + i, pn: l[0], description: l[1], qty: l[2], unit: "pcs", unitPrice: l[3], sortOrder: j })));
  sb.PO_LIST = orders.map((o, i) => ({ _id: "p" + i, date: o.date, currency: o.currency || "USD", section: o.section || "", total: o.total ?? o.lines.reduce((t, l) => t + l[2] * l[3], 0) }));
  sb.PO_SECTION = orders[0].section || "";
  sb.PO_FYEAR = year;
  return sb;
}
const K80 = ["915A1", "K80 USB", 10, 100];
const HEAD = ["43000A", "Thermal head K80", 5, 20];
const CABLE = ["26900A", "Power cable", 50, 1];
const strip = (h) => h.replace(/<[^>]+>/g, "").replace(/&times;/g, "x");

test("spend splits into printers and parts that add up to the total", () => {
  const sb = load([{ date: "2026-03-05", lines: [K80, HEAD] }, { date: "2026-05-01", lines: [CABLE] }]);
  const sp = sb.poSpendParts(sb.PO_LIST);
  assert.deepEqual([sp.total, sp.printers, sp.parts, sp.open], [1150, 1000, 150, 0]);
});

test("money no item explains is not called parts", () => {
  const sb = load([{ date: "2026-03-05", total: 1300, lines: [K80, HEAD] }]);
  const sp = sb.poSpendParts(sb.PO_LIST);
  assert.deepEqual([sp.parts, sp.open], [100, 200]);
  assert.match(sb.poSpendSplitHtml(sp), /Not in the items/);
});

test("columns are the twelve months of a year, or every year in between", () => {
  const orders = [{ date: "2024-03-05", lines: [K80] }, { date: "2026-05-01", lines: [CABLE] }];
  let sb = load(orders, "");
  assert.deepEqual([...sb.poSpendParts(sb.PO_LIST).cols].map((c) => [c.label, c.total]).join(), "2024,1000,2025,0,2026,50");
  sb = load(orders.slice(1));
  const cols = sb.poSpendParts(sb.PO_LIST).cols;
  assert.equal(cols.length, 12);
  assert.equal(cols[4].total, 50);
});

test("no orders found does not break the card", () => {
  const sb = load([{ date: "2026-03-05", lines: [K80] }], "");
  const sp = sb.poSpendParts([]);
  assert.equal(sb.poSpendColsHtml(sp) + sb.poSpendSplitHtml(sp) + sb.poSpendFactsHtml([], sp), "");
});

test("an order shows its printers by model, then how many kinds of parts", () => {
  const sb = load([{ date: "2026-03-05", lines: [CABLE, K80, ["915A2", "K80 RS232", 5, 90], HEAD] }]);
  assert.equal(strip(sb.poWhatHtml(sb.PO_LIST[0])), "15x K80 + 2 kinds of parts");
});

test("an order of parts names the two that cost most", () => {
  const sb = load([{ date: "2026-03-05", lines: [CABLE, HEAD, ["21A", "Roller <b>", 1, 60]] }]);
  assert.equal(sb.poWhatHtml(sb.PO_LIST[0]).replace(/&times;/g, "x"), "5x Thermal head K80, 1x Roller &lt;b> <span>+ 1 more</span>");
});

test("Automotive has no printer split", () => {
  const sb = load([{ date: "2026-03-05", section: "Automotive", currency: "EUR", lines: [["915A1", "Wheel balancer", 2, 100]] }]);
  assert.equal(sb.poSpendSplitHtml(sb.poSpendParts(sb.PO_LIST)), "");
  assert.equal(strip(sb.poWhatHtml(sb.PO_LIST[0])), "2x Wheel balancer");
});
