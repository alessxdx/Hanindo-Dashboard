/* ============================================================
   EXPENSES — the second view of the Notes page. Office running
   costs and money in/out per department (Fire fighting office,
   POSIVA, ...), kept in the `expenses` table (supabase/setup.sql).
   Loaded the first time the view is opened; a failed load shows a
   message and never changes anything.
   ============================================================ */
var EXPENSES=[],EXP_LOADED=false,EXP_MISSING=false,EXP_ERROR=false;
var NT_VIEW="notes"; /* Notes page: "notes" or "expenses" */
var EXP_DEPTS=["Fire fighting office","POSIVA"]; /* shown first, in this order */

function expFromDb(r){return{_id:r.id,department:r.department||"",date:r.entry_date||"",period:r.period||"",description:r.description||"",
  category:r.category||"",amount:Number(r.amount)||0,currency:r.currency||"IDR",kind:r.kind==="received"||r.kind==="upcoming"?r.kind:"spent",
  paidBy:r.paid_by||"",note:r.note||"",attachments:Array.isArray(r.attachments)?r.attachments:[],createdAt:r.created_at||""};}
/* department heading colour = the matching Project Tracker solution colour
   ("Fire fighting office" → Fire fighting red, "POSIVA" → Posiva violet) */
function expDeptColor(d){
  var low=String(d||"").toLowerCase(),keys=typeof TRK_SOLUTION_COLORS!=="undefined"?Object.keys(TRK_SOLUTION_COLORS):[];
  for(var k=0;k<keys.length;k++)if(low.indexOf(keys[k].toLowerCase())===0)return TRK_SOLUTION_COLORS[keys[k]];
  return typeof trkSolutionColor==="function"?trkSolutionColor(d):"";
}
function expToDb(e){return{department:e.department,entry_date:e.date||null,period:e.period||null,description:e.description,
  category:e.category||null,amount:e.amount,currency:e.currency||"IDR",kind:e.kind,paid_by:e.paidBy||null,note:e.note||null};}

async function expLoad(){
  var r=await fetch(SB_URL+"/rest/v1/expenses?select=*&order=entry_date.asc",{headers:sbH()});
  if(r.status===404){EXP_MISSING=true;EXP_LOADED=true;return;}
  if(!r.ok){EXP_ERROR=true;return;}
  var rows=await r.json();
  if(!Array.isArray(rows)){EXP_ERROR=true;return;}
  EXPENSES=rows.map(expFromDb);EXP_LOADED=true;EXP_ERROR=false;
}

function ntSetView(v){NT_VIEW=v;renderContent();}

/* ---------- Posiva section of the sidebar ----------
   Two shortcuts into the Notes page: the POSIVA updates category (with its
   Summary) and the POSIVA expenses. Whichever one the page is showing is
   the highlighted sidebar item; anything else on Notes highlights Notes. */
var POSIVA_CAT_RE=/^posiva\b/i;
var NT_POSIVA=false; /* true while the page is the Posiva section */
/* Reference > Notes: everything but Posiva */
var POSIVA_GOING=false; /* posivaGo is opening the page: navTo must not undo it */
function posivaLeave(){
  if(POSIVA_GOING||!NT_POSIVA)return;
  NT_POSIVA=false;NT_Q="";
  if(POSIVA_CAT_RE.test(NT_CAT||""))NT_CAT="";
  if(POSIVA_CAT_RE.test(NT_POST_CAT||""))NT_POST_CAT="";
  if(POSIVA_CAT_RE.test(EXP_DEPT_SEL||""))EXP_DEPT_SEL="";
  if(currentTab==="others"){var c=document.getElementById("content");if(c)c.innerHTML="";}
}
function notesGo(btn){
  posivaLeave();NT_Q="";
  setTab(btn);
}
function posivaCat(){
  var c=(typeof OTHERS!=="undefined"?OTHERS:[]).map(function(o){return o.cat||"";}).find(function(c){return POSIVA_CAT_RE.test(c)&&!ntIsPosivaBg(c);});
  return c||"POSIVA updates";
}
function posivaDept(){
  return EXP_DEPTS.concat(EXPENSES.map(function(e){return e.department;})).find(function(d){return POSIVA_CAT_RE.test(d||"");})||"POSIVA";
}
function posivaGo(k){
  NT_Q="";NT_POSIVA=true;
  if(k==="exp"){NT_VIEW="expenses";EXP_DEPT_SEL=posivaDept();}
  else{NT_VIEW="notes";NT_CAT=posivaCat();NT_POST_CAT=NT_CAT;} /* new posts land in POSIVA too */
  /* a fresh page, so the writing box and lists are drawn for this view */
  if(currentTab==="others"){var c=document.getElementById("content");if(c)c.innerHTML="";}
  POSIVA_GOING=true;
  try{navTo("others",null);}finally{POSIVA_GOING=false;}
  window.scrollTo(0,0);
  /* the updates' "Add to expenses" buttons check what is already recorded */
  if(k!=="exp"&&!EXP_LOADED)expLoad().then(function(){if(currentTab==="others"&&NT_VIEW==="notes")renderOthers();}).catch(function(){});
}
function posivaWhich(){
  if(typeof currentTab==="undefined"||currentTab!=="others")return "";
  if(!NT_POSIVA)return "";
  return NT_VIEW==="expenses"?"exp":"notes";
}
/* the company's official registered name: the header of both Posiva pages, so the
   title below it is just Updates / Expenses */
