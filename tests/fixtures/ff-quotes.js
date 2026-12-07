/* Price-table layouts of Hanindo Citra Fire Fighting quotations (Surat
   Penawaran Harga), positioned the way pdf.js reads the real PDFs.
   Customer names, numbers and amounts are made up: the repository is public. */
"use strict";
const LETTERHEAD = [
  [[409, "PT. HANINDO CITRA"]],
  [[45, "Jl. Contoh Raya No.1, Jakarta, Indonesia"], [252, "Telp. +62 21 0000000"], [459, "www.example.com"]],
];
const head = (no) => [
  [[45, "No."], [81, ": " + no]],
  [[45, "Lamp."], [81, ": 1 (satu) berkas"]],
  [[45, "Hal."], [81, ": Surat Penawaran Harga"]],
  [[45, "Kepada Yth."]],
  [[45, "PT. Contoh Jaya"]],
  [[45, "di tempat"]],
  [[45, "Dengan hormat,"]],
  [[45, "Bersama dengan surat ini, kami ingin menyampaikan Surat Penawaran Harga untuk Pekerjaan Fire Alarm di gedung"]],
  [[45, "PT. Contoh Jaya. Harga yang kami tawarkan adalah sebagai berikut :"]],
];

/* NO / DESKRIPSI / HARGA, Indonesian rows, one TOTAL (like 025 Nordreworks) */
const SIMPLE = [
  ...LETTERHEAD, ...head("101-00/HC-FFD/XII/26"),
  [[117, "NO"], [191, "DESKRIPSI"], [396, "HARGA"]],
  [[122, "1"], [137, "Persiapan, programming dan pengetesan"], [395, "10,000,000.00"]],
  [[122, "2"], [137, "Peralatan Utama"], [395, "20,000,000.00"]],
  [[122, "3"], [137, "Perangkat deteksi dan alarm"], [395, "30,000,000.00"]],
  [[122, "4"], [137, "Kabel, conduit dan material bantu"], [395, "40,000,000.00"]],
  [[218, "TOTAL"], [389, "100,000,000.00"]],
  [[117, "Terbilang :"], [171, "Seratus juta rupiah"]],
];

/* heading without a price, lettered sub-rows, TOTAL / PPN 11% / GRAND TOTAL (like 024 Festo) */
const SUBROWS = [
  ...LETTERHEAD, ...head("102-00/HC-FFD/XII/26"),
  [[121, "NO"], [220, "DESKRIPSI"], [396, "HARGA"]],
  [[125, "1"], [140, "FIRE ALARM"], [400, "20,000,000.00"]],
  [[125, "2"], [140, "FIRE PUMP"]],
  [[140, "A. ELECTRIC PUMP"], [405, "5,000,000.00"]],
  [[140, "B. DIESEL PUMP"], [405, "5,000,000.00"]],
  [[125, "3"], [140, "PENGECEKAN EQUIPMENT HYDRANT SYSTEM"], [405, "2,000,000.00"]],
  [[218, "TOTAL"], [400, "32,000,000.00"]],
  [[213, "PPN 11%"], [405, "3,520,000.00"]],
  [[200, "GRAND TOTAL"], [400, "35,520,000.00"]],
  [[117, "Terbilang :"], [171, "Tiga puluh lima juta lima ratus dua puluh ribu rupiah"]],
];

/* two price columns, SUB TOTAL with an amount in each, TOTAL, PEMBULATAN (like 009 AKR Tanjung Priok) */
const TWO_PRICES = [
  ...LETTERHEAD, ...head("103-01/HC-FFD/VI/26"),
  [[117, "NO"], [191, "DESKRIPSI"], [299, "HARGA MATERIAL"], [406, "HARGA JASA"]],
  [[122, "1"], [137, "PEKERJAAN POMPA HYDRANT"], [303, "1,000,000,000.00"], [406, "100,000,000.00"]],
  [[122, "2"], [137, "MAIN LINE AREA"], [312, "500,000,000.00"], [411, "50,000,000.00"]],
  [[122, "3"], [137, "PRELIMINERIES"], [411, "25,000,000.00"]],
  [[179, "SUB TOTAL"], [303, "1,500,000,000.00"], [406, "175,000,000.00"]],
  [[189, "TOTAL"], [397, "1,675,000,000.00"]],
  [[171, "PEMBULATAN"], [397, "1,675,000,000.00"]],
  [[113, "Terbilang :"], [171, "Satu milyar enam ratus tujuh puluh lima juta rupiah"]],
];

/* NO / DESKRIPSI / Qty / Vol / UNIT PRICE / TOTAL PRICE, group letter, rows without a price (like 021 WWRC) */
const QTY_COLUMNS = [
  ...LETTERHEAD, ...head("104-00/HC-FFD/XII/26"),
  [[76, "NO"], [187, "DESKRIPSI"], [328, "Qty"], [351, "Vol"], [383, "UNIT PRICE"], [447, "TOTAL PRICE"]],
  [[80, "A"], [101, "Area CCR"]],
  [[101, "Scope of Work"]],
  [[80, "1"], [101, "Pengecekan MCFA"]],
  [[80, "2"], [101, "Pengecekan Wiring Kabel Power 24VDC (continuity)"], [333, "1"], [351, "Lot"], [385, "3,000,000.00"], [463, "3,000,000.00"]],
  [[80, "3"], [101, "Report hasil pengecekan"]],
  [[206, "TOTAL"], [463, "3,000,000.00"]],
  [[73, "Terbilang :"], [127, "Tiga juta rupiah"]],
];

