/* Hanindo Citra Fire Fighting quotations (Surat Penawaran Harga): the price
   table is read column by column like the PDF, Indonesian descriptions get
   an English translation, and the table shows as a table in the update.
   Layouts in fixtures/ff-quotes.js follow the real quotations; names and
   amounts there are made up. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadReaders, loadWithTracker, readPo, plain } = require("./helpers");
const F = require("./fixtures/ff-quotes");

test("poToEnglish: phrases and Indonesian word order come out as English", () => {
  const sb = loadReaders();
  const t = (s) => sb.poToEnglish(s);
  assert.equal(t("Persiapan, programming dan pengetesan"), "Preparation, programming and testing");
  assert.equal(t("Peralatan Utama"), "Main equipment");
  assert.equal(t("Perangkat deteksi dan alarm"), "Detection devices and alarm");
  assert.equal(t("Kabel, conduit dan material bantu"), "Cable, conduit and auxiliary materials");
  assert.equal(t("PEKERJAAN POMPA HYDRANT"), "HYDRANT PUMP WORKS");
  assert.equal(t("AREA GEDUNG ADMINISTRASI"), "ADMINISTRATION BUILDING AREA");
  assert.equal(t("AREA GEDUNG MED (BOP)"), "MED BUILDING AREA (BOP)");
  assert.equal(t("PENGECEKAN EQUIPMENT HYDRANT SYSTEM"), "INSPECTION OF EQUIPMENT HYDRANT SYSTEM");
  assert.equal(t("Pengecekan MCFA"), "Inspection of MCFA");
  assert.equal(t("Pemasangan pompa listrik"), "Installation of electric pump");
  assert.equal(t("sistem deteksi kebakaran"), "fire detection system");
  assert.equal(t("Pengecekan Device 100 % (Test fungsi)"), "Inspection of Device 100 % (Function test)");
  assert.equal(t("PEMBULATAN"), "ROUNDING");
  assert.equal(t("HARGA MATERIAL"), "MATERIAL PRICE");
});

test("poToEnglish: English text stays as it is", () => {
  const sb = loadReaders();
  for (const s of ["FIRE ALARM", "A. ELECTRIC PUMP", "PPN 11%", "Area lighting", "Diesel kettle dance", "MAIN LINE AREA"]) {
    assert.equal(sb.poToEnglish(s), "", s);
  }
});

test("simple table: numbered Indonesian rows, TOTAL, quotation number, IDR", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, F.SIMPLE, "101 Surat Penawaran Contoh Rev 00.pdf"));
  assert.equal(r.isQuote, true);
  assert.equal(r.quoteNo, "101-00/HC-FFD/XII/26");
  assert.equal(r.currency, "IDR");
  assert.equal(r.total, 100000000);
  assert.equal(r.beforeTax, undefined);
  assert.deepEqual(r.items, [
    { no: "1", desc: "Persiapan, programming dan pengetesan", amount: 10000000, en: "Preparation, programming and testing" },
    { no: "2", desc: "Peralatan Utama", amount: 20000000, en: "Main equipment" },
    { no: "3", desc: "Perangkat deteksi dan alarm", amount: 30000000, en: "Detection devices and alarm" },
    { no: "4", desc: "Kabel, conduit dan material bantu", amount: 40000000, en: "Cable, conduit and auxiliary materials" },
  ]);
  assert.deepEqual(r.itemTotals, [{ label: "TOTAL", amount: 100000000 }]);
});

test("sub-rows: heading without a price, A./B. rows, TOTAL / PPN / GRAND TOTAL", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, F.SUBROWS, "102.pdf"));
  assert.equal(r.total, 35520000);
  assert.equal(r.beforeTax, 32000000);
  assert.deepEqual(r.items.map((i) => [i.no, i.desc, i.amount, !!i.sub]), [
    ["1", "FIRE ALARM", 20000000, false],
    ["2", "FIRE PUMP", null, false],
    ["", "A. ELECTRIC PUMP", 5000000, true],
    ["", "B. DIESEL PUMP", 5000000, true],
    ["3", "PENGECEKAN EQUIPMENT HYDRANT SYSTEM", 2000000, false],
  ]);
  assert.deepEqual(r.itemTotals.map((t) => t.label), ["TOTAL", "PPN 11%", "GRAND TOTAL"]);
});

test("the update details hold the table as | lines with the PDF's own amounts", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.SUBROWS, "102.pdf");
  assert.equal(sb.trkPoSummary(r), [
    "Quotation number: 102-00/HC-FFD/XII/26",
    "| NO | DESCRIPTION | PRICE (IDR) |",
    "| 1 | FIRE ALARM | 20,000,000.00 |",
    "| 2 | FIRE PUMP |  |",
    "|  | A. ELECTRIC PUMP | 5,000,000.00 |",
    "|  | B. DIESEL PUMP | 5,000,000.00 |",
    "| 3 | INSPECTION OF EQUIPMENT HYDRANT SYSTEM (PENGECEKAN EQUIPMENT HYDRANT SYSTEM) | 2,000,000.00 |",
    "|  | **TOTAL** | **32,000,000.00** |",
    "|  | **PPN 11%** | **3,520,000.00** |",
    "|  | **GRAND TOTAL** | **35,520,000.00** |",
    "Total value: IDR 35,520,000 (before tax IDR 32,000,000)",
  ].join("\n"));
});

test("two price columns: material and service kept apart, no tax so no 'before tax'", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.TWO_PRICES, "103.pdf");
  assert.equal(r.total, 1675000000);
  assert.equal(r.beforeTax, undefined);
  assert.equal(sb.trkPoItemTable(r), [
    "| NO | DESCRIPTION | MATERIAL PRICE | SERVICE PRICE (IDR) |",
    "| 1 | HYDRANT PUMP WORKS (PEKERJAAN POMPA HYDRANT) | 1,000,000,000.00 | 100,000,000.00 |",
    "| 2 | MAIN LINE AREA | 500,000,000.00 | 50,000,000.00 |",
    "| 3 | PRELIMINERIES |  | 25,000,000.00 |",
    "|  | **SUB TOTAL** | **1,500,000,000.00** | **175,000,000.00** |",
    "|  | **TOTAL** |  | **1,675,000,000.00** |",
    "|  | **ROUNDING** |  | **1,675,000,000.00** |",
  ].join("\n"));
});

test("Qty / Vol / Unit price / Total price columns, group letter and rows without a price", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.QTY_COLUMNS, "104.pdf");
  assert.equal(sb.trkPoItemTable(r), [
    "| NO | DESCRIPTION | QTY | VOL | UNIT PRICE | TOTAL PRICE (IDR) |",
    "| A | Area CCR |  |  |  |  |",
    "|  | Scope of Work |  |  |  |  |",
    "| 1 | Inspection of MCFA (Pengecekan MCFA) |  |  |  |  |",
    "| 2 | Inspection of Wiring Power 24VDC Cable (continuity) (Pengecekan Wiring Kabel Power 24VDC (continuity)) | 1 | Lot | 3,000,000.00 | 3,000,000.00 |",
    "| 3 | Report inspection results (Report hasil pengecekan) |  |  |  |  |",
    "|  | **TOTAL** |  |  |  | **3,000,000.00** |",
  ].join("\n"));
});

test("SUB TOTAL / DISCOUNT / TOTAL / TAX 11% / GRAND TOTAL are all kept", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, F.DISCOUNT, "105.pdf"));
  assert.deepEqual(r.itemTotals, [
    { label: "SUB TOTAL", amount: 150000000 },
    { label: "DISCOUNT", amount: 50000000 },
    { label: "TOTAL", amount: 100000000 },
    { label: "TAX 11%", amount: 11000000 },
    { label: "GRAND TOTAL", amount: 111000000 },
  ]);
  assert.equal(r.total, 111000000);
  assert.equal(r.beforeTax, 100000000);
});

test("a stray subtotal elsewhere doesn't beat the table's TOTAL + PPN = GRAND TOTAL", async () => {
  const sb = loadReaders();
  const rows = F.SUBROWS.slice();
  rows.splice(rows.length - 1, 0, [[300, "Sub Total"], [400, "IDR 20,000,000"]]);
  rows.push([[45, " "]], [[45, "Lampiran"]], [[300, "Sub Total"], [400, "20,000,000"]]);
  const r = plain(await readPo(sb, rows, "102.pdf"));
  assert.equal(r.beforeTax, 32000000);
});

test("a document without a price table has no items", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "PURCHASE ORDER",
    [[40, "PO No :"], [140, "PO-1"]],
    [[300, "Grand Total"], [400, "IDR 1,000,000"]],
  ]));
  assert.equal(r.items, undefined);
});

test("trkLines shows | lines as a table; a total label spans the empty cells before it", async () => {
  const sb = loadWithTracker();
  const r = await readPo(sb, F.SIMPLE, "101.pdf");
  const html = sb.trkLines(sb.trkPoSummary(r));
  assert.match(html, /^<div class='txt-ln'>Quotation number: 101-00\/HC-FFD\/XII\/26<\/div><div class='txt-tbl-wrap'><table class='txt-tbl'>/);
  assert.match(html, /<th>NO<\/th><th>DESCRIPTION<\/th><th>PRICE \(IDR\)<\/th>/);
  assert.match(html, /<tr><td class='num'>2<\/td><td>Main equipment \(Peralatan Utama\)<\/td><td class='num'>20,000,000.00<\/td><\/tr>/);
  assert.match(html, /<tr class='tot'><td colspan='2'><strong>TOTAL<\/strong><\/td><td class='num'><strong>100,000,000.00<\/strong><\/td><\/tr>/);
  assert.match(html, /<\/table><\/div><div class='txt-ln'>Total value: IDR 100,000,000<\/div>$/);

  const wide = sb.trkLines(sb.trkPoItemTable(await readPo(sb, F.QTY_COLUMNS, "104.pdf")));
  assert.match(wide, /<tr class='tot'><td colspan='2'><strong>TOTAL<\/strong><\/td><td><\/td><td><\/td><td><\/td><td class='num'><strong>3,000,000.00<\/strong><\/td><\/tr>/);
});

test("trkLines: ordinary text, lists and a single | line are unchanged", () => {
  const sb = loadWithTracker();
  assert.equal(sb.trkLines("Hello\n1. first"), "<div class='txt-ln'>Hello</div><div class='txt-ln txt-li'><span class='txt-mk'>1.</span><span>first</span></div>");
  assert.doesNotMatch(sb.trkLines("| just one line |"), /<table/);
  assert.match(sb.trkLines("a\n| x | y |\n| 1 | 2 |\nb"), /^<div class='txt-ln'>a<\/div><div class='txt-tbl-wrap'>.*<\/table><\/div><div class='txt-ln'>b<\/div>$/);
});

test("Read beside a saved PDF: asks, then replaces the details with the table", async () => {
  const sb = loadReaders();
  const R = require("./helpers").fakeCells(F.SIMPLE);
  sb.poReadCells = async () => R;
  const el = (value) => ({ value, style: {}, innerHTML: "" });
  Object.assign(sb.__elements, { "te-type": el("Quotation"), "te-date": el("2026-12-03"), "te-title": el("Sent Quotation"), "te-details": el("old text"), "te-po": el("") });
  sb.TRK_ATT = [{ name: "101.pdf", url: "https://example.com/101.pdf" }];
  sb.TRK_PROJECTS = [];
  let asked = 0;
  sb.confirm = () => { asked++; return true; };
  sb.fetch = async () => ({ ok: true, blob: async () => ({}) });
  sb.File = function (parts, name) { this.name = name; this.type = "application/pdf"; };
  sb.trkPoShow = () => {};
  await sb.trkPoRescan(null, 0);
  assert.equal(asked, 1);
  assert.match(sb.__elements["te-details"].value, /^Quotation number: 101-00\/HC-FFD\/XII\/26\n\| NO \| DESCRIPTION \| PRICE \(IDR\) \|/);
  assert.equal(sb.__elements["te-title"].value, "Sent Quotation");
});

test("bullet notes under a table without totals are not table rows", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, [
    "QUOTATION",
    [[60, "NO"], [200, "DESCRIPTION"], [330, "EST. TIME"], [450, "TOTAL PRICE"]],
    [[60, "1."], [90, "Down Payment"], [450, "USD 1,000"]],
    [[60, "2."], [90, "Milestone #1 Completion"], [300, "1 month of work"], [450, "USD 2,000"]],
    [[90, "• VAT 11% is not yet included."]],
    [[90, "Terms & Conditions"]],
  ], "quote.pdf"));
  assert.deepEqual(r.items.map((i) => i.desc), ["Down Payment", "Milestone #1 Completion"]);
});
