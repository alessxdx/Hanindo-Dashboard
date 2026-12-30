/* ============================================================
   TODAY — the page to open each morning. Everything that needs
   attention, gathered from the tracker and the sales records:
   - follow-ups due (and projects gone quiet), same rules as the
     tracker's Needs follow-up
   - money owed: won projects not fully paid, with the due date
     worked out from the Invoice timeline entry + payment terms
   - quotes whose "Prices valid till …" date is close or just passed
   - what's coming up in the next 7 days
   Nothing here is stored; it is all read from existing data.
   ============================================================ */
var TD_SOON=14;        /* "due soon" window for payments, days */
var TD_QUOTE_WIN=30;   /* quotes expiring within / expired within, days */
var TD_DEFAULT_TERMS=30;
var TD_NOINV_DAYS=60;  /* won with a PO this long ago and still no invoice → Needs info */

function tdEsc(s){return typeof trkEsc==="function"?trkEsc(s):String(s==null?"":s);}
function tdAddDays(iso,n){var d=new Date(iso+"T00:00:00");d.setDate(d.getDate()+n);return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2);}
function tdDaysTxt(n){return n+" day"+(n===1?"":"s");}
function tdDays(a,b){return trkDaysBetween(a,b);} /* b - a, in days */

/* "July 31, 2026", "31st Oct 2025", "31 Oct 2026", "2026-10-31", "31/10/2026" → "YYYY-MM-DD" */
var TD_MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
function tdParseDate(s){
  s=String(s||"");var m,y,mo,d;
  if((m=s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))){y=+m[1];mo=+m[2];d=+m[3];}
  else if((m=s.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/i))&&TD_MON[m[2].toLowerCase()]){d=+m[1];mo=TD_MON[m[2].toLowerCase()];y=+m[3];}
  else if((m=s.match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i))&&TD_MON[m[1].toLowerCase()]){mo=TD_MON[m[1].toLowerCase()];d=+m[2];y=+m[3];}
  else if((m=s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/))){d=+m[1];mo=+m[2];y=+m[3];}
  else return "";
  if(!(mo>=1&&mo<=12&&d>=1&&d<=31))return "";
  return y+"-"+("0"+mo).slice(-2)+"-"+("0"+d).slice(-2);
}

/* payment terms in days, read from the invoice entry or the project's
   description ("Payment terms: 30 days after invoice", "Net 45").
   "2 days before delivery" doesn't count from the invoice, so it is skipped. */
function tdTerms(texts){
  for(var i=0;i<texts.length;i++){
    var t=String(texts[i]||""),m;
    if((m=t.match(/payment\s*terms?[^.\n]*?(\d{1,3})\s*days?\b(?!\s*(?:before|prior))/i))||(m=t.match(/(\d{1,3})\s*days?\s*(?:after|from|of|upon)[^.\n]*invoice/i))||(m=t.match(/\bnet\s*(\d{1,3})\b/i)))
      return {days:+m[1],assumed:false};
  }
  return {days:TD_DEFAULT_TERMS,assumed:true};
}

/* the invoice is only for the down payment and that has been paid: whatever is
   left hasn't been invoiced yet, so it can't be due from this invoice */
function tdDpSettled(inv,ents){
  return !!inv&&/\bDP\b|down\s*-?payment/i.test(inv.title||"")&&
    ents.some(function(e){return e.type==="Payment received"&&e.date>=inv.date&&(!inv.poId||!e.poId||e.poId===inv.poId);});
}

/* won projects not fully paid, each with its invoice/due dates */
function tdMoneyOwed(){
  var today=trkToday();
  var out=[];
  /* Done = nothing left to do: left out here too, as in follow-ups and quotes */
  TRK_PROJECTS.filter(function(p){return p.status==="Won"&&p.payment!=="Fully paid"&&!p.done;}).forEach(function(p){
    var ents=trkEntriesFor(p._id),split=tdPoOwed(p,ents,today);
    if(split){out=out.concat(split);return;}
    out.push(tdOwedWhole(p,ents,today));
  });
  return out;
}
/* a project with several POs whose invoices say which PO they are for (one PO
   per store, say): one line per unpaid PO, so a PO that isn't invoiced yet
   doesn't get the due date of another one's invoice. An invoice without a PO
   counts for the oldest PO that has none. */