/* SUB TOTAL / DISCOUNT / TOTAL / TAX 11% / GRAND TOTAL (like 012 Lear) */
const DISCOUNT = [
  ...LETTERHEAD, ...head("105-01/HC-FFD/XII/26"),
  [[54, "NO"], [235, "DESKRIPSI"], [479, "HARGA"]],
  [[58, "1"], [73, "MECHANICAL"], [471, "100,000,000.00"]],
  [[58, "2"], [73, "JASA (LABOUR, PRELIMINARIES, TESTING & COMMISSIONING)"], [476, "50,000,000.00"]],
  [[223, "SUB TOTAL"], [469, "150,000,000.00"]],
  [[224, "DISCOUNT"], [475, "50,000,000.00"]],
  [[234, "TOTAL"], [469, "100,000,000.00"]],
  [[229, "TAX 11%"], [475, "11,000,000.00"]],
  [[216, "GRAND TOTAL"], [469, "111,000,000.00"]],
];

module.exports = { SIMPLE, SUBROWS, TWO_PRICES, QTY_COLUMNS, DISCOUNT };

/* ---------- CUSTOM (Gralessando / CUSTOM S.E.A) quotations and invoices ---------- */
const CUSTOM_HEAD = (no) => [
  [[400, "QUOTATION"]],
  [[46, "Ref No."], [119, ": " + no]],
  [[46, "COMPANY"], [119, ": Example Airways Ltd"]],
  [[46, "DATE"], [119, ": November 3, 2026"]],
  [[46, "PRODUCTS"], [119, ":"], [125, "Printer CUSTOM"]],
  null,
];

/* group headings, "Refer to your PO #", $ in its own cell, P/N under the description, Ex-work total */
const CUSTOM_QUOTE = [
  ...CUSTOM_HEAD("Q26099-XI-EXAMPLE"),
  [[58, "No"], [92, "Qty."], [231, "Description"], [403, "Unit Price (USD)"], [498, "Total Price (USD)"]],
  [[46, "Refer to your PO # 4400000001"]],
  [[46, "Printer ATB :"]],
  [[61, "1"], [95, "20"], [125, "ATB PRINTER TK180 METAL NON CUTTER (5 YEAR WARRANTY)"], [388, "$"], [450, "1,000.00"], [499, "$"], [527, "20,000.00"]],
  [[125, "P/N : 911HL000000001"]],
  [[46, "Printer BTP :"]],
  [[61, "2"], [95, "10"], [125, "BTP PRINTER TK180 METAL NON CUTTER (5 YEAR WARRANTY)"], [388, "$"], [450, "1,000.00"], [499, "$"], [527, "10,000.00"]],
  [[125, "P/N : 911HL000000001"]],
  [[300, "Total price (Ex-work Singapore) :"], [499, "$"], [527, "30,000.00"]],
  null,
  [[46, "Pricing :"]],
  [[46, "Total Ex Work Singapore Pricing."]],
];

/* an invoice: a long first line, accessories without a price, each with its Part # */
const CUSTOM_INVOICE = [
  [[400, "INVOICE"]],
  [[46, "Invoice No."], [119, ": IV26099-XI-EXAMPLE"]],
  [[46, "PRODUCTS"], [119, ":"], [125, "CUSTOM PRINTER"]],
  null,
  [[58, "No"], [92, "Qty."], [231, "Description"], [403, "Unit Price (USD)"], [498, "Total Price (USD)"]],
  [[46, "Supply of CUSTOM TK180 Metal Printers and accessories as Refer to your PO# No. 5000000001"]],
  [[46, "Printer :"]],
  [[61, "1"], [95, "5"], [125, "ATB : TK180 METAL with AUTOCUTTER (5 years warranty)"], [388, "$"], [450, "1,100.00"], [499, "$"], [527, "5,500.00"]],
  [[125, "Part # 911HL000000002"]],
  [[125, "TK180 USB cable"]],
  [[125, "Part # 26500000000001"]],
  [[300, "Total DDP (Door to Door)"], [450, ":"], [499, "$"], [527, "5,500.00"]],
  [[46, "Bank Information :"]],
];

/* heading over three lines, the description beside a number centred on two lines */
const CUSTOM_SPLIT_HEAD = [
  ...CUSTOM_HEAD("Q26098-XI-EXAMPLE"),
  [[402, "Net Unit Price"], [504, "Total Price"]],
  [[56, "No"], [83, "Qty."], [225, "Description"]],
  [[417, "(IDR)"], [514, "(IDR)"]],
  [[54, "ATB Printer :"]],
  [[107, "TK180 RS232/USB Plastic casing NO CUTTER"]],
  [[59, "1"], [79, "10"], [385, "IDR"], [420, "1,000,000.00"], [483, "IDR"], [507, "10,000,000.00"]],
  [[107, "P/N : 911HL000000003"]],
  [[300, "Total Nett Including PPN 11%"], [483, "IDR"], [507, "11,100,000.00"]],
];

