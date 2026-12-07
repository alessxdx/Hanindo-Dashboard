/* Quotation PDF parser (js/parse.js): parseQuotation() turns the text
   lines of a Gralessando / CUSTOM quotation into form fields. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadReaders, plain } = require("./helpers");

const STANDARD = [
  "Gralessando (S) Pte Ltd, 10 Anson Road, Singapore 079903",
  "Ref No. : GSQ-2026-118",
  "COMPANY : Philippine Airlines Inc.",
  "PAL Center, Pasay City, Philippines",
  "ATTENTION : Ms. Reyes",
  "DATE : 12 November 2026",
  "PRODUCTS : Kiosk printers",
  "Printer ATB & Accessories :",
  "1 22 TK180 Metal ARINC (5 years warranty) $ 1,280.00 $ 28,160.00",
  "P/N : 915DX010100733",
  "2 10 Paper roll holder $ 45.00 $ 450.00",
  "Goodwill discount : $ (2,100.00)",
  "DAP to Bohol Airport : $ 3,240.00",
  "Total DAP - Bohol Airport : $ 29,750.00",
  "Currency : U.S. Dollars",
  "Prices valid till 31 December 2026.",
];

test("standard quotation: header, items, discount, DAP and total", () => {
  const sb = loadReaders();
  const q = plain(sb.parseQuotation(STANDARD));
  assert.equal(q.ref, "GSQ-2026-118");
  assert.equal(q.company, "Philippine Airlines Inc.");
  assert.equal(q.date, "12 Nov 2026");
  assert.equal(q.currency, "USD");
  assert.equal(q.warranty, "5Y");
  assert.equal(q.terms, "DAP");
  assert.equal(q.project, "Bohol Airport");
  assert.equal(q.totalOverride, 29750);
  assert.deepEqual(q.items, [
    { type: "printer", name: "TK180 Metal ARINC (ATB)", pn: "915DX010100733", qty: 22, unitPrice: 1280 },
    { type: "other", name: "Paper roll holder", pn: "", qty: 10, unitPrice: 45 },
    { type: "discount", name: "Goodwill discount", pn: "", qty: 1, unitPrice: -2100 },
    { type: "shipping_adjustment", name: "DAP to Bohol Airport", pn: "", qty: 1, unitPrice: 3240 },
  ]);
  assert.ok(q.notes.includes("Products: Kiosk printers"));
  assert.ok(q.notes.includes("Prices valid till 31 December 2026"));
  assert.equal(q.notes[0], "Quotation Ref: GSQ-2026-118");
});

test("country comes from the buyer's address, not our Singapore letterhead", () => {
  const sb = loadReaders();
  const q = sb.parseQuotation(STANDARD);
  assert.equal(q.country, "Philippines");
});

test("customer is matched to an existing customer name inside COMPANY", () => {
  const sb = loadReaders({ TX: [{ customer: "Philippine Airlines" }, { customer: "Philippine" }] });
  const q = plain(sb.parseQuotation(STANDARD));
  assert.equal(q.customer, "Philippine Airlines");
  assert.ok(q.notes.includes("Quoted to: Philippine Airlines Inc."));
});

test("unknown customer keeps the COMPANY text", () => {
  const sb = loadReaders();
  assert.equal(sb.parseQuotation(STANDARD).customer, "Philippine Airlines Inc.");
});

test("TPH thermal print heads are parts, not printers; BTP section tag", () => {
  const sb = loadReaders();
  const q = plain(sb.parseQuotation([
    "Printer BTP :",
    "1 5 KPM180H $ 300.00 $ 1,500.00",
    "2 3 TPH for TK180 $ 90.00 $ 270.00",
  ]));
  assert.equal(q.items[0].type, "printer");
  assert.equal(q.items[0].name, "KPM180H (BTP)");
  assert.equal(q.items[1].type, "other");
  assert.equal(q.items[1].name, "TPH for TK180");
});

test("labour rows: wrapped label before the row and continuation after it", () => {
  const sb = loadReaders();
  const q = plain(sb.parseQuotation([
    "Installation works :",
    "1 3 24 Installation labour: Total 3 people for 24 days $ 36,000.00",
    "Overtime labour fee:",
    "2 2 5 2 people $ 4,000.00",
    "overtime base on per block basis up to 5 days",
    "1. Prices exclude GST",
  ]));
  assert.deepEqual(q.items, [
    { type: "other", name: "Installation labour: Total 3 people for 24 days", pn: "", qty: 1, unitPrice: 36000 },
    { type: "other", name: "Overtime labour fee: 2 people overtime base on per block basis up to 5 days", pn: "", qty: 1, unitPrice: 4000 },
  ]);
});

test("recurring fee rows: unit count goes in the name, the total is not multiplied", () => {
  const sb = loadReaders();
  const q = plain(sb.parseQuotation([
    "Maintenance :",
    "1 50 Monthly maintenance fee per month for Year 1 coverage $ 23,800.00",
  ]));
  assert.deepEqual(q.items, [
    { type: "other", name: "Monthly maintenance fee per month for Year 1 coverage (50 units)", pn: "", qty: 1, unitPrice: 23800 },
  ]);
});

test("Ex-works total sets EXW terms; SGD currency; warranty in words", () => {
  const sb = loadReaders();
  const q = plain(sb.parseQuotation([
    "1 2 TK180 Plastic $ 500.00 $ 1,000.00",
    "Total Ex-works Singapore : $ 1,000.00",
    "Currency : Singapore Dollars",
    "Warranty : 2 (TWO) YEARS from delivery",
  ]));
  assert.equal(q.terms, "EXW");
  assert.equal(q.currency, "SGD");
  assert.equal(q.warranty, "2Y");
  assert.equal(q.totalOverride, 1000);
});

test("a PDF with no item rows gives no items (the form then says fill manually)", () => {
  const sb = loadReaders();
  const q = sb.parseQuotation(["PURCHASE ORDER", "PO No: 4500012345", "Grand Total 12,000.00"]);
  assert.equal(q.items.length, 0);
});
