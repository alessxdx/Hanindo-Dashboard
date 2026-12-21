/* Project Tracker running summary (js/trksum.js): which updates make the
   Money and What we've done lists, and what each line says. Made-up data. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load() {
  const sb = { trkEsc: (s) => String(s), trkEntriesFor: () => [], console };
  vm.createContext(sb);
  const f = path.join(__dirname, "..", "js", "trksum.js");
  vm.runInContext(fs.readFileSync(f, "utf8"), sb, { filename: f });
  return sb;
}
const plain = (v) => JSON.parse(JSON.stringify(v));
const E = (o) => ({ _id: o.id || "x", date: "2026-11-01", type: "Note", title: "", details: "", attachments: [], amount: null, ...o });

test("notes that talk about money go in Money, with the money sentences", () => {
  const sb = load();
  const l = plain(sb.trkSumLine(E({ title: "Update on the broken sample", details:
    "The factory says it was not their fault.\n\nHowever, the agent will not pay anything for this sample.\nPlan before: buy it and deduct from the next PO" })));
  assert.equal(l.kind, "money");
  assert.equal(l.text, "Update on the broken sample");
  assert.match(l.sub, /will not pay anything/);
  assert.match(l.sub, /deduct from the next PO/);
  assert.doesNotMatch(l.sub, /not their fault/);
});

test("an untitled chat about money uses that sentence", () => {
  const sb = load();
  const l = plain(sb.trkSumLine(E({ type: "WhatsApp", details: "still testing.\n\nbad packaging: the factory agreed the sample is free instead" })));
  assert.equal(l.kind, "money");
  assert.equal(l.text, "bad packaging: the factory agreed the sample is free instead");
});

test("payments show the amount in the project's currency", () => {
  const sb = load();
  const l = plain(sb.trkSumLine(E({ type: "Payment received", amount: 1500000 }), "IDR"));
  assert.equal(l.kind, "money");
  assert.equal(l.text, "Received " + (1500000).toLocaleString() + " IDR");
});

test("quotations name their file, or the table's grand total", () => {
  const sb = load();
  let l = plain(sb.trkSumLine(E({ type: "Quotation", attachments: [{ name: "Q001 - Demo.pdf" }, { name: "Q002.pdf" }] })));
  assert.equal(l.text, "Quotation sent");
  assert.equal(l.sub, "Q001 - Demo (+1 more)");
  l = plain(sb.trkSumLine(E({ type: "Quotation", title: "Revised offer", details: "| No | Description | Total |\n| 1 | Widget | 1,000 |\n| | **Grand Total** | **1,100** |" })));
  assert.equal(l.text, "Revised offer");
  assert.equal(l.sub, "Grand Total: 1,100");
});

test("titles that say something happened go in What we've done; plain notes are left out", () => {
  const sb = load();
  assert.equal(sb.trkSumLine(E({ title: "Customer received the unit today" })).kind, "done");
  assert.equal(sb.trkSumLine(E({ type: "Meeting", title: "Catch-up" })).kind, "done");
  assert.equal(sb.trkSumLine(E({ details: "asked them for an update" })), null);
});

test("lists keep the timeline's order, and amounts are bolded", () => {
  const sb = load();
  const it = plain(sb.trkSummaryItems([
    E({ id: "b", date: "2026-11-05", title: "Price accepted" }),
    E({ id: "a", date: "2026-11-01", title: "Sample shipped" }),
    E({ id: "c", date: "2026-10-01", details: "first downpayment Rp 692,640,000 (30% of the total)" }),
  ]));
  assert.deepEqual(it.money.map((x) => x.id), ["b", "c"]);
  assert.deepEqual(it.done.map((x) => x.id), ["a"]);
  assert.match(sb.trkSumAmtHtml("first downpayment Rp 692,640,000 (30% of it)"), /<b>Rp 692,640,000<\/b>.*<b>30%<\/b>/);
});
