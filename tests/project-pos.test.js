/* The PO list on a project: which POs count, and which one a payment pays. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadReaders } = require("./helpers.js");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load(entries, project) {
  const p = { _id: "p1", estValue: 1100, currency: "IDR", payment: "Partially paid", ...project };
  const el = { addEventListener() {}, querySelectorAll: () => [], classList: { add() {}, remove() {} }, style: {}, dataset: {} };
  const sb = loadReaders();
  sb.document.addEventListener = () => {};
  sb.document.getElementById = (id) => sb.__elements[id] || el;
  sb.document.querySelector = () => null;
  sb.window.addEventListener = () => {};
  sb.addEventListener = () => {};
  sb.localStorage = { getItem: () => null, setItem() {} };
  sb.location = { hash: "" };
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", "tracker.js"), "utf8"), sb);
  sb.fmtNoSize = (t) => String(t || ""); /* lives in render.js */
  sb.TRK_PROJECTS = [p];
  sb.TRK_SEL = "p1";
  sb.TRK_ENTRIES = entries.map((e, i) => ({ _id: "e" + i, projectId: "p1", title: "", poId: "", amount: null, createdAt: "", ...e }));
  return { sb, p };
}
const PO = (date, amount) => ({ type: "Purchase order", date, amount });
const PAY = (date, amount, poId) => ({ type: "Payment received", date, amount, poId: poId || "" });
const rows = (sb, p) => sb.trkPoList(p).map((x) => [x.value, x.paid, x.left, x.status].join("/"));

test("a payment fills the oldest PO first; the new PO stays unpaid", () => {
  const { sb, p } = load([PO("2026-12-30", 100), PAY("2026-11-19", 300), PO("2026-10-28", 1000), PO("2026-10-23", null)]);
  assert.deepEqual([...rows(sb, p)], ["1000/300/700/Partially paid", "100/0/100/Not paid"]);
  assert.match(sb.trkPoListHtml(p), /30% paid/);
});

test("a payment picked for a PO goes to that PO", () => {
  const { sb, p } = load([PO("2026-10-28", 1000), PO("2026-12-30", 100), PAY("2027-01-20", 100, "e1")]);
  assert.deepEqual([...rows(sb, p)], ["1000/0/1000/Not paid", "100/100/0/Fully paid"]);
});

test("a payment bigger than the first PO goes on to the next", () => {
  const { sb, p } = load([PO("2026-10-28", 1000), PO("2026-12-30", 100), PAY("2027-01-20", 1050)]);
  assert.deepEqual([...rows(sb, p)], ["1000/1000/0/Fully paid", "100/50/50/Partially paid"]);
});

test("one valued PO shows no list; a fully paid project shows every PO paid", () => {
  const one = load([PO("2026-10-28", 1000), PO("2026-10-23", null)]);
  assert.equal(one.sb.trkPoListHtml(one.p), "");
  const all = load([PO("2026-10-28", 1000), PO("2026-12-30", 100), PAY("2027-01-20", 1078)], { payment: "Fully paid" });
  assert.deepEqual([...rows(all.sb, all.p)], ["1000/1000/0/Fully paid", "100/78/0/Fully paid"]);
});

test("delivery: a linked Delivery entry, else the estimate in the PO's details", () => {
  const { sb, p } = load([PO("2025-11-12", 100), { ...PO("2025-11-12", 100), details: "2 balancers\nEstimated delivery: Jan 2027" }, PO("2025-11-12", 100),
    { type: "Delivery", date: "2026-06-18", poId: "e0" }]);
  const h = sb.trkPoListHtml(p);
  assert.match(h, /has-dl.*<span>Delivery<\/span>/);
  assert.match(h, /Delivered<\/span><small class='trk-pos-dl'>18 Jun 2026/);
  assert.match(h, /Estimated<\/span><small class='trk-pos-dl'>Jan 2027/);
  assert.match(h, /No date yet/);
  const none = load([PO("2026-10-28", 1000), PO("2026-12-30", 100)]);
  assert.doesNotMatch(none.sb.trkPoListHtml(none.p), /Delivery/);
});

test("po_entry_id is only written once the column exists", () => {
  const { sb } = load([]);
  const e = { projectId: "p1", type: "Payment received", amount: 5, poId: "e9" };
  assert.ok(!("po_entry_id" in sb.trkEToDb(e)));
  sb.TRK_PO_LINK = true;
  assert.equal(sb.trkEToDb(e).po_entry_id, "e9");
  assert.equal(sb.trkEToDb({ ...e, type: "Purchase order" }).po_entry_id, null);
  assert.equal(sb.trkEToDb({ ...e, type: "Purchase order" }).amount, 5);
});

test("a further PO's PDF is added to the project value, not put in its place", async () => {
  const { sb, p } = load([PO("2026-10-28", 1000)], { estValue: 1000 });
  const E = sb.__elements;
  E["te-po"] = { style: {} };
  E["te-type"] = { value: "Purchase order" };
  E["te-amount"] = { value: "" };
  E["modal-trk-entry"] = { getAttribute: () => null };
  sb.document.getElementById = (id) => E[id] || null;
  const res = { total: 100, beforeTax: 90, currency: "IDR", looksPO: true };
  sb.TRK_PO = { res };
  sb.trkPoShow();
  assert.match(E["te-po"].innerHTML, /id='te-po-val' checked.*Add to the project value/);
  assert.equal(E["te-amount"].value, "100");
  E["te-po-val"] = { checked: true };
  E["te-po-valhow"] = { value: "add" };
  sb.SB_URL = ""; sb.sbH = () => ({});
  let sent;
  sb.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true }; };
  await sb.trkPoApply("p1");
  assert.equal(sent.est_value, 1100);
  assert.equal(p.estValue, 1100);
});

test("short PO names; parts of one PO keep their titles", () => {
  const { sb } = load([]);
  const names = (...titles) => Object.values(sb.trkPoNames(titles.map((title, i) => ({ _id: "n" + i, title }))));
  assert.deepEqual(names("PO from Acme to Us", "Received PO from Acme for the addtional work", ""),
    ["1st PO", "2nd PO (additional work)", "3rd PO"]);
  assert.deepEqual(names("16 units P80", "2 units P80 AEA"), ["1st PO (16 units P80)", "2nd PO (2 units P80 AEA)"]);
  assert.deepEqual(names("PO A-101", "PO A-102"), ["1st PO", "2nd PO"]);
  assert.deepEqual(names("North store \u2014 PO 12/AB/2026", "South store \u2014 PO 12/AB/2026"),
    ["North store \u2014 PO 12/AB/2026", "South store \u2014 PO 12/AB/2026"]);
});
