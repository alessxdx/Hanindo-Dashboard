/* PO / invoice / quotation PDF reader (js/poread.js). poReadCells() is
   replaced by a fake text layout (see helpers.fakeCells), so these tests
   cover the reading logic without pdf.js or real PDF files. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadReaders, readPo, plain } = require("./helpers");

/* ---------- small helpers ---------- */

test("poReadNum reads Indonesian, English and plain number formats", () => {
  const sb = loadReaders();
  assert.equal(sb.poReadNum("214,562,000"), 214562000);
  assert.equal(sb.poReadNum("214.562.000,00"), 214562000);
  assert.equal(sb.poReadNum("1,234.56"), 1234.56);
  assert.equal(sb.poReadNum("1.234,56"), 1234.56);
  assert.equal(sb.poReadNum("12500"), 12500);
  assert.equal(sb.poReadNum("12,5"), 12.5);
  assert.equal(sb.poReadNum("35.000"), 35000);
  assert.equal(sb.poReadNum("abc"), null);
});

test("poAmounts skips percentages and dates", () => {
  const sb = loadReaders();
  const a = plain(sb.poAmounts("PPN 11% on 26/11/2026: 1,100,000"));
  assert.deepEqual(a.map((x) => x.v), [1100000]);
  assert.equal(a[0].sep, true);
});

test("poDate reads numeric, Indonesian and English dates", () => {
  const sb = loadReaders();
  assert.equal(sb.poDate("2026-11-26"), "2026-11-26");
  assert.equal(sb.poDate("26/11/2026"), "2026-11-26");
  assert.equal(sb.poDate("11/26/2026"), "2026-11-26");
  assert.equal(sb.poDate("03/04/2026", false), "2026-04-03");
  assert.equal(sb.poDate("03/04/2026", true), "2026-03-04");
  assert.equal(sb.poDate("26 Nopember 2026"), "2026-11-26");
  assert.equal(sb.poDate("3 Desember 2026"), "2026-12-03");
  assert.equal(sb.poDate("November 26th, 2026"), "2026-11-26");
  assert.equal(sb.poDate("no date here"), "");
});

test("poUsDates spots month-first documents", () => {
  const sb = loadReaders();
  assert.equal(sb.poUsDates("Date 11/26/2026 due 12/30/2026"), true);
  assert.equal(sb.poUsDates("Date 26/11/2026"), false);
});

test("poCurOf recognises codes and symbols", () => {
  const sb = loadReaders();
  assert.equal(sb.poCurOf("IDR 1,000"), "IDR");
  assert.equal(sb.poCurOf("Rp. 1.000.000"), "IDR");
  assert.equal(sb.poCurOf("seratus juta rupiah"), "IDR");
  assert.equal(sb.poCurOf("S$ 500"), "SGD");
  assert.equal(sb.poCurOf("US$ 500"), "USD");
  assert.equal(sb.poCurOf("CNY 800"), "RMB");
  assert.equal(sb.poCurOf("$ 500"), "USD");
  assert.equal(sb.poCurOf("500"), "");
});

/* ---------- whole documents ---------- */

const PO_IDR = [
  "PURCHASE ORDER",
  [[40, "PO No :"], [140, "PO-2026-0412"]],
  [[40, "Date :"], [140, "26/11/2026"]],
  [[40, "Contact :"], [140, "Budi Santoso budi@acme.co.id"]],
  "",
  [[40, "Supplier :"], [140, "PT Hanindo Citra"]],
  [[40, "Attn :"], [140, "Our Sales sales@hanindo.co.id"]],
  "",
  [[40, "Payment Terms :"], [160, "30% down payment, 70% after delivery"]],
  [[40, "Delivery Terms :"], [160, "DDP Jakarta"]],
  [[300, "Sub Total"], [400, "IDR 100,000,000"]],
  [[300, "PPN 11%"], [400, "IDR 11,000,000"]],
  [[300, "Grand Total"], [400, "IDR 111,000,000"]],
].map((r) => (r === "" ? [[40, " "]] : r));

test("purchase order: number, date, total after tax, terms and buyer contact", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, PO_IDR, "PO-2026-0412.pdf"));
  assert.equal(r.looksPO, true);
  assert.equal(r.isInvoice, false);
  assert.equal(r.isQuote, false);
  assert.equal(r.poNo, "PO-2026-0412");
  assert.equal(r.date, "2026-11-26");
  assert.equal(r.currency, "IDR");
  assert.equal(r.total, 111000000);
  assert.equal(r.beforeTax, 100000000);
  assert.equal(r.payTerms, "30% down payment, 70% after delivery");
  assert.equal(r.shipTerms, "DDP Jakarta");
  /* the buyer's contact, never our own (Hanindo) side */
  assert.deepEqual(r.contact, { name: "Budi Santoso", email: "budi@acme.co.id", phone: "" });
  assert.equal(r.found, true);
});

