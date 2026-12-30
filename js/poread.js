/* ============================================================
   PO PDF READER (client-side, no backend)
   When a PDF is added to a tracker update, this reads the text
   with pdf.js and looks for what most purchase orders have:
   PO number, date, currency, total value, payment terms (and the
   payment schedule), delivery terms and the buyer's contact.
   Formats differ per company, so it works by position: a label
   ("Total Value", "Payment Terms", "Contact"...) and the text to
   its right or underneath it. Labels split over two lines
   ("Payment" / "Terms") are joined. Nothing is saved by itself:
   the user sees what was found and ticks what goes on the project.
   A scanned PDF (a picture, no text) cannot be read.
   ============================================================ */

/* ---------- text with positions ---------- */
async function poReadCells(file){
  await loadPdfJs();
  var doc=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
  var rows=[],chars=0,yOff=0;
  for(var p=1;p<=Math.min(doc.numPages,6);p++){
    var page=await doc.getPage(p),vp=page.getViewport({scale:1});
    var tc=await page.getTextContent(),pr=[];
    tc.items.forEach(function(it){
      var s=(it.str||"").replace(/\s+/g," ");
      if(!s.trim())return;
      chars+=s.trim().length;
      var h=Math.abs(it.transform[3])||it.height||9;
      /* pages stacked top to bottom: y grows downwards */
      var y=yOff+(vp.height-it.transform[5]),x=it.transform[4];
      var r=pr.find(function(r){return Math.abs(r.y-y)<Math.max(2.5,h*0.35);});
      if(!r){r={y:y,h:h,items:[]};pr.push(r);}
      r.items.push({x:x,w:it.width||s.length*h*0.5,s:s,h:h});
    });
    pr.sort(function(a,b){return a.y-b.y;});
    pr.forEach(function(r){
      r.items.sort(function(a,b){return a.x-b.x;});
      /* items close together are one cell; a wide gap starts a new one */
      var cells=[];
      r.items.forEach(function(it){
        var c=cells[cells.length-1];
        if(c&&it.x-c.x1<Math.max(2,it.h*0.4)){c.text+=(it.x-c.x1>1&&!/\s$/.test(c.text)&&!/^\s/.test(it.s)?" ":"")+it.s;c.x1=Math.max(c.x1,it.x+it.w);c.parts.push({x0:it.x,x1:it.x+it.w,s:it.s});}
        else cells.push({x0:it.x,x1:it.x+it.w,text:it.s,h:it.h,parts:[{x0:it.x,x1:it.x+it.w,s:it.s}]});
      });
      cells.forEach(function(c){c.text=c.text.replace(/\s+/g," ").trim();c.y=r.y;c.row=rows.length;});
      rows.push({y:r.y,h:r.h,page:p,cells:cells.filter(function(c){return c.text;}),text:cells.map(function(c){return c.text;}).join("  ")});
    });
    yOff+=vp.height+40;
  }
  try{doc.destroy();}catch(e){}
  return {rows:rows,chars:chars};
}

/* ---------- numbers, money, dates ---------- */
var PO_CUR_CODES=["IDR","USD","SGD","RMB","CNY","EUR","MYR","PHP","AUD","THB","VND","JPY","HKD","GBP"];
function poCurOf(s){
  if(!s)return "";
  var m=String(s).match(/\b(IDR|USD|SGD|RMB|CNY|EUR|MYR|PHP|AUD|THB|VND|JPY|HKD|GBP)\b/i);
  if(m){var c=m[1].toUpperCase();return c==="CNY"?"RMB":c;}
  if(/\bRp\.?\s*\d|\bRp\b|Rupiah/i.test(s))return "IDR";
  /* US$ before S$: "US$" also contains "S$" */
  if(/US\$/.test(s))return "USD";
  if(/S\$/.test(s))return "SGD";
  if(/€/.test(s))return "EUR";
  if(/[¥￥]|\bYuan\b/i.test(s))return "RMB";
  if(/\bRM\s*\d/.test(s))return "MYR";
  if(/₱/.test(s))return "PHP";
  if(/\$\s*\d|\d\s*\$/.test(s))return "USD";
  return "";
}
/* the currency named in brackets: "Sub Total (USD)", "Total Incl. TAX (RM)" */
function poCurInBrackets(s){
  var m=String(s||"").match(/\(\s*(RM|MYR|Rp\.?|US\$|S\$|[A-Z]{3})\s*\)/);
  if(!m)return "";
  return m[1]==="RM"?"MYR":/^Rp/.test(m[1])?"IDR":poCurOf(m[1]);
}
/* "214,562,000" / "214.562.000,00" / "1,234.56" / "12500" -> number */
function poReadNum(s){
  s=String(s).replace(/\s/g,"");
  var c=s.indexOf(",")>-1,d=s.indexOf(".")>-1;
  if(c&&d){
    if(s.lastIndexOf(",")>s.lastIndexOf("."))s=s.replace(/\./g,"").replace(",",".");
    else s=s.replace(/,/g,"");
  }else if(c||d){
    var sep=c?",":".",n=s.split(sep).length-1;
    if(n>1||new RegExp("\\"+sep+"\\d{3}$").test(s))s=s.split(sep).join("");
    else s=s.replace(sep,".");
  }
  var v=parseFloat(s);
  return isNaN(v)?null:v;
}
var PO_NUM_RE=/\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g;
/* the amounts in a piece of text, leaving out percentages, dates and phone numbers */
function poAmounts(s){
  var out=[],m;
  s=String(s||"");
  var clean=s.replace(/\b\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/g," ");
  PO_NUM_RE.lastIndex=0;
  while((m=PO_NUM_RE.exec(clean))){
    var after=clean.slice(m.index+m[0].length,m.index+m[0].length+2);
    if(/^\s?%/.test(after))continue;
    var v=poReadNum(m[0]);
    if(v===null||v<=0)continue;
    out.push({v:v,raw:m[0],sep:/[.,]\d{3}/.test(m[0])});
  }
  return out;
}
var PO_MONTHS={jan:1,januari:1,january:1,feb:2,februari:2,february:2,mar:3,maret:3,march:3,apr:4,april:4,may:5,mei:5,jun:6,juni:6,june:6,jul:7,juli:7,july:7,aug:8,agu:8,agt:8,agustus:8,august:8,sep:9,sept:9,september:9,oct:10,okt:10,oktober:10,october:10,nov:11,nopember:11,november:11,dec:12,des:12,desember:12,december:12};
function poIso(y,m,d){
  y=+y;if(y<100)y+=2000;m=+m;d=+d;
  if(!(m>=1&&m<=12&&d>=1&&d<=31&&y>=2000&&y<2100))return "";
  return y+"-"+("0"+m).slice(-2)+"-"+("0"+d).slice(-2);
}
/* us = the document writes month first (11/26/2026) */
function poDate(s,us){
  s=String(s||"");
  var m=s.match(/\b(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/);
  if(m)return poIso(m[1],m[2],m[3]);
  m=s.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/);
  if(m){
    var a=+m[1],b=+m[2];
    if(a>12)return poIso(m[3],b,a);
    if(b>12)return poIso(m[3],a,b);
    return us?poIso(m[3],a,b):poIso(m[3],b,a);
  }
  m=s.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-.]+([A-Za-z]{3,9})\.?[\s\-.,]+(\d{2,4})\b/);
  if(m&&PO_MONTHS[m[2].toLowerCase()])return poIso(m[3],PO_MONTHS[m[2].toLowerCase()],m[1]);
  m=s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if(m&&PO_MONTHS[m[1].toLowerCase()])return poIso(m[3],PO_MONTHS[m[1].toLowerCase()],m[2]);
  return "";
}
/* month-first if any numeric date in the document only works that way */
function poUsDates(text){
  var re=/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/g,m,us=0,eu=0;
  while((m=re.exec(text))){if(+m[2]>12&&+m[1]<=12)us++;else if(+m[1]>12&&+m[2]<=12)eu++;}
  return us>eu;
}