var POSIVA_CO_NAME="POSIVA (Shanghai) Technology Co., Ltd";
function posivaCoSync(){
  var el=document.getElementById("posiva-co");if(!el)return;
  var on=!!posivaWhich();
  if(on&&!el.firstChild)el.innerHTML=trkSolLogo("Posiva")+"<span class='posiva-co-name'>"+trkEsc(POSIVA_CO_NAME)+"</span>";
  el.hidden=!on;
}
function posivaSyncNav(){
  var w=posivaWhich();
  posivaCoSync();
  document.querySelectorAll(".nav-item[data-posiva]").forEach(function(b){b.classList.toggle("active",!!w&&b.getAttribute("data-posiva")===w);});
  var notes=document.querySelector(".nav-item[data-tab='others']");
  if(notes)notes.classList.toggle("active",typeof currentTab!=="undefined"&&currentTab==="others"&&!w);
  var t=document.getElementById("page-title");
  if(t&&typeof currentTab!=="undefined"&&currentTab==="others")t.textContent=w?(w==="exp"?"Expenses":"Updates"):(TAB_TITLES.others||"Notes");
}
/* ---------- search (one box for Notes and Expenses) ---------- */
var NT_Q="";
function ntSearchInput(v){
  NT_Q=v;
  if(NT_VIEW==="expenses")renderExpenses(true);else renderOthers();
}
function ntWords(){return NT_Q.toLowerCase().split(/\s+/).filter(Boolean);}
/* every word somewhere in the fields; bold/italic marks don't get in the way,
   and 1500000 finds 1,500,000 (and the other way round) */