test("invoice: invoice number, customer PO kept, flagged as invoice", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "TAX INVOICE",
    [[40, "Invoice No :"], [140, "IV-26-0098"]],
    [[40, "PO No :"], [140, "4500012345"]],
    [[40, "Date :"], [140, "30/11/2026"]],
    [[300, "Grand Total"], [400, "USD 12,400.00"]],
  ], "scan.pdf"));
  assert.equal(r.isInvoice, true);
  assert.equal(r.invNo, "IV-26-0098");
  assert.equal(r.poNo, "4500012345");
  assert.equal(r.total, 12400);
  assert.equal(r.currency, "USD");
  assert.equal(r.found, true);
});

test("invoice number falls back to the file name (IV... / INV...)", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "INVOICE",
    [[40, "Customer PO :"], [140, "4500012345"]],
    [[300, "Grand Total"], [400, "USD 12,400.00"]],
  ], "IV2600123.pdf"));
  assert.equal(r.isInvoice, true);
  assert.equal(r.invNo, "IV2600123");
});

test("a purchase order heading with an invoice-looking file name stays a PO", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "PURCHASE ORDER",
    [[40, "PO No :"], [140, "PO-77821"]],
    [[300, "Grand Total"], [400, "USD 2,000.00"]],
  ], "invoice-copy.pdf"));
  assert.equal(r.isInvoice, false);
  assert.equal(r.poNo, "PO-77821");
});

test("bare $ in a document that names SGD and never USD is read as SGD", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "PURCHASE ORDER",
    [[40, "PO No :"], [140, "SG-1001"]],
    "All prices in Singapore Dollars (SGD)",
    [[300, "Total Amount :"], [420, "$ 35,232.00"]],
  ]));
  assert.equal(r.total, 35232);
  assert.equal(r.currency, "SGD");
  assert.equal(r.curBare, true);
  assert.equal(r.curSeen, "All prices in Singapore Dollars (SGD)");
});

test("bare $ with no currency named anywhere: USD, but flagged so the box asks", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "PURCHASE ORDER",
    [[40, "PO No :"], [140, "X-2002"]],
    [[300, "Total Amount :"], [420, "$ 9,800.00"]],
  ]));
  assert.equal(r.currency, "USD");
  assert.equal(r.curBare, true);
  assert.equal(r.curSeen, undefined);
});

test("bare $ total while the document says USD elsewhere: quotes where it says so", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "PURCHASE ORDER",
    [[40, "PO No :"], [140, "X-2003"]],
    [[40, "Remarks : prices in USD"]],
    [[300, "Total Amount :"], [420, "$ 9,800.00"]],
  ]));
  assert.equal(r.currency, "USD");
  assert.equal(r.curBare, true);
  assert.equal(r.curSeen, "Remarks : prices in USD");
});

test("a Currency label wins and there is nothing to ask", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "PURCHASE ORDER",
    [[40, "PO No :"], [140, "X-2004"]],
    [[40, "Currency :"], [140, "SGD"]],
    [[300, "Total Amount :"], [420, "$ 9,800.00"]],
  ]));
  assert.equal(r.currency, "SGD");
  assert.equal(r.curBare, undefined);
});

test("Indonesian quotation (Surat Penawaran): Quotation with its number, in IDR", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "SURAT PENAWARAN HARGA",
    [[40, "No. : 045/HC-SP/XII/2026"]],
    [[40, "Tanggal :"], [140, "3 Desember 2026"]],
    [[40, "Kepada : PT Maju Jaya"]],
    [[40, "Uraian"], [300, "Harga (Rp)"]],
    [[40, "Printer TK180"], [300, "12.500.000"]],
    [[300, "Total"], [400, "25.000.000"]],
    "Terbilang: dua puluh lima juta rupiah",
  ], "penawaran-maju-jaya.pdf"));
  assert.equal(r.isQuote, true);
  assert.equal(r.isInvoice, false);
  assert.equal(r.looksPO, false);
  assert.equal(r.quoteNo, "045/HC-SP/XII/2026");
  assert.equal(r.poNo, undefined);
  assert.equal(r.currency, "IDR");
  assert.equal(r.total, 25000000);
  assert.equal(r.date, "2026-12-03");
  assert.equal(r.found, true);
});

test("Indonesian document with only PPN and no currency sign is read as IDR", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "PURCHASE ORDER",
    [[40, "PO No :"], [140, "PO/26/118"]],
    [[300, "DPP"], [400, "10.000.000"]],
    [[300, "PPN 11%"], [400, "1.100.000"]],
    [[300, "Grand Total"], [400, "11.100.000"]],
  ]));
  assert.equal(r.currency, "IDR");
  assert.equal(r.total, 11100000);
  assert.equal(r.beforeTax, 10000000);
});

test("a scanned PDF with no text is reported as such", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, ["Page 1"]));
  assert.equal(r.noText, true);
  assert.equal(r.found, undefined);
});

/* ---------- tracker box helpers ---------- */

