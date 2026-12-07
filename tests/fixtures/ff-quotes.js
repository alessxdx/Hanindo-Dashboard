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
