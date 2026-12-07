/* Layouts of two real Hanindo Citra Fire Fighting quotations (Surat
   Penawaran Harga), positioned like pdf.js reads them. Customer contact
   details are left out. */
"use strict";
const LETTERHEAD = [
  [[250, "Member of the Hanindo Group of Companies"]],
  [[875, "PT. HANINDO CITRA"]],
  [[125, "Jl. Fatmawati Raya No.55, Jakarta, 12410, Indonesia"], [550, "Telp. +62 21 75900909 (Hunting)"], [833, "Fax. 75900808"], [976, "www.hanindogroup.com"]],
];
const TABLE_HEAD = [[272, "NO"], [485, "DESKRIPSI"], [852, "HARGA"]];

/* 025 Surat Penawaran Nordreworks Architec Rev 00.pdf */
const NORDREWORKS = [
  ...LETTERHEAD,
  [[125, "No."], [200, ": 025-00/HC-FFD/XII/26"]],
  [[125, "Lamp."], [200, ": 1 (satu) berkas"]],
  [[125, "Hal."], [200, ": Surat Penawaran Harga"]],
  [[125, "Kepada Yth."]],
  [[125, "Nordreworks Architec"]],
  [[125, "di tempat"]],
  [[125, "Dengan hormat,"]],
  [[125, "Bersama dengan surat ini, kami ingin menyampaikan Surat Penawaran Harga untuk Pekerjaan Revitalisasi HUB Pondok"]],
  [[125, "Kelapa. Harga yang kami tawarkan adalah sebagai berikut :"]],
  TABLE_HEAD,
  [[286, "1"], [315, "Persiapan, programming dan pengetesan"], [878, "36,428,700.00"]],
  [[286, "2"], [315, "Peralatan Utama"], [878, "82,371,500.00"]],
  [[286, "3"], [315, "Perangkat deteksi dan alarm"], [878, "42,575,100.00"]],
  [[286, "4"], [315, "Kabel, conduit dan material bantu"], [878, "25,205,800.00"]],
  [[481, "TOTAL"], [866, "186,581,100.00"]],
  [[265, "Terbilang :"], [385, "Seratus delapan puluh enam juta lima ratus delapan puluh satu ribu"]],
  [[385, "seratus rupiah."]],
];

/* 024 Surat Penawaran Assessment PT. Festo Rev 00.pdf */
const FESTO = [
  ...LETTERHEAD,
  [[125, "No."], [200, ": 024-00/HC-FFD/XII/26"]],
  [[125, "Hal."], [200, ": Surat Penawaran Harga"]],
  [[125, "Kepada Yth."]],
  [[125, "PT. Festo"]],
  [[125, "Kawasan Industri BSD"]],
  [[125, "Tangerang - 15314"]],
  [[125, "Dengan hormat,"]],
  [[125, "Bersama dengan surat ini, kami ingin menyampaikan Surat Penawaran Harga untuk Pekerjaan Assessment Fire Fighting"]],
  [[125, "System pada kantor PT. Festo. Harga yang kami tawarkan adalah sebagai berikut :"]],
  TABLE_HEAD,
  [[286, "1"], [313, "FIRE ALARM"], [876, "21,428,600.00"]],
  [[286, "2"], [313, "FIRE PUMP"]],
  [[313, "A. ELECTRIC PUMP"], [888, "7,142,900.00"]],
  [[313, "B. DIESEL PUMP"], [888, "7,142,900.00"]],
  [[286, "3"], [313, "PENGECEKAN EQUIPMENT HYDRANT SYSTEM"], [888, "2,857,200.00"]],
  [[478, "TOTAL"], [875, "38,571,600.00"]],
  [[468, "PPN 11%"], [887, "4,242,876.00"]],
  [[441, "GRAND TOTAL"], [875, "42,814,476.00"]],
  [[262, "Terbilang :"], [383, "Empat puluh dua juta delapan ratus empat belas ribu empat ratus tujuh"]],
  [[383, "puluh enam rupiah"]],
];

module.exports = { NORDREWORKS, FESTO };
