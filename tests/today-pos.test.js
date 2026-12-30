/* Today's money owed on a project with several POs. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadReaders } = require("./helpers.js");

function load(entries) {
  const el = { addEventListener() {}, querySelectorAll: () => [], classList: { add() {}, remove() {} }, style: {}, dataset: {} };
  const sb = loadReaders();
  sb.document.addEventListener = () => {};
  sb.document.getElementById = () => el;
  sb.document.querySelector = () => null;
  sb.window.addEventListener = () => {};
  sb.addEventListener = () => {};
  sb.localStorage = { getItem: () => null, setItem() {} };
  sb.location = { hash: "" };
  sb.fmtNoSize = sb.fmtNoSize || ((s) => String(s || ""));
  for (const f of ["tracker.js", "today.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8"), sb);
  sb.trkToday = () => "2026-12-30";
  sb.TRK_PROJECTS = [{ _id: "p1", name: "Stores", status: "Won", payment: "Partially paid", estValue: 300, currency: "IDR", notes: "Payment terms: 30 days after invoice" }];
  sb.TRK_ENTRIES = entries.map((e, i) => ({ _id: "e" + i, projectId: "p1", title: "", details: "", poId: "", amount: null, createdAt: "" + i, ...e }));
  return sb;
}
const PO = (title) => ({ type: "Purchase order", date: "2025-11-12", title, amount: 100 });
const base = [PO("A"), PO("B"), PO("C"), { type: "Payment received", date: "2026-09-17", amount: 100, poId: "e0" }];
const rows = (sb) => [...sb.tdMoneyOwed()].map((r) => [r.poName || "all", r.state, r.due || "", r.amt].join("/"));

test("invoices linked to a PO: one line per unpaid PO, each with its own state", () => {
  const sb = load([...base, { type: "Invoice", date: "2026-06-18", poId: "e0" }, { type: "Invoice", date: "2026-12-15", poId: "e1" }]);
  assert.deepEqual(rows(sb), ["2nd PO (B)/later/2027-01-14/100", "3rd PO (C)/noinv//100"]);
  assert.equal(sb.tdProjects(sb.tdMoneyOwed()), 1);
});

test("an invoice without a PO goes to the oldest PO that has none", () => {
  const sb = load([...base, { type: "Invoice", date: "2026-06-18", poId: "e0" }, { type: "Invoice", date: "2026-12-15" }]);
  assert.deepEqual(rows(sb), ["2nd PO (B)/later/2027-01-14/100", "3rd PO (C)/noinv//100"]);
});

test("no invoice linked: the project stays one line", () => {
  assert.deepEqual(rows(load([...base, { type: "Invoice", date: "2026-12-15" }])), ["all/later/2027-01-14/200"]);
});

test("a project switched to Done is not money owed", () => {
  const sb = load(base);
  assert.equal(sb.tdMoneyOwed().length, 1);
  sb.TRK_PROJECTS[0].done = true;
  assert.equal(sb.tdMoneyOwed().length, 0);
});

test("delivered needs a delivery for each PO; an invoice keeps its PO when saved", () => {
  const D = { type: "Delivery", date: "2026-06-18" };
  const one = load([...base, D]), all = load([...base, D, D, D]);
  assert.equal(one.trkIsDelivered(one.TRK_PROJECTS[0]), false);
  assert.equal(all.trkIsDelivered(all.TRK_PROJECTS[0]), true);
  one.TRK_PO_LINK = true;
  assert.equal(one.trkEToDb({ projectId: "p1", type: "Invoice", poId: "e1" }).po_entry_id, "e1");
});

test("a paid down payment invoice doesn't make the rest due", () => {
  const dp = [PO("A"), { type: "Invoice", date: "2026-12-10", title: "Invoice 1 (DP 50%)" }];
  const paid = { type: "Payment received", date: "2026-12-18", amount: 150 };
  assert.deepEqual(rows(load([...dp, paid])), ["all/noinv//150"]);
  assert.deepEqual(rows(load(dp)), ["all/soon/2027-01-09/300"]);
  assert.deepEqual(rows(load([...dp, paid, { type: "Invoice", date: "2026-12-20", title: "Invoice 2" }])), ["all/later/2027-01-19/150"]);
});

test("days before delivery are not days after the invoice", () => {
  const sb = load([]);
  const days = (s) => { const r = sb.tdTerms([s]); return [r.days, r.assumed]; };
  assert.deepEqual(days("Payment terms: 50% DP, 50% 2 days before delivery"), [30, true]);
  assert.deepEqual(days("Payment terms: 50% 2 days before delivery, 50% 45 days after invoice"), [45, false]);
  assert.deepEqual(days("Payment terms: 14 days"), [14, false]);
});