/* ---------- labels ---------- */
var PO_LABELS={
  invNo:/^(?:(?:tax\s*)?invoice\s*(?:no\.?|number|num|#|nbr)|inv\.?\s*(?:no\.?|#)|no\.?\s*(?:invoice|inv\.?|faktur|tagihan)|nomor\s*(?:invoice|faktur|tagihan)|faktur\s*(?:no\.?|#))(?=\s|:|$|#)/i,
  poNo:/^(?:p\.?\s?o\.?\s*(?:no\.?|number|num|#|nbr)|purchase\s*order\s*(?:no\.?|number|#)|order\s*(?:no\.?|number|#)|no\.?\s*(?:p\.?o\.?|pesanan)|nomor\s*(?:p\.?o\.?|pesanan)|po\s*#?)(?=\s|:|$|#)/i,
  date:/^(?:p\.?o\.?\s*date|order\s*date|date\s*of\s*(?:order|po)|issue\s*date|tanggal(?:\s*(?:p\.?o\.?|pesanan))?|tgl\.?|date)(?=\s|:|$)/i,
  currency:/^(?:currency|curr\.?|mata\s*uang)(?=\s|:|$)/i,
  totalA:/^(?:grand\s*total|total\s*(?:amount\s*)?(?:incl(?:uding|\.)?|inc\.?|termasuk)\s*(?:vat|ppn|tax|gst)|total\s*after\s*(?:tax|vat|ppn|gst)|total\s*(?:po|order)(?:\s*(?:value|amount))?|total\s*value|(?:po|order)\s*(?:total|value|amount)|total\s*amount|total\s*price|total\s*payable|amount\s*due|nilai\s*(?:po|kontrak|pesanan)|total\s*keseluruhan|jumlah\s*total|grand\s*jumlah|total\s*harga|total\s*(?:idr|usd|sgd|rmb|eur))(?=\s|:|$|\()/i,
  totalB:/^(?:sub\s*-?\s*total|total\s*(?:before|excl(?:uding|\.)?|exc\.?|tanpa|sebelum)\s*(?:vat|ppn|tax|gst|pajak)?|dpp|net\s*total|total\s*net|jumlah\s*sebelum\s*pajak)(?=\s|:|$|\()/i,
  totalC:/^(?:total|jumlah)(?=\s|:|$)/i,
  pay:/^(?:payment\s*terms?|terms?\s*of\s*payment|pay(?:ment)?\s*term|payment\s*condition|syarat\s*pembayaran|cara\s*pembayaran|termin(?!\s*\d)(?:\s*pembayaran)?|ketentuan\s*pembayaran|metode\s*pembayaran|pembayaran)(?=\s|:|$)/i,
  ship:/^(?:shipping\s*terms?|delivery\s*terms?|incoterms?|terms?\s*of\s*delivery|delivery\s*condition|trade\s*terms?|syarat\s*pengiriman|franco)(?=\s|:|$)/i,
  deliv:/^(?:delivery\s*date|need\s*by(?:\s*date)?|required\s*(?:by|date)|due\s*date|tanggal\s*(?:kirim|pengiriman)|eta)(?=\s|:|$)/i,
  contact:/^(?:contact(?:\s*person)?|pic|requestor|requester|requested\s*by|buyer\s*(?:name|contact)?|purchaser|attn\.?|attention|u\.p\.?|cp)(?=\s|:|$)/i,
  buyerCo:/^(?:bill\s*-?\s*to(?:\s*address)?|invoice\s*to|sold\s*to|ship\s*-?\s*to(?:\s*address)?|buyer|customer|pembeli|ditagihkan\s*ke)(?=\s|:|$)/i,
  /* not read, only where another label's text stops */
  stop:/^(?:warranty|garansi|validity|valid\s*(?:until|for)|masa\s*berlaku|lead\s*time|delivery\s*time|waktu\s*pengiriman|remarks?|notes?|catatan|keterangan|bank|account\s*(?:no|name|number)|rekening|signature|approved\s*by|authori[sz]ed)(?=\s|:|$)/i,
  supplier:/^(?:supplier|vendor|seller|kepada|to\s*:|penjual|pemasok)/i
};
var PO_NOT_TOTAL=/^(?:total|jumlah)\s*(?:qty|quantity|items?|weight|pcs|units?|berat|kuantitas)\b/i;
var PO_OWN=/hanindo|gralessando|custom\s*(?:sa|s\.a\.)?\b/i;
function poLabelKind(t){
  for(var k in PO_LABELS){if(k!=="supplier"&&PO_LABELS[k].test(t))return k;}
  return "";
}
/* every label in the document, including ones split over two rows */
function poFindLabels(R){
  var out=[];
  R.rows.forEach(function(row,ri){
    row.cells.forEach(function(c){
      /* bullets and numbering in front of a label */
      var t=c.text.replace(/^(?:[•·▪●○◦\-–*]|o(?=\s)|\(?\d{1,2}[.)])\s*/,""),below=null;
      var nx=R.rows[ri+1];
      if(nx&&nx.y-row.y<row.h*2.2)below=nx.cells.find(function(b){return Math.abs(b.x0-c.x0)<6;});
      var tries=[{t:t,last:c}];
      if(below&&t.length<25)tries.unshift({t:t+" "+below.text,last:below,two:true});
      for(var i=0;i<tries.length;i++){
        var tt=tries[i].t;
        for(var k in PO_LABELS){
          if(k==="supplier")continue;
          var m=tt.match(PO_LABELS[k]);
          if(!m)continue;
          if((k==="totalC"||k==="totalA")&&PO_NOT_TOTAL.test(tt))continue;
          /* a two-row label must use the whole first row */
          if(tries[i].two&&m[0].length<=t.length)continue;
          var after=tt.slice(m[0].length),rest=after.replace(/^[\s:#.\-–=]+/,"").trim();
          if(tries[i].two&&rest)continue;
          /* a label word starting a sentence ("Customer provides...", "Payment terms and...")
             is not a label: without a colon the rest must look like a value */
          if(rest&&!/^\s*[:#=\-–]/.test(after)&&!/^total[ABC]$/.test(k)&&k!=="poNo"&&k!=="invNo"&&k!=="stop"){
            if(k==="date"||k==="deliv"){if(!poDate(rest,false))continue;}
            else if(k==="pay"){if(!/\d|%|\b(?:cod|cbd|cash|advance|t\/?t|net)\b/i.test(rest)||/^(?:and|are|will|shall|is|to|of)\b/i.test(rest))continue;}
            else if(k==="ship"){if(!/\b(?:EXW|FCA|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP|franco|delivered)\b/i.test(rest))continue;}
            else continue;
          }
          out.push({k:k,cell:c,last:tries[i].last,rest:rest,two:!!tries[i].two,x0:Math.min(c.x0,tries[i].last.x0),x1:Math.max(c.x1,tries[i].last.x1)});
          return;
        }
      }
    });
  });
  return out;
}
function poIsLabelCell(R,c,labels){
  return labels.some(function(l){return l.cell===c||l.last===c;});
}
/* the text belonging to a label: what follows it in its own cell, else the
   next cell to the right, else the cells underneath in the same column */
function poValue(R,L,labels,maxRows,ok,far){
  ok=ok||function(t){return !!t;};
  var got=function(a,from){a.from=from;return a;};
  if(L.rest&&ok(L.rest))return got([L.rest],"rest");
  var row=R.rows[L.last.row];
  /* to the right: the cells up to the next label (":" "$" 35,232.00 are one value).
     A label over two rows is a column heading, so its value is underneath. */
  if(!L.two){
    var right=R.rows[L.cell.row].cells.filter(function(c){return c.x0>=L.cell.x1-1&&c.x0-L.cell.x1<(far||260);}),parts=[];
    for(var i=0;i<right.length;i++){
      if(poIsLabelCell(R,right[i],labels))break;
      parts.push(right[i].text);
    }
    var t=parts.join(" ").replace(/^[:\-–=\s]+/,"").trim();
    if(t&&ok(t))return got([t],"right");
  }
  var out=[],lastY=row.y,lastH=row.h;
  for(var r=L.last.row+1;r<R.rows.length&&out.length<maxRows;r++){
    var rw=R.rows[r];
    if(rw.y-lastY>Math.max(lastH,rw.h)*2.4)break;
    var hit=rw.cells.filter(function(c){return c.x0<L.x1+4&&c.x1>L.x0-4;});
    if(hit.some(function(c){return poIsLabelCell(R,c,labels)&&Math.abs(c.x0-L.x0)<90;}))break;
    /* two columns written edge to edge are one cell: keep only the pieces under the label */
    var txt=hit.map(function(c){
      if(Math.abs(c.x0-L.x0)<90)return c.text;
      return c.parts.filter(function(p){return p.x0<L.x1+4&&p.x1>L.x0-4&&Math.abs(p.x0-L.x0)<90;}).map(function(p){return p.s;}).join(" ");
    }).join(" ").replace(/\s+/g," ").trim();
    if(!txt)continue;
    out.push(txt);
    lastY=rw.y;lastH=rw.h;
  }
  return got(out,"below");
}
/* is the label inside the supplier's (our own) block? walk up its column */
function poInSupplierBlock(R,L){
  for(var r=L.cell.row,n=0;r>=0&&n<12;r--,n++){
    var c=R.rows[r].cells.find(function(c){return Math.abs(c.x0-L.cell.x0)<8;});
    if(!c)continue;
    if(PO_LABELS.supplier.test(c.text))return true;
    if(r!==L.cell.row&&PO_LABELS.buyerCo.test(c.text))return false;
  }
  return false;
}

/* ---------- price table (NO / DESKRIPSI / HARGA) ---------- */
/* Indonesian words and phrases in quotation tables, in English. Phrases
   come first so "peralatan utama" reads "main equipment", not
   "equipment main". English words are left as they are. */
var PO_ID_EN=[
  ["alat pemadam api ringan","portable fire extinguisher"],["tidak termasuk","excluding"],["tenaga kerja","labour"],
  ["deskripsi pekerjaan","description of works"],["uraian pekerjaan","description of works"],["peralatan utama","main equipment"],["deteksi kebakaran","fire detection"],["alarm kebakaran","fire alarm"],["hasil pengecekan","inspection results"],["hasil pemeriksaan","inspection results"],["hasil","results"],["perangkat deteksi","detection devices"],["material bantu","auxiliary materials"],
  ["bahan bantu","auxiliary materials"],["alat bantu","tools"],["pompa listrik","electric pump"],["pompa diesel","diesel pump"],
  ["pompa jockey","jockey pump"],["ruang pompa","pump room"],["rumah pompa","pump house"],["kotak hidran","hydrant box"],
  ["pilar hidran","hydrant pillar"],["katup pengaman","safety valve"],["jalur evakuasi","evacuation route"],
  ["lampu darurat","emergency light"],["pintu darurat","emergency door"],["tangga darurat","emergency stairs"],
  ["detektor asap","smoke detector"],["detektor panas","heat detector"],["tombol darurat","emergency button"],
  ["gambar kerja","shop drawings"],["laporan akhir","final report"],["uji fungsi","function test"],["test fungsi","function test"],["fungsi","function"],["arsip","archive"],["uji coba","trial run"],
  ["biaya pengiriman","delivery cost"],["biaya transportasi","transport cost"],["dan lain-lain","etc."],["dan lain lain","etc."],
  ["harga satuan","unit price"],["harga material","material price"],["harga jasa","service price"],["deskripsi","description"],["uraian","description"],["satuan","unit"],["harga","price"],["pembulatan","rounding"],["potongan","discount"],["diskon","discount"],
  ["administrasi","administration"],["normalisasi","normalisation"],["laboratorium","laboratory"],["konsultasi","consultation"],["operasional","operational"],
  ["perencanaan","planning"],["desain","design"],["pengawasan","supervision"],["komisioning","commissioning"],["sertifikasi","certification"],
  ["integrasi","integration"],["modifikasi","modification"],["relokasi","relocation"],["mekanikal","mechanical"],["elektrikal","electrical"],
  ["persiapan","preparation"],["pengetesan","testing"],["pengujian","testing"],["pemasangan","installation"],["instalasi","installation"],
  ["pekerjaan","works"],["pengecekan","inspection"],["pemeriksaan","inspection"],["perbaikan","repair"],["penggantian","replacement"],
  ["perawatan","maintenance"],["pemeliharaan","maintenance"],["pembongkaran","dismantling"],["pengadaan","procurement"],
  ["penyediaan","supply"],["pengiriman","delivery"],["mobilisasi","mobilisation"],["demobilisasi","demobilisation"],
  ["revitalisasi","revitalisation"],["pelatihan","training"],["dokumentasi","documentation"],["laporan","report"],["gambar","drawings"],
  ["peralatan","equipment"],["perangkat","devices"],["alat","tools"],["bahan","materials"],["kabel","cable"],["pipa","pipe"],
  ["pompa","pump"],["listrik","electric"],["deteksi","detection"],["detektor","detector"],["kebakaran","fire"],["pemadam","extinguisher"],
  ["api","fire"],["asap","smoke"],["panas","heat"],["hidran","hydrant"],["katup","valve"],["selang","hose"],["kotak","box"],
  ["tangki","tank"],["air","water"],["busa","foam"],["sambungan","connection"],["rangka","frame"],["dudukan","bracket"],
  ["tombol","button"],["lampu","light"],["sirene","siren"],["sirine","siren"],["darurat","emergency"],["evakuasi","evacuation"],
  ["tanda","sign"],["rambu","sign"],["otomatis","automatic"],["sistem","system"],["jasa","service"],["biaya","cost"],
  ["utama","main"],["tambahan","additional"],["cadangan","spare"],["lainnya","others"],["baru","new"],["lama","existing"],
  ["bantu","auxiliary"],["lantai","floor"],["gedung","building"],["ruang","room"],["ruangan","room"],["gudang","warehouse"],
  ["kantor","office"],["pabrik","factory"],["area","area"],["garansi","warranty"],["bulan","month"],["tahun","year"],["hari","day"],
  ["jumlah","total"],["termasuk","including"],["sesuai","according to"],["dan","and"],["serta","and"],["atau","or"],["untuk","for"],["dengan","with"],
  ["pada","at"],["dari","from"],["ke","to"],["di","at"]
];
/* Indonesian puts the main word first ("pompa hydrant" = hydrant pump,
   "gedung administrasi" = administration building): these head words move
   behind the words that follow them. Activity words get "of" instead
   ("pengecekan MCFA" = inspection of MCFA). Adjectives after a noun
   ("material bantu") move in front of it. */
var PO_ID_HEAD=/^(?:pekerjaan|gedung|ruang|ruangan|kantor|gudang|pabrik|rumah|pompa|kabel|pipa|sistem|panel|hasil|laporan|area|kotak|tangki|biaya|jasa)$/i;
var PO_ID_ACT=/^(?:pengecekan|pemeriksaan|pemasangan|perbaikan|penggantian|perawatan|pemeliharaan|pengadaan|penyediaan|pengiriman|pembongkaran|pengujian|pengetesan|normalisasi|revitalisasi|instalasi|relokasi|modifikasi|pengawasan|perencanaan)$/i;
var PO_ID_ADJ=/^(?:utama|tambahan|baru|lama|cadangan|otomatis|bantu|lainnya)$/i;
var PO_ID_MAP=null;
/* glossary words that are English words too: they never start a translation on their own */
var PO_ID_ALSO_EN=/^(?:air|api|area|di|ke|pada|lama|baru|dari|tanda|panel|unit|set|lot|alarm|sirene|material|bantu)$/i;
function poIdWord(w){return w.charAt(0)==="\u0003"||PO_ID_MAP.hasOwnProperty(w.toLowerCase());}
function poIdStrong(w){return w.charAt(0)==="\u0003"||(poIdWord(w)&&!PO_ID_ALSO_EN.test(w));}
function poIdOrder(W){
  /* W: words of one segment (no commas, no "dan"). Returns the words reordered; "\u0002of" marks an added "of" */
  for(var i=1;i<W.length;i++)if(PO_ID_ADJ.test(W[i])&&!PO_ID_ADJ.test(W[i-1])&&!/\d/.test(W[i-1])){var t=W[i];W[i]=W[i-1];W[i-1]=t;}
  var go=function(W){
    for(var i=0;i<W.length-1;i++){
      var w=W[i],nx=W[i+1];
      if(/^\d/.test(nx))continue;
      if(PO_ID_ACT.test(w))return W.slice(0,i+1).concat(["\u0002"+(w===w.toUpperCase()?"OF":"of")],go(W.slice(i+1)));
      /* "area" is English too: only when an Indonesian word follows */
      if(PO_ID_HEAD.test(w)&&(!/^area$/i.test(w)||poIdWord(nx))){
        var rest=go(W.slice(i+1));
        return W.slice(0,i).concat(rest,[w]);
      }
    }
    return W;
  };
  return go(W);
}
/* Indonesian to English with the glossary; "" when nothing changed (already English) */
function poToEnglish(s){
  s=String(s||"");
  if(!PO_ID_MAP){PO_ID_MAP={};PO_ID_EN.forEach(function(e){if(!PO_ID_MAP.hasOwnProperty(e[0]))PO_ID_MAP[e[0]]=e[1];});}
  var caseLike=function(src,en){
    if(src===src.toUpperCase()&&/[A-Z]/.test(src))return en.toUpperCase();
    if(/^[A-Z]/.test(src))return en.charAt(0).toUpperCase()+en.slice(1);
    return en;
  };
  /* segments: runs of words between punctuation and "dan" / "serta" / "atau" */
  var parts=s.split(/(\s*[,;:()\/&+]\s*|\s+(?:dan|serta|atau|and|or)\s+)/i);
  var hit=false;
  var out=parts.map(function(part,pi){
    if(pi%2===1){
      var m=part.match(/^(\s+)(dan|serta|atau)(\s+)$/i);
      if(m){hit=true;return m[1]+caseLike(m[2],m[2].toLowerCase()==="atau"?"or":"and")+m[3];}
      return part;
    }
    var lead=part.match(/^\s*/)[0],trail=part.match(/\s*$/)[0];
    var W=part.trim()?part.trim().split(/\s+/):[];
    if(!W.length)return part;
    /* phrases first ("peralatan utama" = main equipment), kept as one piece */
    var P=[];
    for(var j=0;j<W.length;){
      var got=false;
      for(var n=Math.min(4,W.length-j);n>=2&&!got;n--){
        var k=W.slice(j,j+n).join(" ").toLowerCase();
        if(PO_ID_MAP.hasOwnProperty(k)){P.push("\u0003"+caseLike(W[j],PO_ID_MAP[k]));j+=n;got=true;}
      }
      if(!got)P.push(W[j++]);
    }
    if(!P.some(poIdStrong))return part;
    var O=poIdOrder(P),R=[];
    for(var i=0;i<O.length;){
      if(O[i].charAt(0)==="\u0002"||O[i].charAt(0)==="\u0003"){R.push(O[i].slice(1));i++;continue;}
      var done=false;
      for(var n=Math.min(4,O.length-i);n>=1&&!done;n--){
        var ph=O.slice(i,i+n);
        if(ph.some(function(x){return /^[\u0002\u0003]/.test(x);}))continue;
        var key=ph.join(" ").toLowerCase();
        if(PO_ID_MAP.hasOwnProperty(key)){R.push(caseLike(ph[0],PO_ID_MAP[key]));i+=n;done=true;}
      }
      if(!done){R.push(O[i]);i++;}
    }
    var t=R.join(" ");
    if(t!==part.trim())hit=true;
    return lead+t+trail;
  }).join("");
  return hit&&out.toLowerCase()!==s.toLowerCase()?out:"";
}
/* the rows of a price table: a heading row (NO / DESKRIPSI|DESCRIPTION / HARGA|PRICE),
   then numbered rows, lettered sub-rows ("A. ELECTRIC PUMP") and headings without a
   price, until TOTAL / PPN / Terbilang. Each row: {no, desc, en, amount} */
var PO_TBL_STOP=/^(?:sub\s*-?\s*total|grand\s*total|total|jumlah|ppn|pph|vat|gst|tax|dpp|pajak|diskon|discount|potongan|pembulatan|rounding|terbilang|catatan|note)\b/i;
var PO_TH_NO=/^(?:no\.?|item|s\/n|#)$/i;
var PO_TH_DESC=/^(?:deskripsi(?:\s*pekerjaan)?|description|uraian|keterangan|nama\s*barang|item\s*description|uraian\s*pekerjaan)$/i;
var PO_TH_AMT=/^(?:harga|price|jumlah|amount|total|nilai|(?:net\s*)?unit\s*price|total\s*price|total\s*harga|harga\s*\S+(?:\s*\S+)?)(?:\s*\([^)]*\))?$/i;
var PO_PN=/^(?:P\/?N|Part\s*(?:#|No\.?|Number))\s*[:#.]?\s*/i;
var PO_CUR_ONLY=/^(?:[$€£¥]|S\$|US\$|Rp\.?|IDR|USD|SGD|RMB|EUR|MYR|PHP)$/i;
/* the price table, column by column like the PDF: the heading row
   (NO / DESKRIPSI / ... / HARGA), then each row's cells under the heading
   they sit under, until the TOTAL / PPN / GRAND TOTAL rows end it.
   Returns null when there is no such table. */
function poReadTable(R){
  var hi=-1;
  for(var i=0;i<R.rows.length&&hi<0;i++){
    var cs=R.rows[i].cells.map(function(c){return c.text;});
    if(cs.some(function(t){return PO_TH_NO.test(t);})&&cs.some(function(t){return PO_TH_DESC.test(t);}))hi=i;
  }
  if(hi<0)return null;
  var head=R.rows[hi];
  /* a heading written over two or three lines ("Net Unit Price" above,
     "(IDR)" below): cells of the rows just above and below join it */
  var H=head.cells.map(function(c){return {x0:c.x0,x1:c.x1,text:c.text,base:c.text};});
  var used={};used[hi]=1;
  [hi-1,hi+1,hi-2,hi+2].forEach(function(ri){
    var rw=R.rows[ri];if(!rw||Math.abs(rw.y-head.y)>Math.max(head.h,rw.h)*1.6)return;
    if(rw.cells.some(function(c){return c.text.length>22||(/\d{2,}/.test(c.text)&&!/\(/.test(c.text));}))return;
    /* a first row "A | Area CCR" is data, not more heading */
    if(/^[A-Za-z0-9][.)]?$/.test(rw.cells[0].text))return;
    used[ri]=1;
    rw.cells.forEach(function(c){
      var h=H.find(function(h){return Math.min(c.x1,h.x1)-Math.max(c.x0,h.x0)>0;});
      if(h){h.text=ri<hi?c.text+" "+h.text:h.text+" "+c.text;h.x0=Math.min(h.x0,c.x0);h.x1=Math.max(h.x1,c.x1);}
      else H.push({x0:c.x0,x1:c.x1,text:c.text,base:c.text});
    });
  });
  H.sort(function(a,b){return a.x0-b.x0;});
  var noCol=H.findIndex(function(c){return PO_TH_NO.test(c.base);});
  var descCol=H.findIndex(function(c){return PO_TH_DESC.test(c.base);});
  var amtCol=-1;H.forEach(function(c,j){if(j>descCol&&(PO_TH_AMT.test(c.base)||/\b(?:price|harga|amount)\b/i.test(c.text)))amtCol=j;});
  if(amtCol<0)return null;
  var last=Math.max.apply(null,Object.keys(used).map(Number));
  /* which heading a cell sits under. Headings are often centred over their
     column while the text under them is not, so: a short number or letter
     under a heading left of the description (No, Qty) goes there, other
     text starting left of the end of the description heading is the
     description, and the rest goes to the heading it overlaps most (else
     the nearest one) right of the description. */
  var colOf=function(c){
    if(c.x1<=H[descCol].x0+2&&!/:\s*$/.test(c.text)){
      var lb=-1,lo=-1e9;
      H.forEach(function(h,j){if(j>=descCol)return;var o=Math.min(c.x1,h.x1+4)-Math.max(c.x0,h.x0-4);if(o>lo){lo=o;lb=j;}});
      /* numbers under No / Qty; text only when it sits mostly under that heading (Part No, Brand) */
      if(lb>=0&&lo>0&&(/^(?:\d[\d.,]*[.)]?|[A-Za-z][.)]?)$/.test(c.text)||lo>=(c.x1-c.x0)*0.6))return lb;
    }
    if(c.x0<H[descCol].x1)return descCol;
    var best=-1,bo=0;
    H.forEach(function(h,j){if(j<=descCol)return;var o=Math.min(c.x1,h.x1)-Math.max(c.x0,h.x0);if(o>bo){bo=o;best=j;}});
    if(best>=0)return best;
    var mid=(c.x0+c.x1)/2,bd=1e9;
    H.forEach(function(h,j){if(j<=descCol)return;var d=Math.abs((h.x0+h.x1)/2-mid);if(d<bd){bd=d;best=j;}});
    return best<0?descCol:best;
  };
  var T={head:H.map(function(c){return c.text;}),noCol:noCol,descCol:descCol,amtCol:amtCol,rows:[]};
  var lastY=R.rows[last].y,lastH=R.rows[last].h,inTotals=false,prevY=null,midMerged=false;
  var pg=function(x){return (x&&x.page)||0;},lastPage=pg(R.rows[last]),pageCont=false;
  var isHead=function(rw){var cs=rw.cells.map(function(c){return c.text;});return cs.some(function(t){return PO_TH_NO.test(t);})&&cs.some(function(t){return PO_TH_DESC.test(t);});};
  for(var r=last+1;r<R.rows.length&&T.rows.length<200;r++){
    var row=R.rows[r];
    if(pg(row)>lastPage){
      /* the table goes on over the page: skip the heading if it is printed again there */
      lastPage=pg(row);pageCont=true;
      for(var q=r;q<R.rows.length&&q<r+12&&pg(R.rows[q])===lastPage;q++)if(isHead(R.rows[q]))break;
      if(q<R.rows.length&&pg(R.rows[q])===lastPage&&isHead(R.rows[q])){
        var hy=R.rows[q].y,hh=R.rows[q].h;
        while(q+1<R.rows.length&&R.rows[q+1].y-hy<=hh*1.6&&!R.rows[q+1].cells.some(function(c){return c.text.length>22||/\d{2,}/.test(c.text);}))q++;
        r=q;lastY=R.rows[q].y;lastH=R.rows[q].h;continue;
      }
      lastY=row.y;lastH=row.h;
    }
    /* the first row may sit well below the heading */
    else if(row.y-lastY>Math.max(Math.max(lastH,row.h)*(T.rows.length?3:6),32)){
      /* a page footer ("Page 1 of 2") before the table goes on over the page */
      var nx=r;while(nx<R.rows.length&&pg(R.rows[nx])===pg(row))nx++;
      if(nx<R.rows.length&&nx-r<=3&&R.rows.slice(r,nx).every(function(rw){return !/\d[.,]\d{2}\b/.test(rw.text);})){r=nx-1;continue;}
      break;
    }
    if(!row.cells.length)continue;
    var cells=H.map(function(){return "";});
    row.cells.forEach(function(c){var j=colOf(c);cells[j]=(cells[j]?cells[j]+" ":"")+c.text;});
    var label=row.cells[0].text;
    if(/^(?:terbilang|catatan|note|pricing|remarks?)\b/i.test(label))break;
    var amtCells=cells.filter(function(t,j){return j!==descCol&&j!==noCol&&poAmounts(t).length;});
    /* the first line on a new page must look like the table going on */
    if(pageCont){pageCont=false;if(!cells[noCol]&&!amtCells.length&&!/^\(?\d+[.)]\s/.test(cells[descCol]))break;}
    /* TOTAL / PPN 11% / GRAND TOTAL: the label goes in the description column */
    var lab=row.cells.find(function(c){return PO_TBL_STOP.test(c.text);});
    if(lab&&!cells[noCol]&&row.cells.indexOf(lab)<=1){
      if(!amtCells.length)break;
      var tc=H.map(function(){return "";});
      tc[descCol]=row.cells.filter(function(c){return !PO_CUR_ONLY.test(c.text)&&(!poAmounts(c.text).length||PO_TBL_STOP.test(c.text));}).map(function(c){return c.text;}).join(" ").replace(/\s*:\s*$/,"");
      row.cells.forEach(function(c){
        if(PO_TBL_STOP.test(c.text)||(!PO_CUR_ONLY.test(c.text)&&!poAmounts(c.text).length))return;
        var j=colOf(c);if(j<=descCol)j=amtCol;
        tc[j]=(tc[j]?tc[j]+" ":"")+c.text;
      });
      T.rows.push({cells:tc,total:true});inTotals=true;lastY=row.y;lastH=row.h;continue;
    }
    if(inTotals)break;
    /* a long sentence without a number or a price is the letter again, not the table */
    var priced=T.rows.some(function(x){return poAmounts(x.cells[amtCol]).length;});
    if(!cells[noCol]&&!amtCells.length&&priced&&((row.cells.length===1&&label.length>60)||/^[•·▪●○◦*]/.test(cells[descCol])||cells[descCol].length>90))break;
    if(!cells[descCol]&&!amtCells.length&&!cells[noCol])continue;
    var prev=T.rows[T.rows.length-1],gap=row.y-lastY;
    var descOnly=cells.every(function(t,j){return j===descCol||!t;});
    /* "P/N : 911HL..." under a description belongs to it */
    if(descOnly&&prev&&!prev.total&&PO_PN.test(cells[descCol])){
      /* "name<br>P/N ..." shows the part number small beside the name */
      prev.cells[descCol]=(prev.cells[descCol]?prev.cells[descCol]+"<br>":"")+"P/N "+cells[descCol].replace(PO_PN,"").trim();
      lastY=row.y;lastH=row.h;continue;
    }
    /* a description written beside a number centred on two lines: the
       line above joins the numbered row, and the line just below too */
    if(!descOnly&&cells[noCol]&&prev&&!prev.total&&prev.descOnly&&!/:\s*$/.test(prev.cells[descCol])&&gap<Math.max(lastH,row.h)*2&&(!cells[descCol]||PO_PN.test(cells[descCol]))){
      var pn=cells[descCol]?"<br>P/N "+cells[descCol].replace(PO_PN,"").trim():"";
      cells[descCol]=prev.cells[descCol]+pn;T.rows.pop();midMerged=true;
    }else if(descOnly&&prev&&midMerged&&gap<Math.max(lastH,row.h)*1.2&&!/:\s*$/.test(cells[descCol])){
      prev.cells[descCol]+=" "+cells[descCol];midMerged=false;lastY=row.y;lastH=row.h;continue;
    }else midMerged=false;
    /* group headings ("Printer ATB :") in bold */
    if(descOnly&&/:\s*$/.test(cells[descCol])&&cells[descCol].length<40)cells[descCol]="**"+cells[descCol].replace(/\s*:\s*$/,"")+"**";
    T.rows.push({cells:cells,descOnly:descOnly});
    lastY=row.y;lastH=row.h;
  }
  if(!T.rows.some(function(x){return !x.total&&poAmounts(x.cells[amtCol]).length;}))return null;
  T.rows.forEach(function(x){delete x.descOnly;});
  return T;
}
/* the table as simple rows: {no, desc, en, amount} (amount from the right-most price column) */
function poReadItems(R){
  var T=poReadTable(R);
  if(!T)return [];
  var items=[],totals=[];
  T.rows.forEach(function(x){
    var a=poAmounts(x.cells[T.amtCol]);
    if(x.total){totals.push({label:x.cells[T.descCol],amount:a.length?a[a.length-1].v:null});return;}
    var d=(x.cells[T.descCol]||"").replace(/^\*\*(.*)\*\*$/,"$1"),pm=d.match(/<br>P\/N\s+(.+)$/);
    var it={no:(x.cells[T.noCol]||"").replace(/[.)]$/,""),desc:pm?d.slice(0,pm.index):d,amount:a.length?a[a.length-1].v:null};
    if(pm)it.pn=pm[1].trim();
    var en=poToEnglish(it.desc);if(en)it.en=en;
    if(!it.no&&/^[A-Za-z][.)]\s/.test(it.desc))it.sub=true;
    items.push(it);
  });
  items.totals=totals;items.table=T;
  return items;
}

/* ---------- the reading ---------- */
async function poReadPdf(file){
  var R=await poReadCells(file);
  var res={file:file.name,noText:R.chars<40};
  if(res.noText)return res;
  var all=R.rows.map(function(r){return r.text;}).join("\n");
  var us=poUsDates(all),labels=poFindLabels(R);
  var of=function(k){return labels.filter(function(l){return l.k===k;});};
  res.looksPO=/purchase\s*order|\bp\.?\s?o\.?\s*(?:no|number|#)|surat\s*pesanan|pesanan\s*pembelian|order\s*pembelian|\bSPK\b/i.test(all);

  /* PO number */
  of("poNo").some(function(L){
    var v=poValue(R,L,labels,1,function(t){return /\d/.test(t);}).join(" ");
    var m=v.match(/[A-Z0-9][A-Z0-9\-\/._]*\d[A-Z0-9\-\/._]*/i);
    if(m&&m[0].length>=3&&!poDate(m[0],us)){res.poNo=m[0].replace(/[.\-\/]+$/,"");return true;}
  });
  if(!res.poNo){
    var mm=all.match(/(?:\bP\.?\s?O\.?|Purchase\s*Order)\s*(?:No\.?|Number|#)(?:\s*No\.?)?\s*[:.]?\s*([A-Z0-9][\w\-\/.]*\d[\w\-\/.]*)/i)||
      String(file.name).match(/(?:PO|#)\s*[#\-_ ]?\s*([A-Z]{0,4}\d[\w\-]{3,})/i);
    if(mm)res.poNo=mm[1].replace(/[.\-\/]+$/,"");
  }
  /* invoice number, and is this an invoice rather than a PO? */
  of("invNo").some(function(L){
    var v=poValue(R,L,labels,1,function(t){return /\d/.test(t);}).join(" ");
    var m=v.match(/[A-Z0-9][A-Z0-9\-\/._]*\d[A-Z0-9\-\/._]*/i);
    if(m&&m[0].length>=3&&!poDate(m[0],us)){res.invNo=m[0].replace(/[.\-\/]+$/,"");return true;}
  });
  var fileInv=String(file.name).match(/^(?:INV(?:OICE)?[\s\-_#]*)?((?:IV|INV)[\w\-]*\d[\w\-]*|\d{2,})/i);
  var head=R.rows.slice(0,12).map(function(r){return r.text;}).join("\n");
  res.isInvoice=!!res.invNo||/^\s*(?:tax\s*|commercial\s*|proforma\s*)?invoice\b|^\s*faktur\b/im.test(head)||/^(?:IV\d|INV)/i.test(file.name)||/invoice/i.test(file.name);
  if(res.isInvoice&&/^\s*purchase\s*order\b/im.test(head)&&!res.invNo)res.isInvoice=false;
  if(res.isInvoice&&!res.invNo&&fileInv&&/^(?:INV|IV)/i.test(file.name))res.invNo=fileInv[1].replace(/[.\-\/]+$/,"");
  /* a quotation (Surat Penawaran) is not a PO: its "No." is the quotation number */
  res.isQuote=!res.isInvoice&&!/purchase\s*order/i.test(head)&&(/\b(quotation|penawaran|price\s*offer|sales\s*quote)\b/i.test(head)||/quotation|penawaran|\bquote\b/i.test(file.name));
  if(res.isQuote){
    var qn=head.match(/\b(?:No|Ref(?:erence)?(?:\s*No)?|Nomor)\.?\s*:\s*([A-Z0-9][\w\-\/.]*\d[\w\-\/.]*)/i);
    res.quoteNo=(qn?qn[1]:res.poNo||"").replace(/[.\-\/]+$/,"");
    delete res.poNo;res.looksPO=false;
  }
  /* date */
  of("date").some(function(L){var d=poDate(poValue(R,L,labels,1).join(" "),us);if(d){res.date=d;return true;}});
  of("deliv").some(function(L){var d=poDate(poValue(R,L,labels,2).join(" "),us);if(d){res.deliveryDate=d;return true;}});
  /* currency */
  of("currency").some(function(L){var c=poCurOf(poValue(R,L,labels,1).join(" "));if(c){res.currency=c;return true;}});

  /* totals */
  var cand=[];
  /* the currency the prices are in, from the price column's heading */
  var priceCur="";
  R.rows.some(function(row){return row.cells.some(function(c){
    if(/^(?:sub\s*-?\s*total|(?:unit\s*)?price|amount|total(?:\s*(?:price|amount))?)\b[^()]*\([^()]*\)$/i.test(c.text.trim()))priceCur=poCurInBrackets(c.text);
    return !!priceCur;
  });});
  ["totalA","totalB","totalC"].forEach(function(k){
    of(k).forEach(function(L){
      var v=poValue(R,L,labels,6,function(t){return poAmounts(t).length>0;},480);
      /* "Grand total (excl. VAT)" is before tax */
      var kk=k;
      /* a column heading ("Total Price") with amounts underneath: the biggest line, not a total */
      if(v.from==="below"&&v.length>1&&k!=="totalB")kk="totalC";
      if(k==="totalA"&&v.from!=="below"&&/excl|exclud|before|tanpa|belum\s*termasuk|sebelum/i.test(L.cell.text))kk="totalB";
      var txt=(L.cell.text+" "+v.join(" "));
      var a=[];
      v.forEach(function(s){a=a.concat(poAmounts(s));});
      if(!a.length)return;
      /* "Total Incl. TAX (RM)  57,412.22  13,760.00" on a PO priced in USD: the
         first amount is only the ringgit equivalent, the PO's own is the last */
      var lc=poCurInBrackets(L.cell.text);
      if(priceCur&&lc&&lc!==priceCur){
        var own=[];
        R.rows[L.cell.row].cells.forEach(function(c){if(c.x0>L.cell.x0)own=own.concat(poAmounts(c.text));});
        if(own.length>1)cand.push({k:kk,v:own[own.length-1].v,cur:priceCur,src:priceCur,label:L.cell.text.replace(/[:\s]+$/,"")});
        return;
      }
      /* "Total DDP : 35,232.00" - the amount after the colon */
      if(v.from!=="below")v=v.slice(0,2);
      var best=kk==="totalC"?a.reduce(function(m,x){return x.v>m.v?x:m;}):a[a.length>1&&/:/.test(v[0])?poAmounts(v[0].split(":").pop()).length?a.length-1:0:0];
      cand.push({k:kk,v:best.v,cur:poCurOf(txt)||poCurOf(R.rows[L.cell.row].text),src:txt+" "+R.rows[L.cell.row].text,label:L.cell.text.replace(/[:\s]+$/,"")});
    });
  });
  var pick=function(k){var c=cand.filter(function(x){return x.k===k;});return c.length?c.reduce(function(m,x){return x.v>m.v?x:m;}):null;};
  var T=pick("totalA")||pick("totalC");
  /* before tax: an "excl. tax" total beats a plain subtotal */
  var Bs=cand.filter(function(x){return x.k==="totalB";}),Bx=Bs.filter(function(x){return /excl|exclud|before|tanpa|belum|sebelum|dpp|net/i.test(x.label);});
  var B=(Bx.length?Bx:Bs).reduce(function(m,x){return !m||x.v>m.v?x:m;},null);
  if(!T&&B){T=B;B=null;}
  /* a before-tax total bigger than the "total" means that total was only a line */
  if(T&&B&&T.k==="totalC"&&B.v>T.v){T=B;B=null;}
  if(!T){
    /* no total label: the biggest amount written with thousands separators */
    var big=null;
    R.rows.forEach(function(r){
      if(/(tel|phone|fax|telp|hp|npwp|vat\s*id|tax\s*id|account|rekening|a\/c|swift|iban|no\.\s*rek)/i.test(r.text))return;
      poAmounts(r.text).forEach(function(a){if(a.sep&&(!big||a.v>big.v))big={v:a.v,cur:poCurOf(r.text),src:r.text,label:"",guess:true};});
    });
    T=big;
  }
  if(T){
    res.total=T.v;res.totalLabel=T.label;res.totalGuess=!!T.guess;
    var curLabel=!!res.currency;
    if(!res.currency)res.currency=T.cur;
    /* the total is written with only "$": which dollar is a guess, so the box asks */
    if(!curLabel&&T.cur==="USD"&&!/\bUSD\b|US\$|US\s*Dollar/i.test(T.src||"")){
      res.curBare=true;
      var sgdRow=R.rows.find(function(r){return /\bSGD\b|S\$|Singapore\s*Dollar/i.test(r.text);});
      var usdRow=R.rows.find(function(r){return /\bUSD\b|US\$|US\s*Dollar/i.test(r.text);});
      /* the document never says USD but does say SGD: Singapore dollars */
      var cellOf=function(row,re){var c=row.cells.find(function(c){return re.test(c.text);});return c?c.text:row.text;};
      if(sgdRow&&!usdRow){res.currency="SGD";res.curSeen=cellOf(sgdRow,/\bSGD\b|S\$|Singapore\s*Dollar/i);}
      else if(usdRow)res.curSeen=cellOf(usdRow,/\bUSD\b|US\$|US\s*Dollar/i);
    }
    if(B&&Math.abs(B.v-T.v)>0.005&&B.v<T.v)res.beforeTax=B.v;
    /* "TOTAL" then "PPN 11%" then "GRAND TOTAL": the plain total is before tax */
    if(!res.beforeTax&&T.k==="totalA")cand.forEach(function(c){
      if(c.k!=="totalC"||res.beforeTax||!(c.v<T.v))return;
      var rate=(T.v/c.v-1)*100;
      if([5,6,7,8,9,10,11,12,13,15,16,17,20].some(function(x){return Math.abs(rate-x)<0.05;}))res.beforeTax=c.v;
    });
  }
  if(!res.currency){
    /* the code used most in the document */
    var cnt={};
    /* "(Rp)" column headings and "... rupiah" amounts in words count too */
    (all.match(/\b(IDR|USD|SGD|RMB|CNY|EUR|MYR|PHP|AUD)\b|Rp\.?\s?\d|\bRp\b|rupiah|S\$|US\$|€/gi)||[]).forEach(function(x){var c=poCurOf(x);if(c)cnt[c]=(cnt[c]||0)+1;});
    var top=Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a];})[0];
    if(top)res.currency=top;
  }
  /* an Indonesian document (PPN tax, "Terbilang" amount in words) is in rupiah */
  if(!res.currency&&/\bPPN\b|\bTerbilang\b|\bPenawaran\b/i.test(all))res.currency="IDR";

  /* payment terms + schedule */
  of("pay").some(function(L){
    var v=poValue(R,L,labels,3).join(" ").replace(/\s{2,}/g," ").trim();
    if(v&&v.length>1){res.payTerms=v.slice(0,220);return true;}
  });
  var sched=[];
  R.rows.forEach(function(r,ri){
    var t=r.text;
    if(t.length>240||!/\d\s?%/.test(t))return;
    if(!/(down\s*payment|\bdp\b|uang\s*muka|upon|after|before|within|retention|retensi|retainage|termin|pelunasan|completion|delivery|invoice|install?ment|progress|advance|balance|days|hari|pembayaran|payment|prepayment|setelah|sebelum)/i.test(t))return;
    if(/(ppn|vat|gst|tax|pajak|discount|diskon)/i.test(t)&&!/(payment|pembayaran|termin)/i.test(t))return;
    var pc=r.cells.find(function(c){return /\d\s?%/.test(c.text);});
    var nx=R.rows[ri+1];
    if(pc&&nx&&nx.y-r.y<r.h*1.8&&!/\d\s?%/.test(nx.text)&&nx.cells.every(function(c){return c.x0>=pc.x0-5;}))t+=" "+nx.text;
    t=t.replace(/\s{2,}/g," ").trim();
    if(sched.indexOf(t)===-1)sched.push(t);
  });
  if(sched.length)res.paySchedule=sched.slice(0,8);

  /* delivery terms */
  of("ship").some(function(L){var v=poValue(R,L,labels,2).join(" ").trim();v=v.replace(/\s*:\s*[$€]?\s*[\d.,]+\s*\$?\.?$/,"");if(v){res.shipTerms=v.slice(0,120);return true;}});
  if(!res.shipTerms){
    var inc=all.match(/\b(EXW|FCA|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP)\b[^\n]{0,30}|Delivered\s*Duty\s*Paid|Delivered\s*at\s*Place|Ex[\s-]?Works|Free\s*on\s*Board|Franco\s+[^\n]{0,30}/i);
    if(inc)res.shipTerms=inc[0].replace(/\s*:\s*[$€]?\s*[\d.,]+\s*\$?\.?\s*$/,"").trim();
  }

  /* buyer company (to check it is the right project) */
  of("buyerCo").some(function(L){
    /* a heading next to it ("PAYMENT METHOD") is not a company name */
    var v=poValue(R,L,labels,1,function(t){return !/^(?:payment|method|address|date|terms?|shipping|billing|order|items?|contact|phone|email|invoice|delivery|qty|description)\b/i.test(t);})[0];
    if(v&&!PO_OWN.test(v)&&/[A-Za-z]{3}/.test(v)){res.buyer=v.slice(0,80);return true;}
  });

  /* contact: Contact / PIC / Requestor first, Attn last; never our own side */
  var EM=/[\w.+\-]+@[\w\-]+(?:\.[\w\-]+)+/;
  var PH=/(?:\+?\d[\d\s\-().]{7,}\d)/;
  var badMail=function(e){return PO_OWN.test(e)||/^(no-?reply|supplier|coupa|invoice|ap|accounts?|finance|admin|info|support|procurement\.system)/i.test(e.split("@")[0])||/coupa/i.test(e);};
  var cons=of("contact").filter(function(L){return !poInSupplierBlock(R,L);});
  cons.sort(function(a,b){var o=function(l){return /^att/i.test(l.cell.text)?1:0;};return o(a)-o(b);});
  cons.some(function(L){
    var v=poValue(R,L,labels,3);
    if(!v.length)return false;
    var name="",email="",phone="";
    v.forEach(function(s){
      var e=s.match(EM);
      if(e&&!email&&!badMail(e[0]))email=e[0];
      var rest=s.replace(EM,"").replace(/(?:tel|telp|phone|hp|mobile|wa|fax)\.?\s*:?/ig,"");
      var p=rest.match(PH);
      if(p&&!phone&&p[0].replace(/\D/g,"").length>=8)phone=p[0].trim();
      var n=rest.replace(PH,"").replace(/^[\s:,;\-]+|[\s:,;\-]+$/g,"").trim();
      if(!name&&n&&/[A-Za-z]{2}/.test(n)&&!/\d{3}/.test(n)&&n.length<60)name=n;
    });
    if(name&&PO_OWN.test(name))return false;
    if(name||email){res.contact={name:name,email:email,phone:phone};return true;}
  });
  if(!res.contact||!res.contact.email){
    var mails=(all.match(new RegExp(EM.source,"g"))||[]).filter(function(e){return !badMail(e);});
    if(mails.length){
      res.contact=res.contact||{name:"",email:"",phone:""};
      /* same person as the name found, when the address has their name in it */
      var nm=(res.contact.name||"").toLowerCase().split(/\s+/).filter(function(w){return w.length>2;});
      res.contact.email=mails.find(function(e){return nm.some(function(w){return e.toLowerCase().indexOf(w)>-1;});})||(res.contact.name?"":mails[0]);
    }
  }
  if(res.contact&&!res.contact.name&&!res.contact.email)delete res.contact;
  var items=poReadItems(R);
  if(items.length){
    res.items=items.slice();res.table=items.table;
    if(items.totals.length)res.itemTotals=items.totals;
    /* the table's own TOTAL and GRAND TOTAL (= TOTAL + tax) beat a subtotal found elsewhere */
    var tg=items.totals.filter(function(t){return /grand/i.test(t.label)&&res.total&&Math.abs(t.amount-res.total)<0.005;})[0];
    var tp=items.totals.filter(function(t){return /^total$/i.test(t.label.trim())&&t.amount<(tg?tg.amount:0);})[0];
    if(tg&&tp&&[5,6,7,8,9,10,11,12,13,15,16,17,20].some(function(x){return Math.abs((tg.amount/tp.amount-1)*100-x)<0.05;}))res.beforeTax=tp.amount;
    /* the table's last total is the quoted total and it has no tax row: there is no "before tax" */
    var lastT=items.totals[items.totals.length-1];
    if(lastT&&res.total&&Math.abs(lastT.amount-res.total)<0.005&&!items.totals.some(function(t){return /\b(?:ppn|pph|tax|vat|gst|pajak)\b/i.test(t.label);}))delete res.beforeTax;
  }
  res.found=!!(res.total||res.poNo||res.quoteNo||res.invNo||res.payTerms);
  return res;
}

/* ============================================================
   Tracker: a PDF added to an update is read, the update is filled
   in (type, title, details) and the box offers the project value
   and contact. Applied only when the update is saved.
   ============================================================ */
var TRK_PO=null,TRK_PO_TOKEN=0;
var TRK_PO_CURS=["USD","SGD","RMB","IDR","EUR"];
var TRK_PO_AUTO={title:"",details:"",date:"",amount:""};
function trkPoReset(){
  TRK_PO=null;TRK_PO_TOKEN++;TRK_PO_AUTO={title:"",details:"",date:"",amount:""};
  var b=document.getElementById("te-po");if(b){b.innerHTML="";b.style.display="none";}
}
function trkPoProj(){return TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});}
function trkPoMoney(v,cur){return (cur?cur+" ":"")+Number(v).toLocaleString(undefined,{maximumFractionDigits:2});}
/* "Read" beside a PDF already on the update: read it again and, after
   asking, replace the details with what it says (for updates saved before
   the reader knew something, like the price table) */
async function trkPoRescan(e,i){
  if(e)e.preventDefault();
  var a=(typeof TRK_ATT!=="undefined")&&TRK_ATT[i];if(!a)return;
  var d=document.getElementById("te-details");
  if(d&&d.value.trim()&&d.value!==TRK_PO_AUTO.details&&!confirm("Replace the details of this update with what is read from "+a.name+"?"))return;
  var f=a.file;
  if(!f){
    try{var r=await fetch(a.url);if(!r.ok)throw new Error("HTTP "+r.status);f=new File([await r.blob()],a.name,{type:"application/pdf"});}
    catch(err){alert("Could not download "+a.name+": "+err.message);return;}
  }
  if(d){d.value="";TRK_PO_AUTO.details="";}
  return trkPoScan([f]);
}
async function trkPoScan(files){
  var f=(files||[]).find(function(f){return /\.pdf$/i.test(f.name||"")||f.type==="application/pdf";});
  if(!f)return;
  var box=document.getElementById("te-po");if(!box)return;
  var tok=++TRK_PO_TOKEN;
  box.style.display="";
  box.innerHTML="<div class='te-po-head'>Reading "+trkEsc(f.name)+"&hellip;</div>";
  var res;
  try{res=await poReadPdf(f);}
  catch(e){if(tok!==TRK_PO_TOKEN)return;box.innerHTML="<div class='te-po-head'>Could not read "+trkEsc(f.name)+": "+trkEsc(e.message||String(e))+"</div>";return;}
  if(tok!==TRK_PO_TOKEN)return;
  if(res.noText){box.innerHTML="<div class='te-po-head'>"+trkEsc(f.name)+" is a scanned picture, so its text can't be read. Please type the value yourself.</div>";return;}
  if(!res.found){box.innerHTML="<div class='te-po-head'>No PO details (total, PO number, payment terms) found in "+trkEsc(f.name)+".</div>";return;}
  var p=trkPoProj();
  if(!res.currency&&p){res.currency=p.currency;res.curFromProject=true;}
  TRK_PO={res:res};
  trkPoFill(res);
  trkPoShow();
}
function trkPoClean(s){return String(s).replace(/^[o•\-–*]\s+/,"");}
function trkPoTermsInSchedule(r){return !!(r.paySchedule&&r.payTerms&&/%/.test(r.payTerms));}
/* the price table as text lines "| NO | DESCRIPTION | PRICE |", which trkLines
   shows as a table like the one in the PDF. English first, the Indonesian
   under it in brackets. */
function trkPoItemTable(r){
  var cell=function(s){return String(s||"").replace(/\|/g,"/").trim();};
  var T=r.table;
  if(!T){
    /* older results without columns */
    T={head:["NO","DESKRIPSI","HARGA"],noCol:0,descCol:1,amtCol:2,rows:r.items.map(function(it){return {cells:[it.no,it.desc,it.amount===null?"":Number(it.amount).toLocaleString("en-US",{maximumFractionDigits:2})]};})};
  }
  var head=T.head.map(function(h,j){
    var en=poToEnglish(h)||h;
    if(j===T.amtCol&&r.currency&&!/\(.*\)|\b[A-Z]{3}\b|\bRp\b/.test(h))en+=" ("+r.currency+")";
    return cell(en.toUpperCase());
  });
  var L=["| "+head.join(" | ")+" |"];
  T.rows.forEach(function(x){
    var c=x.cells.map(function(t,j){
      t=cell(t);
      if(!t)return "";
      if(x.total)return "**"+(j===T.descCol?poToEnglish(t)||t:t)+"**";
      if(j===T.descCol){var en=poToEnglish(t);if(en)return en+" ("+t+")";}
      return t;
    });
    L.push("| "+c.join(" | ")+" |");
  });
  return L.join("\n");
}
/* one price-table row: "1. Main equipment (Peralatan Utama): IDR 82,371,500" */
function trkPoItemText(it,cur){
  return (it.sub?"  ":"")+(it.no?it.no+". ":"")+(it.en?it.en+" ("+it.desc+")":it.desc)+(it.amount!==null?": "+trkPoMoney(it.amount,cur):"");
}
/* the text that goes in the update's details */
function trkPoSummary(r){
  var L=[];
  if(r.quoteNo)L.push("Quotation number: "+r.quoteNo);
  if(r.invNo)L.push("Invoice number: "+r.invNo);
  if(r.poNo)L.push(r.isInvoice?"Customer PO: "+r.poNo:"PO number: "+r.poNo);
  if(r.date)L.push((r.isInvoice?"Invoice date: ":r.isQuote?"Quotation date: ":"PO date: ")+trkFmtDate(r.date));
  if(r.items)L.push(trkPoItemTable(r));
  if(r.total)L.push("Total value: "+trkPoMoney(r.total,r.currency)+(r.beforeTax?" (before tax "+trkPoMoney(r.beforeTax,r.currency)+")":""));
  if(r.payTerms&&!trkPoTermsInSchedule(r))L.push("Payment terms: "+trkPoClean(r.payTerms));
  if(r.paySchedule){L.push("Payment schedule:");r.paySchedule.forEach(function(s){L.push("- "+trkPoClean(s));});}
  if(r.shipTerms)L.push("Delivery terms: "+r.shipTerms);
  if(r.deliveryDate)L.push("Delivery date: "+trkFmtDate(r.deliveryDate));
  if(r.contact)L.push("Contact: "+[r.contact.name,r.contact.email,r.contact.phone].filter(Boolean).join(" · "));
  return L.join("\n");
}
/* the project's other POs, when this PDF is a further PO on a project that
   already has a value: its amount is then added, not put in its place */
function trkPoOthers(p,r){
  if(!p||p.estValue===null||r.isQuote||r.isInvoice||p.currency!==(r.currency||""))return [];
  var m=document.getElementById("modal-trk-entry"),id=m?m.getAttribute("data-edit-id"):"";
  return trkEntriesFor(p._id).filter(function(e){return e.type==="Purchase order"&&e._id!==id;});
}
/* the PO's own value on the update: the total, or before tax when picked */
function trkPoAmount(){
  var a=document.getElementById("te-amount"),ty=document.getElementById("te-type"),p=trkPoProj();
  if(!a||!ty||ty.value!=="Purchase order"||!TRK_PO)return;
  if(a.value&&a.value!==TRK_PO_AUTO.amount)return;
  var r=TRK_PO.res,pk=document.getElementById("te-po-valpick"),v="";
  if(r.total&&(!p||p.estValue===null||p.currency===r.currency))v=pk&&pk.value==="before"?r.beforeTax:p&&trkPoTaxOn(p,r,r.currency)?p.estValue:r.total;
  a.value=TRK_PO_AUTO.amount=v===""?"":String(v);
}
/* only empty fields (or ones this filled before) are filled */
function trkPoFill(r){
  var ty=document.getElementById("te-type");
  if(ty&&(ty.value==="Note"||((ty.value==="Purchase order"||ty.value==="Quotation")&&TRK_PO_AUTO.type))&&(r.isInvoice||r.looksPO||r.isQuote||r.total)){
    var nty=r.isInvoice?"Invoice":r.isQuote?"Quotation":"Purchase order";
    if(ty.value!==nty){ty.value=nty;TRK_PO_AUTO.type=nty;if(typeof trkSyncEntryPaymentVis==="function")trkSyncEntryPaymentVis();}
  }
  /* the update is dated like the PO (not in the future, not years back) */
  var de=document.getElementById("te-date"),td=trkToday();
  if(de&&r.date&&r.date<=td&&(Date.parse(td)-Date.parse(r.date))/864e5<120&&(de.value===td||de.value===TRK_PO_AUTO.date)){de.value=r.date;TRK_PO_AUTO.date=r.date;}
  var t=document.getElementById("te-title"),d=document.getElementById("te-details");
  var inv=r.isInvoice||(ty&&ty.value==="Invoice");
  var quote=!inv&&(r.isQuote||(ty&&ty.value==="Quotation"));
  var nt=inv?(r.invNo?"Invoice "+r.invNo:"Invoice"):quote?(r.quoteNo?"Quotation "+r.quoteNo:"Quotation"):(r.poNo?"PO "+r.poNo:"Purchase order"),nd=trkPoSummary(r);
  if(t&&(!t.value.trim()||t.value===TRK_PO_AUTO.title)){t.value=nt;TRK_PO_AUTO.title=nt;}
  if(d&&(!d.value.trim()||d.value===TRK_PO_AUTO.details)){d.value=nd;TRK_PO_AUTO.details=nd;}
}
function trkPoSameName(a,b){
  var w=function(s){return String(s||"").toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\b(pt|tbk|ltd|pte|co|inc|corp|the|limited|persero|cv|indonesia|singapore)\b/g," ").split(/\s+/).filter(function(x){return x.length>2;});};
  var A=w(a),B=w(b);
  return !A.length||!B.length||A.some(function(x){return B.indexOf(x)>-1;});
}
function trkPoHasContact(p,c){
  return trkAllContacts(p).some(function(x){
    var info=String(x.info||"").toLowerCase();
    return (c.email&&info.indexOf(c.email.toLowerCase())>-1)||(c.name&&String(x.name||"").toLowerCase()===c.name.toLowerCase());
  });
}
function trkPoShow(){
  var box=document.getElementById("te-po");if(!box||!TRK_PO)return;
  var r=TRK_PO.res,p=trkPoProj(),cur=r.currency||"";
  var row=function(k,v){return v?"<div class='te-po-k'>"+k+"</div><div class='te-po-v'>"+v+"</div>":"";};
  var h="<div class='te-po-head'>Found in "+trkEsc(r.file)+"</div><div class='te-po-grid'>";
  h+=row("Invoice number",trkEsc(r.invNo||""));
  h+=row("Quotation number",trkEsc(r.quoteNo||""));
  h+=row(r.isInvoice?"Customer PO":"PO number",trkEsc(r.poNo||""));
  h+=row(r.isInvoice?"Invoice date":r.isQuote?"Quotation date":"PO date",r.date?trkFmtDate(r.date):"");
  if(r.buyer)h+=row("Customer",trkEsc(r.buyer)+(p&&p.customer&&!trkPoSameName(r.buyer,p.customer)?" <span class='te-po-warn'>not this project's customer ("+trkEsc(p.customer)+")?</span>":""));
  if(r.total&&r.curBare){
    /* the amounts only show "$": ask which dollar */
    var copts=TRK_PO_CURS.map(function(c){return "<option"+(c===cur?" selected":"")+">"+c+"</option>";}).join("");
    h+=row("Currency","<select id='te-po-cur' onchange='trkPoSetCur(this.value)'>"+copts+"</select> "+
      "<span class='te-po-warn'>The amounts only show \"$\""+
      (r.curSeen?", and the document says: <i>"+trkEsc(r.curSeen.slice(0,80))+"</i>":", and the document doesn't say which dollar")+
      ". Please check the currency.</span>");
  }
  if(r.total){
    h+=row("Total value","<b>"+trkEsc(trkPoMoney(r.total,cur))+"</b>"+
      (r.beforeTax?" <span class='te-po-sub'>before tax "+trkEsc(trkPoMoney(r.beforeTax,cur))+"</span>":"")+
      (r.curFromProject?" <span class='te-po-sub'>(no currency on the PDF, the project's is used)</span>":"")+
      (r.totalGuess?" <span class='te-po-warn'>no \"Total\" found, this is the biggest amount: please check</span>":""));
  }
  if(r.items)h+=row("Items",typeof trkLines==="function"?trkLines(trkPoItemTable(r)):r.items.map(function(it){return "<div>"+trkEsc(trkPoItemText(it,cur).trim())+"</div>";}).join(""));
  if(r.payTerms&&!trkPoTermsInSchedule(r))h+=row("Payment terms",trkEsc(trkPoClean(r.payTerms)));
  if(r.paySchedule)h+=row("Payment schedule",r.paySchedule.map(function(s){return "<div>"+trkEsc(trkPoClean(s))+"</div>";}).join(""));
  h+=row("Delivery",[r.shipTerms?trkEsc(r.shipTerms):"",r.deliveryDate?"by "+trkFmtDate(r.deliveryDate):""].filter(Boolean).join(" &middot; "));
  if(r.contact)h+=row("Contact",[r.contact.name,r.contact.email,r.contact.phone].filter(Boolean).map(trkEsc).join(" &middot; "));
  h+="</div>";
  /* what can go on the project */
  var acts="";
  if(p&&r.total){
    var same=p.estValue!==null&&Math.abs(p.estValue-r.total)<0.005&&p.currency===cur;
    var tax=same?0:trkPoTaxOn(p,r,cur);
    if(same)acts+="<div class='te-po-ok'>The project value is already "+trkEsc(trkPoMoney(r.total,cur))+".</div>";
    else if(tax)acts+="<div class='te-po-ok'>The project value "+trkEsc(trkPoMoney(p.estValue,p.currency))+" is this PO total plus "+tax+", so it stays as it is.</div>";
    else if(TRK_PO_CURS.indexOf(cur)<0)acts+="<div class='te-po-warn'>"+trkEsc(cur||"This currency")+" can't be a project currency, so the project value is left as it is.</div>";
    else{
      var opts="<option value='total'>"+trkEsc(trkPoMoney(r.total,cur))+" (total)</option>"+
        (r.beforeTax?"<option value='before'>"+trkEsc(trkPoMoney(r.beforeTax,cur))+" (before tax)</option>":"");
      var more=trkPoOthers(p,r).length>0,ed=document.getElementById("modal-trk-entry");
      /* read again on a saved PO: its value may be counted already, so nothing is ticked */
      var saved=more&&ed&&ed.getAttribute("data-edit-id");
      acts+="<label class='te-po-chk'><input type='checkbox' id='te-po-val'"+(saved?"":" checked")+"> <span>"+
        (more?"<select id='te-po-valhow'><option value='add'>Add to the project value</option><option value='set'>Replace the project value with</option></select> ":"Set the project value to ")+
        (r.beforeTax?"<select id='te-po-valpick' onchange='trkPoAmount()'>"+opts+"</select>":"<b>"+trkEsc(trkPoMoney(r.total,cur))+"</b>")+
        " <span class='te-po-sub'>(now "+(p.estValue!==null?trkEsc(trkPoMoney(p.estValue,p.currency)):"empty")+")</span></span></label>";
    }
  }
  if(p&&r.contact&&r.contact.name){
    if(trkPoHasContact(p,r.contact))acts+="<div class='te-po-ok'>"+trkEsc(r.contact.name)+" is already a contact.</div>";
    else acts+="<label class='te-po-chk'><input type='checkbox' id='te-po-con' checked> <span>Add "+trkEsc(r.contact.name)+" to the project's contacts</span></label>";
  }
  h+=acts?"<div class='te-po-acts'>"+acts+"</div>":"";
  h+="<div class='te-po-sub te-po-foot'>The type, title and details were filled in from the PDF. Check them before saving; nothing changes until you save.</div>";
  box.innerHTML=h;box.style.display="";
  trkPoAmount();
}
/* the project value is the PO total plus tax (IDR with 11% PPN, SGD with 9% GST...):
   the name and rate when it is, else "" */
function trkPoTaxOn(p,r,cur){
  if(!p||p.estValue===null||p.currency!==cur||!r.total)return "";
  var name=cur==="IDR"?"PPN":cur==="SGD"?"GST":"VAT";
  var rates=[11,12,10,9,8,7,6,5,13,15,16,17,20];
  for(var i=0;i<rates.length;i++){
    var want=r.total*(1+rates[i]/100);
    if(Math.abs(p.estValue-want)<=Math.max(1,want*0.0005))return rates[i]+"% "+name;
  }
  return "";
}
/* the currency picked in the box: details, project value and the box follow it */
function trkPoSetCur(c){
  if(!TRK_PO)return;
  var r=TRK_PO.res;r.currency=c;r.curFromProject=false;
  var keep=document.getElementById("te-po-val"),was=keep?keep.checked:null;
  trkPoFill(r);trkPoShow();
  var v=document.getElementById("te-po-val");if(v&&was!==null)v.checked=was;
}
/* the PDF was taken off the update: forget what it said */
function trkPoDropped(name){if(TRK_PO&&TRK_PO.res.file===name){TRK_PO=null;TRK_PO_TOKEN++;var b=document.getElementById("te-po");if(b){b.innerHTML="";b.style.display="none";}}}
/* after the update is saved: the ticked project changes */
async function trkPoApply(projId){
  if(!TRK_PO)return;
  var r=TRK_PO.res,p=TRK_PROJECTS.find(function(x){return x._id===projId;});
  TRK_PO=null;
  if(!p)return;
  var body={},how=document.getElementById("te-po-valhow"),vEl=document.getElementById("te-po-val"),cEl=document.getElementById("te-po-con");
  if(vEl&&vEl.checked){
    var pk=document.getElementById("te-po-valpick");
    body.est_value=pk&&pk.value==="before"?r.beforeTax:r.total;
    if(how&&how.value==="add")body.est_value=Math.round((p.estValue+body.est_value)*100)/100;
    body.currency=r.currency;
  }
  var newXc=null;
  if(cEl&&cEl.checked&&r.contact){
    var info=[r.contact.email,r.contact.phone].filter(Boolean).join(" · ");
    if(!p.contactName){body.contact_name=r.contact.name;body.contact_info=info||null;}
    else{newXc=(p.extraContacts||[]).concat([{name:r.contact.name,position:"",info:info}]);body.extra_contacts=newXc;}
  }
  if(!Object.keys(body).length)return;
  try{
    var res=await fetch(SB_URL+"/rest/v1/tracker_projects?id=eq."+projId,{method:"PATCH",headers:sbH(),body:JSON.stringify(body)});
    if(!res.ok)throw new Error("HTTP "+res.status);
    if("est_value" in body){p.estValue=body.est_value;p.currency=body.currency;}
    if("contact_name" in body){p.contactName=body.contact_name;p.contactInfo=body.contact_info||"";}
    if(newXc)p.extraContacts=newXc;
  }catch(e){console.error("PO apply:",e);alert("The update was saved, but the project value/contact wasn't: "+e.message);}
}
