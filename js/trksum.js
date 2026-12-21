/* ============================================================
   PROJECT TRACKER — running summary at the top of a project.
   Built from the timeline every time the project is shown, so it
   stays current as updates are added, edited or deleted. Two lists,
   newest first:
     Money        quotations, POs, invoices, payments, and any update
                  that talks about money (price, paying, free, deduct,
                  amounts like "Rp 692,640,000" or "2,5 M").
     What we did  meetings, site visits, deliveries, and updates whose
                  title says something happened (sent, received,
                  shipped, agreed, won...).
   Each line is the update's title, or the sentence of it that matters,
   and clicking it jumps to that update in the timeline.
   ============================================================ */

var TRK_SUM_MAX=5;          /* lines per list before "Show all" */
var TRK_SUM_OPEN={};        /* project id + list -> showing all */

var TRK_SUM_MONEY_TYPES=["Quotation","Purchase order","Invoice","Payment received"];
var TRK_SUM_DONE_TYPES=["Meeting","Site visit","Delivery"];
/* words and amounts that make an update a money one */
var TRK_SUM_MONEY_RE=new RegExp([
  "\\b(?:pay(?:s|ing|ment|ments)?|paid|repay\\w*|down\\s*-?payment|dp|unpaid|prepaid)\\b",
  "\\b(?:price[sd]?|pricing|cost(?:s|ing)?|costed|charge[sd]?|fees?|free(?:\\s+of\\s+charge)?|deduct\\w*|discount\\w*|refund\\w*|deposit\\w*|retention|budget\\w*|nego\\w*|credit\\s*note|compensat\\w*|penalt\\w*)\\b",
  "\\b(?:quot(?:e[sd]?|ation|ations)|invoic\\w*|po|purchase\\s*order|proforma|pi)\\b",
  "\\b(?:bayar\\w*|dibayar\\w*|pembayaran|harga|biaya|retensi|uang\\s*muka|tagihan)\\b",
  "\\b(?:rp|idr|usd|sgd|rmb|cny|eur|php|myr)\\b|[$€£¥]\\s?\\d",
  "\\b\\d{1,3}(?:[.,]\\d{3}){1,}(?:[.,]\\d+)?\\b",
  "\\b\\d+(?:[.,]\\d+)?\\s?(?:k|m|jt|juta|million|mio|bn|billion|miliar)\\b"
].join("|"),"i");
/* a title (or first line) that says something happened */
var TRK_SUM_DONE_RE=/\b(?:sent|send(?:ing)?|submit\w*|received|receive|ship(?:ped|ment|ping)?|arriv\w*|deliver\w*|agreed|accept\w*|approv\w*|confirm\w*|sign(?:ed)?|install\w*|commission\w*|won|win|lost|award\w*|ordered|ready|start\w*|finish\w*|complet\w*|endors\w*|hand(?:ed)?\s*over|handover|visit\w*|met|meeting|demo\w*|trial|cancel\w*|reject\w*|kirim\w*|terima\w*|diterima)\b/i;