test("trkPoTaxOn: project value = PO total plus PPN / GST stays as it is", () => {
  const sb = loadReaders();
  const p = (estValue, currency) => ({ estValue, currency });
  assert.equal(sb.trkPoTaxOn(p(111000000, "IDR"), { total: 100000000 }, "IDR"), "11% PPN");
  assert.equal(sb.trkPoTaxOn(p(10900, "SGD"), { total: 10000 }, "SGD"), "9% GST");
  assert.equal(sb.trkPoTaxOn(p(11000, "USD"), { total: 10000 }, "USD"), "10% VAT");
  assert.equal(sb.trkPoTaxOn(p(10900, "USD"), { total: 10000 }, "SGD"), "");
  assert.equal(sb.trkPoTaxOn(p(10450, "SGD"), { total: 10000 }, "SGD"), "");
  assert.equal(sb.trkPoTaxOn(p(null, "SGD"), { total: 10000 }, "SGD"), "");
});

test("trkPoSummary labels invoice and quotation details", () => {
  const sb = loadReaders();
  assert.equal(
    sb.trkPoSummary({ isInvoice: true, invNo: "IV-1", poNo: "4500", date: "2026-11-30", total: 100, currency: "USD" }),
    "Invoice number: IV-1\nCustomer PO: 4500\nInvoice date: 2026-11-30\nTotal value: USD 100"
  );
  assert.equal(sb.trkPoSummary({ isQuote: true, quoteNo: "Q-9" }), "Quotation number: Q-9");
  assert.equal(sb.trkPoSummary({ poNo: "PO-1" }), "PO number: PO-1");
});

function fakeForm(sb, type) {
  const el = (value) => ({ value, checked: false });
  Object.assign(sb.__elements, {
    "te-type": el(type || "Note"),
    "te-date": el("2026-12-07"),
    "te-title": el(""),
    "te-details": el(""),
  });
  return sb.__elements;
}

test("trkPoFill: a quotation fills in as Quotation <number>, not Purchase order", () => {
  const sb = loadReaders();
  const f = fakeForm(sb);
  sb.trkPoFill({ isQuote: true, quoteNo: "045/HC-SP/XII/2026", total: 25000000, currency: "IDR", date: "2026-12-03" });
  assert.equal(f["te-type"].value, "Quotation");
  assert.equal(f["te-title"].value, "Quotation 045/HC-SP/XII/2026");
  assert.equal(f["te-date"].value, "2026-12-03");
  assert.match(f["te-details"].value, /^Quotation number: 045\/HC-SP\/XII\/2026/);
});

test("trkPoFill: an invoice fills in as Invoice <number>", () => {
  const sb = loadReaders();
  const f = fakeForm(sb);
  sb.trkPoFill({ isInvoice: true, invNo: "IV-26-0098", poNo: "4500012345", total: 12400, currency: "USD" });
  assert.equal(f["te-type"].value, "Invoice");
  assert.equal(f["te-title"].value, "Invoice IV-26-0098");
  assert.match(f["te-details"].value, /Customer PO: 4500012345/);
});

test("trkPoFill: a PO fills in as PO <number> and leaves typed text alone", () => {
  const sb = loadReaders();
  const f = fakeForm(sb);
  f["te-details"].value = "my own notes";
  sb.trkPoFill({ looksPO: true, poNo: "PO-2026-0412", total: 5 });
  assert.equal(f["te-type"].value, "Purchase order");
  assert.equal(f["te-title"].value, "PO PO-2026-0412");
  assert.equal(f["te-details"].value, "my own notes");
});

test("a total written as US$ is US dollars, not Singapore dollars", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "PURCHASE ORDER",
    [[40, "PO No :"], [140, "X-2005"]],
    [[300, "Grand Total"], [400, "US$ 12,400.00"]],
  ]));
  assert.equal(r.currency, "USD");
  assert.equal(r.curBare, undefined);
});

test("a total shown in ringgit and in USD: the USD one, when the prices are in USD", async () => {
  const sb = loadReaders();
  const layout = (heading) => [
    "Purchase Order",
    [[220, "Doc No."], [320, "Date"]],
    [[220, "MPO-01000-26"], [320, "16-Oct-2026"]],
    [[43, "No"], [63, "Description"], [452, "Qty"], [504, "Price/Unit"], [600, heading]],
    [[44, "1"], [63, "PRINTER"], [432, "10.00"], [502, "500.00"], [600, "5,000.00"]],
    [[299, "Total Excl. TAX (RM)"], [414, "20,862.00"], [600, "5,000.00"]],
    [[297, "TAX Amt @ 0% (RM)"], [436, "0.00"], [620, "0.00"]],
    [[267, "Total Payable Incl. TAX (RM)"], [414, "20,862.00"], [600, "5,000.00"]],
  ];
  const usd = plain(await readPo(sb, layout("Sub Total (USD)")));
  assert.equal(usd.total, 5000);
  assert.equal(usd.currency, "USD");
  assert.equal(usd.beforeTax, undefined);
  assert.equal(usd.curBare, undefined);
  /* priced in ringgit: the ringgit total stays */
  const rm = plain(await readPo(sb, layout("Sub Total (RM)")));
  assert.equal(rm.total, 20862);
});
