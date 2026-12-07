/* CUSTOM (Gralessando / CUSTOM S.E.A) quotations and invoices: the same
   price-table reading as the Fire Fighting quotations, with Qty, P/N lines
   joined to their description, group headings, "$" in its own cell and
   headings over several lines. Layouts follow the real PDFs; names,
   numbers and amounts in fixtures/ff-quotes.js are made up. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadReaders, loadWithTracker, readPo, plain } = require("./helpers");
const F = require("./fixtures/ff-quotes");

test("CUSTOM quotation: Qty column, group headings, P/N joined to the description, Ex-work total", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.CUSTOM_QUOTE, "Q26099-XI-EXAMPLE.pdf");
  assert.equal(r.total, 30000);
  assert.equal(r.currency, "USD");
  assert.equal(sb.trkPoItemTable(r), [
    "| NO | QTY. | DESCRIPTION | UNIT PRICE (USD) | TOTAL PRICE (USD) |",
    "|  |  | Refer to your PO # 4400000001 |  |  |",
    "|  |  | **Printer ATB** |  |  |",
    "| 1 | 20 | ATB PRINTER TK180 METAL NON CUTTER (5 YEAR WARRANTY)<br>P/N 911HL000000001 | $ 1,000.00 | $ 20,000.00 |",
    "|  |  | **Printer BTP** |  |  |",
    "| 2 | 10 | BTP PRINTER TK180 METAL NON CUTTER (5 YEAR WARRANTY)<br>P/N 911HL000000001 | $ 1,000.00 | $ 10,000.00 |",
    "|  |  | **Total price (Ex-work Singapore)** |  | **$ 30,000.00** |",
  ].join("\n"));
  const items = plain(r.items).filter((i) => i.no);
  assert.deepEqual(items.map((i) => [i.no, i.pn, i.amount]), [["1", "911HL000000001", 20000], ["2", "911HL000000001", 10000]]);
  assert.equal(items[0].desc, "ATB PRINTER TK180 METAL NON CUTTER (5 YEAR WARRANTY)");
  assert.equal(items[0].en, undefined);
});

test("CUSTOM invoice: long first line kept, accessories without a price keep their Part #", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.CUSTOM_INVOICE, "IV26099-XI-EXAMPLE.pdf");
  assert.equal(r.isInvoice, true);
  assert.equal(r.total, 5500);
  assert.equal(sb.trkPoItemTable(r), [
    "| NO | QTY. | DESCRIPTION | UNIT PRICE (USD) | TOTAL PRICE (USD) |",
    "|  |  | Supply of CUSTOM TK180 Metal Printers and accessories as Refer to your PO# No. 5000000001 |  |  |",
    "|  |  | **Printer** |  |  |",
    "| 1 | 5 | ATB : TK180 METAL with AUTOCUTTER (5 years warranty)<br>P/N 911HL000000002 | $ 1,100.00 | $ 5,500.00 |",
    "|  |  | TK180 USB cable<br>P/N 26500000000001 |  |  |",
    "|  |  | **Total DDP (Door to Door)** |  | **$ 5,500.00** |",
  ].join("\n"));
  assert.match(sb.trkPoSummary(r), /^Invoice number: IV26099-XI-EXAMPLE\nCustomer PO: 5000000001\n\| NO \| QTY\. \|/);
});

test("heading over three lines, description beside a number centred on two lines", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.CUSTOM_SPLIT_HEAD, "q.pdf");
  assert.equal(sb.trkPoItemTable(r), [
    "| NO | QTY. | DESCRIPTION | NET UNIT PRICE (IDR) | TOTAL PRICE (IDR) |",
    "|  |  | **ATB Printer** |  |  |",
    "| 1 | 10 | TK180 RS232/USB Plastic casing NO CUTTER<br>P/N 911HL000000003 | IDR 1,000,000.00 | IDR 10,000,000.00 |",
    "|  |  | **Total Nett Including PPN 11%** |  | **IDR 11,100,000.00** |",
  ].join("\n"));
});

test("customer's own form: Part No and Brand columns, wrapped descriptions joined", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.CUSTOMER_FORM, "q.pdf");
  assert.equal(sb.trkPoItemTable(r), [
    "| S/N | MODEL / PART NO | BRAND | ITEM DESCRIPTION | QUANTITY | UOM | UNIT PRICE (S$) | LEAD TIME |",
    "| 1 | 915DX000000001 | CUSTOM | PRINTER VKP80III USB RS232 REAR CONN. | 5 | Pcs | 588 | 4 to 8 weeks |",
    "| 2 | 974DX000000001 | CUSTOM | VKP80III PAPER ROLL HOLDER + NPE KIT | 5 | Pcs | 34 | 4 to 8 weeks |",
  ].join("\n"));
});

test("a heading with a second line in another language joins the heading", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.BILINGUAL, "q.pdf");
  const t = sb.trkPoItemTable(r).split("\n");
  assert.equal(t.length, 2);
  assert.equal(t[0], "| # 序 | MOQ 起订量 | PART NUMBER 产品编码 | DESCRIPTION 产品描述 | UNIT PRICE (CNY) 含税单价 | TOTAL PRICE (CNY) 含税总价 |");
  assert.equal(t[1], "| 1 | 1 | 911MH000000001 | Fiscal Printer P3-N RT | CNY 3,000.00 | CNY 3,000.00 |");
});

test("English words that are also in the Indonesian glossary are left alone", () => {
  const sb = loadReaders();
  for (const s of ["Air filter for KPM180", "API cable", "Panel mount kit", "Alarm unit"]) assert.equal(sb.poToEnglish(s), "", s);
});

test("trkLines: group heading across the table, part number beside the name, totals keep their columns", async () => {
  const sb = loadWithTracker();
  const html = sb.trkLines(sb.trkPoItemTable(await readPo(sb, F.CUSTOM_QUOTE, "q.pdf")));
  assert.match(html, /<tr class='grp'><td colspan='5'><strong>Printer ATB<\/strong><\/td><\/tr>/);
  assert.match(html, /<td>ATB PRINTER TK180 METAL NON CUTTER \(5 YEAR WARRANTY\) <span class='sub'>P\/N 911HL000000001<\/span><\/td><td class='num'>\$ 1,000.00<\/td>/);
  assert.match(html, /<tr class='tot'><td colspan='3'><strong>Total price \(Ex-work Singapore\)<\/strong><\/td><td><\/td><td class='num'><strong>\$ 30,000.00<\/strong><\/td><\/tr>/);
});

test("CUSTOM quotation over two pages: rows on page 2 are kept", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.CUSTOM_TWO_PAGES, "Q26097-XI-EXAMPLE.pdf");
  assert.equal(r.total, 230);
  assert.equal(sb.trkPoItemTable(r), [
    "| NO | QTY. | DESCRIPTION | UNIT PRICE (USD) | TOTAL PRICE (USD) |",
    "|  |  | 1) For SN# AAA0000000001 |  |  |",
    "| a | 1 | Thermal Head<br>P/N 2C000000000001 | $ 100.00 | $ 100.00 |",
    "| b | 1 | Labour and service charge | $ 40.00 | $ 40.00 |",
    "|  |  | 2) For SN# AAA0000000002 |  |  |",
    "| a | 1 | Autocutter<br>P/N 9B0000000001 | $ 90.00 | $ 90.00 |",
    "|  |  | **Total price (Ex-work Singapore)** |  | **$ 230.00** |",
  ].join("\n"));
});

test("page footer and repeated heading are skipped; a terms page is not read as rows", async () => {
  const sb = loadReaders();
  const r = await readPo(sb, F.CUSTOM_REPEAT_HEAD, "Q26096-XI-EXAMPLE.pdf");
  assert.equal(sb.trkPoItemTable(r), [
    "| NO | QTY. | DESCRIPTION | UNIT PRICE (USD) | TOTAL PRICE (USD) |",
    "| 1 | 1 | Thermal Head | $ 100.00 | $ 100.00 |",
    "| 2 | 1 | Autocutter | $ 90.00 | $ 90.00 |",
    "|  |  | **Total price (Ex-work Singapore)** |  | **$ 190.00** |",
  ].join("\n"));
  const t = await readPo(loadReaders(), F.CUSTOM_TERMS_PAGE, "Q26095-XI-EXAMPLE.pdf");
  assert.deepEqual(plain(t.table.rows).map((x) => x.cells[0]), ["1", "2"]);
});

test("trkLines: a long table shows 10 rows and the total, with a Show all button", () => {
  const sb = loadWithTracker();
  const rows = ["| NO | DESCRIPTION | PRICE |"];
  for (let i = 1; i <= 20; i++) rows.push("| " + i + " | Item " + i + " | 1.00 |");
  rows.push("|  | **TOTAL** | **20.00** |");
  const html = sb.trkLines(rows.join("\n"));
  assert.match(html, /class='txt-tbl-wrap fold'/);
  assert.equal((html.match(/<tr class='more'>/g) || []).length, 10);
  assert.match(html, /<tr class='tot'>/);
  assert.match(html, />Show all 21 rows</);
  const short = sb.trkLines(rows.slice(0, 12).join("\n"));
  assert.doesNotMatch(short, /fold|Show all/);
});

test("trkLines: a long table does not fold in the middle of a merged cell", () => {
  const sb = loadWithTracker();
  const rows = ["| SN | PART |"];
  for (let i = 1; i <= 8; i++) rows.push("| S" + i + " | P" + i + " |");
  rows.push("| S9 | P9a |", "| ^ | P9b |", "| ^ | P9c |");
  for (let i = 10; i <= 16; i++) rows.push("| S" + i + " | P" + i + " |");
  const html = sb.trkLines(rows.join("\n"));
  assert.equal((html.match(/<tr class='more'>/g) || []).length, 7);
});