/* the plain text of an update: no tables, no ** / __ marks, no bullets */
function trkSumPlain(s){
  return String(s||"").split(/\r?\n/).filter(function(l){return !/^\s*\|.*\|\s*$/.test(l);})
    .map(function(l){return l.replace(/^\s*(?:[•\-–]|\*(?=\s)|\d+[.)])\s+/,"").replace(/\*+|__/g,"").replace(/<br\s*\/?>/gi," ")
      .replace(/\s+/g," ").trim();})
    .filter(Boolean);
}
/* lines split further into sentences (a "." followed by a capital or a new clause) */
function trkSumSentences(s){
  var out=[];
  trkSumPlain(s).forEach(function(l){
    l.split(/(?<=[.!?;])\s+(?=[A-Z(])/).forEach(function(x){x=x.trim();if(x)out.push(x);});
  });
  return out;
}
function trkSumCut(s,n){
  s=String(s||"").trim();n=n||160;
  if(s.length<=n)return s;
  var c=s.slice(0,n),sp=c.lastIndexOf(" ");
  return (sp>n*0.6?c.slice(0,sp):c).replace(/[\s,;:.\-–]+$/,"")+"…";
}
/* "file name.pdf" -> "file name" */
function trkSumFile(a){return String((a&&a.name)||"").replace(/\.[a-z0-9]{2,5}$/i,"");}
/* total written in the update's price table, if any */
function trkSumTableTotal(details){
  var best=null;
  String(details||"").split(/\r?\n/).forEach(function(l){
    if(!/^\s*\|.*\|\s*$/.test(l))return;
    var cells=l.replace(/^\s*\||\|\s*$/g,"").split("|").map(function(c){return c.replace(/\*\*/g,"").trim();});
    var label=cells.filter(function(c){return /[a-z]/i.test(c);}).join(" ");
    if(!/\b(?:grand\s*total|total|jumlah)\b/i.test(label)||/\b(?:sub\s*-?\s*total|qty|quantity)\b/i.test(label))return;
    var amt=cells.slice().reverse().find(function(c){return /\d/.test(c)&&!/[a-z]{3,}/i.test(c.replace(/\b(?:rp|idr|usd|sgd|rmb)\b/ig,""));});
    if(amt)best={label:label,amount:amt};
  });
  return best;
}

/* One summary line for an update, or null when it isn't worth one.
   currency: the project's currency, for Payment received amounts. */
function trkSumLine(e,currency){
  var type=e.type||"Note",title=String(e.title||"").replace(/\s+/g," ").trim();
  var sents=trkSumSentences(e.details);
  var head=title||sents[0]||"";
  var isMoneyType=TRK_SUM_MONEY_TYPES.indexOf(type)>=0;
  var moneySents=sents.filter(function(s){return TRK_SUM_MONEY_RE.test(s);});
  var titleMoney=TRK_SUM_MONEY_RE.test(title);
  var money=isMoneyType||titleMoney||moneySents.length>0;
  var done=!money&&(TRK_SUM_DONE_TYPES.indexOf(type)>=0||(!!head&&TRK_SUM_DONE_RE.test(title||head)));
  if(!money&&!done)return null;

  var text="",sub="";
  if(money){
    var files=(e.attachments||[]).map(trkSumFile).filter(Boolean);
    var tot=trkSumTableTotal(e.details);
    if(type==="Payment received"){
      text=(e.amount!==null&&e.amount!==undefined&&!isNaN(e.amount))
        ?"Received "+Number(e.amount).toLocaleString()+(currency?" "+currency:""):"Payment received";
      sub=title||moneySents[0]||"";
    }else if(isMoneyType){
      text=title||(type==="Quotation"?"Quotation sent":type==="Purchase order"?"Purchase order":"Invoice");
      if(tot)sub=tot.label+": "+tot.amount;
      else if(!title&&files.length)sub=files[0]+(files.length>1?" (+"+(files.length-1)+" more)":"");
      else if(moneySents.length&&moneySents[0]!==text)sub=moneySents[0];
    }else{
      /* a note, email or chat that mentions money: its title, and the
         sentence(s) about the money underneath */
      text=titleMoney||!moneySents.length?head:(title||moneySents[0]);
      var rest=moneySents.filter(function(s){return s!==text;});
      sub=rest.slice(0,2).join(" ");
    }
  }else{
    text=head||type;
  }
  return {
    id:e._id,date:e.date||"",type:type,kind:money?"money":"done",
    text:trkSumCut(text,150),sub:sub&&sub!==text?trkSumCut(sub,220):""
  };
}

/* both lists for a project's updates (newest first, as the timeline) */
function trkSummaryItems(entries,currency){
  var r={money:[],done:[]};
  (entries||[]).forEach(function(e){
    var l=trkSumLine(e,currency);
    if(l)r[l.kind].push(l);
  });
  return r;
}

/* amounts in a line shown in bold */
function trkSumAmtHtml(s){
  return trkEsc(s).replace(/((?:\b(?:Rp|IDR|USD|SGD|RMB|EUR|PHP)\.?\s?|[$€£¥]\s?)?\b\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?\b(?:\s?(?:IDR|USD|SGD|RMB|EUR|PHP)\b)?|\b\d+(?:[.,]\d+)?\s?(?:M|jt|juta|million|k)\b|\b\d+(?:\.\d+)?\s?%)/g,"<b>$1</b>");
}
function trkSumShortDate(d){
  if(!d)return "";
  var dt=new Date(d+"T00:00:00");if(isNaN(dt))return trkEsc(d);
  var m=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][dt.getMonth()];
  var now=new Date();
  return dt.getDate()+" "+m+(dt.getFullYear()!==now.getFullYear()?" "+String(dt.getFullYear()).slice(2):"");
}
function trkSumListHtml(pid,key,label,items){
  if(!items.length)return "";
  var k=pid+":"+key,all=!!TRK_SUM_OPEN[k],shown=all?items:items.slice(0,TRK_SUM_MAX);
  return "<div class='trk-sum-grp trk-sum-"+key+"'><div class='trk-sum-lbl'>"+label+"</div>"+
    shown.map(function(l){
      return "<a href='#' class='trk-sum-li' onclick='return trkSumJump(event,\""+l.id+"\")'>"+
        "<span class='trk-sum-d'>"+trkSumShortDate(l.date)+"</span>"+
        "<span class='trk-sum-t'>"+trkSumAmtHtml(l.text)+
          (l.sub?"<span class='trk-sum-sub'>"+trkSumAmtHtml(l.sub)+"</span>":"")+"</span></a>";
    }).join("")+
    (items.length>TRK_SUM_MAX?"<button class='trk-sum-more' onclick='trkSumToggle(\""+k+"\")'>"+
      (all?"Show fewer":"Show all "+items.length)+"</button>":"")+
  "</div>";
}
/* the summary card for a project; empty when nothing qualifies */
function trkSummaryHtml(p){
  var it=trkSummaryItems(trkEntriesFor(p._id),p.currency);
  var body=trkSumListHtml(p._id,"money","Money",it.money)+trkSumListHtml(p._id,"done","What we've done",it.done);
  if(!body)return "";
  return "<div class='trk-sum'><div class='trk-sum-head'>Summary<span>updates itself from the timeline</span></div>"+body+"</div>";
}
function trkSumToggle(k){
  TRK_SUM_OPEN[k]=!TRK_SUM_OPEN[k];
  var sc=document.querySelector(".trk-panel")||document.scrollingElement,top=sc?sc.scrollTop:0;
  renderTracker();
  sc=document.querySelector(".trk-panel")||document.scrollingElement;
  if(sc)sc.scrollTop=top;
}
/* scroll to the update in the timeline and flash it */
function trkSumJump(ev,id){
  if(ev)ev.preventDefault();
  var el=document.getElementById("trk-e-"+id);
  if(!el)return false;
  el.scrollIntoView({behavior:"smooth",block:"center"});
  el.classList.remove("trk-e-flash");void el.offsetWidth;el.classList.add("trk-e-flash");
  return false;
}
