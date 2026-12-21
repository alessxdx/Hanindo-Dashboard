/* ============================================================
   NOTES — running summary at the top of the POSIVA updates.
   When the POSIVA category is open, a Summary card sits above its
   updates. It is rebuilt from those notes every time the page is
   drawn, so a newly posted or edited update shows in it right away.
     Money          every line that has money in it (RMB / CNY / yuan
                    / $ amounts, fees, costs, payments, contracts...),
                    under the note it came from.
     What we've done  each note's headline, newest first.
   Clicking a line scrolls to that note and flashes it.
   Only the categories in NT_SUM_CATS get the card.
   ============================================================ */

var NT_SUM_CATS=/^posiva\b/i;  /* category names that get a summary */
var NT_SUM_MAX=5;              /* lines per list before "Show all" */
var NT_SUM_ALL={};             /* list -> showing all */

var NT_SUM_MONEY_RE=new RegExp([
  "\\b(?:rmb|cny|yuan|usd|sgd|idr|hkd|eur|rp)\\b|[$¥€£]\\s?\\d|\\d\\s?(?:元|万)",
  "\\b(?:pay(?:s|ing|ment|ments)?|paid|unpaid|prepaid|down\\s*-?payment|deposit\\w*|refund\\w*|invoic\\w*)\\b",
  "\\b(?:fees?|costs?|costing|price[sd]?|pricing|budget\\w*|capital|funds?|funding|money|invest\\w*|loan\\w*|spend\\w*|spent|expens\\w*|discount\\w*|quotations?|contracts?)\\b",
  "\\b\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?\\b"
].join("|"),"i");

/* a note's lines as plain text: no ** / __ marks, bullets or table pipes */
function ntSumLines(s){
  return String(s||"").split(/\r?\n/).map(function(l){
    return l.replace(/^\s*(?:[•●▪◦‣\-–]|\*(?=\s)|\d+[.)]|[a-z][.)])\s+/i,"").replace(/\*+|__/g,"")
      .replace(/<br\s*\/?>/gi," ").replace(/^\s*\||\|\s*$/g,"").replace(/\s*\|\s*/g," · ").replace(/\s+/g," ").trim();
  }).filter(Boolean);
}
function ntSumCut(s,n){
  s=String(s||"").trim();n=n||160;
  if(s.length<=n)return s;
  var c=s.slice(0,n),sp=c.lastIndexOf(" ");
  return (sp>n*0.6?c.slice(0,sp):c).replace(/[\s,;:.\-–]+$/,"")+"…";
}
/* the note's headline: its first line, with the next one added when the
   first is only a lead-in ("After the discussion:") or just the category */
function ntSumHead(lines){
  var i=0;
  while(i<lines.length-1&&/^posiva$/i.test(lines[i]))i++;
  var h=lines[i]||"";
  if(/:$/.test(h)&&lines[i+1]&&h.length<60)h=h+" "+lines[i+1];
  return h;
}
/* money lines of a note, the ones with an amount first. A line like
   "= RMB 6,380.00" is joined to the line it belongs to so it still says what
   the amount is for (in a run of "=" lines only the last one is kept). */
var NT_SUM_AMT_RE=/\b(?:rmb|cny|yuan|usd|sgd|idr|hkd|eur|rp)\b|[$¥€£]\s?\d|\d\s?(?:元|万)|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/i;
/* "payment" that names a product, not money */
var NT_SUM_NOT_MONEY=/\bpayments?\s+(?:pos|terminals?|applications?|apps?|firmware|parameters?|devices?|solutions?|modules?)\b/gi;
function ntSumIsMoney(l){return NT_SUM_MONEY_RE.test(String(l).replace(NT_SUM_NOT_MONEY,""));}
function ntSumMoney(lines,head){
  var amt=[],other=[];
  lines.forEach(function(l,i){
    var eq=/^[=+]/.test(l);
    if(!eq&&lines[i+1]&&/^[=+]/.test(lines[i+1]))return;      /* shown with its "=" line */
    if(eq&&lines[i+1]&&/^[=+]/.test(lines[i+1]))return;       /* only the last "=" line */
    if(!ntSumIsMoney(l))return;
    var t=l;
    if(eq){var j=i-1;while(j>=0&&/^[=+]/.test(lines[j]))j--;if(j>=0)t=lines[j].replace(/[:=]\s*$/,"")+" "+l;}
    if(head&&(t===head||head.indexOf(t)===0))return;
    var to=NT_SUM_AMT_RE.test(t)?amt:other;
    if(amt.indexOf(t)<0&&other.indexOf(t)<0)to.push(t);
  });
  return amt.concat(other);
}
function ntSumDay(o){return (typeof ntDateIso==="function"&&ntDateIso(o.date))||String(o.created||"").slice(0,10);}

/* both lists for some notes, newest first */
function ntSummaryItems(notes){
  var list=(notes||[]).slice().sort(function(a,b){return ntSumDay(b).localeCompare(ntSumDay(a))||String(b.created||"").localeCompare(String(a.created||""));});
  var r={money:[],done:[]};
  list.forEach(function(o){
    var lines=ntSumLines(o.desc),head=ntSumHead(lines);
    if(!head)return;
    var money=ntSumMoney(lines,head);
    if(o.sub&&ntSumIsMoney(o.sub))money.push(String(o.sub).trim());
    if(o.value&&!/^[\s\-–—]*$/.test(o.value))money.unshift(String(o.value).trim());
    r.done.push({id:o._id,date:o.date||"",text:ntSumCut(head,170)});
    if(money.length||ntSumIsMoney(head))
      r.money.push({id:o._id,date:o.date||"",text:ntSumCut(head,140),lines:money.slice(0,3).map(function(m){return ntSumCut(m,200);})});
  });
  return r;
}