function ntNum(s){return s.replace(/(\d)[,.](?=\d{3})/g,"$1");}
function ntMatch(words,fields){
  var hay=fields.filter(function(f){return f!==undefined&&f!==null&&f!=="";}).join(" ");
  hay=fmtNoSize(hay).toLowerCase().replace(/\*\*|__|\*/g,"");
  var plain=ntNum(hay);
  return words.every(function(w){return hay.indexOf(w)>-1||plain.indexOf(ntNum(w))>-1;});
}
/* every way to type a date: 12 Oct 2026, October 2026, 12/10/2026, 2026-10 */
function ntDateWords(d){
  var s=String(d||"").trim(),m=/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})$/.exec(s);
  if(m){
    var mo=EXP_MON.map(function(x){return x.toLowerCase();}).indexOf(m[2].toLowerCase());
    if(mo>-1)s=m[3]+"-"+("0"+(mo+1)).slice(-2)+"-"+("0"+m[1]).slice(-2);
  }
  return trkDateWords(s);
}
/* yellow highlight on the words that matched */
function ntMark(root,words,sel){
  if(!root||!words.length)return;
  var re=new RegExp("("+words.slice().sort(function(a,b){return b.length-a.length;}).map(function(w){return w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}).join("|")+")","gi");
  var tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
  while(tw.nextNode())if(tw.currentNode.parentElement.closest(sel||".nt-body,.nt-amt,.nt-term,.exp-month span,.exp-main,.exp-amt"))nodes.push(tw.currentNode);
  nodes.forEach(function(n){
    var parts=n.nodeValue.split(re);
    if(parts.length<2)return;
    var f=document.createDocumentFragment();
    parts.forEach(function(t,i){
      if(!t)return;
      if(i%2){var k=document.createElement("mark");k.textContent=t;f.appendChild(k);}
      else f.appendChild(document.createTextNode(t));
    });
    n.parentNode.replaceChild(f,n);
  });
}
function ntViewChips(){
  return "<div class='trk-bar nt-views nt-bar'><div class='trk-chips'>"+
    [["notes","Notes"],["expenses","Expenses"]].map(function(v){
      return "<button class='trk-chip"+(NT_VIEW===v[0]?" active":"")+"' onclick='ntSetView(\""+v[0]+"\")'>"+v[1]+"</button>";
    }).join("")+"</div>"+
    "<div class='trk-search'><span class='trk-search-ico'>&#128269;</span><input id='nt-search' type='search' placeholder='Search "+(NT_VIEW==="expenses"?"expenses":"notes")+"&hellip;' value='"+trkEsc(NT_Q).replace(/'/g,"&#39;")+"' oninput='ntSearchInput(this.value)' autocomplete='off' data-1p-ignore data-lpignore='true' data-bwignore></div></div>";
}

var EXP_MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function expDateHtml(e){
  if(e.period){
    var m=/^(.*?)\s*(\d{4})$/.exec(e.period);
    return m&&m[1]?trkEsc(m[1])+"<span>"+m[2]+"</span>":trkEsc(e.period);
  }
  var d=/^(\d{4})-(\d{2})-(\d{2})$/.exec(e.date||"");
  return d?(+d[3])+" "+EXP_MON[+d[2]-1]+"<span>"+d[1]+"</span>":"";
}
function expMoney(v,cur){return v.toLocaleString(undefined,{maximumFractionDigits:2})+" <span class='trk-r-cur'>"+trkEsc(cur)+"</span>";}
function expUsd(v,cur){return (cur!=="USD"&&typeof fxUsdText==="function")?fxUsdText(v,cur):"";}

var EXP_DEPT_SEL=""; /* department shown; empty = the first one */
function expSetDept(d){EXP_DEPT_SEL=d;renderExpenses();}
/* "30% down payment to X for:\n• A\n• B" → title "30% down payment to X for:", details "A · B" */
function expSplitDesc(t){
  var lines=String(t||"").split("\n").map(function(l){return l.replace(/^\s*[•*\-]\s*/,"").replace(/;\s*$/,"").trim();}).filter(Boolean);
  return {title:lines[0]||"",more:lines.slice(1).join(" \u00b7 ")};
}
function expShort(v){
  var a=Math.abs(v);
  if(a>=1e9)return (v/1e9).toFixed(a>=1e10?0:1).replace(/\.0$/,"")+"B";
  if(a>=1e6)return (v/1e6).toFixed(a>=1e7?0:1).replace(/\.0$/,"")+"M";
  if(a>=1e3)return (v/1e3).toFixed(a>=1e4?0:1).replace(/\.0$/,"")+"k";
  return String(Math.round(v));
}
function expMonthKey(e){return (e.date||"").slice(0,7);}
var EXP_MONTHS_LONG=["January","February","March","April","May","June","July","August","September","October","November","December"];

function renderExpenses(bodyOnly){
  posivaSyncNav();
  var content=document.getElementById("content");
  var head=ntViewChips();
  if(!EXP_LOADED){
    content.innerHTML="<div class='nt-page nt-simple'>"+head+"<div class='nt-empty'>"+(EXP_ERROR?"Couldn't load expenses. Nothing was changed. Reload to try again.":"Loading expenses&hellip;")+"</div></div>";
    if(!EXP_ERROR)expLoad().then(function(){if(currentTab==="others"&&NT_VIEW==="expenses")renderExpenses();})
      .catch(function(err){console.error(err);EXP_ERROR=true;if(currentTab==="others"&&NT_VIEW==="expenses")renderExpenses();});
    return;
  }
  if(EXP_MISSING){
    content.innerHTML="<div class='nt-page nt-simple'>"+head+"<div class='nt-empty'>The expenses table isn't set up yet. Run <b>supabase/setup.sql</b> once in the Supabase SQL editor, then reload.</div></div>";
    return;
  }
  var depts=EXP_DEPTS.concat(EXPENSES.map(function(e){return e.department;}).filter(function(d,i,a){return d&&EXP_DEPTS.indexOf(d)<0&&a.indexOf(d)===i;}).sort())
    .filter(function(d){return NT_POSIVA===POSIVA_CAT_RE.test(d);}); /* Posiva only in its own section */
  var dept=depts.indexOf(EXP_DEPT_SEL)>-1?EXP_DEPT_SEL:depts[0];
  var color=expDeptColor(dept)||"var(--accent)";
  var words=ntWords(),searching=words.length>0;
  var found=!searching?EXPENSES:EXPENSES.filter(function(e){
    return ntMatch(words,[e.description,e.category,e.paidBy,e.note,e.period,ntDateWords(e.date),e.amount,e.currency,e.kind]);
  });
  var all=found.filter(function(e){return e.department===dept;});
  /* upcoming payments (kind "upcoming": agreed, not paid yet) have their own
     table and are left out of every total until they are marked paid */
  var up=all.filter(function(e){return e.kind==="upcoming";});
  all=all.filter(function(e){return e.kind!=="upcoming";});
  var total=EXPENSES.filter(function(e){return e.department===dept;}).length;
  /* typing in the search only swaps what is below it */
  var show=function(html){
    var box=document.getElementById("exp-body");
    if(!(bodyOnly&&box)){
      content.innerHTML="<div class='nt-page nt-simple exp-page'>"+head+"<div id='exp-body'></div></div>";
      box=document.getElementById("exp-body");
    }
    box.innerHTML=html;
    ntMark(box,words);
  };
  var ico=function(kind,title,fn){
    var path=kind==="edit"?'<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>':'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>';
    return "<button class='nt-ico"+(kind==="edit"?"":" nt-ico-del")+"' title='"+title+"' aria-label='"+title+"' onclick='"+fn+"'><svg viewBox='0 0 24 24' aria-hidden='true'>"+path+"</svg></button>";
  };
  /* department switch, each with its entry count */
  var tabs=depts.length<2?"":"<div class='exp-tabs'>"+depts.map(function(d){
    var n=found.filter(function(e){return e.department===d;}).length;
    return "<button class='exp-tab"+(d===dept?" on":"")+"' style='--dc:"+(expDeptColor(d)||"var(--accent)")+"' onclick='expSetDept("+JSON.stringify(d).replace(/'/g,"&#39;")+")'>"+trkEsc(d)+"<span>"+n+"</span></button>";
  }).join("")+"</div>";
  if(!all.length&&up.length)return show(tabs+expUpcomingHtml(up,up[0].currency,0,ico));
  if(!all.length){
    var other=depts.filter(function(d){return found.some(function(e){return e.department===d;});});
    show(tabs+"<div class='nt-empty'>"+(searching?"No "+trkEsc(dept)+" expenses match <strong>"+trkEsc(NT_Q.trim())+"</strong>."+(other.length?" There are matches in "+other.map(trkEsc).join(", ")+".":""):
      "No expenses recorded for "+trkEsc(dept)+" yet. Use + Add entry.")+"</div>");
    return;
  }
  /* main currency = the one with the most spent (a department normally uses one) */
  var byCur={};
  all.forEach(function(e){var c=byCur[e.currency]=byCur[e.currency]||{spent:0,recv:0};if(e.kind==="received")c.recv+=e.amount;else c.spent+=e.amount;});
  var curs=Object.keys(byCur).sort(function(x,y){return byCur[y].spent-byCur[x].spent;}),cur=curs[0],T=byCur[cur];
  var stat=function(label,v,cls,sign){var u=expUsd(v,cur);return "<div class='exp-stat"+(cls?" "+cls:"")+"'><div class='exp-stat-l'>"+label+"</div><div class='exp-stat-v'>"+(sign||"")+v.toLocaleString(undefined,{maximumFractionDigits:2})+" <span>"+trkEsc(cur)+"</span></div>"+(u?"<div class='exp-stat-u'>"+u+"</div>":"")+"</div>";};
  var stats="<div class='exp-stats'>"+stat("Spent",T.spent)+(T.recv?stat("Received",T.recv,"exp-stat-in","+")+stat("Net spent",T.spent-T.recv,"exp-stat-net"):"")+"</div>"+
    (curs.length>1?"<div class='exp-other-cur'>Also: "+curs.slice(1).map(function(c){return expMoney(byCur[c].spent,c)+" spent";}).join(", ")+"</div>":"");
  var spent=all.filter(function(e){return e.kind!=="received"&&e.currency===cur;});
  /* where the money went: by category (or the item itself when there's no category) */
  var cat={};
  spent.forEach(function(e){var k=e.category||expSplitDesc(e.description).title;cat[k]=(cat[k]||0)+e.amount;});
  var cats=Object.keys(cat).sort(function(x,y){return cat[y]-cat[x];});
  if(cats.length>8){var rest=cats.slice(7).reduce(function(t,k){return t+cat[k];},0);cats=cats.slice(0,7);cat["Everything else"]=rest;cats.push("Everything else");}
  var maxC=cats.length?cat[cats[0]]:0;
  var bars=cats.length?"<div class='exp-sec'>Where the Money Went</div><div class='exp-bars'>"+cats.map(function(k){
    var v=cat[k],pct=T.spent?Math.round(v/T.spent*100):0;
    return "<div class='exp-bar-row'><div class='exp-bar-l' title='"+trkEsc(k)+"'>"+trkEsc(k)+"</div>"+
      "<div class='exp-bar-t'><div class='exp-bar-f' style='width:"+Math.max(1.5,v/maxC*100).toFixed(1)+"%;background:"+color+"'></div></div>"+
      "<div class='exp-bar-v'><b>"+v.toLocaleString(undefined,{maximumFractionDigits:2})+"</b><span>"+(pct<1&&v?"&lt;1":pct)+"%</span></div></div>";
  }).join("")+"</div>":"";
  /* spending per month, every month from the first to the last (only when it spans several) */
  var mon={};spent.forEach(function(e){var k=expMonthKey(e);if(k)mon[k]=(mon[k]||0)+e.amount;});
  var mk=Object.keys(mon).sort(),chart="";
  if(mk.length>1){
    var months=[],y=+mk[0].slice(0,4),m=+mk[0].slice(5,7),endY=+mk[mk.length-1].slice(0,4),endM=+mk[mk.length-1].slice(5,7);
    while(y<endY||(y===endY&&m<=endM)){months.push(y+"-"+("0"+m).slice(-2));m++;if(m>12){m=1;y++;}}
    var maxM=Math.max.apply(null,months.map(function(k){return mon[k]||0;}));
    chart="<div class='exp-sec'>Spent per Month</div><div class='exp-cols'>"+months.map(function(k,i){
      var v=mon[k]||0,mm=+k.slice(5,7);
      return "<div class='exp-col' title='"+EXP_MONTHS_LONG[mm-1]+" "+k.slice(0,4)+": "+v.toLocaleString()+" "+trkEsc(cur)+"'>"+
        "<div class='exp-col-v'>"+(v?expShort(v):"")+"</div>"+
        "<div class='exp-col-b'><div style='height:"+(v?Math.max(3,v/maxM*100):0).toFixed(1)+"%;background:"+color+"'></div></div>"+
        "<div class='exp-col-l'>"+EXP_MON[mm-1]+(mm===1||i===0?"<span>"+k.slice(0,4)+"</span>":"")+"</div></div>";
    }).join("")+"</div>";
  }
  /* entries, newest month first, each month with its total */
  var groups={},order=[];
  all.slice().sort(function(a,b){return (b.date||"").localeCompare(a.date||"")||b.amount-a.amount;}).forEach(function(e){
    var k=e.period||expMonthKey(e)||"No date";
    if(!groups[k]){groups[k]=[];order.push(k);}groups[k].push(e);
  });
  var label=function(k){var m=/^(\d{4})-(\d{2})$/.exec(k);return m?EXP_MONTHS_LONG[+m[2]-1]+" "+m[1]:trkEsc(k);};
  /* one table: a month row with its net total, then that month's entries */
  var rows=order.map(function(k){
    var g=groups[k],net=g.reduce(function(t,e){return e.currency!==cur?t:t+(e.kind==="received"?-e.amount:e.amount);},0);
    return "<tr class='exp-tr-m'><td colspan='4'>"+label(k)+"<span>"+g.length+" entr"+(g.length===1?"y":"ies")+"</span></td><td class='exp-td-a'>"+expMoney(net,cur)+"</td><td></td></tr>"+g.map(function(e){
      var i=EXPENSES.indexOf(e),d=expSplitDesc(e.description),day=/^\d{4}-\d{2}-(\d{2})$/.exec(e.date||"");
      var when=e.period?trkEsc(e.period):(day?(+day[1])+" "+EXP_MON[+e.date.slice(5,7)-1]:"");
      var rec=e.kind==="received";
      return "<tr class='exp-tr"+(rec?" exp-tr-in":"")+"'><td class='exp-td-d'>"+when+"</td>"+
        "<td class='exp-main'><div class='exp-title'>"+trkEsc(d.title)+"</div>"+(d.more?"<div class='exp-more'>"+trkEsc(d.more)+"</div>":"")+
          (e.note?"<div class='exp-note'>"+trkEsc(e.note)+"</div>":"")+"</td>"+
        "<td class='exp-td-c'>"+(e.category?"<span class='exp-cat'>"+trkEsc(e.category)+"</span>":"")+"</td>"+
        "<td class='exp-td-p'>"+(e.paidBy?(rec?"<span class='exp-td-sm'>to </span>":"")+trkEsc(e.paidBy):"")+"</td>"+
        "<td class='exp-td-a exp-amt"+(rec?" exp-in":"")+"'>"+(rec?"+":"")+expMoney(e.amount,e.currency)+(rec?"<small>received</small>":"")+"</td>"+
        "<td class='exp-td-x'><div class='nt-acts'>"+ico("edit","Edit","expOpenModal("+i+")")+ico("trash","Remove","expDelete("+i+")")+"</div></td></tr>";
    }).join("");
  }).join("");
  var list="<div class='exp-tbl-wrap'><table class='exp-tbl'><thead><tr><th>Date</th><th>Item</th><th>Category</th><th>Paid by</th><th class='exp-td-a'>Amount</th><th></th></tr></thead><tbody>"+rows+"</tbody></table></div>";
  /* source files (the same file can be on several rows): listed once */
  var seen={},files=[];
  all.forEach(function(e){(e.attachments||[]).forEach(function(a){if(a&&a.url&&!seen[a.url]){seen[a.url]=1;files.push(a);}});});
  var src=files.length?"<div class='exp-files'><span>Source file"+(files.length>1?"s":"")+"</span>"+files.map(function(a){
    return "<a class='trk-att' href='"+trkEsc(a.url)+"' data-name='"+trkEsc(a.name)+"' onclick='return trkViewFile(this)'>"+(typeof trkFileIcon==="function"?trkFileIcon(a.name)+" ":"")+trkEsc(a.name)+"</a>";
  }).join("")+"</div>":"";
  /* POSIVA: one totals table (spent per category, total, received, net)
     instead of the stat tiles and the two charts */
  if(!searching&&POSIVA_CAT_RE.test(dept)){
    var cn={};spent.forEach(function(e){var k=e.category||expSplitDesc(e.description).title;cn[k]=(cn[k]||0)+1;});
    var allCats=Object.keys(cat).filter(function(k){return k!=="Everything else";});
    spent.forEach(function(e){var k=e.category||expSplitDesc(e.description).title;if(allCats.indexOf(k)<0)allCats.push(k);});
    var full={};spent.forEach(function(e){var k=e.category||expSplitDesc(e.description).title;full[k]=(full[k]||0)+e.amount;});
    allCats.sort(function(x,y){return full[y]-full[x];});
    var num=function(v){return v.toLocaleString(undefined,{maximumFractionDigits:2});};
    var usd=function(v){if(cur==="USD"||typeof fxToUSD!=="function")return "";var u=fxToUSD(v,cur);return u===null?"":(typeof fxFormatUSD==="function"?fxFormatUSD(u):"$"+Math.round(u).toLocaleString());};
    var hasUsd=cur!=="USD"&&!!usd(1);
    /* one row, one line per cell: label | entries | amount | ≈ USD | share */
    var trow=function(cls,label,n,v,sign,pct){return "<tr class='"+cls+"'><td class='exp-tot-l'>"+label+"</td><td class='exp-td-n'>"+(n===""||n===undefined?"":n)+"</td>"+
      "<td class='exp-td-a'>"+(sign||"")+num(v)+"</td>"+(hasUsd?"<td class='exp-td-u'>"+(sign||"")+usd(v)+"</td>":"")+"<td class='exp-td-n'>"+(pct===undefined?"":pct+"%")+"</td></tr>";};
    var recvN=all.filter(function(e){return e.kind==="received"&&e.currency===cur;}).length;
    /* categories first, then the totals underneath, like a statement */
    var tot="<div class='exp-tot-wrap'><table class='exp-tbl exp-tot' style='--dc:"+color+"'><thead><tr><th>Category</th><th class='exp-td-n'>Entries</th><th class='exp-td-a'>Amount ("+trkEsc(cur)+")</th>"+(hasUsd?"<th class='exp-td-u'>≈ USD</th>":"")+"<th class='exp-td-n'>Share</th></tr></thead>"+
      "<tbody>"+allCats.map(function(k){var pct=T.spent?Math.round(full[k]/T.spent*100):0;return trow("exp-tot-r",trkEsc(k),cn[k],full[k],"",pct<1&&full[k]?"&lt;1":pct);}).join("")+"</tbody>"+
      "<tfoot>"+trow("exp-tot-sum","Total spent",spent.length,T.spent,"",100)+
      (T.recv?trow("exp-tot-in","Received",recvN,T.recv,"+")+trow("exp-tot-net","Net spent","",T.spent-T.recv):"")+
      "</tfoot></table></div>"+
      (curs.length>1?"<div class='exp-other-cur'>Also: "+curs.slice(1).map(function(c){return expMoney(byCur[c].spent,c)+" spent";}).join(", ")+"</div>":"");
    show(tabs+
      "<div class='exp-head'><span class='exp-dept' style='color:"+color+"'>"+trkEsc(dept)+"</span><span class='nt-n2'>"+all.length+" entr"+(all.length===1?"y":"ies")+"</span></div>"+
      tot+expUpcomingHtml(up,cur,T.spent,ico)+src+"<div class='exp-sec'>Entries</div>"+list);
    return;
  }
  show(tabs+
    "<div class='exp-head'><span class='exp-dept' style='color:"+color+"'>"+trkEsc(dept)+"</span><span class='nt-n2'>"+all.length+(searching?" of "+total:"")+" entr"+((searching?total:all.length)===1?"y":"ies")+"</span></div>"+
    stats+expUpcomingHtml(up,cur,T.spent,ico)+(searching?"":src+"<div class='exp-charts'>"+(bars?"<div>"+bars+"</div>":"")+(chart?"<div>"+chart+"</div>":"")+"</div>")+
    "<div class='exp-sec'>"+(searching?"Matching Entries":"Entries")+"</div>"+list);
}

/* the Upcoming Payments table: due, item, amount, Mark paid; its total and
   what the total spent becomes once they are all paid */
function expUpcomingHtml(up,cur,spent,ico){
  if(!up.length)return "";
  var sum=up.filter(function(e){return e.currency===cur;}).reduce(function(t,e){return t+e.amount;},0);
  var rows=up.slice().sort(function(a,b){return (a.date||"9999").localeCompare(b.date||"9999")||(a.createdAt||"").localeCompare(b.createdAt||"");}).map(function(e){
    var i=EXPENSES.indexOf(e),d=expSplitDesc(e.description),day=/^\d{4}-\d{2}-(\d{2})$/.exec(e.date||"");
    var when=e.period?trkEsc(e.period):(day?(+day[1])+" "+EXP_MON[+e.date.slice(5,7)-1]+" "+e.date.slice(0,4):"");
    return "<tr class='exp-tr'><td class='exp-td-d'>"+when+"</td>"+
      "<td class='exp-main'><div class='exp-title'>"+trkEsc(d.title)+"</div>"+(d.more?"<div class='exp-more'>"+trkEsc(d.more)+"</div>":"")+(e.note?"<div class='exp-note'>"+trkEsc(e.note)+"</div>":"")+"</td>"+
      "<td class='exp-td-c'>"+(e.category?"<span class='exp-cat'>"+trkEsc(e.category)+"</span>":"")+"</td>"+
      "<td class='exp-td-a exp-amt'>"+expMoney(e.amount,e.currency)+"</td>"+
      "<td class='exp-td-x'><div class='nt-acts'><button class='exp-paid-btn' title='Mark as paid: it moves into the money spent' onclick='expMarkPaid("+i+")'>Mark paid</button>"+ico("edit","Edit","expOpenModal("+i+")")+ico("trash","Remove","expDelete("+i+")")+"</div></td></tr>";
  }).join("");
  var foot="<tr class='exp-up-sum'><td colspan='3'>Upcoming total</td><td class='exp-td-a'>"+expMoney(sum,cur)+"</td><td></td></tr>"+
    (spent?"<tr class='exp-up-after'><td colspan='3'>Total spent once these are paid</td><td class='exp-td-a'>"+expMoney(spent+sum,cur)+"</td><td></td></tr>":"");
  return "<div class='exp-sec exp-up-h'>Upcoming Payments<span>not paid yet, not in the totals above</span></div>"+
    "<div class='exp-tbl-wrap'><table class='exp-tbl exp-up'><thead><tr><th>Due</th><th>Item</th><th>Category</th><th class='exp-td-a'>Amount</th><th></th></tr></thead><tbody>"+rows+"</tbody><tfoot>"+foot+"</tfoot></table></div>";
}
/* an upcoming payment was paid: it becomes money spent, dated today */
async function expMarkPaid(i){
  var e=EXPENSES[i];if(!e||e.kind!=="upcoming")return;
  if(!confirm("Mark as paid today?\n"+e.description.split("\n")[0]+"\n"+expMoney(e.amount,e.currency)))return;
  var today=new Date().toISOString().slice(0,10);
  var r=await fetch(SB_URL+"/rest/v1/expenses?id=eq."+e._id,{method:"PATCH",headers:sbH(),body:JSON.stringify({kind:"spent",entry_date:today,period:null})});
  if(!r.ok){alert("Couldn't save. Nothing was changed.");return;}
  e.kind="spent";e.date=today;e.period="";
  renderExpenses();
}

/* ---------- add / edit ---------- */
function expOpenModal(i){
  var m=document.getElementById("modal-expense"),e=i===undefined||i===null?null:EXPENSES[i];
  m.setAttribute("data-edit-idx",e?i:"");
  document.getElementById("exp-modal-title").textContent=e?"Edit Expense":"Add Expense";
  document.getElementById("btn-delete-expense").style.display=e?"":"none";
  var dl=document.getElementById("exp-dept-list");
  if(dl)dl.innerHTML=EXP_DEPTS.concat(EXPENSES.map(function(x){return x.department;})).filter(function(d,k,a){return d&&a.indexOf(d)===k;}).map(function(d){return "<option value='"+trkEsc(d)+"'>";}).join("");
  var v=function(id,val){document.getElementById(id).value=val===undefined||val===null?"":val;};
  v("exp-dept",e?e.department:(EXP_DEPT_SEL||EXP_DEPTS[0]));v("exp-date",e?e.date:new Date().toISOString().slice(0,10));v("exp-period",e?e.period:"");
  v("exp-desc",e?e.description:"");v("exp-cat",e?e.category:"");v("exp-amount",e?e.amount:"");
  v("exp-currency",e?e.currency:"IDR");v("exp-kind",e?e.kind:"spent");v("exp-paidby",e?e.paidBy:"");v("exp-note",e?e.note:"");
  m.classList.add("open");
}
async function expSave(){
  var g=function(id){return document.getElementById(id).value.trim();};
  var amt=parseFloat(g("exp-amount").replace(/,/g,""));
  if(!g("exp-dept")||!g("exp-desc")||isNaN(amt)){alert("Department, description and amount are needed.");return;}
  var m=document.getElementById("modal-expense"),idx=m.getAttribute("data-edit-idx"),old=idx!==""?EXPENSES[+idx]:null;
  var e={department:g("exp-dept"),date:g("exp-date"),period:g("exp-period"),description:g("exp-desc"),category:g("exp-cat"),
    amount:amt,currency:g("exp-currency")||"IDR",kind:g("exp-kind")==="received"||g("exp-kind")==="upcoming"?g("exp-kind"):"spent",paidBy:g("exp-paidby"),note:g("exp-note")};
  var r;
  if(old){
    r=await fetch(SB_URL+"/rest/v1/expenses?id=eq."+old._id,{method:"PATCH",headers:sbH(),body:JSON.stringify(expToDb(e))});
    if(!r.ok){alert("Couldn't save. Nothing was changed.");return;}
    e._id=old._id;e.createdAt=old.createdAt;e.attachments=old.attachments||[];EXPENSES[+idx]=e;
  }else{
    r=await sbInsert("expenses",expToDb(e));
    if(!r||!r[0]){alert("Couldn't save. Nothing was added.");return;}
    e._id=r[0].id;e.createdAt=r[0].created_at||"";EXPENSES.push(e);
  }
  closeModal("modal-expense");
  if(NT_VIEW==="expenses")renderExpenses();else renderContent();
}
async function expDelete(i){
  var e=EXPENSES[i];if(!e||!confirm("Remove this expense?\n"+e.description.split("\n")[0]))return;
  if(e._id&&!(await sbDelete("expenses",e._id))){alert("Couldn't remove it. Nothing was changed.");return;}
  EXPENSES.splice(i,1);closeModal("modal-expense");renderExpenses();
}
function expDeleteFromModal(){var idx=document.getElementById("modal-expense").getAttribute("data-edit-idx");if(idx!=="")expDelete(+idx);}

/* ---------- costs in Posiva updates -> Expenses ----------
   A Posiva update that names an amount gets an "Add to expenses" button:
   it opens the expense form filled in from the update (date, first line,
   amount, currency), to check and save. When POSIVA expenses already
   hold that amount the button shows a tick instead (still clickable). */
var NT_EXP_AMT=/(?:\b(RMB|CNY|USD|SGD|IDR|EUR|Rp)\.?\s?|([$¥€]|元)\s?)(\d(?:[\d,]*\d)?(?:\.\d+)?)|\b(\d(?:[\d,]*\d)?(?:\.\d+)?)\s?(RMB|CNY|USD|SGD|IDR|EUR|yuan|元)\b/gi;
function ntExpAmounts(text){
  var out=[],m;NT_EXP_AMT.lastIndex=0;
  var plain=String(text||"").replace(/\*+|__/g,"");
  while((m=NT_EXP_AMT.exec(plain))){
    var cur=(m[1]||m[2]||m[5]||"").toUpperCase(),v=parseFloat((m[3]||m[4]||"").replace(/,/g,""));
    if(isNaN(v)||v<10)continue;
    cur=cur==="RMB"||cur==="YUAN"||cur==="元"||cur==="¥"?"CNY":cur==="$"?"USD":cur==="€"?"EUR":cur==="RP"?"IDR":cur;
    var ls=plain.lastIndexOf("\n",m.index)+1,le=plain.indexOf("\n",m.index);
    out.push({amount:v,currency:cur||"CNY",line:plain.slice(ls,le<0?plain.length:le).replace(/^\s*(?:[•\-–]|\d+[.)])\s+/,"").trim()});
  }
  return out;
}
function ntExpKnown(a){
  return EXPENSES.some(function(e){return POSIVA_CAT_RE.test(e.department)&&Math.abs(e.amount-a.amount)<0.01&&e.currency===a.currency;});
}
function ntExpBtn(o,i){
  if(!NT_POSIVA)return "";
  var am=ntExpAmounts(o.desc);if(!am.length)return "";
  var known=EXP_LOADED&&am.every(ntExpKnown);
  return "<button class='nt-ico nt-ico-exp"+(known?" nt-ico-ok":"")+"' title='"+(known?"These amounts are already in Posiva expenses. Click to add another":"Add to Posiva expenses")+"' aria-label='Add to expenses' onclick='ntExpAdd("+i+")'>"+
    "<svg viewBox='0 0 24 24' aria-hidden='true'>"+(known?"<path d='M5 12l4 4 10-10'/>":"<rect x='3' y='5' width='18' height='14' rx='2'/><path d='M3 10h18M12 13v4M10 15h4'/>")+"</svg></button>";
}
function ntExpAdd(i){
  var o=OTHERS[i];if(!o)return;
  var am=ntExpAmounts(o.desc),pick=am.find(function(a){return !EXP_LOADED||!ntExpKnown(a);})||am[0];
  var first=String(o.desc||"").split("\n").map(function(l){return l.replace(/\*+|__/g,"").replace(/^\s*(?:[•\-–]|\d+[.)])\s+/,"").trim();}).filter(Boolean)[0]||"";
  expOpenModal();
  var v=function(id,val){var el=document.getElementById(id);if(el)el.value=val;};
  v("exp-dept",posivaDept());v("exp-kind","spent");
  var iso=typeof ntDateIso==="function"&&ntDateIso(o.date);if(iso)v("exp-date",iso);
  v("exp-period","");
  v("exp-desc",pick&&pick.line&&pick.line!==first?first.replace(/:$/,"")+": "+pick.line:first);
  if(pick){v("exp-amount",pick.amount);v("exp-currency",pick.currency);}
  v("exp-paidby","POSIVA");
  var listed=am.map(function(a){return a.currency+" "+a.amount.toLocaleString();}).filter(function(t,k,arr){return arr.indexOf(t)===k;});
  v("exp-note",listed.length>1?"Amounts in the update: "+listed.join(", "):"");
}
