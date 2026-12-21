/* Notes running summary (js/ntsum.js): which lines of the POSIVA updates
   make the Money list, and the headlines in What we've done. Made-up data. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load() {
  const sb = { trkEsc: (s) => String(s), console,
    ntDateIso: (t) => { const m = /^(\d{1,2}) (\w{3}) (\d{4})$/.exec(t || ""); if (!m) return ""; const mo = "JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[2]) / 3 + 1; return m[3] + "-" + String(mo).padStart(2, "0") + "-" + m[1].padStart(2, "0"); } };
  vm.createContext(sb);
  const f = path.join(__dirname, "..", "js", "ntsum.js");
  vm.runInContext(fs.readFileSync(f, "utf8"), sb, { filename: f });
  return sb;
}
const plain = (v) => JSON.parse(JSON.stringify(v));
const N = (id, date, desc) => ({ _id: id, date, desc, value: "", sub: "", cat: "POSIVA updates" });

const notes = [
  N("a", "3 Nov 2026", "Team looking for other suppliers"),
  N("b", "4 Nov 2026", "**Design patent**\n• Registration fee = RMB 1,000.00\nYearly fee for 3 years\n= RMB 300.00\n= RMB 1,300.00\nWe file next week"),
  N("c", "1 Oct 2026", "Starting capital 500,000 yuan\nPartner A 400,000\nPartner B 100,000"),
  N("d", "5 Nov 2026", "Demo of the payment terminal app went well"),
  N("e", "6 Nov 2026", "Signed contract and made payment for the patent"),
];

test("money lines are picked, amounts first, '=' lines joined to what they are for", () => {
  const it = plain(load().ntSummaryItems(notes));
  assert.deepEqual(it.money.map((x) => x.id), ["e", "b", "c"]);
  const b = it.money.find((x) => x.id === "b");
  assert.equal(b.text, "Design patent");
  assert.deepEqual(b.lines, ["Registration fee = RMB 1,000.00", "Yearly fee for 3 years = RMB 1,300.00"]);
  assert.deepEqual(it.money.find((x) => x.id === "c").lines, ["Partner A 400,000", "Partner B 100,000"]);
});

test("'payment terminal' is a product, not money; every note gets a headline, newest first", () => {
  const it = plain(load().ntSummaryItems(notes));
  assert.ok(!it.money.some((x) => x.id === "d"));
  assert.deepEqual(it.done.map((x) => x.id), ["e", "d", "b", "a", "c"]);
});

test("only POSIVA categories get the card, and amounts are bold", () => {
  const sb = load();
  assert.equal(sb.ntSummaryHtml("RAASM", notes), "");
  assert.equal(sb.ntSummaryHtml("", notes), "");
  assert.match(sb.ntSummaryHtml("POSIVA updates", notes), /class='nt-card nt-sum'/);
  assert.equal(sb.ntSumAmt("advance: CNY 60,000, due in 30 days"), "advance: <b>CNY 60,000</b>, due in 30 days");
});

test("money lines split into an item and an amount for the table", () => {
  const sb = load();
  const s = (l) => plain(sb.ntSumSplit(l));
  assert.deepEqual(s("Running cost about RMB 4,000/year (server, data)"), { item: "Running cost · server, data", amount: "RMB 4,000/year" });
  assert.deepEqual(s("RMB 2,000 on the website"), { item: "The website", amount: "RMB 2,000" });
  assert.deepEqual(s("Capital 1 million yuan = $150,000"), { item: "Capital", amount: "1 million yuan ($150,000)" });
  assert.deepEqual(s("Partner A 400,000"), { item: "Partner A", amount: "400,000" });
  assert.deepEqual(s("The team has about RMB 5,000 in the account."), { item: "The team has about RMB 5,000 in the account", amount: "RMB 5,000" });
  assert.deepEqual(s("Signed the contract"), { item: "Signed the contract", amount: "" });
  assert.match(sb.ntSummaryHtml("POSIVA updates", notes), /<table class='nt-sum-tbl'>/);
});