/* amounts in bold */
function ntSumAmt(s){
  return trkEsc(s).replace(/((?:\b(?:RMB|CNY|USD|SGD|IDR|HKD|EUR|Rp)\.?\s?|[$¥€£]\s?)?\b\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s?(?:million|mil|k|万|元))?(?:\s?(?:RMB|CNY|yuan|USD|SGD|IDR|HKD|EUR)\b)?)/g,function(m,a){
    /* only amounts: a currency, thousands commas or a decimal part */
    return /[,.]\d|RMB|CNY|USD|SGD|IDR|HKD|EUR|Rp|yuan|million|[$¥€£万元]/i.test(a)?"<b>"+a+"</b>":a;
  });
}
function ntSumDate(d){
  var m=/^(\d{1,2})\s+([A-Za-z]{3})/.exec(String(d||"").trim());
  return m?m[1]+" "+m[2]:trkEsc(d||"");
}
/* a money headline stops at its colon when lines follow ("I have received
   three contracts from Mao Bo: 1. Global..." -> "...from Mao Bo") */
function ntSumShortHead(t,hasLines){
  var i=t.indexOf(":");
  if(hasLines&&i>=12&&i<=90)t=t.slice(0,i);
  return ntSumCut(t.replace(/[\s:]+$/,""),90);
}
function ntSumMore(key,n){
  return n>NT_SUM_MAX?"<button class='nt-sum-more' onclick='ntSumToggle(\""+key+"\")'>"+(NT_SUM_ALL[key]?"Show fewer":"Show all "+n)+"</button>":"";
}
function ntSumShown(key,items){return NT_SUM_ALL[key]?items:items.slice(0,NT_SUM_MAX);}
function ntSumOpen(id){return "<a href='#' onclick='return ntSumJump(event,\""+trkEsc(id)+"\")'";}
/* Money: one small block per note, headline then its amounts as a list */
function ntSumMoneyHtml(items){
  return ntSumShown("money",items).map(function(l){
    return ntSumOpen(l.id)+" class='nt-sum-m'>"+
      "<div class='nt-sum-mh'><span class='nt-sum-chip'>"+ntSumDate(l.date)+"</span><span class='nt-sum-mt'>"+ntSumAmt(ntSumShortHead(l.text,l.lines.length))+"</span></div>"+
      (l.lines.length?"<ul class='nt-sum-ul'>"+l.lines.map(function(m){return "<li>"+ntSumAmt(ntSumCut(m,150))+"</li>";}).join("")+"</ul>":"")+
    "</a>";
  }).join("")+ntSumMore("money",items.length);
}
/* What we've done: a small timeline of headlines */
function ntSumDoneHtml(items){
  return "<div class='nt-sum-tl'>"+ntSumShown("done",items).map(function(l){
    return ntSumOpen(l.id)+" class='nt-sum-ti'><span class='nt-sum-d'>"+ntSumDate(l.date)+"</span><span class='nt-sum-tt'>"+ntSumAmt(ntSumCut(l.text,110))+"</span></a>";
  }).join("")+"</div>"+ntSumMore("done",items.length);
}
/* the card for the open category, or "" when it has none */
function ntSummaryHtml(cat,notes){
  if(!cat||!NT_SUM_CATS.test(cat)||!notes.length)return "";
  var it=ntSummaryItems(notes);
  if(!it.done.length)return "";
  var last=it.done[0].date;
  var col=function(key,label,n,html){return "<section class='nt-sum-col nt-sum-"+key+"'><div class='nt-sum-lbl'>"+label+"<span>"+n+"</span></div>"+html+"</section>";};
  return "<div class='nt-card nt-sum'>"+
    "<div class='nt-sum-head'><span class='nt-sum-h'>Summary</span>"+
      "<span class='nt-sum-meta'>"+it.done.length+" updates"+(last?" &middot; latest "+ntSumDate(last):"")+" &middot; updates itself as you post</span></div>"+
    "<div class='nt-sum-cols'>"+
      (it.money.length?col("money","Money",it.money.length,ntSumMoneyHtml(it.money)):"")+
      col("done","What we've done",it.done.length,ntSumDoneHtml(it.done))+
    "</div></div>";
}
function ntSumToggle(key){
  NT_SUM_ALL[key]=!NT_SUM_ALL[key];
  var y=window.scrollY;renderOthers();window.scrollTo(0,y);
}
function ntSumJump(ev,id){
  if(ev)ev.preventDefault();
  var el=document.querySelector('.nt-upd[data-nid="'+id+'"],.nt-rec[data-nid="'+id+'"]');
  if(!el)return false;
  el.scrollIntoView({behavior:"smooth",block:"center"});
  el.classList.remove("nt-flash");void el.offsetWidth;el.classList.add("nt-flash");
  setTimeout(function(){el.classList.remove("nt-flash");},2500);
  return false;
}
