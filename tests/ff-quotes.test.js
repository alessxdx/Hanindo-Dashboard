/* Hanindo Citra Fire Fighting quotations (Surat Penawaran Harga): the
   NO / DESKRIPSI / HARGA price table is read row by row, Indonesian
   descriptions get an English translation, and the table shows as a
   table in the update. Layouts in fixtures/ff-quotes.js follow two real
   quotations (Nordreworks Architec and PT. Festo). */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadReaders, loadWithTracker, readPo, plain } = require("./helpers");
const { NORDREWORKS, FESTO } = require("./fixtures/ff-quotes");

test("poToEnglish: phrases keep English word order, case follows the original", () => {
  const sb = loadReaders();
  assert.equal(sb.poToEnglish("Persiapan, programming dan pengetesan"), "Preparation, programming and testing");
  assert.equal(sb.poToEnglish("Peralatan Utama"), "Main equipment");
  assert.equal(sb.poToEnglish("Perangkat deteksi dan alarm"), "Detection devices and alarm");
  assert.equal(sb.poToEnglish("Kabel, conduit dan material bantu"), "Cable, conduit and auxiliary materials");
  assert.equal(sb.poToEnglish("PENGECEKAN EQUIPMENT HYDRANT SYSTEM"), "INSPECTION EQUIPMENT HYDRANT SYSTEM");
  assert.equal(sb.poToEnglish("Pemasangan pompa listrik"), "Installation electric pump");
});

test("poToEnglish: English text, and words that only contain Indonesian words, stay as they are", () => {
  const sb = loadReaders();
  assert.equal(sb.poToEnglish("FIRE ALARM"), "");
  assert.equal(sb.poToEnglish("A. ELECTRIC PUMP"), "");
  assert.equal(sb.poToEnglish("PPN 11%"), "");
  /* "di" / "ke" / "dan" inside English words are not touched */
  assert.equal(sb.poToEnglish("Diesel kettle dance"), "");
});

test("Nordreworks: four rows with English, the TOTAL row, quotation number and IDR", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, NORDREWORKS, "025 Surat Penawaran Nordreworks Architec Rev 00.pdf"));
  assert.equal(r.isQuote, true);
  assert.equal(r.quoteNo, "025-00/HC-FFD/XII/26");
  assert.equal(r.currency, "IDR");
  assert.equal(r.total, 186581100);
  assert.deepEqual(r.items, [
    { no: "1", desc: "Persiapan, programming dan pengetesan", amount: 36428700, en: "Preparation, programming and testing" },
    { no: "2", desc: "Peralatan Utama", amount: 82371500, en: "Main equipment" },
    { no: "3", desc: "Perangkat deteksi dan alarm", amount: 42575100, en: "Detection devices and alarm" },
    { no: "4", desc: "Kabel, conduit dan material bantu", amount: 25205800, en: "Cable, conduit and auxiliary materials" },
  ]);
  assert.deepEqual(r.itemTotals, [{ label: "TOTAL", amount: 186581100 }]);
  /* the items add up to the total */
  assert.equal(r.items.reduce((s, x) => s + x.amount, 0), r.total);
});

test("Festo: heading row without a price, lettered sub-rows, TOTAL / PPN / GRAND TOTAL", async () => {
  const sb = loadReaders();
  const r = plain(await readPo(sb, FESTO, "024 Surat Penawaran Assessment PT. Festo Rev 00.pdf"));
  assert.equal(r.quoteNo, "024-00/HC-FFD/XII/26");
  assert.equal(r.total, 42814476);
  assert.equal(r.beforeTax, 38571600);
  assert.deepEqual(r.items, [
    { no: "1", desc: "FIRE ALARM", amount: 21428600 },
    { no: "2", desc: "FIRE PUMP", amount: null },
    { no: "", desc: "A. ELECTRIC PUMP", amount: 7142900, sub: true },
    { no: "", desc: "B. DIESEL PUMP", amount: 7142900, sub: true },
    { no: "3", desc: "PENGECEKAN EQUIPMENT HYDRANT SYSTEM", amount: 2857200, en: "INSPECTION EQUIPMENT HYDRANT SYSTEM" },
  ]);
  assert.deepEqual(r.itemTotals, [
    { label: "TOTAL", amount: 38571600 },
    { label: "PPN 11%", amount: 4242876 },
    { label: "GRAND TOTAL", amount: 42814476 },
  ]);
});

test("the update details hold the table as | lines, English with the Indonesian in brackets", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, FESTO, "024.pdf");
  assert.equal(sb.trkPoSummary(r), [
    "Quotation number: 024-00/HC-FFD/XII/26",
    "| NO | DESCRIPTION | PRICE (IDR) |",
    "| 1 | FIRE ALARM | 21,428,600 |",
    "| 2 | FIRE PUMP |  |",
    "|  | A. ELECTRIC PUMP | 7,142,900 |",
    "|  | B. DIESEL PUMP | 7,142,900 |",
    "| 3 | INSPECTION EQUIPMENT HYDRANT SYSTEM (PENGECEKAN EQUIPMENT HYDRANT SYSTEM) | 2,857,200 |",
    "|  | **TOTAL** | **38,571,600** |",
    "|  | **PPN 11%** | **4,242,876** |",
    "|  | **GRAND TOTAL** | **42,814,476** |",
    "Total value: IDR 42,814,476 (before tax IDR 38,571,600)",
  ].join("\n"));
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

test("trkLines shows | lines as a table, total rows spanning the empty cells", async () => {
  const sb = loadWithTracker();
  const r = await readPo(sb, NORDREWORKS, "025.pdf");
  const html = sb.trkLines(sb.trkPoSummary(r));
  assert.match(html, /^<div class='txt-ln'>Quotation number: 025-00\/HC-FFD\/XII\/26<\/div><div class='txt-tbl-wrap'><table class='txt-tbl'>/);
  assert.match(html, /<th>NO<\/th><th>DESCRIPTION<\/th><th>PRICE \(IDR\)<\/th>/);
  assert.match(html, /<tr><td class='num'>2<\/td><td>Main equipment \(Peralatan Utama\)<\/td><td class='num'>82,371,500<\/td><\/tr>/);
  assert.match(html, /<tr class='tot'><td colspan='2'><strong>TOTAL<\/strong><\/td><td class='num'><strong>186,581,100<\/strong><\/td><\/tr>/);
  assert.match(html, /<\/table><\/div><div class='txt-ln'>Total value: IDR 186,581,100<\/div>$/);
  assert.equal((html.match(/<tr/g) || []).length, 6);
});

test("trkLines: ordinary text, lists and a single | line are unchanged", () => {
  const sb = loadWithTracker();
  assert.equal(sb.trkLines("Hello\n1. first"), "<div class='txt-ln'>Hello</div><div class='txt-ln txt-li'><span class='txt-mk'>1.</span><span>first</span></div>");
  assert.doesNotMatch(sb.trkLines("| just one line |"), /<table/);
  assert.match(sb.trkLines("a\n| x | y |\n| 1 | 2 |\nb"), /^<div class='txt-ln'>a<\/div><div class='txt-tbl-wrap'>.*<\/table><\/div><div class='txt-ln'>b<\/div>$/);
});