function tdPoOwed(p,ents,today){
  var invs=ents.filter(function(e){return e.type==="Invoice";});
  if(!invs.some(function(e){return e.poId;}))return null;
  var L=trkPoList(p);
  if(L.length<2)return null;
  var names=trkPoNames(L.map(function(x){return x.e;}));
  var of={};
  invs.slice().sort(function(a,b){return a.date.localeCompare(b.date);}).sort(function(a,b){return (a.poId?0:1)-(b.poId?0:1);}).forEach(function(e){
    var x=L.find(function(y){return y.e._id===e.poId;})||L.find(function(y){return !of[y.e._id];})||L[0],k=x.e._id;
    if(!of[k]||e.date>of[k].date)of[k]=e;
  });
  return L.filter(function(x){return x.left>0;}).map(function(x){
    var inv=of[x.e._id],dp=tdDpSettled(inv,ents);
    return tdOwedState({p:p,poName:names[x.e._id],inv:inv&&!dp?inv.date:"",dpPaid:dp,po:x.e.date||"",
      terms:tdTerms([inv?(inv.title||"")+" "+fmtNoSize(inv.details):"",fmtNoSize(p.notes)]),
      total:x.value,paid:x.paid,cur:p.currency||"USD",partial:x.paid>0},today);
  });
}
function tdProjects(rows){var s={};rows.forEach(function(r){s[r.p._id]=1;});return Object.keys(s).length;}
function tdOwedWhole(p,ents,today){
  var inv=ents.filter(function(e){return e.type==="Invoice";}).sort(function(a,b){return b.date.localeCompare(a.date);})[0];
  var po=ents.filter(function(e){return e.type==="Purchase order";}).sort(function(a,b){return a.date.localeCompare(b.date);})[0];
  var terms=tdTerms([inv?(inv.title||"")+" "+fmtNoSize(inv.details):"",fmtNoSize(p.notes)]);
  /* payments recorded with an amount reduce what is left */
  var paid=ents.filter(function(e){return e.type==="Payment received"&&e.amount!==null&&e.amount!==undefined;})
    .reduce(function(n,e){return n+Number(e.amount);},0);
  var dp=tdDpSettled(inv,ents);
  var r={p:p,inv:inv&&!dp?inv.date:"",dpPaid:dp,po:po?po.date:"",terms:terms,total:p.estValue,paid:paid,cur:p.currency||"USD",partial:p.payment==="Partially paid"||paid>0};
  return tdOwedState(r,today);
}
function tdOwedState(r,today){
  r.amt=r.total===null?null:Math.max(0,r.total-r.paid);
  r.usd=r.amt!==null&&typeof fxToUSD==="function"?fxToUSD(r.amt,r.cur):null;
  if(!r.inv){r.state="noinv";return r;}
  r.due=tdAddDays(r.inv,r.terms.days);
  r.days=tdDays(today,r.due); /* negative = overdue by that many days */
  r.state=r.days<0?"overdue":r.days<=TD_SOON?"soon":"later";
  return r;
}

/* quotations with a "valid till" date, from the sales records and the
   tracker (open quotes only) */
function tdQuotes(){
  var today=trkToday(),out=[];
  var push=function(o){
    if(!o.valid)return;
    o.days=tdDays(today,o.valid);
    if(o.days<=TD_QUOTE_WIN&&o.days>=-TD_QUOTE_WIN)out.push(o);
  };
  if(typeof resolveDeals==="function"){
    var d=resolveDeals();
    d.txs.concat(d.projs).forEach(function(e){
      if(e.status!=="Quotation")return;
      var n=(e.notes||[]).filter(function(x){return /valid/i.test(x);})[0];
      if(!n)return;
      push({name:e.project||e.displayModel||e.model||"Quotation",cust:e.customer,country:e.country,valid:tdParseDate(n),go:"custbase",sel:typeof cbKey==="function"?cbKey(e.customer):""});
    });
  }
  TRK_PROJECTS.forEach(function(p){
    if(p.status!=="Quoted"||p.done)return;
    var txt=[p.notes].concat(trkEntriesFor(p._id).filter(function(e){return e.type==="Quotation";}).map(function(e){return (e.title||"")+" "+(e.details||"");})).map(fmtNoSize).join("\n");
    var m=txt.match(/valid[^.\n]{0,20}?(?:till|until|to|thru|through)\s*([^.\n]{6,25})/i);
    if(m)push({name:p.name,cust:p.customer,country:p.country,valid:tdParseDate(m[1]),go:"tracker",sel:p._id});
  });
  return out.sort(function(a,b){return a.days-b.days;});
}