/* the customer's own form: S/N, Model / Part No, Brand, Item Description, ... */
const CUSTOMER_FORM = [
  ...CUSTOM_HEAD("Q26097-XI-EXAMPLE"),
  [[167, "S/N"], [192, "Model / Part No"], [266, "Brand"], [333, "Item Description"], [430, "Quantity"], [474, "UOM"], [508, "Unit Price (S$)"], [581, "Lead Time"]],
  [[302, "PRINTER VKP80III USB RS232 REAR"]],
  [[171, "1"], [193, "915DX000000001"], [261, "CUSTOM"], [443, "5"], [477, "Pcs"], [527, "588"], [577, "4 to 8 weeks"], { dy: -7 }],
  [[350, "CONN."], { dy: -14 }],
  [[300, "VKP80III PAPER ROLL HOLDER + NPE"]],
  [[171, "2"], [193, "974DX000000001"], [261, "CUSTOM"], [443, "5"], [477, "Pcs"], [529, "34"], [577, "4 to 8 weeks"], { dy: -7 }],
  [[357, "KIT"], { dy: -14 }],
  null,
  null,
  [[157, "Term & Conditions :"]],
];

/* a heading with a second line in another language */
const BILINGUAL = [
  ...CUSTOM_HEAD("Q26096-XI-EXAMPLE"),
  [[88, "#"], [108, "MOQ"], [143, "Part Number"], [234, "Description"], [310, "Unit Price (CNY)"], [415, "Total Price (CNY)"]],
  [[87, "序"], [106, "起订量"], [149, "产品编码"], [239, "产品描述"], [327, "含税单价"], [434, "含税总价"]],
  [[88, "1"], [114, "1"], [136, "911MH000000001"], [201, "Fiscal Printer P3-N RT"], [335, "CNY 3,000.00"], [442, "CNY 3,000.00"]],
];

Object.assign(module.exports, { CUSTOM_QUOTE, CUSTOM_INVOICE, CUSTOM_SPLIT_HEAD, CUSTOMER_FORM, BILINGUAL });

/* a repair quotation running over two pages: groups "1) For SN# ...", lettered rows */
const ITEM = (no, desc, price) => [[61, no], [95, "1"], [125, desc], [388, "$"], [450, price], [499, "$"], [527, price]];
const CUSTOM_TWO_PAGES = [
  ...CUSTOM_HEAD("Q26097-XI-EXAMPLE"),
  [[58, "No"], [92, "Qty."], [231, "Description"], [403, "Unit Price (USD)"], [498, "Total Price (USD)"]],
  [[46, "1) For SN# AAA0000000001"]],
  ITEM("a", "Thermal Head", "100.00"),
  [[125, "Part # 2C000000000001"]],
  ITEM("b", "Labour and service charge", "40.00"),
  "\f",
  [[46, "2) For SN# AAA0000000002"]],
  ITEM("a", "Autocutter", "90.00"),
  [[125, "Part # 9B0000000001"]],
  [[300, "Total price (Ex-work Singapore) :"], [499, "$"], [527, "230.00"]],
  null,
  [[46, "Pricing :"]],
];

/* page footer on page 1, the heading printed again on page 2 */
const CUSTOM_REPEAT_HEAD = [
  ...CUSTOM_HEAD("Q26096-XI-EXAMPLE"),
  [[58, "No"], [92, "Qty."], [231, "Description"], [403, "Unit Price (USD)"], [498, "Total Price (USD)"]],
  ITEM("1", "Thermal Head", "100.00"),
  null, null, null, null,
  [[260, "Page 1 of 2"]],
  "\f",
  [[58, "No"], [92, "Qty."], [231, "Description"], [403, "Unit Price (USD)"], [498, "Total Price (USD)"]],
  ITEM("2", "Autocutter", "90.00"),
  [[300, "Total price (Ex-work Singapore) :"], [499, "$"], [527, "190.00"]],
];

/* the table ends on page 1; page 2 is the terms, not more rows */
const CUSTOM_TERMS_PAGE = [
  ...CUSTOM_HEAD("Q26095-XI-EXAMPLE"),
  [[58, "No"], [92, "Qty."], [231, "Description"], [403, "Unit Price (USD)"], [498, "Total Price (USD)"]],
  ITEM("1", "Thermal Head", "100.00"),
  ITEM("2", "Autocutter", "90.00"),
  "\f",
  [[46, "Validity"], [125, "30 days"]],
  [[46, "Delivery"], [125, "2 weeks"]],
];

Object.assign(module.exports, { CUSTOM_TWO_PAGES, CUSTOM_REPEAT_HEAD, CUSTOM_TERMS_PAGE });