function tdGo(tab,sel){
  window.scrollTo(0,0); /* before navTo, which then scrolls the list to the item */
  navTo(tab,sel||null);if(typeof syncRoute==="function")syncRoute();
}
function tdGoAttr(tab,sel){return "tdGo("+JSON.stringify(tab)+","+JSON.stringify(sel||"")+")";}
function tdAttr(js){return js.replace(/&/g,"&amp;").replace(/'/g,"&#39;");}
function tdUSD(v){return typeof cbMoney==="function"?cbMoney(v):"$"+Math.round(v).toLocaleString();}
function tdAmt(r){
  if(r.amt===null)return "<span class='td-dim'>value not set</span>";
  var main=tdEsc(r.amt.toLocaleString())+" <span class='trk-r-cur'>"+tdEsc(r.cur)+"</span>";
  return r.paid?main+"<span class='td-amt-of'>left of "+tdEsc(r.total.toLocaleString())+"</span>":main;
}

/* round country flag in front of each row (a plain circle when the
   project has no country) */
function tdFlagLead(country){return trkFlagLead(country);}
/* card heading icons and colours */
var TD_ICONS={
  "Follow up":["blue",'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>'],
  "Coming up this week":["cyan",'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'],
  "Quotes expiring":["amber",'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-4M12 11h.01"/>'],
  "Money owed":["green",'<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'],
  "Needs info":["violet",'<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>'],
  "Backup":["slate",'<path d="M18 10h-1.3A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>']
};
function tdIcon(title){
  var x=TD_ICONS[title];if(!x)return "";
  return "<span class='td-ic td-c-"+x[0]+"' aria-hidden='true'><svg viewBox='0 0 24 24' width='18' height='18' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>"+x[1]+"</svg></span>";
}
/* a note has no country: a small page icon in the same round place */
var TD_NOTE_LEAD="<span class='row-flag'><span class='row-flag-none td-notelead'><svg viewBox='0 0 24 24' width='16' height='16' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z'/><path d='M14 3v5h5M9 13h6M9 17h4'/></svg></span></span>";
function tdRow(o){
  /* o: {name, cust, country, right, sub, badge, go, sel} */
  /* the customer is left out when the project name already starts with it */
  var cust=o.cust&&String(o.name||"").toLowerCase().indexOf(String(o.cust).toLowerCase())===0?"":(o.cust||"");
  var sub=[tdEsc(cust),o.sub||""].filter(Boolean).join(" &middot; ");
  var row="<button class='td-row' onclick='"+tdAttr(o.js||tdGoAttr(o.go,o.sel))+"'>"+(o.note?TD_NOTE_LEAD:tdFlagLead(o.country))+
    "<span class='td-main'><span class='td-name'>"+tdEsc(o.name)+"</span>"+
      "<span class='td-sub'>"+sub+"</span></span>"+
    (o.badge?"<span class='td-badge'>"+o.badge+"</span>":"")+
    (o.right?"<span class='td-right'>"+o.right+"</span>":"")+
    "<span class='td-go'>&rsaquo;</span>"+
  "</button>";
  /* a note can be resolved right here, without opening it */
  return o.done?"<div class='td-rowd'>"+row+o.done+"</div>":row;
}
function tdCard(title,count,body,empty,cls){
  return "<section class='td-card"+(cls?" "+cls:"")+"'><div class='td-card-head'>"+tdIcon(title)+"<h2>"+title+"</h2>"+(count?"<span class='td-n2'>"+count+"</span>":"")+"</div>"+
    (body||"<div class='td-empty'>"+empty+"</div>")+"</section>";
}

function renderToday(){
  var content=document.getElementById("content");
  if(!TRK_LOADED){
    content.innerHTML="<div class='empty'>Loading&hellip;</div>";
    trkLoad().then(function(ok){
      if(currentTab!=="today")return;
      if(!ok){content.innerHTML="<div class='empty'>The tracker tables don't exist in Supabase yet.</div>";return;}
      renderToday();
    });
    return;
  }
  if(typeof trkReconcileStatus==="function")trkReconcileStatus();
  var act=trkLastActivityMap(),today=trkToday();

  /* follow-ups: due today / overdue, then gone quiet; next 7 days separately */
  var due=[],quiet=[],soon=[];
  TRK_PROJECTS.forEach(function(p){
    var f=trkFollow(p,act);
    if(!f)return;
    if(f.due)(f.kind==="quiet"?quiet:due).push({p:p,f:f});
    else if(f.kind==="followup"&&tdDays(today,f.date)<=7)soon.push({p:p,f:f});
  });
  /* notes with a follow-up date */
  if(typeof ntFollow==="function")OTHERS.forEach(function(o){
    var f=ntFollow(o);
    if(!f)return;
    if(f.due)due.push({n:o,f:f});
    else if(tdDays(today,f.date)<=7)soon.push({n:o,f:f});
  });
  due.sort(function(a,b){return b.f.days-a.f.days;});
  quiet.sort(function(a,b){return b.f.days-a.f.days;});
  soon.sort(function(a,b){return a.f.date.localeCompare(b.f.date);});
  var fuRow=function(x){
    if(x.n)return tdRow({done:ntDoneBtn(x.n),name:ntTitle(x.n),badge:trkFollowText(x.f),note:true,
      sub:["Note",tdEsc(x.n.cat||""),tdEsc(x.n.date||"")].filter(Boolean).join(" &middot; "),js:"ntOpenNote("+JSON.stringify(x.n._id)+")"});
    var last=trkLastDate(x.p,act);
    return tdRow({name:x.p.name,cust:x.p.customer,country:x.p.country,badge:trkFollowText(x.f),
      sub:[x.p.lowPriority?"Low priority":"",last?"last update "+trkFmtDate(last):""].filter(Boolean).join(" &middot; "),go:"tracker",sel:x.p._id});
  };

  /* money owed */
  var money=tdMoneyOwed();
  var by={overdue:[],soon:[],later:[],noinv:[]};
  money.forEach(function(r){by[r.state].push(r);});
  by.overdue.sort(function(a,b){return a.days-b.days;});
  by.soon.sort(function(a,b){return a.days-b.days;});
  by.later.sort(function(a,b){return a.days-b.days;});
  by.noinv.sort(function(a,b){return (a.po||"").localeCompare(b.po||"");});
  var sumUSD=function(a){return a.reduce(function(n,r){return n+(r.usd||0);},0);};
  var payRow=function(r){
    var sub,badge;
    var termTxt=r.terms.days+" days"+(r.terms.assumed?" (assumed)":"");
    if(r.state==="noinv"){
      sub=(r.po?"PO "+trkFmtDate(r.po)+" &middot; ":"")+(r.dpPaid?"down payment paid, the rest not invoiced yet":"no invoice on the timeline yet");
      badge="";
    }else{
      sub="invoiced "+trkFmtDate(r.inv)+" &middot; "+termTxt+" &middot; due "+trkFmtDate(r.due);
      badge=r.state==="overdue"?"<span class='trk-tx trk-tx-lost'>Overdue "+tdDaysTxt(-r.days)+"</span>":
        r.state==="soon"?"<span class='trk-tx trk-tx-onhold'>"+(r.days===0?"Due today":"Due in "+tdDaysTxt(r.days))+"</span>":
        "<span class='trk-tx trk-tx-dim'>Due "+trkFmtDate(r.due).replace(/ \d{4}$/,"")+"</span>";
    }
    if(r.partial)badge+=(badge?"<span class='trk-pn-dot'>&middot;</span>":"")+"<span class='trk-tx trk-tx-onhold'>"+(r.paid?"Paid "+tdEsc(r.paid.toLocaleString()):"Partly paid")+"</span>";
    if(r.poName)sub="<b>"+tdEsc(r.poName)+"</b> &middot; "+sub;
    return tdRow({name:r.p.name,cust:r.p.customer,country:r.p.country,sub:sub,badge:badge,right:tdAmt(r),go:"tracker",sel:r.p._id});
  };
  var paySec=function(label,arr,cls){
    if(!arr.length)return "";
    return "<div class='td-sec "+cls+"'><span>"+label+"</span><span>"+(sumUSD(arr)?tdUSD(sumUSD(arr)):"")+"</span></div>"+arr.map(payRow).join("");
  };
  /* per customer, largest first */
  var custTot={};
  money.forEach(function(r){var k=r.p.customer||"—";(custTot[k]=custTot[k]||{ids:{},usd:0,over:0,country:r.p.country});custTot[k].ids[r.p._id]=1;custTot[k].usd+=r.usd||0;if(r.state==="overdue")custTot[k].over+=r.usd||0;});
  var custHtml=Object.keys(custTot).sort(function(a,b){return custTot[b].usd-custTot[a].usd;}).map(function(k){
    var c=custTot[k];c.n=Object.keys(c.ids).length;
    return "<button class='td-cust' onclick='"+tdAttr(tdGoAttr("custbase",typeof cbKey==="function"?cbKey(k):""))+"'>"+
      "<span>"+(c.country?trkFlag(c.country,14)+" ":"")+tdEsc(k)+" <span class='td-dim'>&middot; "+c.n+" project"+(c.n===1?"":"s")+"</span></span>"+
      "<span>"+(c.over?"<span class='td-over'>"+tdUSD(c.over)+" overdue</span> &middot; ":"")+"<b>"+(c.usd?tdUSD(c.usd):"&mdash;")+"</b></span></button>";
  }).join("");
  var moneyBody=money.length?
    "<div class='td-sum'>"+
      (by.overdue.length?"<div class='td-sum-row td-sum-over'><span>Overdue</span><b>"+tdUSD(sumUSD(by.overdue))+"</b></div>":"")+
      (by.soon.length?"<div class='td-sum-row'><span>Due in the next "+TD_SOON+" days</span><b>"+tdUSD(sumUSD(by.soon))+"</b></div>":"")+
      (by.noinv.length?"<div class='td-sum-row'><span>Not invoiced yet</span><b>"+tdUSD(sumUSD(by.noinv))+"</b></div>":"")+
      "<div class='td-sum-row td-sum-tot'><span>Owed in total</span><b>"+tdUSD(sumUSD(money))+"</b></div>"+
    "</div>"+
    paySec("Overdue",by.overdue,"td-sec-over")+
    paySec("Due in the next "+TD_SOON+" days",by.soon,"td-sec-soon")+
    paySec("Invoiced, due later",by.later,"td-sec-later")+
    paySec("Won, not invoiced yet",by.noinv,"td-sec-wait")+
    (custHtml?"<details class='td-bycust'><summary>By customer</summary>"+custHtml+"</details>":"")+
    "<div class='td-note' title='Due date = the Invoice timeline entry + the payment terms in the description ("+TD_DEFAULT_TERMS+" days when none is written). A Payment received entry with the amount lowers what is left.'>Totals in USD equivalent.</div>"
    :"";

  /* quotes */
  var quotes=tdQuotes();
  var qRow=function(q){
    var badge=q.days<0?"<span class='trk-tx trk-tx-lost'>Expired "+tdDaysTxt(-q.days)+" ago</span>":
      "<span class='trk-tx trk-tx-onhold'>"+(q.days===0?"Expires today":"Expires in "+tdDaysTxt(q.days))+"</span>";
    return tdRow({name:q.name,cust:q.cust,country:q.country,sub:"valid till "+trkFmtDate(q.valid),badge:badge,go:q.go,sel:q.sel});
  };

  /* coming up: follow-ups in the next 7 days and payments due in 7 */
  var upPay=by.soon.filter(function(r){return r.days<=7;});

  var st=document.getElementById("stats");
  /* greeting line, then the four totals joined in one band */
  var hr=new Date().getHours(),greet=hr<12?"Good morning":hr<18?"Good afternoon":"Good evening";
  var dateStr=new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"});
  var gist=[due.length?due.length+" follow-up"+(due.length===1?"":"s")+" due":"no follow-ups due",
    money.length?tdUSD(sumUSD(money))+" still owed":""].filter(Boolean).join(", ");
  var stat=function(c,label,val,sub){return "<div class='stat td-st td-c-"+c+"'><div class='stat-label'>"+label+"</div><div class='stat-value'>"+val+"</div><div class='stat-sub'>"+sub+"</div></div>";};
  if(st)st.innerHTML=
    "<div class='td-greet'>"+greet+" &middot; <b>"+tdEsc(dateStr)+"</b> &middot; "+gist+"</div>"+
    stat("blue","Follow up today",due.length,quiet.length?quiet.length+" more gone quiet":"planned follow-ups due")+
    stat("red","Overdue payments",by.overdue.length?tdUSD(sumUSD(by.overdue)):"&mdash;",tdProjects(by.overdue)+" project"+(tdProjects(by.overdue)===1?"":"s")+" past due")+
    stat("green","Money owed",money.length?tdUSD(sumUSD(money)):"&mdash;",tdProjects(money)+" won project"+(tdProjects(money)===1?"":"s")+" not fully paid")+
    stat("amber","Quotes expiring",quotes.filter(function(q){return q.days>=0;}).length,"in the next "+TD_QUOTE_WIN+" days");

  /* needs info: gaps that make the numbers above wrong */
  var gaps=[];
  money.forEach(function(r){
    if(r.total===null)gaps.push({r:r,why:"Won but no project value &mdash; money owed can't be counted",fix:"add the value"});
    if(r.state==="noinv"&&r.po&&tdDays(r.po,today)>=TD_NOINV_DAYS)gaps.push({r:r,why:"PO "+trkFmtDate(r.po)+", "+tdDays(r.po,today)+" days ago, still no invoice on the timeline",fix:"add the Invoice entry"});
    if(r.state==="noinv"&&!r.po)gaps.push({r:r,why:"Won but no Purchase order or Invoice on the timeline",fix:"add the PO / invoice"});
  });
  var gapRow=function(g){return tdRow({name:g.r.p.name,cust:g.r.p.customer,country:g.r.p.country,sub:(g.r.poName?"<b>"+tdEsc(g.r.poName)+"</b> &middot; ":"")+g.why,badge:"<span class='trk-tx trk-tx-onhold'>"+g.fix.charAt(0).toUpperCase()+g.fix.slice(1)+"</span>",go:"tracker",sel:g.r.p._id});};

  /* backup reminder */
  var bkDays=typeof bkDaysSince==="function"?bkDaysSince():null;
  var bkOn=typeof bkDaysSince==="function";
  var bkDue=bkOn&&(bkDays===null||bkDays>=BK_REMIND_DAYS);
  var bkBody=!bkOn?"":"<div class='td-bk'><div class='td-bk-txt'>"+
      (bkDays===null?"<b>No backup saved on this computer yet.</b>":
        "Last backup: <b>"+(bkDays===0?"today":bkDays===1?"yesterday":bkDays+" days ago")+"</b>"+(bkDue?" &mdash; time for a new one.":"."))+
      "<span>Saves every table to a file on this computer, in case something is deleted by mistake. Reminder every "+BK_REMIND_DAYS+" days.</span></div>"+
    "<div class='td-bk-btns'><button class='btn-save' onclick='bkDownloadExcel()'>Download Excel backup</button>"+
    "<button class='btn-cancel' onclick='bkDownloadJson()' title='Exact copy of the data, for restoring'>JSON</button></div></div>";
  var bkCard=bkOn?tdCard("Backup",bkDue?"!":"",bkBody,"",bkDue?"td-card-bkdue":""):"";

  content.innerHTML="<div class='td-grid'>"+
    "<div class='td-col'>"+
      tdCard("Follow up",due.length+quiet.length,
        (due.length?"<div class='td-sec td-sec-over'><span>Due</span></div>"+due.map(fuRow).join(""):"")+
        (quiet.length?"<div class='td-sec td-sec-soon'><span>Gone quiet (no update for "+TRK_STALE_DAYS+"+ days)</span></div>"+quiet.map(fuRow).join(""):""),
        "Nothing to follow up today. &#127881;")+
      tdCard("Coming up this week",soon.length+upPay.length,
        soon.map(fuRow).join("")+upPay.map(payRow).join(""),
        "No follow-ups or payments due in the next 7 days.")+
      tdCard("Quotes expiring",quotes.length,quotes.map(qRow).join(""),
        "No quotes expire in the next "+TD_QUOTE_WIN+" days.")+
    "</div>"+
    "<div class='td-col'>"+
      tdCard("Money owed",money.length,moneyBody,"Every won project is fully paid. &#128176;","td-card-money")+
      (gaps.length?tdCard("Needs info",gaps.length,gaps.map(gapRow).join(""),""):"")+
      bkCard+
    "</div>"+
  "</div>";
}
