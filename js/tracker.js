/* ============================================================
   PROJECT TRACKER — upcoming / ongoing / future sales projects.
   Standalone tab: its own tables (tracker_projects, tracker_entries),
   lazy-loaded on first open. Each project moves through a sales
   pipeline (Enquiry → Quoted → Won / Lost)
   and carries a dated timeline of entries (meetings, quotations,
   calls…), each with PDF/Excel attachments in the shared
   "documents" storage bucket under tracker/.
   ============================================================ */

var TRK_PROJECTS=[],TRK_ENTRIES=[];
var TRK_CUST_DEFAULTS=[];    /* customer_defaults rows, for Add Project (js/autofill.js) */
var TRK_LOADED=false,TRK_MISSING=false;
var TRK_REVEAL=false;        /* opened from another page: scroll the list to TRK_SEL */
var TRK_SEL=null;            /* project id shown in detail view */
var TRK_EXPAND=false;        /* list view: selected project opened full page */
/* status chips are multi-select: an array of statuses, or ["stale"] alone */
/* Status chips: everything but Lost is on by default; Lost sits at
   the end, off until picked. */
var TRK_CHIP_ORDER=["Enquiry","Quoted","Other","Won","Lost"];
var TRK_FSTATUS_DEFAULT=["Enquiry","Quoted","Other","Won"];
var TRK_FSTATUS=TRK_FSTATUS_DEFAULT.slice(),TRK_FOFFICE="",TRK_FSOL="";
var TRK_SHOW_LOW=true;       /* Status menu's Low priority item: off hides waiting projects */
var TRK_Q="";                 /* list search box text */
var TRK_ATT=[];              /* entry-modal attachment staging */

/* Pipeline: Enquiry → Quoted → Won / Lost. (Negotiation and On hold
   were retired; legacy projects with those statuses still render.)
   "Other" is a project KIND more than a status: not customer related
   (internal tasks, admin, anything worth a dated timeline). It sits
   outside the pipeline — never derived from entries, never counted in
   the stats — and its filter chip only shows once one exists. */
var TRK_STATUSES=["Enquiry","Quoted","Won","Lost","Other"];
var TRK_ACTIVE_STATUSES=["Enquiry","Quoted"];
var TRK_CLOSED_STATUSES=["Won","Lost"];
var TRK_OFFICES=["China","Indonesia","Singapore"];

/* ===== converters ===== */
function dbToTrkP(r){return{_id:r.id,name:r.name||"",customer:r.customer||"",country:r.country||"",office:r.office||"",status:r.status||"Enquiry",payment:r.payment||"",solution:r.solution||"",products:Array.isArray(r.products)?r.products:[],estValue:(r.est_value===null||r.est_value===undefined)?null:Number(r.est_value),currency:r.currency||"USD",expectedDate:r.expected_date||"",expectedPeriod:r.expected_period||"",contactName:r.contact_name||"",contactPosition:r.contact_position||"",contactInfo:r.contact_info||"",extraContacts:Array.isArray(r.extra_contacts)?r.extra_contacts:[],notes:r.notes||"",nextFollowup:r.next_followup||"",lowPriority:!!r.low_priority,done:!!r.done,createdAt:r.created_at||""};}
/* low_priority is set only by its own toggle (never by the project form).
   extra_contacts (jsonb [{name,position,info}]) holds every contact after
   the first. All columns come from supabase/setup.sql. */
function trkPToDb(p){var r=trkPToDbBase(p);r.next_followup=p.nextFollowup||null;r.extra_contacts=(p.extraContacts&&p.extraContacts.length)?p.extraContacts:null;return r;}
function trkPToDbBase(p){return{name:p.name,customer:p.customer||null,country:p.country||null,office:p.office||null,status:p.status,payment:p.payment||null,solution:p.solution||null,products:p.products||[],est_value:(p.estValue===null||isNaN(p.estValue))?null:p.estValue,currency:p.currency||"USD",expected_date:p.expectedDate||null,expected_period:p.expectedPeriod||null,contact_name:p.contactName||null,contact_position:p.contactPosition||null,contact_info:p.contactInfo||null,notes:p.notes||null};}
function dbToTrkE(r){return{_id:r.id,projectId:r.project_id,date:r.entry_date||"",type:r.entry_type||"Note",title:r.title||"",details:r.details||"",attachments:Array.isArray(r.attachments)?r.attachments:[],amount:(r.amount===null||r.amount===undefined)?null:Number(r.amount),poId:r.po_entry_id||"",createdAt:r.created_at||""};}
/* amount received, shown next to a Payment received entry's type */
function trkAmtTag(e){
  if(e.type!=="Payment received"||e.amount===null||e.amount===undefined)return "";
  var p=TRK_PROJECTS.find(function(x){return x._id===e.projectId;});
  return " <span class='trk-amt'>"+trkEsc(Number(e.amount).toLocaleString())+" "+trkEsc((p&&p.currency)||"")+"</span>";
}
var TRK_PO_LINK=false; /* tracker_entries.po_entry_id exists */
function trkEToDb(e){var r={project_id:e.projectId,entry_date:e.date||null,entry_type:e.type,title:e.title||null,details:e.details||null,attachments:e.attachments||[],amount:((e.type==="Payment received"||e.type==="Purchase order")&&e.amount!==null&&e.amount!==undefined&&!isNaN(e.amount))?e.amount:null};
  /* which PO a payment, invoice or delivery is for; left out until the column exists (setup.sql) */
  if(TRK_PO_LINK)r.po_entry_id=/^(Payment received|Invoice|Delivery)$/.test(e.type)&&e.poId?e.poId:null;
  return r;}

/* ===== helpers ===== */
function trkEsc(s){return String(s===null||s===undefined?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}
/* Multi-line text with Tab indents kept: every 4 leading spaces (or a tab)
   shifts the line one step right, and wrapped text stays under it. An indented
   paragraph below a "1." / "•" line starts under that line's text */
/* "| a | b | c |" lines: a run of them is one table, the first line its heading
   (the PDF reader writes price tables like this). Empty or number-only first
   cells and amounts are kept in narrow, right-aligned columns. Pasted email
   tables add "^" (merged with the cell above) and <br> (a cell's second line, such as
   a part number, shown smaller after the first on the same line to save space). */
function trkIsTblLine(l){return /^\s*\|.*\|\s*$/.test(l);}
function trkTableHtml(rows){
  var cells=rows.map(function(l){return l.trim().slice(1,-1).split("|").map(function(c){return c.trim();});});
  var amt=function(c){return /^(?:\*\*)?(?:(?:US\$|S\$|\$|Rp\.?|€|£|¥|[A-Z]{3})\s*)?[\d.,]+(?:\*\*)?$/.test(c);};
  /* "^" = the cell above reaches down into this row (a pasted email table's merged cell) */
  var span=cells.map(function(r){return r.map(function(){return 1;});});
  cells.forEach(function(r,i){r.forEach(function(c,x){
    if(c!=="^"||!i)return;
    var y=i-1;while(y>0&&cells[y][x]==="^")y--;
    if(cells[y][x]!=="^")span[y][x]++;
  });});
  var td=function(c,tag,i,x){
    if(i&&c==="^")return "";
    var rs=span[i]&&span[i][x]>1?" rowspan='"+span[i][x]+"'":"",cl=amt(c)?"num":(rs?"mid":"");
    /* first cell drawn in a row whose first column is merged from above: not styled as the first column */
    if(!cl&&x&&cells[i].slice(0,x).every(function(o){return o==="^";}))cl="in";
    return "<"+tag+(cl?" class='"+cl+"'":"")+rs+">"+c.split(/\s*<br>\s*/i).map(function(p,n){return n?"<span class='sub'>"+fmtInline(trkEsc(p))+"</span>":fmtInline(trkEsc(p));}).join(" ")+"</"+tag+">";
  };
  /* a long table shows its first rows (and the totals) until "Show all" is pressed */
  var nb=cells.length-1,cut=TRK_TBL_FOLD;
  /* not in the middle of a merged cell */
  while(cut<nb&&cells[cut+1].some(function(c){return c==="^";}))cut++;
  var fold=nb>cut+4;
  return "<div class='txt-tbl-wrap"+(fold?" fold":"")+"'><table class='txt-tbl'><thead><tr>"+cells[0].map(function(c,x){return td(c,"th",0,x);}).join("")+"</tr></thead><tbody>"+
    cells.slice(1).map(function(r,j){
      var i=j+1,mo=fold&&j>=cut?" more":"";
      /* a total row ("|  | **TOTAL** | 1,000 |"): the bold label spans the empty cells before it */
      var k=0;while(k<r.length-1&&!r[k])k++;
      /* a group heading ("|  |  | **Printer ATB** |  |  |"): one bold line across the table */
      if(/^\*\*.*\*\*$/.test(r[k])&&r.every(function(c,j){return j===k||!c;}))return "<tr class='grp"+mo+"'><td colspan='"+r.length+"'>"+fmtInline(trkEsc(r[k]))+"</td></tr>";
      if(k>0&&k<r.length-1&&/^\*\*.*\*\*$/.test(r[k]))return "<tr class='tot'><td colspan='"+(k+1)+"'>"+fmtInline(trkEsc(r[k]))+"</td>"+r.slice(k+1).map(function(c,x){return td(c,"td",i,k+1+x);}).join("")+"</tr>";
      return "<tr"+(mo?" class='more'":"")+">"+r.map(function(c,x){return td(c,"td",i,x);}).join("")+"</tr>";
    }).join("")+"</tbody></table>"+(fold?"<button type='button' class='txt-tbl-more' onclick='trkTblFold(this,event)'>Show all "+nb+" rows</button>":"")+"</div>";
}
var TRK_TBL_FOLD=10;
function trkTblFold(b,e){
  if(e){e.stopPropagation();e.preventDefault();}
  var w=b.parentNode,open=w.classList.toggle("open");
  b.textContent=open?"Show less":"Show all "+w.querySelectorAll("tbody tr").length+" rows";
}
function trkLines(s){
  var src=fmtSpan(s).split("\n"),out=[];
  for(var i=0;i<src.length;){
    if(trkIsTblLine(src[i])&&i+1<src.length&&trkIsTblLine(src[i+1])){
      var j=i;while(j<src.length&&trkIsTblLine(src[j]))j++;
      out.push({tbl:src.slice(i,j)});i=j;
    }else out.push(src[i++]);
  }
  var li=[]; // the list lines above, by level
  return out.map(function(l){
    if(l&&l.tbl){li=[];return trkTableHtml(l.tbl);}
    var ind=/^[ \t]*/.exec(l)[0],lv=Math.ceil(ind.replace(/\t/g,"    ").length/4),t=l.slice(ind.length);
    // "a." / "b)" sub-points typed without an indent still sit under the numbered point above
    if(!lv&&/^[a-z][.)]\s/.test(t))lv=1;
    var st=lv?" style='padding-left:"+(lv*1.6)+"em'":"";
    // "1." / "•" / "a)" lines hang, so wrapped text lines up under the text like in an
    // email; a bold or sized number has its marks in front ("**3. Title**" or "**3.** Title")
    var mk=/^((?:\*\*|__|\*(?!\s)|\{[tsmlxh]\|)*)([•●▪◦‣]|\d+[.)]|[a-z][.)])((?:\*\*|__|\*|\|[tsmlxh]\})*)\s+(\S[^]*)$/.exec(t);
    if(mk){
      // a bigger number needs a wider column
      var sz=/\{([tsmlxh])\|/.exec(mk[1]),f=sz?{t:1,s:1,m:1.15,l:1.3,x:1.72,h:2}[sz[1]]:1;
      li.length=lv;li[lv]=f;
      var end=(mk[1].match(/\*\*|__|\*|\{[tsmlxh]\|/g)||[]).reverse().map(function(x){return x.charAt(0)==="{"?"|"+x.charAt(1)+"}":x;}).join("");
      return "<div class='txt-ln txt-li'"+st+"><span class='txt-mk'"+(f>1?" style='min-width:calc(var(--li-mk) * "+f+")'":"")+">"+fmtInline(trkEsc(mk[1]+mk[2]+end))+"</span><span>"+fmtInline(trkEsc((mk[3]?"":mk[1])+mk[4]))+"</span></div>";
    }
    if(!lv&&t)li=[];
    if(lv&&t){
      for(var k=Math.min(lv,li.length)-1;k>=0&&!li[k];)k--;
      if(k>=0)st=" style='padding-left:calc(var(--li-in) + var(--li-mk) * "+li[k]+" + var(--li-gap) + "+((lv-1)*1.6).toFixed(1)+"em)'";
    }
    return "<div class='txt-ln'"+st+">"+(t?fmtInline(trkEsc(t)):"&nbsp;")+"</div>";
  }).join("");
}
var TRK_MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function trkFmtDate(d){
  if(!d)return"";
  var dt=new Date(String(d).slice(0,10)+"T00:00:00");
  if(isNaN(dt))return d;
  return dt.getDate()+" "+TRK_MONTHS[dt.getMonth()]+" "+dt.getFullYear();
}
/* ===== expected close periods =====
   Stored as "2026-Q3" or "2026-12" in expected_period; expected_date
   is kept at the period's LAST day so overdue checks keep working.
   Projects saved before periods existed may have only a date. */
var TRK_Q_END={Q1:"03-31",Q2:"06-30",Q3:"09-30",Q4:"12-31"};
function trkPeriodEnd(per){
  var m=/^(\d{4})-(Q[1-4])$/.exec(per);
  if(m)return m[1]+"-"+TRK_Q_END[m[2]];
  m=/^(\d{4})-(\d{2})$/.exec(per);
  if(m)return m[1]+"-"+m[2]+"-"+("0"+new Date(+m[1],+m[2],0).getDate()).slice(-2);
  return"";
}
function trkPeriodLabel(p){
  var m=/^(\d{4})-(Q[1-4])$/.exec(p.expectedPeriod||"");
  if(m)return m[2]+" "+m[1];
  m=/^(\d{4})-(\d{2})$/.exec(p.expectedPeriod||"");
  if(m)return TRK_MONTHS[+m[2]-1]+" "+m[1];
  return p.expectedDate?trkFmtDate(p.expectedDate):"";
}
function trkStatusSlug(s){
  return {"Enquiry":"enquiry","Quoted":"quoted","Negotiation":"negotiation","Won":"won","Lost":"lost","On hold":"onhold","Other":"other"}[s]||"enquiry";
}
function trkStatusBadge(s){
  return "<span class='trk-badge trk-s-"+trkStatusSlug(s)+"'>"+trkEsc(s)+"</span>";
}
/* Payment progress badge, shown on Won projects only. An unset value
   means nothing has been received yet. */
var TRK_PAYMENTS=["Not paid","Partially paid","Fully paid"];
function trkPaymentBadge(p){
  if(p.status!=="Won")return"";
  var pay=p.payment||"Not paid";
  var slug={"Not paid":"not","Partially paid":"partial","Fully paid":"paid"}[pay]||"not";
  return " <span class='trk-badge trk-pay-"+slug+"'>"+trkEsc(pay)+"</span>"+
    (trkIsDelivered(p)?" <span class='trk-badge trk-delivered'>&#128666; Delivered</span>":"");
}
/* Delivered = the timeline has a "Delivery" entry (deleting it undoes it).
   A project with several POs needs one for each. */
function trkIsDelivered(p){
  if(!p._id)return false;
  var n=TRK_ENTRIES.filter(function(e){return e.projectId===p._id&&e.type==="Delivery";}).length;
  return n>0&&n>=trkValuedPos(p._id).length;
}
/* Done = nothing left to do. Set by hand with the Done switch (done column). */
function trkIsDone(p){return !!(p&&p.done);}
/* ===== solution / product-type tag =====
   One small tag saying WHAT the project is about — Custom (printers),
   Posiva, Fire fighting… Free text with type-ahead so a new category
   needs no code change: the known ones get a curated dot color, any
   new one a stable hashed hue (same trick as the country colors). */
var TRK_SOLUTIONS=["Custom","Posiva","Fire fighting","Automotive","Others"];
/* headings shown as the company logo: one for light, one for dark theme */
var TRK_SOL_LOGO={"Custom":"custom","Posiva":"posiva","Fire fighting":"citra-fire-band","Automotive":"automotive-band"};
/* logos with two lines or bars need more height to stay readable */
var TRK_SOL_TALL={"Fire fighting":1,"Automotive":1};
function trkSolLogo(x){
  var k=TRK_SOL_LOGO[x],a=trkEsc(x),c="trk-band2-logo"+(TRK_SOL_TALL[x]?" trk-band2-logo-tall":"");
  return "<img class='"+c+" trk-logo-light' src='icons/co/"+k+".png' alt='"+a+"'>"+
    "<img class='"+c+" trk-logo-dark' src='icons/co/"+k+"-dark.png' alt='"+a+"'>";
}
var TRK_SOLUTION_COLORS={
  "Custom":"#1d4ed8",        /* blue */
  "Posiva":"#7c3aed",        /* violet */
  "Fire fighting":"#dc2626", /* red, obviously */
  "Automotive":"#d97706",    /* amber — workshop equipment */
  "Others":"#6b7280"         /* gray — the catch-all bucket */
};
function trkSolutionColor(s){
  if(TRK_SOLUTION_COLORS[s])return TRK_SOLUTION_COLORS[s];
  var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;
  return "hsl("+(h%360)+",60%,45%)";
}
function trkSolutionBadge(p){
  if(!p.solution)return"";
  return "<span class='trk-badge trk-sol'><span class='trk-sol-dot' style='background:"+trkSolutionColor(p.solution)+"'></span>"+trkEsc(p.solution)+"</span>";
}
/* Suggestion vocabulary: the seed list plus anything already tagged. */
function trkSolutionValues(){
  var seen={},out=[];
  TRK_SOLUTIONS.concat(TRK_PROJECTS.map(function(p){return p.solution;})).forEach(function(v){
    v=String(v||"").trim();
    if(v&&!seen[v.toLowerCase()]){seen[v.toLowerCase()]=1;out.push(v);}
  });
  return out.sort(trkAlpha);
}
function trkTypeSlug(t){
  return {"Meeting":"meeting","Quotation":"quotation","Purchase order":"po","Invoice":"invoice","Payment received":"payment","Call":"call","Email":"email","WhatsApp":"whatsapp","Site visit":"site","Delivery":"delivery","Note":"note"}[t]||"note";
}
function trkTypeBadge(t){return "<span class='trk-badge trk-type trk-t-"+trkTypeSlug(t)+"'>"+trkEsc(t)+"</span>";}
function trkValueHtml(p){
  if(p.estValue===null)return"";
  var usd=(p.currency!=="USD"&&typeof fxUsdText==="function")?fxUsdText(p.estValue,p.currency):"";
  return "<span class='trk-value'>"+p.estValue.toLocaleString()+" "+trkEsc(p.currency)+"</span>"+(usd?" <span class='trk-value-usd'>"+usd+"</span>":"");
}
/* money received so far (sum of Payment received amounts) and what is left
   of the project's value; empty when nothing has been paid and it isn't won */
function trkPaidSum(p){
  return trkEntriesFor(p._id).filter(function(e){return e.type==="Payment received"&&e.amount!==null&&e.amount!==undefined;})
    .reduce(function(n,e){return n+Number(e.amount);},0);
}
function trkReceivedHtml(p){
  var paid=trkPaidSum(p);
  if(!paid&&p.status!=="Won")return"";
  return "<span class='trk-value'>"+paid.toLocaleString()+" "+trkEsc(p.currency)+"</span>";
}
function trkLeftHtml(p){
  var paid=trkPaidSum(p);
  if(!paid&&p.status!=="Won")return"";
  if(p.estValue===null)return "<span class='trk-tx trk-tx-dim'>Add the project value to see this</span>";
  var left=p.estValue-paid;
  if(left<=0.005||p.payment==="Fully paid")return "<span class='trk-tx trk-tx-won'>Fully paid</span>";
  var usd=(p.currency!=="USD"&&typeof fxUsdText==="function")?fxUsdText(left,p.currency):"";
  return "<span class='trk-left'>"+left.toLocaleString()+" "+trkEsc(p.currency)+"</span>"+(usd?" <span class='trk-value-usd'>"+usd+"</span>":"")+
    "<div class='trk-value-usd'>"+Math.round(paid/p.estValue*100)+"% paid</div>";
}
/* ===== the project's POs, each with what has been paid of it =====
   A Purchase order entry counts once it has a PO value, so a PO kept only
   for reference (the end customer's PO to our partner) stays out. A payment
   goes to the PO picked on it; without one it fills the oldest PO first. */
function trkValuedPos(pid,exceptId){
  return trkEntriesFor(pid).filter(function(e){return e.type==="Purchase order"&&e._id!==exceptId&&Number(e.amount)>0;}).reverse();
}
function trkPoList(p){
  var L=trkValuedPos(p._id).map(function(e){return {e:e,value:Number(e.amount),paid:0};});
  if(!L.length)return L;
  var loose=0;
  trkEntriesFor(p._id).forEach(function(e){
    if(e.type!=="Payment received"||e.amount===null||e.amount===undefined)return;
    var x=e.poId&&L.find(function(y){return y.e._id===e.poId;});
    if(x)x.paid+=Number(e.amount);else loose+=Number(e.amount);
  });
  L.forEach(function(x){
    var t=Math.min(loose,Math.max(0,x.value-x.paid));
    x.paid+=t;loose-=t;
  });
  /* received more than all the POs together: keep it visible on the last one */
  if(loose>0.005)L[L.length-1].paid+=loose;
  L.forEach(function(x){
    x.left=Math.max(0,x.value-x.paid);
    x.status=p.payment==="Fully paid"||x.left<=0.005?"Fully paid":x.paid>0?"Partially paid":"Not paid";
    if(x.status==="Fully paid")x.left=0;
  });
  return L;
}
/* short names for a project's POs, by entry id: "1st PO", "2nd PO (additional
   work)". A short title that says what was ordered goes in the brackets. Lines
   that are parts of one PO (same PO number, one per store) keep their titles. */
function trkPoNames(pos){
  var no=pos.map(function(e){var m=String(e.title||"").match(/\bPO\s*(?:no\.?|#)?\s*:?\s*([\w\/.\-]*\d[\w\/.\-]*)/i);return m?m[1].toLowerCase():"";});
  var onePo=pos.length>1&&!!no[0]&&no.every(function(n){return n===no[0];});
  var out={};
  pos.forEach(function(e,i){
    var t=String(e.title||"").trim(),n=i+1;
    if(onePo){out[e._id]=t;return;}
    var th=n%100>10&&n%100<14?"th":["th","st","nd","rd"][n%10]||"th";
    /* "addtional" is a common typo */
    var what=/\badd?i?tion\w*|\bextra\s+work|\btambah/i.test(t)?"additional work":t&&t.length<=40&&!/\bP\.?O\b|purchase\s*order/i.test(t)?t:"";
    out[e._id]=n+th+" PO"+(what?" ("+what+")":"");
  });
  return out;
}
/* when a PO's goods arrived or should arrive: a Delivery entry picked for that
   PO, else an "Estimated delivery: 21 Jan 2027" line in the PO's own details */
function trkPoDelivery(e){
  var d=trkEntriesFor(e.projectId).find(function(x){return x.type==="Delivery"&&x.poId===e._id;});
  if(d)return {done:true,text:trkFmtDate(d.date)};
  var m=/^[ \t]*(?:estimated|est\.?|expected)[ \t]+delivery(?:[ \t]+date)?[ \t]*:[ \t]*(\S.*?)[ \t]*$/im.exec(fmtNoSize(e.details));
  return m?{done:false,text:/^\d{4}-\d{2}-\d{2}$/.test(m[1])?trkFmtDate(m[1]):m[1]}:null;
}
/* shown under the money figures when the project has more than one PO */
function trkPoListHtml(p){
  var L=trkPoList(p);
  if(L.length<2)return "";
  var names=trkPoNames(L.map(function(x){return x.e;}));
  var money=function(v){
    var usd=(p.currency!=="USD"&&typeof fxUsdText==="function")?fxUsdText(v,p.currency):"";
    return "<b>"+v.toLocaleString()+" "+trkEsc(p.currency)+"</b>"+(usd?"<small>"+usd+"</small>":"");
  };
  /* the Delivery column only shows once a PO has a delivery date */
  var dl=L.map(function(x){return trkPoDelivery(x.e);}),hasDl=dl.some(Boolean);
  var dlCell=function(d){return "<div data-l='Delivery'>"+(d?(d.done?"<span class='trk-tx trk-tx-won'>Delivered</span>":"<span class='trk-tx trk-tx-dim'>Estimated</span>")+"<small class='trk-pos-dl'>"+trkEsc(d.text)+"</small>":"<span class='trk-tx-dim'>No date yet</span>")+"</div>";};
  return "<div class='trk-pos"+(hasDl?" has-dl":"")+"'><div class='trk-pos-h'><span>Purchase orders</span>"+(hasDl?"<span>Delivery</span>":"")+"<span>PO value</span><span>Received</span><span>Left to pay</span><span>Payment</span></div>"+
    L.map(function(x,i){
      var ps={"Not paid":"not","Partially paid":"partial","Fully paid":"paid"}[x.status];
      return "<div class='trk-pos-r'><div class='trk-pos-n' title='"+trkEsc(x.e.title)+"'><b>"+trkEsc(names[x.e._id])+"</b><small>"+trkFmtDate(x.e.date)+"</small></div>"+(hasDl?dlCell(dl[i]):"")+
        "<div data-l='PO value'>"+money(x.value)+"</div>"+
        "<div data-l='Received'>"+(x.paid?money(x.paid):"<span class='trk-tx-dim'>None yet</span>")+"</div>"+
        "<div data-l='Left to pay'>"+(x.left?money(x.left):"<span class='trk-tx-dim'>Nothing</span>")+"</div>"+
        "<div data-l='Payment'><span class='trk-tx trk-pay-tx-"+ps+"'>"+x.status+"</span>"+
          (x.status==="Partially paid"?"<small>"+Math.round(x.paid/x.value*100)+"% paid</small>":"")+"</div></div>";
    }).join("")+"</div>";
}
/* Newest entry per project id, in one pass over the entries. Keeps the
   entry's created_at alongside its date so two entries on the same day
   can still be ordered by which was logged last. */
function trkLastActivityMap(){
  var m={};
  TRK_ENTRIES.forEach(function(e){
    var k={d:e.date||"",c:e.createdAt||""};
    var cur=m[e.projectId];
    if(!cur||k.d>cur.d||(k.d===cur.d&&k.c>cur.c))m[e.projectId]=k;
  });
  return m;
}
/* ===== follow-up reminder =====
   Only for projects still waiting on us (Enquiry, Quoted, Others, or Won
   but not fully paid):
   - a "next follow-up" date, when set, decides: due once that day
     arrives, quietly scheduled before. Any entry dated on/after it
     counts as the follow-up done, so it then stops applying.
   - otherwise the project goes "quiet" once its newest entry is 14+
     days old.
   Returns null when nothing applies, else {due,kind,days,date}. */
var TRK_STALE_DAYS=14;
function trkDaysBetween(a,b){return Math.round((new Date(b+"T00:00:00")-new Date(a+"T00:00:00"))/864e5);}
function trkToday(){var d=new Date();return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2);}
function trkLastDate(p,act){
  var a=(act||trkLastActivityMap())[p._id];
  return a?a.d:(p.createdAt||"").slice(0,10);
}
/* the follow-up date still in force (blank once an entry covers it) */
function trkActiveFollowup(p,act){
  var f=p.nextFollowup;
  if(!f)return"";
  var last=trkLastDate(p,act);
  return last&&last>=f?"":f;
}
function trkIsOpen(p){
  return TRK_ACTIVE_STATUSES.indexOf(p.status)>-1||p.status==="Other"||(p.status==="Won"&&p.payment!=="Fully paid");
}
function trkFollow(p,act){
  /* low priority = just waiting on them: no automatic Quiet reminder, and the
     follow-up date from before is taken off when it is switched on
     (trkToggleLow), so only a date set after that reminds */
  if(!trkIsOpen(p)||trkIsDone(p))return null;
  var today=trkToday(),f=trkActiveFollowup(p,act);
  if(f){
    var late=trkDaysBetween(f,today);
    return {due:late>=0,kind:"followup",days:late,date:f};
  }
  if(p.lowPriority)return null;
  var last=trkLastDate(p,act);
  if(!last)return null;
  var days=trkDaysBetween(last,today);
  return days>=TRK_STALE_DAYS?{due:true,kind:"quiet",days:days,date:last}:null;
}
function trkFollowDue(p,act){var f=trkFollow(p,act);return f&&f.due?f:null;}
/* simple style: status, payment and follow-up as plain coloured text */
function trkStatusText(p){
  var sl=trkStatusSlug(p.status),h="<span class='trk-tx trk-tx-"+sl+"'>"+trkEsc(p.status)+"</span>";
  if(p.status==="Won"){
    var pay=p.payment||"Not paid",ps={"Not paid":"not","Partially paid":"partial","Fully paid":"paid"}[pay]||"not";
    h+="<div class='trk-tx-pay trk-pay-tx-"+ps+"'>"+trkEsc(pay)+(trkIsDelivered(p)?" &middot; delivered":"")+"</div>";
  }
  return h;
}
/* one line of coloured text: status · payment · follow-up (panel and full page) */
function trkStatusLine(p,act){
  var fu=trkFollowText(trkFollow(p,act));
  return [p.done?"<span class='trk-tx trk-tx-won'>Done</span>":trkStatusText(p).replace("<div class='trk-tx-pay","<span class='trk-pn-dot'>&middot;</span><span class='trk-tx-pay").replace(/<\/div>$/,"</span>"),
    fu,(!p.done&&p.lowPriority?"<span class='trk-tx trk-tx-dim'>Low priority</span>":"")].filter(Boolean).join("<span class='trk-pn-dot'>&middot;</span>");
}
function trkFollowText(f){
  if(!f)return"";
  if(f.kind==="quiet")return "<span class='trk-tx "+(f.days>=30?"trk-tx-lost":"trk-tx-onhold")+"' title='No timeline entry for "+f.days+" days'>Quiet "+f.days+" day"+(f.days===1?"":"s")+"</span>";
  var nice=trkFmtDate(f.date).replace(/ \d{4}$/,"");
  if(!f.due)return "<span class='trk-tx trk-tx-dim' title='Next follow-up "+trkFmtDate(f.date)+"'>Follow up "+nice+"</span>";
  if(f.days===0)return "<span class='trk-tx trk-tx-onhold'>Follow up today</span>";
  return "<span class='trk-tx trk-tx-lost' title='Follow-up was planned for "+trkFmtDate(f.date)+"'>Overdue "+f.days+" day"+(f.days===1?"":"s")+"</span>";
}
function trkFollowBadge(f){
  if(!f)return"";
  if(f.kind==="quiet")
    return "<span class='trk-badge trk-stale"+(f.days>=30?" trk-stale-hot":"")+"' title='No timeline entry for "+f.days+" days'>&#9200; Quiet "+f.days+"d</span>";
  var nice=trkFmtDate(f.date).replace(/ \d{4}$/,"");
  if(!f.due)return "<span class='trk-badge trk-fu' title='Next follow-up "+trkFmtDate(f.date)+"'>&#128197; Follow up "+nice+"</span>";
  if(f.days===0)return "<span class='trk-badge trk-stale' title='Follow-up planned for today'>&#9200; Follow up today</span>";
  return "<span class='trk-badge trk-stale trk-stale-hot' title='Follow-up was planned for "+trkFmtDate(f.date)+"'>&#9200; Follow-up overdue "+f.days+"d</span>";
}
/* ===== low priority =====
   For deals where we're just waiting on the customer: the project
   sinks to the bottom and gets no Quiet nag. Switching it on takes off
   the follow-up date it had (with Undo), so it never turns "Overdue" by
   itself; a date set while it is low priority shows and reminds. One
   click on/off, from the panel or the full page. */
/* hourglass icon (the sleep emoji rendered as a blurry squiggle) */
/* fold state of the Low priority / Done sections — folded by default */
var TRK_SEC_OPEN=(function(){try{return {low:localStorage.getItem("cpd_trk_low_open")==="1",done:localStorage.getItem("cpd_trk_done_open")==="1"};}catch(e){return {low:false,done:false};}})();
function trkToggleSection(kind){
  TRK_SEC_OPEN[kind]=!TRK_SEC_OPEN[kind];
  try{localStorage.setItem("cpd_trk_"+kind+"_open",TRK_SEC_OPEN[kind]?"1":"0");}catch(e){}
  renderTracker();
}
var TRK_LOW_ICO="<svg class='trk-low-ico' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M6 2h12M6 22h12M7 2v4l5 6-5 6v4M17 2v4l-5 6 5 6v4'/></svg>";
function trkLowBadge(){return "<span class='trk-badge trk-low' title='Low priority — just waiting; follow-up dates still show'>"+TRK_LOW_ICO+"Low priority</span>";}
/* an on/off switch with a one-line explanation, so it reads as a
   setting rather than a stray link */
var TRK_DONE_ICO="<span class='trk-done-ico'>&#10003;</span>";
function trkDoneBadge(){return "<span class='trk-badge trk-done-b'>"+TRK_DONE_ICO+"Done</span>";}
function trkLowBtn(p){
  return "<div class='trk-sw-row'>"+trkLowSw(p)+
    "<button class='trk-low-sw trk-done-sw"+(p.done?" on":"")+"' role='switch' aria-checked='"+(p.done?"true":"false")+"' onclick='trkToggleDone(\""+p._id+"\")'>"+
      "<span class='trk-low-knob'></span>"+
      "<span class='trk-low-txt'><strong>"+TRK_DONE_ICO+"Done</strong>"+
        "<small>"+(p.done?"Finished &mdash; moved to the Done section":"Nothing left to do? Move it to the Done section")+"</small></span>"+
    "</button></div>";
}
async function trkToggleDone(id){
  var p=TRK_PROJECTS.find(function(x){return x._id===id;});
  if(!p)return;
  var v=!p.done;
  showLoad("Saving...");
  try{
    var r=await fetch(SB_URL+"/rest/v1/tracker_projects?id=eq."+p._id,{method:"PATCH",headers:sbH(),body:JSON.stringify({done:v})});
    if(!r.ok)throw new Error("HTTP "+r.status);
    p.done=v;
  }catch(err){hideLoad();alert("Save failed: "+err.message);return;}
  hideLoad();
  renderTracker();
}
function trkLowSw(p){
  return "<button class='trk-low-sw"+(p.lowPriority?" on":"")+"' role='switch' aria-checked='"+(p.lowPriority?"true":"false")+"' onclick='trkToggleLow(\""+p._id+"\")'>"+
    "<span class='trk-low-knob'></span>"+
    "<span class='trk-low-txt'><strong>"+TRK_LOW_ICO+"Low priority</strong>"+
      "<small>"+(p.lowPriority?"Waiting on them &mdash; kept at the bottom, reminds you only if you set a follow-up date":"Just waiting? Move it to the bottom, no reminders unless you set a follow-up date")+"</small></span>"+
  "</button>";
}
async function trkToggleLow(id){
  var p=TRK_PROJECTS.find(function(x){return x._id===id;});
  if(!p)return;
  var v=!p.lowPriority,old=v?p.nextFollowup:"",row={low_priority:v};
  if(old)row.next_followup=null;
  var active=old?trkActiveFollowup(p):"";
  showLoad("Saving...");
  try{
    var r=await fetch(SB_URL+"/rest/v1/tracker_projects?id=eq."+p._id,{method:"PATCH",headers:sbH(),body:JSON.stringify(row)});
    if(!r.ok)throw new Error("HTTP "+r.status);
    p.lowPriority=v;if(old)p.nextFollowup="";
  }catch(err){hideLoad();alert("Save failed: "+err.message);return;}
  hideLoad();
  renderTracker();
  /* only worth saying when a reminder was really taken off */
  if(active)showUndoToast("Follow-up "+trkFmtDate(active)+" removed",async function(){
    try{
      var u=await fetch(SB_URL+"/rest/v1/tracker_projects?id=eq."+p._id,{method:"PATCH",headers:sbH(),body:JSON.stringify({next_followup:active})});
      if(!u.ok)throw new Error("HTTP "+u.status);
      p.nextFollowup=active;renderContent();
    }catch(err){alert("Couldn't put the follow-up date back: "+err.message);}
  });
}
function trkEntriesFor(pid){
  return TRK_ENTRIES.filter(function(e){return e.projectId===pid;})
    .sort(function(a,b){
      var d=(b.date||"").localeCompare(a.date||"");
      return d!==0?d:(b.createdAt||"").localeCompare(a.createdAt||"");
    });
}
/* Flag only when we can actually draw one (hand-drawn SVG or a known
   ISO code for the CDN fallback) — the generic "?" placeholder looks
   broken next to unrecognized country names. */
/* round country flag in front of a list row (Today, Project Tracker); a
   plain circle when there is no country, so names stay lined up */
function trkFlagLead(country){
  var f=country?trkFlag(country,30):"";
  return "<span class='row-flag'"+(country?" title='"+trkEsc(country)+"'":"")+">"+(f||"<span class='row-flag-none'></span>")+"</span>";
}
function trkFlag(country,size){
  if(typeof FLAGS!=="undefined"&&FLAGS[country])return flagImg(country,size);
  if(typeof countryCode==="function"&&countryCode(country))return flagImg(country,size);
  return"";
}

/* ===== per-country colors (Customer Base boxes) =====
   Curated colors for the main markets — aligned with the office badge
   colors where country and office coincide — plus a stable hashed hue
   for any new country, so color coding needs no upkeep. */
var TRK_COUNTRY_COLORS={
  "China":"#b91c1c",        /* red — matches China office */
  "Indonesia":"#b45309",    /* gold — matches Indonesia office */
  "Singapore":"#1d4ed8",    /* blue — matches Singapore office */
  "Philippines":"#0d9488",  /* teal */
  "Bangladesh":"#15803d",   /* green */
  "India":"#ea580c",        /* orange */
  "Thailand":"#7c3aed",     /* violet */
  "Vietnam":"#0891b2",      /* cyan */
  "Malaysia":"#4f46e5",     /* indigo */
  "Italy":"#16a34a"         /* green */
};
function trkCountryColor(country){
  var c=String(country||"").trim();
  if(!c)return "#667085";
  if(TRK_COUNTRY_COLORS.hasOwnProperty(c))return TRK_COUNTRY_COLORS[c];
  var h=0;for(var i=0;i<c.length;i++)h=(h*31+c.charCodeAt(i))%360;
  return "hsl("+h+",55%,40%)";
}

/* ===== title date suffix =====
   Cards show "Name — 7 Sep 2026" using the project's earliest entry
   date (fallback: creation date), unless the name already contains a
   date of its own. */
var TRK_DATE_IN_NAME=/\d{1,2}\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\d{4}-\d{2}|\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}/i;
function trkFirstDate(p){
  var d=null;
  TRK_ENTRIES.forEach(function(e){
    if(e.projectId===p._id&&e.date&&(!d||e.date<d))d=e.date;
  });
  return d||(p.createdAt||"").slice(0,10);
}
function trkDisplayName(p){return trkEsc(p.name);}
/* The project's own start date, shown beside customer and country. Blank
   when the name already spells a date out, so it is never said twice. */
function trkProjectDate(p){
  if(TRK_DATE_IN_NAME.test(p.name))return"";
  var d=trkFirstDate(p);
  return d?trkFmtDate(d):"";
}
function trkFileIcon(name){
  var n=String(name||"").toLowerCase();
  if(/\.(xls|xlsx|xlsm|csv)$/.test(n))return "&#128202;";   /* 📊 */
  if(/\.pdf$/.test(n))return "&#128196;";                    /* 📄 */
  if(/\.(png|jpe?g|gif|webp)$/.test(n))return "&#128247;";   /* 📷 */
  return "&#128206;";                                        /* 📎 */
}

/* Attachment chip: a coloured file-type tag (PDF red, Excel green, image
   blue, Word indigo) on a tinted chip, so files stand out from the notes.
   Older attachments can have a bare name, so the URL's extension is the
   fallback. */
function trkFileKind(name,url){
  var n=String(name||"").toLowerCase(),u=String(url||"").toLowerCase().split(/[?#]/)[0];
  var t=/\.[a-z0-9]+$/.test(n)?n:u;
  if(/\.(xls|xlsx|xlsm|csv)$/.test(t))return{k:"xls",l:/\.csv$/.test(t)?"CSV":"XLS"};
  if(/\.pdf$/.test(t))return{k:"pdf",l:"PDF"};
  if(/\.(png|jpe?g|gif|webp)$/.test(t))return{k:"img",l:"IMG"};
  if(/\.(doc|docx)$/.test(t))return{k:"doc",l:"DOC"};
  return{k:"other",l:"FILE"};
}
function trkAttHtml(a){
  var f=trkFileKind(a.name,a.url);
  return "<a class='trk-att trk-att-"+f.k+"' href='"+trkEsc(a.url)+"' data-name='"+trkEsc(a.name)+"' title='"+trkEsc(a.name)+"' onclick='return trkViewFile(this)'>"+
    "<span class='trk-att-tag'>"+f.l+"</span><span class='trk-att-name'>"+trkEsc(a.name)+"</span></a>";
}

/* Insert that surfaces the server's reason on failure — a bare "insert
   failed" told the user nothing when a column was missing. */
async function trkInsert(table,row){
  var r=await fetch(SB_URL+"/rest/v1/"+table,{method:"POST",headers:sbH(),body:JSON.stringify(row)});
  if(!r.ok){
    var detail="";try{detail=(await r.text()).slice(0,300);}catch(e){}
    throw new Error("HTTP "+r.status+(detail?" — "+detail:""));
  }
  return r.json();
}

/* ===== data load (lazy, on first tab open) ===== */
async function trkLoad(force){
  if(TRK_LOADED&&!force)return true;
  var res=await Promise.all([sbGet("tracker_projects"),sbGet("tracker_entries"),
    /* optional: without it Add Project still guesses from past records */
    sbGet("customer_defaults").catch(function(){return null;})]);
  if(!res[0]||!res[1]){TRK_MISSING=true;return false;}
  TRK_MISSING=false;
  TRK_PROJECTS=res[0].map(dbToTrkP);
  TRK_ENTRIES=res[1].map(dbToTrkE);
  TRK_PO_LINK=res[1].some(function(r){return "po_entry_id" in r;});
  TRK_CUST_DEFAULTS=res[2]||[];
  cbSetShortNames(TRK_CUST_DEFAULTS);
  TRK_LOADED=true;
  return true;
}

/* ===== stats (replaces the customer stat row while on this tab) ===== */
function trkRenderStats(){
  var el=document.getElementById("stats");
  if(!el)return;
  var active=TRK_PROJECTS.filter(function(p){return TRK_ACTIVE_STATUSES.indexOf(p.status)>-1;});
  var quoted=TRK_PROJECTS.filter(function(p){return p.status==="Quoted";}).length;
  var won=TRK_PROJECTS.filter(function(p){return p.status==="Won";});
  var wonVal=0;
  won.forEach(function(p){
    if(p.estValue===null)return;
    var v=(typeof fxToUSD==="function")?fxToUSD(p.estValue,p.currency):(p.currency==="USD"?p.estValue:null);
    if(v!==null)wonVal+=v;
  });
  el.innerHTML=
    "<div class='stat'><div class='stat-label'>Active projects</div><div class='stat-value'>"+active.length+"</div><div class='stat-sub'>enquiry &rarr; quoted</div></div>"+
    "<div class='stat'><div class='stat-label'>Quotes outstanding</div><div class='stat-value'>"+quoted+"</div><div class='stat-sub'>waiting on customer</div></div>"+
    "<div class='stat'><div class='stat-label'>Won</div><div class='stat-value'>"+won.length+"</div><div class='stat-sub'>"+(wonVal?(typeof fxFormatUSD==="function"?fxFormatUSD(wonVal):"$"+wonVal.toLocaleString())+" USD equivalent":"projects closed")+"</div></div>";
}

/* On the tracker the global toolbar "+ Add entry" button is only the
   phone's floating + (the computer uses the Add project button in the
   tracker's own filter row). It creates a project, so relabel it; in the
   detail view the Timeline has its own button, so hide the global one. */
var TRK_BTN_HTML=null;
function trkSyncToolbar(){
  var btn=document.querySelector("#toolbar .btn-add");
  if(!btn)return;
  if(TRK_BTN_HTML===null)TRK_BTN_HTML=btn.innerHTML;
  /* phones hide the toolbar but keep its add button as a floating + on every
     tab that can add something; the computer's tracker and Purchase Orders
     use their own button */
  var tb=document.getElementById("toolbar");
  tb.classList.toggle("trk-fab",currentTab==="tracker"||currentTab==="po");
  tb.classList.toggle("has-fab",["tracker","po","prices","others"].indexOf(currentTab)>-1);
  /* Today only reads; Customer Base is built from the tracker's projects
     (a new customer appears as soon as a project for it is added there) */
  if(currentTab==="today"||currentTab==="custbase"){btn.style.display="none";return;}
  if(currentTab==="tracker"){
    if(TRK_SEL&&TRK_VIEW==="cal"){btn.style.display="none";}
    else{btn.style.display="";btn.innerHTML=TRK_BTN_HTML.replace("Add entry","Add project");}
  }else{
    btn.style.display="";
    btn.innerHTML=currentTab==="prices"?TRK_BTN_HTML.replace("Add entry","Add item"):TRK_BTN_HTML;
  }
}

/* Status is DERIVED from the timeline, not edited by hand:
   Purchase order / Invoice / Payment received / Delivery ⇒ Won
   (you only invoice or deliver after a sale), Quotation ⇒ Quoted,
   nothing ⇒ Enquiry. "Lost" is the one manual flag (set from the
   editor's Mark-as-lost button) and is never derived away. The pass
   runs on every tracker render, so adding, editing or deleting
   entries keeps statuses correct with no extra bookkeeping. */
var TRK_WIN_TYPES=["Purchase order","Invoice","Payment received","Delivery"];
function trkDerivedStatus(p){
  if(p.status==="Lost")return "Lost";
  if(p.status==="Other")return "Other"; /* outside the pipeline */
  var won=false,quoted=false;
  TRK_ENTRIES.forEach(function(e){
    if(e.projectId!==p._id)return;
    if(TRK_WIN_TYPES.indexOf(e.type)>-1)won=true;
    else if(e.type==="Quotation")quoted=true;
  });
  return won?"Won":(quoted?"Quoted":"Enquiry");
}
function trkReconcileStatus(){
  TRK_PROJECTS.forEach(function(p){
    var s=trkDerivedStatus(p);
    if(p.status===s)return;
    p.status=s;
    fetch(SB_URL+"/rest/v1/tracker_projects?id=eq."+p._id,{method:"PATCH",headers:sbH(),body:JSON.stringify({status:s})})
      .catch(function(err){console.error("Status reconcile failed:",err);});
  });
}

/* ===== main render ===== */
function renderTracker(){
  var content=document.getElementById("content");
  if(!TRK_LOADED){
    content.innerHTML="<div class='empty'>Loading project tracker&hellip;</div>";
    trkLoad().then(function(ok){
      if(currentTab!=="tracker")return;
      if(!ok){
        var st=document.getElementById("stats");if(st)st.innerHTML="";
        content.innerHTML="<div class='empty'>The tracker tables don't exist in Supabase yet (tracker_projects / tracker_entries).<br>Run the setup SQL once in the Supabase SQL editor, then reload.</div>";
        return;
      }
      renderTracker();
    });
    return;
  }
  trkReconcileStatus();
  trkRenderStats();
  if(TRK_SEL&&!TRK_PROJECTS.some(function(p){return p._id===TRK_SEL;}))TRK_SEL=null;
  if(!TRK_SEL)TRK_EXPAND=false;
  trkSyncToolbar();
  /* in list view a selected project opens in the side panel (clicking it
     again, or Expand, opens the full detail page); the calendar always
     opens the full page */
  if(TRK_SEL&&(TRK_VIEW==="cal"||TRK_EXPAND)){trkRenderDetail();window.scrollTo(0,0);return;}
  trkRenderList();
  if(TRK_REVEAL&&TRK_SEL){
    TRK_REVEAL=false;
    /* a search or filter left on would hide the project: show the full list */
    if(!revealSelRow()){
      TRK_Q="";TRK_FOFFICE="";TRK_FSOL="";TRK_SHOW_LOW=true;TRK_FSTATUS=TRK_FSTATUS_DEFAULT.slice();
      var p=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
      if(TRK_FSTATUS.indexOf(p.status)<0)TRK_FSTATUS.push(p.status);
      trkRenderList();revealSelRow();
    }
  }
}

function trkStaleOn(){return TRK_FSTATUS[0]==="stale";}
function trkAllStatusesOn(){
  return TRK_CHIP_ORDER.every(function(s){return TRK_FSTATUS.indexOf(s)>-1;});
}
function trkDefaultStatusesOn(){
  return TRK_FSTATUS.length===TRK_FSTATUS_DEFAULT.length&&
    TRK_FSTATUS_DEFAULT.every(function(s){return TRK_FSTATUS.indexOf(s)>-1;});
}
/* "All" turns every status on (again: back to the default),
   "Needs follow-up" is exclusive (it re-sorts the list), any other chip
   toggles on or off; switching the last one off returns to the default */
function trkSetStatusFilter(s){
  if(!s)TRK_FSTATUS=trkAllStatusesOn()?TRK_FSTATUS_DEFAULT.slice():TRK_CHIP_ORDER.slice();
  else if(s==="stale")TRK_FSTATUS=trkStaleOn()?TRK_FSTATUS_DEFAULT.slice():["stale"];
  else{
    var cur=TRK_FSTATUS.filter(function(x){return x!=="stale";}),at=cur.indexOf(s);
    if(at>-1)cur.splice(at,1);else cur.push(s);
    TRK_FSTATUS=cur.length?cur:TRK_FSTATUS_DEFAULT.slice();
  }
  renderTracker();
}
function trkPickStatus(v){
  if(v==="__low"){TRK_SHOW_LOW=!TRK_SHOW_LOW;renderTracker();}
  else if(v==="__all"){TRK_FSTATUS=TRK_CHIP_ORDER.slice();TRK_SHOW_LOW=true;renderTracker();}
  else if(v==="__open"){TRK_FSTATUS=TRK_FSTATUS_DEFAULT.slice();TRK_SHOW_LOW=true;renderTracker();}
  else trkSetStatusFilter(v);
}
function trkSetOfficeFilter(s){TRK_FOFFICE=s;renderTracker();}
function trkSetSolutionFilter(s){TRK_FSOL=s;renderTracker();}

/* ===== smart search =====
   Nothing is hard-coded: every project is indexed from its own fields
   and timeline entries, and each query word is matched loosely —
     exact / start of a word   "phili"  → Philippine Airlines
     initials                  "PAL"    → Philippine AirLines (letters may
                                          run on inside a word, fzf-style)
     inside a word / squashed  "180", "tk 180" → TK180
     small typos               "phillipines" → Philippines
     dates                     "oct", "october 2026", "2026-10", "10/2026", "Q4"
   Every query word must match somewhere; the best matches rank first. */
var TRK_FULL_MONTHS=["january","february","march","april","may","june","july","august","september","october","november","december"];
function trkNorm(s){
  return String(s===null||s===undefined?"":s).normalize("NFD").replace(/[̀-ͯ]/g,"")
    .toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
function trkSearchQuery(raw){
  var n=trkNorm(raw);
  if(!n)return null;
  return {tokens:n.split(" "),compact:n.replace(/ /g,"")};
}
/* Every way someone might type a date: 7 Oct 2026, October 2026,
   2026-10-07, 2026-10, 07/10/2026, 10/2026, Q4 2026. */
function trkDateWords(d){
  var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(d||"");
  if(!m)return"";
  var y=m[1],mo=+m[2],day=+m[3];
  return [y+"-"+m[2]+"-"+m[3],y+"-"+m[2],day+" "+TRK_MONTHS[mo-1]+" "+y,TRK_FULL_MONTHS[mo-1]+" "+y,
    m[3]+"/"+m[2]+"/"+y,mo+"/"+y,"q"+Math.ceil(mo/3)+" "+y].join(" ");
}
/* filler words that don't count towards initials ("Bank of X" → BX too) */
var TRK_SEARCH_STOP={of:1,and:1,the:1,"for":1,inc:1,co:1,ltd:1,corp:1,pt:1,tbk:1};
/* "entity" fields are short names (customer, products, contact…) — the
   only ones loose tricks like initials and squashed matching run on, so
   long notes don't throw up false hits. */
function trkSearchField(label,text,shown,extra,entity){
  var n=trkNorm(text+(extra?" "+extra:""));
  var words=n?n.split(" "):[];
  return {label:label,raw:String(text||""),shown:shown,entity:!!entity,words:words,compact:words.join(""),
    sig:words.filter(function(w){return !TRK_SEARCH_STOP[w];})};
}
function trkSearchFields(p){
  var first=trkFirstDate(p);
  var f=[
    trkSearchField("Name",p.name,true,"",true),
    trkSearchField("Customer",p.customer,true,"",true),
    trkSearchField("Country",p.country,true,"",true),
    trkSearchField("Office",p.office?p.office+" office":"",true),
    trkSearchField("Status",[p.status,p.payment].filter(Boolean).join(" · "),true),
    trkSearchField("Solution",p.solution,true,"",true),
    trkSearchField("Products",(p.products||[]).join(", "),true,"",true),
    trkSearchField("Contact",trkAllContacts(p).map(function(c){return [c.name,c.position,c.info].filter(Boolean).join(" · ");}).join(" | "),false,"",true),
    trkSearchField("Notes",fmtNoSize(p.notes),false),
    trkSearchField("Value",p.estValue!==null?p.estValue.toLocaleString()+" "+p.currency:"",true,p.estValue!==null?String(p.estValue):""),
    trkSearchField("Expected",trkPeriodLabel(p),true,trkDateWords(p.expectedDate)+" "+(p.expectedPeriod||"")),
    trkSearchField("Started",trkFmtDate(first),true,trkDateWords(first)),
    trkSearchField("Follow-up",p.nextFollowup?"follow up "+trkFmtDate(p.nextFollowup):"",true,trkDateWords(p.nextFollowup))
  ];
  trkEntriesFor(p._id).forEach(function(e){
    var att=(e.attachments||[]).map(function(a){return a.name;}).join(", ");
    f.push(trkSearchField(trkFmtDate(e.date)+" · "+e.type,
      [e.title,fmtNoSize(e.details),att].filter(Boolean).join(" — ")||e.type,false,e.type+" "+trkDateWords(e.date)));
  });
  return f;
}
/* Optimal-string-alignment distance, bailing out once it passes max. */
function trkEditDist(a,b,max){
  if(Math.abs(a.length-b.length)>max)return max+1;
  var prev2=null,prev=[],i,j;
  for(j=0;j<=b.length;j++)prev[j]=j;
  for(i=1;i<=a.length;i++){
    var cur=[i],best=i;
    for(j=1;j<=b.length;j++){
      cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
      if(prev2&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])cur[j]=Math.min(cur[j],prev2[j-2]+1);
      if(cur[j]<best)best=cur[j];
    }
    if(best>max)return max+1;
    prev2=prev;prev=cur;
  }
  return prev[b.length];
}
/* Initials: first letter starts a word, each next letter starts the
   following word (CP → Cebu Pacific) or, when loose, may also continue
   inside the current one (PAL → Philippine AirLines). Spans 2+ words. */
function trkAcronym(t,words,loose){
  function go(ti,wi,pos,span){
    if(ti===t.length)return span>=2;
    var c=t[ti],w=words[wi];
    if(loose)for(var k=pos;k<w.length;k++)if(w[k]===c&&go(ti+1,wi,k+1,span))return true;
    var nx=words[wi+1];
    return !!nx&&nx[0]===c&&go(ti+1,wi+1,1,span+1);
  }
  for(var i=0;i<words.length-1;i++)if(words[i][0]===t[0]&&go(1,i,1,1))return true;
  return false;
}
function trkTokenScore(t,f){
  var best=0,num=/^\d+$/.test(t);
  for(var i=0;i<f.words.length;i++){
    var w=f.words[i];
    if(w===t)return 10;
    if(w.indexOf(t)===0)best=Math.max(best,8);
    else if(t.length>=3&&w.indexOf(t)>0)best=Math.max(best,5);
    /* typos: same first letter, 1 slip from 5 letters, 2 from 8 */
    else if(!num&&t.length>=5&&best<3&&w[0]===t[0]){
      var max=t.length>=8?2:1;
      if(trkEditDist(t,w.slice(0,t.length),max)<=max||trkEditDist(t,w,max)<=max)best=3;
    }
  }
  if(f.entity&&best<8&&!num&&t.length>=2&&f.sig.length>1){
    if(trkAcronym(t,f.sig,false))best=9;
    else if(best<7&&trkAcronym(t,f.sig,true))best=7;
  }
  if(f.entity&&best<4&&t.length>=3&&f.compact.indexOf(t)>-1)best=4;
  return best;
}
function trkSearchProject(p,q){
  var fields=trkSearchFields(p),score=0,why=null;
  for(var i=0;i<q.tokens.length;i++){
    var t=q.tokens[i],top=0,topF=null;
    fields.forEach(function(f){
      var s=trkTokenScore(t,f);
      /* on-card fields win ties, so the reason line only shows when the
         match really is somewhere you can't see */
      if(s>top||(s===top&&s>0&&f.shown&&!topF.shown)){top=s;topF=f;}
    });
    if(!top)return null;
    /* hits in the name or customer outrank e.g. the country */
    score+=top+(topF.shown?1:0)+(topF.label==="Name"||topF.label==="Customer"?1:0);
    if(!topF.shown&&!why)why=topF;
  }
  /* the whole query squashed together, e.g. "tk 180" inside "TK180" */
  if(q.tokens.length>1&&q.compact.length>=4&&fields.some(function(f){return f.entity&&f.compact.indexOf(q.compact)>-1;}))score+=5;
  return {score:score,why:why?"<span class='trk-why-label'>"+trkEsc(why.label)+":</span> "+trkSnippet(why.raw,q):""};
}
/* Escape text, marking the part of each word a query word matched. */
function trkHighlight(text,q){
  return String(text||"").split(/([^A-Za-z0-9À-ɏ]+)/).map(function(part){
    var n=trkNorm(part);
    if(!n)return trkEsc(part);
    var len=0;
    q.tokens.forEach(function(t){
      if(n.indexOf(t)===0){if(t.length>len&&len>=0)len=t.length;}
      else if(t.length>=3&&n.indexOf(t)>0)len=-1;
    });
    if(len>0)return "<mark>"+trkEsc(part.slice(0,len))+"</mark>"+trkEsc(part.slice(len));
    if(len<0)return "<mark>"+trkEsc(part)+"</mark>";
    return trkEsc(part);
  }).join("");
}
/* A short window of the hidden text around the first word that matched. */
function trkSnippet(raw,q){
  var words=raw.split(/\s+/),at=0;
  for(var i=0;i<words.length;i++){
    var n=trkNorm(words[i]);
    if(n&&q.tokens.some(function(t){return n.indexOf(t)>-1;})){at=i;break;}
  }
  var from=Math.max(0,at-6),to=Math.min(words.length,at+14);
  return (from?"&hellip;":"")+trkHighlight(words.slice(from,to).join(" "),q)+(to<words.length?"&hellip;":"");
}

/* ===== "By country" button =====
   On: inside each company box (or the plain list) projects of one country
   sit together, latest update first; the country with the latest update
   leads, projects without a country come last. A search keeps its own
   order. Remembered on this device. */
var TRK_BY_COUNTRY=(function(){try{return localStorage.getItem("cpd_trk_country")==="1";}catch(e){return false;}})();
function trkToggleCountry(){
  TRK_BY_COUNTRY=!TRK_BY_COUNTRY;
  try{localStorage.setItem("cpd_trk_country",TRK_BY_COUNTRY?"1":"0");}catch(e){}
  renderTracker();
}
/* newest activity first; actOf(p) = {d: date, c: time it was logged} */
function trkNewestFirst(actOf){
  return function(a,b){
    var da=actOf(a),db=actOf(b);
    if(da.d!==db.d)return db.d.localeCompare(da.d);
    if(da.c!==db.c)return db.c.localeCompare(da.c);
    return (b.createdAt||"").localeCompare(a.createdAt||"");
  };
}
function trkGroupByCountry(arr,actOf){
  var key=function(p){return String(p.country||"").trim().toLowerCase();},rank={},n=0;
  var sorted=arr.slice().sort(trkNewestFirst(actOf));
  sorted.forEach(function(p){var k=key(p);if(!(k in rank))rank[k]=k?n++:Infinity;});
  return sorted.sort(function(a,b){var x=rank[key(a)],y=rank[key(b)];return x===y?0:x<y?-1:1;});
}

function trkRenderList(bodyOnly){
  var act=trkLastActivityMap();
  var staleN=TRK_PROJECTS.filter(function(p){return trkFollowDue(p,act);}).length;
  var cnt=function(f){return TRK_PROJECTS.filter(f).length;};
  var stOpts=TRK_CHIP_ORDER.map(function(st){
    var n=cnt(function(p){return p.status===st;});
    return (st==="Other"&&!n)?null:{value:st,label:st==="Other"?"Others":st,count:n};
  }).filter(Boolean);
  /* waiting (low-priority) projects can be shown or hidden on top of the statuses */
  var isLowOpen=function(p){return p.lowPriority&&!trkIsDone(p);};
  stOpts.push({value:"__low",label:"Low priority",count:cnt(isLowOpen),sep:true});
  var stLabel=trkStaleOn()?"Status: any":trkDefaultStatusesOn()?"Status: All but Lost":trkAllStatusesOn()?"All statuses":
    TRK_FSTATUS.length<=2?TRK_FSTATUS.map(function(x){return x==="Other"?"Others":x;}).join(" + "):TRK_FSTATUS.length+" statuses";
  if(!TRK_SHOW_LOW&&!trkStaleOn())stLabel+=" · no Low";
  var statusMenu=uiDropdown({key:"trk-status",multi:true,onPick:"trkPickStatus",cur:trkStaleOn()?[]:TRK_FSTATUS.concat(TRK_SHOW_LOW?["__low"]:[]),opts:stOpts,
    label:stLabel,count:trkStaleOn()?undefined:cnt(function(p){return TRK_FSTATUS.indexOf(p.status)>-1&&(TRK_SHOW_LOW||!isLowOpen(p));}),
    foot:[{value:"__all",label:"Show all"},{value:"__open",label:"Hide Lost"}]});
  var fuBtn=(staleN||trkStaleOn())?"<button class='trk-fu-toggle"+(trkStaleOn()?" active":"")+"' onclick='trkSetStatusFilter(\"stale\")' title='Open projects due a follow-up'>&#9200;<span class='trk-fu-txt'> Needs follow-up</span> <span class='po-dd-n'>"+staleN+"</span></button>":"";

  var officeSel=uiDropdown({key:"trk-office",onPick:"trkSetOfficeFilter",cur:TRK_FOFFICE,
    opts:[{value:"",label:"All offices",count:TRK_PROJECTS.length}].concat(TRK_OFFICES.map(function(o){
      return {value:o,label:o,dot:poOfficeSlug(o),count:cnt(function(p){return p.office===o;})};
    }))});

  /* Solution filter only appears once at least one project is tagged. */
  var solsUsed={};
  TRK_PROJECTS.forEach(function(p){var v=String(p.solution||"").trim();if(v)solsUsed[v]=1;});
  var solList=Object.keys(solsUsed).sort(trkAlpha);
  var solSel=solList.length?uiDropdown({key:"trk-sol",onPick:"trkSetSolutionFilter",cur:TRK_FSOL,
    opts:[{value:"",label:"All solutions",count:TRK_PROJECTS.length}].concat(solList.map(function(x){
      return {value:x,label:x,color:trkSolutionColor(x),count:cnt(function(p){return p.solution===x;})};
    }))}):"";

  /* Most recently active project first — the "Last: …" line on each card
     is what drives the order, so logging an entry brings that project to
     the top. Closed projects (Won/Lost) sink below the live pipeline. */
  function actOf(p){return act[p._id]||{d:(p.createdAt||"").slice(0,10),c:p.createdAt||""};}
  var newest=trkNewestFirst(actOf);
  /* With the default chips, a search looks through everything (Won and
     Lost included); a changed chip selection narrows it. Each hit
     carries a score and a "why it matched". */
  var q=trkSearchQuery(TRK_Q),hits={};
  var list=TRK_PROJECTS.filter(function(p){
    if(!(trkStaleOn()?trkFollowDue(p,act):(q&&trkDefaultStatusesOn())||TRK_FSTATUS.indexOf(p.status)>-1)||(TRK_FOFFICE&&p.office!==TRK_FOFFICE)||(TRK_FSOL&&p.solution!==TRK_FSOL))return false;
    if(!TRK_SHOW_LOW&&p.lowPriority&&!trkIsDone(p)&&!trkStaleOn())return false;
    if(!q)return true;
    var h=trkSearchProject(p,q);
    if(h)hits[p._id]=h;
    return !!h;
  }).sort(function(a,b){
    if(q&&hits[a._id].score!==hits[b._id].score)return hits[b._id].score-hits[a._id].score;
    /* the follow-up list puts the longest-forgotten first */
    if(trkStaleOn())return trkFollowDue(b,act).days-trkFollowDue(a,act).days;
    /* projects marked Done go to the very bottom */
    var xa=trkIsDone(a)?1:0,xb=trkIsDone(b)?1:0;
    if(xa!==xb)return xa-xb;
    var ca=TRK_CLOSED_STATUSES.indexOf(a.status)>-1?1:0;
    var cb=TRK_CLOSED_STATUSES.indexOf(b.status)>-1?1:0;
    if(ca!==cb)return ca-cb;
    /* low-priority (waiting) projects sit below the live ones */
    if(!!a.lowPriority!==!!b.lowPriority)return a.lowPriority?1:-1;
    return newest(a,b);
  });
  var byCountry=function(arr){return TRK_BY_COUNTRY&&!q?trkGroupByCountry(arr,actOf):arr;};

  function rowHtml(p){
    var entries=trkEntriesFor(p._id),last=entries[0];
    var hl=q?function(t){return trkHighlight(t,q);}:trkEsc,hit=hits[p._id];
    var sub=[hl(p.customer),hl(p.country)].filter(Boolean).join(" &middot; ");
    var done=trkIsDone(p);
    return "<tr class='trk-row"+(TRK_SEL===p._id?" sel":"")+(done?" trk-row-done":p.lowPriority?" trk-row-low":"")+"' data-id='"+p._id+"' onclick='trkOpen(\""+p._id+"\")'>"+
      "<td class='trk-c-proj'><div class='trk-r-wrap'>"+trkFlagLead(p.country)+"<div class='trk-r-txt'><div class='trk-r-name'>"+(q?hl(p.name):trkDisplayName(p))+"</div>"+
        (sub?"<div class='trk-r-sub'>"+sub+"</div>":"")+
        (hit&&hit.why?"<div class='trk-card-why'>&#128269; "+hit.why+"</div>":"")+"</div></div></td>"+
      "<td class='trk-c-st'>"+(done?"<span class='trk-tx trk-tx-won'>Done</span>":trkStatusText(p))+"</td>"+
      "<td class='trk-c-of'>"+(p.office?"<span class='trk-oftx trk-oftx-"+poOfficeSlug(p.office)+"'>"+trkEsc(p.office)+"</span>":"")+"</td>"+
      "<td class='trk-c-val num'>"+(p.estValue!==null?"<b>"+p.estValue.toLocaleString()+"</b> <span class='trk-r-cur'>"+trkEsc(p.currency)+"</span>":"<span class='trk-r-none'>&mdash;</span>")+"</td>"+
      "<td class='trk-c-last'>"+(last?"<div>"+trkFmtDate(last.date)+"</div><div class='trk-r-sub'>"+trkEsc(last.type)+(last.title?" &mdash; "+trkEsc(last.title):"")+"</div>":"<span class='trk-r-none'>No activity yet</span>")+"</td>"+
      "<td class='trk-c-fu'>"+(inParked?trkFollowText(trkFollow(p,act))+(p.solution?"<div class='trk-fu-sol'>"+trkEsc(p.solution)+"</div>":""):(trkFollowText(trkFollow(p,act))||(p.lowPriority&&!done?"<span class='trk-tx trk-tx-dim'>Low priority</span>":"")))+"</td>"+
    "</tr>";
  }
  var COLS=6;
  /* rows with a thin divider above each run of low-priority rows */
  function isLow(p){return p&&p.lowPriority&&!trkIsDone(p);}
  /* live rows first, then "Low priority" and "Done" sections; each
     section folds behind its divider (the selected project stays shown) */
  function isParked(p){return trkIsDone(p)||isLow(p);}
  /* a parked row keeps a stripe in its solution's colour, since it
     sits in a shared section rather than under its solution band */
  /* in the Low priority / Done sections the last column also names the
     solution, under the follow-up if there is one */
  var inParked=false;
  function parkedRowHtml(p){
    inParked=true;var h=rowHtml(p);inParked=false;
    return p.solution?h.replace("<tr class='trk-row","<tr style='--sol:"+trkSolutionColor(p.solution)+"' class='trk-row trk-row-parked"):h;
  }
  function sec(kind,items,label,ico){
    if(!items.length)return"";
    var open=TRK_SEC_OPEN[kind],due=items.filter(function(p){return trkFollowDue(p,act);}).length;
    return "<tr class='trk-low-div trk-sec-"+kind+(open?" open":"")+"' onclick='trkToggleSection(\""+kind+"\")' title='"+(open?"Hide":"Show")+" these projects'><td colspan='"+COLS+"'>"+
      "<span class='trk-sec-chev'>&#9656;</span>"+ico+label+"<span class='trk-low-n'>"+items.length+"</span>"+
      (due?"<span class='trk-band2-due trk-sec-due'>"+due+" need"+(due===1?"s":"")+" follow-up</span>":"")+
      "<span class='trk-sec-hint'>"+(open?"hide":"show")+"</span></td></tr>"+
      items.filter(function(p){return open||p._id===TRK_SEL;}).map(parkedRowHtml).join("");
  }
  /* the Low priority and Done sections, once, at the very bottom */
  function parkedSections(arr){
    return sec("low",arr.filter(isLow),"Low priority &middot; waiting",TRK_LOW_ICO)+
      sec("done",arr.filter(trkIsDone),"Done","<span class='trk-sec-check'>&#10003;</span>");
  }
  /* live rows first, then the folding Low priority / Done sections
     (the selected project stays shown when folded) */
  function rowsWithLowDiv(arr){
    return byCountry(arr.filter(function(p){return !isParked(p);})).map(rowHtml).join("")+parkedSections(arr);
  }

  /* ===== solution bands =====
     Once anything is tagged, rows sit under tinted solution bands
     (Custom, Posiva, Fire fighting, Others…), untagged projects last.
     A flat list remains for a search, the follow-up list, a single
     solution, or when nothing is tagged yet. */
  /* one bordered, tinted box around a company's heading and all its rows */
  function coBox(col,html){
    return html?"<tbody class='trk-co'"+(col?" style='--sol:"+col+"'":"")+">"+html+"</tbody>"+
      "<tbody class='trk-co-gap' aria-hidden='true'><tr><td colspan='"+COLS+"'></td></tr></tbody>":"";
  }
  var rows,boxed=false;
  if(q||TRK_FSOL||trkStaleOn()||!list.some(function(p){return p.solution;})){
    /* a search or the follow-up list is ordered by relevance, not priority */
    rows=q||trkStaleOn()?byCountry(list).map(rowHtml).join(""):rowsWithLowDiv(list);
  }else{
    boxed=true;
    var order=TRK_SOLUTIONS.slice(),extra=[];
    list.forEach(function(p){
      var x=p.solution;
      if(x&&order.indexOf(x)===-1&&extra.indexOf(x)===-1)extra.push(x);
    });
    order=order.concat(extra.sort(trkAlpha));
    order.push(""); /* untagged bucket last */
    var parked=[];
    rows=order.map(function(x){
      var grp=list.filter(function(p){return (p.solution||"")===x;});
      /* low priority / done leave the band for the shared sections below */
      grp.forEach(function(p){if(isParked(p))parked.push(p);});
      grp=grp.filter(function(p){return !isParked(p);});
      if(!grp.length)return"";
      /* Inside a sector the newest entry wins outright — closed
         projects don't sink here, per the user's preference — except
         projects marked Done, which go to the bottom. */
      grp.sort(function(a,b){
        var xa=trkIsDone(a)?2:a.lowPriority?1:0,xb=trkIsDone(b)?2:b.lowPriority?1:0;
        if(xa!==xb)return xa-xb;
        return newest(a,b);
      });
      grp=byCountry(grp);
      var due=grp.filter(function(p){return trkFollowDue(p,act);}).length;
      var col=x?trkSolutionColor(x):"var(--border-strong)";
      return coBox(col,"<tr class='trk-band2'><td colspan='"+COLS+"'>"+
        "<span class='trk-band2-name'>"+(TRK_SOL_LOGO[x]?trkSolLogo(x):x?trkEsc(x):"No tag yet")+"</span><span class='trk-band2-n'>"+grp.length+" project"+(grp.length===1?"":"s")+"</span>"+
        (due?"<span class='trk-band2-due'>"+due+" need"+(due===1?"s":"")+" follow-up</span>":"")+
      "</td></tr>"+grp.map(rowHtml).join(""));
    }).join("")+
      coBox("",sec("low",parked.filter(isLow),"Low priority &middot; waiting",TRK_LOW_ICO))+
      coBox("",sec("done",parked.filter(trkIsDone),"Done","<span class='trk-sec-check'>&#10003;</span>"));
  }
  var selP=TRK_SEL?TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;}):null;
  var cards=rows?"<div class='po-split trk-split"+(selP?" has-sel":"")+"'>"+
    "<div class='po-table-wrap'><table class='po-table trk-list trk-simple"+(boxed?" trk-boxed":"")+"'><thead><tr>"+
      "<th>Project</th><th>Status</th><th class='trk-c-of'>Office</th><th class='trk-c-val num'>Value</th><th>Last update</th><th>Follow-up</th>"+
    "</tr></thead>"+(boxed?rows:"<tbody>"+rows+"</tbody>")+"</table></div>"+
    (selP?trkPanelHtml(selP,act):"")+
  "</div>":"";

  var body=TRK_VIEW==="cal"?trkCalendarHtml(list,act):(q?"<div class='trk-search-count'>"+list.length+" project"+(list.length===1?"":"s")+" match <strong>"+trkEsc(TRK_Q.trim())+"</strong></div>":"")+
    (cards||"<div class='empty'>"+(q?"Nothing matches that search. Try part of a name, a model, a month (e.g. <em>oct 2026</em>) or initials (e.g. <em>PAL</em>).":trkStaleOn()?"All caught up &mdash; no follow-ups due and every open project has an update from the last "+TRK_STALE_DAYS+" days.":TRK_PROJECTS.length?"No projects match this filter.":"No projects yet. Click <strong>+ Add entry</strong> to record your first enquiry.")+"</div>");
  /* Typing only swaps the list body, so the search box keeps focus. */
  if(bodyOnly&&document.getElementById("trk-list-body")){
    document.getElementById("trk-list-body").innerHTML=body;
    return;
  }
  var search="<div class='trk-search'><span class='trk-search-ico'>&#128269;</span>"+
    "<input id='trk-search' type='search' value='"+trkEsc(TRK_Q)+"' placeholder='Search projects&hellip;' title='Customer, model, month, notes or initials' autocomplete='off' data-1p-ignore data-lpignore='true' data-bwignore data-form-type='other' readonly onfocus=\"this.removeAttribute('readonly')\" oninput='trkSearchInput(this.value)'>"+
    "</div>";
  var viewSw="<div class='trk-viewsw' role='group' aria-label='View'>"+
    "<button class='"+(TRK_VIEW!=="cal"?"active":"")+"' onclick='trkSetView(\"list\")' title='List'>&#9776;<span class='trk-vs-txt'> List</span></button>"+
    "<button class='"+(TRK_VIEW==="cal"?"active":"")+"' onclick='trkSetView(\"cal\")' title='Calendar'>&#128197;<span class='trk-vs-txt'> Calendar</span></button>"+
    "</div>";
  /* The menus and List/Calendar fold away behind a Filters button
     (dot = something is narrowing the list). */
  var narrowed=(!trkStaleOn()&&(!trkDefaultStatusesOn()||!TRK_SHOW_LOW))||TRK_FOFFICE||TRK_FSOL||TRK_VIEW==="cal";
  var filtBtn="<button class='trk-filt-btn"+(narrowed?" on":"")+"' onclick='trkToggleFilters()' aria-expanded='"+TRK_FILT_OPEN+"'>"+
    "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><path d='M4 6h16M7 12h10M10 18h4'/></svg>Filters</button>";
  /* the calendar has its own order, so the button only shows on the list */
  var ctryBtn=TRK_VIEW==="cal"?"":"<button class='trk-filt-btn trk-ctry-btn"+(TRK_BY_COUNTRY?" active":"")+"' onclick='trkToggleCountry()' aria-pressed='"+TRK_BY_COUNTRY+"' aria-label='By country' title='"+(TRK_BY_COUNTRY?"Back to latest update first":"Group projects by country, latest update first")+"'>"+
    "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='9'/><path d='M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18'/></svg><span class='trk-ctry-txt'>By country</span></button>";
  var addBtn="<button class='btn-add trk-add' onclick='trkOpenAdd()'>"+
    "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5' style='width:13px;height:13px'><line x1='12' y1='5' x2='12' y2='19'/><line x1='5' y1='12' x2='19' y2='12'/></svg> Add project</button>";
  document.getElementById("content").innerHTML=
    "<div class='trk-bar"+(TRK_FILT_OPEN?" open":"")+"'>"+search+fuBtn+ctryBtn+filtBtn+addBtn+
      "<div class='trk-bar-more'>"+statusMenu+solSel+officeSel+viewSw+"</div></div>"+
    "<div id='trk-list-body'>"+body+"</div>";
}
function trkSearchInput(v){TRK_Q=v;trkRenderList(true);}
var TRK_FILT_OPEN=false;
function trkToggleFilters(){
  TRK_FILT_OPEN=!TRK_FILT_OPEN;
  var bar=document.querySelector(".trk-bar");
  if(!bar)return;
  bar.classList.toggle("open",TRK_FILT_OPEN);
  bar.querySelector(".trk-filt-btn").setAttribute("aria-expanded",TRK_FILT_OPEN);
}

/* Side panel for the selected project: the key facts, its next step and
   the timeline, with Add update / Edit project — the same entry and
   project forms the full detail page uses (they act on TRK_SEL). */
function trkPanelHtml(p,act){
  var entries=trkEntriesFor(p._id);
  var info=function(label,html){return html?"<div class='trk-pn-row'><span>"+label+"</span><div>"+html+"</div></div>":"";};
  var flag=trkFlag(p.country,16);
  var tl=entries.map(function(e){
    var atts=(e.attachments||[]).map(trkAttHtml).join("");
    return "<div class='trk-pn-e'><div class='trk-pn-e-meta'><strong>"+trkFmtDate(e.date)+"</strong> <span class='trk-pn-type trk-t-"+trkTypeSlug(e.type)+"'>"+trkEsc(e.type)+"</span>"+trkAmtTag(e)+
        "<a href='#' class='trk-tl-edit' title='Edit' aria-label='Edit entry' onclick='trkEditEntry(event,\""+e._id+"\")'>"+EDIT_ICO+"</a></div>"+
      (e.title?"<div class='trk-pn-e-title'>"+trkEsc(e.title)+"</div>":"")+
      (e.details?"<div class='trk-pn-e-det'>"+trkLines(e.details)+"</div>":"")+
      (atts?"<div class='trk-tl-atts'>"+atts+"</div>":"")+
    "</div>";
  }).join("");
  var stLine=trkStatusLine(p,act);
  return "<aside class='po-panel trk-panel trk-panel-simple'>"+
    "<div class='po-panel-head'><span class='po-panel-no'>"+trkDisplayName(p)+"</span>"+
      "<button class='trk-pn-expand' title='Open full page' aria-label='Open full page' onclick='trkExpand()'>&#x2922;</button>"+
      "<button class='po-panel-x' aria-label='Close' onclick='trkBack()'>&times;</button></div>"+
    "<div class='trk-pn-st'>"+stLine+"</div>"+
    ((p.customer||p.country)?"<div class='trk-pn-cust'>"+(flag?flag+" ":"")+[trkEsc(p.customer),trkEsc(p.country)].filter(Boolean).join(" &middot; ")+"</div>":"")+
    "<div class='po-panel-acts'><button class='btn-save' onclick='trkOpenEntryModal()'>+ Add update</button><button class='edit-btn' onclick='trkEditProject()'>Edit project</button></div>"+trkLowBtn(p)+
    "<div class='po-panel-sec'>Details</div>"+
    info("Office",p.office?"<span class='trk-oftx trk-oftx-"+poOfficeSlug(p.office)+"'>"+trkEsc(p.office)+"</span>":"")+
    info("Solution",p.solution?"<span class='trk-pn-sol' style='color:"+trkSolutionColor(p.solution)+"'>"+trkEsc(p.solution)+"</span>":"")+
    info("Products",(p.products||[]).map(trkEsc).join(", "))+
    info("Value",p.estValue!==null?trkValueHtml(p):"")+
    info("Received",trkReceivedHtml(p))+
    info("Left to pay",trkLeftHtml(p))+
    trkPoListHtml(p)+
    info("Expected close",trkPeriodLabel(p))+
    info("Next follow-up",trkActiveFollowup(p,act)?trkFmtDate(trkActiveFollowup(p,act)):"")+
    info("Expenses",typeof poProjectExpensesHtml==="function"?poProjectExpensesHtml(p._id):"")+
    info(trkAllContacts(p).length>1?"Contacts":"Contact",trkAllContacts(p).map(function(c){return "<div class='trk-xc-show'>"+trkEsc(c.name)+(c.position?" &middot; "+trkEsc(c.position):"")+(c.info?"<div class='trk-value-usd'>"+trkEsc(c.info)+"</div>":"")+"</div>";}).join(""))+
    (p.notes?"<div class='po-panel-sec'>Description</div><div class='po-panel-note txt-lines'>"+trkLines(p.notes)+"</div>":"")+
    "<div class='po-panel-sec'>Timeline</div>"+
    (tl||"<div class='trk-r-none' style='font-size:12px'>No updates yet. Add the enquiry, a call or a quotation.</div>")+
  "</aside>";
}
/* Esc closes the panel */
document.addEventListener("keydown",function(e){
  if(e.key!=="Escape"||typeof currentTab==="undefined"||currentTab!=="tracker"||!TRK_SEL||TRK_VIEW==="cal")return;
  if(/^(INPUT|TEXTAREA|SELECT)$/.test((e.target&&e.target.tagName)||""))return;
  if(document.querySelector(".modal-overlay.open")||(typeof UI_DD_OPEN!=="undefined"&&UI_DD_OPEN))return;
  trkBack();
});

/* untagged projects' bucket key */
var TRK_GROUP_NONE="__untagged";

/* ===== calendar view =====
   Same projects as the list (status chips, search, office and solution
   filters all apply). Each project shows once, on the day of its LATEST
   timeline entry, coloured by how long it has gone without an update:
   green under 14 days, amber 14+, red 30+ (closed projects in grey).
   A project's next follow-up, when one is set, also shows on its day.
   The side panel groups the open projects by those same bands (oldest
   first); picking a day swaps it for that day's projects. */
var TRK_VIEW=(function(){try{return localStorage.getItem("cpd_trk_view")==="cal"?"cal":"list";}catch(e){return "list";}})();
var TRK_CAL_M="";   /* "YYYY-MM" shown; blank = this month */
var TRK_CAL_SEL=""; /* picked day; blank = none (panel shows the bands) */
/* side panel shown or collapsed (remembered per browser) */
var TRK_CAL_SIDE=(function(){try{return localStorage.getItem("cpd_trk_side")!=="0";}catch(e){return true;}})();
function trkCalToggleSide(show){
  TRK_CAL_SIDE=show===undefined?!TRK_CAL_SIDE:!!show;
  try{localStorage.setItem("cpd_trk_side",TRK_CAL_SIDE?"1":"0");}catch(e){}
  trkRenderList(true);
}
/* age bands folded shut in the side panel (remembered per browser);
   toggled in place so the panel keeps its scroll position */
var TRK_CAL_FOLD=(function(){try{return (localStorage.getItem("cpd_trk_fold")||"").split(",").filter(Boolean);}catch(e){return [];}})();
function trkCalToggleBand(btn,tone){
  var at=TRK_CAL_FOLD.indexOf(tone);
  if(at>-1)TRK_CAL_FOLD.splice(at,1);else TRK_CAL_FOLD.push(tone);
  try{localStorage.setItem("cpd_trk_fold",TRK_CAL_FOLD.join(","));}catch(e){}
  var band=btn.parentNode,shut=at===-1;
  band.classList.toggle("trk-cal-folded",shut);
  btn.setAttribute("aria-expanded",shut?"false":"true");
}
function trkSetView(v){
  TRK_VIEW=v==="cal"?"cal":"list";
  try{localStorage.setItem("cpd_trk_view",TRK_VIEW);}catch(e){}
  trkRenderList();
}
function trkYmd(dt){return dt.getFullYear()+"-"+("0"+(dt.getMonth()+1)).slice(-2)+"-"+("0"+dt.getDate()).slice(-2);}
function trkCalShift(n){
  var m=(TRK_CAL_M||trkToday().slice(0,7)).split("-");
  TRK_CAL_M=trkYmd(new Date(+m[0],+m[1]-1+n,1)).slice(0,7);
  trkRenderList(true);
}
function trkCalToday(){TRK_CAL_M="";TRK_CAL_SEL="";trkRenderList(true);}
function trkCalPick(d){
  TRK_CAL_SEL=TRK_CAL_SEL===d?"":d; /* click the picked day again to clear */
  if(TRK_CAL_SEL){TRK_CAL_M=d.slice(0,7);TRK_CAL_SIDE=true;}
  trkRenderList(true);
}
function trkCalShort(p){return p.name||p.customer||"";}
/* update-age band: fresh / warm (14d+) / hot (30d+); closed = done/lost */
function trkCalTone(p,days){
  if(!trkIsOpen(p))return "closed";
  return days>=30?"hot":days>=TRK_STALE_DAYS?"warm":"fresh";
}
function trkCalAgeTxt(n){return n<=0?"today":n+"d";}
/* follow-up state on its planned day */
function trkCalFuState(p,act,today){
  var f=p.nextFollowup;
  if(!f)return null;
  var last=trkLastDate(p,act);
  if(last&&last>=f)return "done";
  if(!trkIsOpen(p))return null;
  return f<today?"late":(f===today?"today":"plan");
}
var TRK_CAL_FU={
  done:{ico:"&#10003;",label:"Followed up"},
  late:{ico:"&#9200;",label:"Follow-up overdue"},
  today:{ico:"&#9200;",label:"Follow up today"},
  plan:{ico:"&#128197;",label:"Follow-up planned"}
};
function trkCalendarHtml(list,act){
  var today=trkToday(),month=TRK_CAL_M||today.slice(0,7),sel=TRK_CAL_SEL;
  var ym=month.split("-"),y=+ym[0],mo=+ym[1]-1;
  /* one item per project: its latest entry, plus any follow-up */
  var days={},items=[],hasFu=false,hasClosed=false;
  function slot(d){return days[d]||(days[d]={ev:[],fu:[]});}
  list.forEach(function(p){
    var e=trkEntriesFor(p._id)[0];
    if(e&&e.date){
      var n=trkDaysBetween(e.date,today),it={p:p,e:e,n:n,tone:trkCalTone(p,n)};
      if(it.tone==="closed")hasClosed=true;
      slot(e.date).ev.push(it);items.push(it);
    }
    var st=trkCalFuState(p,act,today);
    if(st){hasFu=true;slot(p.nextFollowup).fu.push({p:p,st:st});}
  });
  var toneRank={hot:0,warm:1,fresh:2,closed:3};
  Object.keys(days).forEach(function(d){
    days[d].ev.sort(function(a,b){return toneRank[a.tone]-toneRank[b.tone]||trkAlpha(trkCalShort(a.p),trkCalShort(b.p));});
  });
  function evChip(it){
    var tip=it.p.name+" — latest: "+it.e.type+(it.e.title?": "+it.e.title:"")+(it.tone==="closed"?"":" ("+(it.n<=0?"today":it.n+" days ago")+")");
    return "<span class='trk-cal-ev trk-cal-"+it.tone+"' title='"+trkEsc(tip)+"' onclick='event.stopPropagation();trkOpen(\""+it.p._id+"\")'>"+
      (it.tone==="closed"?"":"<b class='trk-cal-age'>"+trkCalAgeTxt(it.n)+"</b>")+trkEsc(trkCalShort(it.p))+"</span>";
  }
  function fuChip(f){
    return "<span class='trk-cal-ev trk-cal-fu trk-cal-fu-"+f.st+"' title='"+trkEsc(TRK_CAL_FU[f.st].label+": "+f.p.name)+"' onclick='event.stopPropagation();trkOpen(\""+f.p._id+"\")'>"+
      TRK_CAL_FU[f.st].ico+" "+trkEsc(trkCalShort(f.p))+"</span>";
  }
  function cellBody(d){
    var s=days[d];
    if(!s)return"";
    return s.fu.map(fuChip).join("")+s.ev.map(evChip).join("")+
      /* phones: coloured dots only */
      "<span class='trk-cal-dots'>"+
        s.fu.map(function(f){return "<i class='trk-cal-fu-"+f.st+"'></i>";}).join("")+
        s.ev.map(function(it){return "<i class='trk-cal-"+it.tone+"'></i>";}).join("")+
      "</span>";
  }
  /* Monday-first grid */
  var first=new Date(y,mo,1),lead=(first.getDay()+6)%7,nDays=new Date(y,mo+1,0).getDate();
  var cells="",total=Math.ceil((lead+nDays)/7)*7;
  for(var i=0;i<total;i++){
    var dt=new Date(y,mo,1-lead+i),d=trkYmd(dt),wd=dt.getDay();
    var cls="trk-cal-cell"+(dt.getMonth()!==mo?" trk-cal-out":"")+(wd===0||wd===6?" trk-cal-wkend":"")+(d===today?" trk-cal-today":"")+(d===sel?" trk-cal-sel":"");
    cells+="<div class='"+cls+"' onclick='trkCalPick(\""+d+"\")'><div class='trk-cal-num'>"+dt.getDate()+"</div>"+cellBody(d)+"</div>";
  }
  var legend="<span class='trk-cal-key trk-cal-fresh'>updated &lt; "+TRK_STALE_DAYS+"d</span>"+
    "<span class='trk-cal-key trk-cal-warm'>"+TRK_STALE_DAYS+"d+</span>"+
    "<span class='trk-cal-key trk-cal-hot'>30d+</span>"+
    (hasClosed?"<span class='trk-cal-key trk-cal-closed'>won / lost</span>":"")+
    (hasFu?"<span class='trk-cal-key trk-cal-fu-plan'>&#128197; follow-up</span>":"");
  var head="<div class='trk-cal-head'>"+
    "<div class='trk-cal-navgrp'>"+
      "<button class='trk-cal-nav' onclick='trkCalShift(-1)' aria-label='Previous month'>&lsaquo;</button>"+
      "<span class='trk-cal-title'>"+first.toLocaleString("en-GB",{month:"long",year:"numeric"})+"</span>"+
      "<button class='trk-cal-nav' onclick='trkCalShift(1)' aria-label='Next month'>&rsaquo;</button>"+
      (month!==today.slice(0,7)||sel?"<button class='trk-chip' onclick='trkCalToday()'>Today</button>":"")+
    "</div>"+
    "<div class='trk-cal-legend'>"+legend+
      (TRK_CAL_SIDE?"":"<button class='trk-cal-sidebtn' onclick='trkCalToggleSide(true)' title='Show the side panel'>&lsaquo; Show panel</button>")+
    "</div></div>";
  var grid="<div class='trk-cal-grid'>"+
    ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(function(w,k){return "<div class='trk-cal-wd"+(k>4?" trk-cal-wd-end":"")+"'>"+w+"</div>";}).join("")+
    cells+"</div>";

  /* side panel row: name, age pill, latest entry */
  function row(it){
    return "<div class='trk-cal-row' onclick='trkOpen(\""+it.p._id+"\")'>"+
      "<div class='trk-cal-row-top'><span class='trk-cal-row-name' title='"+trkEsc(it.p.name)+"'>"+trkEsc(it.p.name)+"</span>"+
      (it.tone==="closed"?"":"<span class='trk-cal-pill trk-cal-"+it.tone+"'>"+(it.n<=0?"today":it.n+"d ago")+"</span>")+"</div>"+
      "<div class='trk-cal-row-sub'>"+trkFmtDate(it.e.date)+" &middot; "+trkEsc(it.e.type)+(it.e.title?" &mdash; "+trkEsc(it.e.title):"")+"</div>"+
    "</div>";
  }
  var side;
  if(sel){
    var s=days[sel]||{ev:[],fu:[]};
    side="<div class='trk-cal-side-h'><button class='trk-cal-back' onclick='trkCalPick(\""+sel+"\")'>&lsaquo; All open projects</button></div>"+
      "<div class='trk-cal-sec'>"+trkFmtDate(sel)+(sel===today?" &middot; today":"")+"</div>"+
      s.fu.map(function(f){
        return "<div class='trk-cal-row' onclick='trkOpen(\""+f.p._id+"\")'><div class='trk-cal-row-top'><span class='trk-cal-row-name' title='"+trkEsc(f.p.name)+"'>"+trkEsc(f.p.name)+"</span></div>"+
          "<div class='trk-cal-row-sub'><span class='trk-cal-key trk-cal-fu-"+f.st+"'>"+TRK_CAL_FU[f.st].ico+" "+TRK_CAL_FU[f.st].label+"</span></div></div>";
      }).join("")+
      (s.ev.map(row).join("")||(s.fu.length?"":"<div class='trk-cal-empty'>No project had its latest update on this day.</div>"));
  }else{
    /* open projects in age bands, oldest first */
    var open=items.filter(function(it){return it.tone!=="closed";}).sort(function(a,b){return b.n-a.n;});
    var bands=[
      {tone:"hot",label:"No update for 30+ days"},
      {tone:"warm",label:"No update for "+TRK_STALE_DAYS+"+ days"},
      {tone:"fresh",label:"Updated in the last "+TRK_STALE_DAYS+" days"}
    ];
    side="<div class='trk-cal-side-h'>Open projects &middot; last update</div>"+
      bands.map(function(b){
        var rows=open.filter(function(it){return it.tone===b.tone;});
        if(!rows.length)return"";
        var shut=TRK_CAL_FOLD.indexOf(b.tone)>-1;
        return "<div class='trk-cal-band"+(shut?" trk-cal-folded":"")+"'>"+
          "<button class='trk-cal-sec trk-cal-sec-"+b.tone+"' aria-expanded='"+(shut?"false":"true")+"' onclick='trkCalToggleBand(this,\""+b.tone+"\")'>"+
            "<i class='trk-cal-chev'>&#9662;</i>"+b.label+"<span>"+rows.length+"</span></button>"+
          "<div class='trk-cal-band-rows'>"+rows.map(row).join("")+"</div></div>";
      }).join("")||"<div class='trk-cal-empty'>No open projects in this view.</div>";
  }

  if(!TRK_CAL_SIDE)return "<div class='trk-cal trk-cal-noside'><div class='trk-cal-main'>"+head+grid+"</div></div>";
  return "<div class='trk-cal'><div class='trk-cal-main'>"+head+grid+"</div><div class='trk-cal-side'>"+
    "<button class='trk-cal-hide' onclick='trkCalToggleSide(false)' title='Hide the side panel' aria-label='Hide the side panel'>&rsaquo;</button>"+
    side+"</div></div>";
}

/* clicking the open project again closes its panel */
/* list view: first click opens the side panel, clicking the same project
   again expands it to the full page */
function trkOpen(id){
  if(TRK_VIEW!=="cal"&&TRK_SEL===id)TRK_EXPAND=true;
  else{TRK_SEL=id;TRK_EXPAND=false;}
  trkRenderKeepRow(id);
}
/* opening or closing the side panel narrows or widens the list, so names
   wrap and rows change height; keep the project's row where it was on
   screen (as cbOpen does in Customer Base). The full page has no list, so
   the row's place is remembered for the way back */
var TRK_ROW_AT=null; /* {id, top} of the row when its full page opened */
function trkRowTop(id){
  var r=id&&document.querySelector(".trk-row[data-id='"+id+"']");
  return r?r.getBoundingClientRect().top:null;
}
function trkRenderKeepRow(id){
  var t0=trkRowTop(id);
  if(t0===null&&TRK_ROW_AT&&TRK_ROW_AT.id===id)t0=TRK_ROW_AT.top;
  renderTracker();
  var t1=trkRowTop(id);
  TRK_ROW_AT=t1===null&&t0!==null?{id:id,top:t0}:null;
  if(t0!==null&&t1!==null&&Math.abs(t1-t0)>1)window.scrollBy(0,t1-t0);
}
function trkExpand(){TRK_EXPAND=true;trkRenderKeepRow(TRK_SEL);}
/* from an expanded project, back returns to the list with its panel open */
function trkBack(){
  var id=TRK_SEL;
  if(TRK_EXPAND&&TRK_VIEW!=="cal")TRK_EXPAND=false;
  else TRK_SEL=null;
  trkRenderKeepRow(id);
}

function trkRenderDetail(){
  var p=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
  if(!p){trkBack();return;}
  var entries=trkEntriesFor(p._id);
  var flag=trkFlag(p.country,18);

  var infoRow=function(label,html){return html?"<div class='trk-info'><div class='trk-info-label'>"+label+"</div><div class='trk-info-val'>"+html+"</div></div>":"";};
  /* the money figures first, large, on a light strip; the rest as a list */
  var money=infoRow("Estimated value",p.estValue!==null?trkValueHtml(p):"")+infoRow("Received",trkReceivedHtml(p))+infoRow("Left to pay",trkLeftHtml(p));
  var header=
    "<button class='trk-back' onclick='trkBack()'>&larr; All projects</button>"+
    "<div class='trk-detail-card trk-detail-simple'>"+
      "<div class='trk-detail-head'>"+
        "<div><div class='trk-detail-name'>"+trkDisplayName(p)+"</div><div class='trk-pn-st'>"+trkStatusLine(p)+"</div></div>"+
        "<button class='edit-btn' onclick='trkEditProject()'>Edit project</button>"+
      "</div>"+trkLowBtn(p)+
      (money?"<div class='trk-money'>"+money+"</div>":"")+
      "<div class='trk-info-grid'>"+
        infoRow("Customer",(p.customer?flag+" "+trkEsc(p.customer):""))+
        infoRow("Country",trkEsc(p.country))+
        infoRow("Project date",trkProjectDate(p))+
        infoRow("Handling office",p.office?"<span class='trk-oftx trk-oftx-"+poOfficeSlug(p.office)+"'>"+trkEsc(p.office)+"</span>":"")+
        infoRow("Solution type",p.solution?"<span class='trk-pn-sol' style='color:"+trkSolutionColor(p.solution)+"'>"+trkEsc(p.solution)+"</span>":"")+
        infoRow("Products of interest",(p.products||[]).map(trkEsc).join(", "))+
        infoRow("Expected close",trkPeriodLabel(p))+
        infoRow("Next follow-up",trkActiveFollowup(p)?trkFmtDate(trkActiveFollowup(p)):"")+
        infoRow("Expenses",typeof poProjectExpensesHtml==="function"?poProjectExpensesHtml(p._id):"")+
        infoRow(trkAllContacts(p).length>1?"Contacts":"Contact",trkAllContacts(p).map(function(c){return "<div class='trk-xc-show'>"+trkEsc(c.name)+
          (c.position?" <span class='trk-contact-pos'>&middot; "+trkEsc(c.position)+"</span>":"")+
          (c.info?" <span class='trk-value-usd'>"+trkEsc(c.info)+"</span>":"")+"</div>";}).join(""))+
      "</div>"+trkPoListHtml(p)+
      (p.notes?"<div class='trk-notes'><div class='trk-notes-label'>Project Description</div>"+trkLines(p.notes)+"</div>":"")+
    "</div>";

  var tl=entries.map(function(e){
    var atts=(e.attachments||[]).map(trkAttHtml).join("");
    return "<div class='trk-tl-item trk-t-"+trkTypeSlug(e.type)+"'><div class='trk-tl-dot'></div><div class='trk-tl-body'>"+
      "<div class='trk-tl-meta'><strong>"+trkFmtDate(e.date)+"</strong> <span class='trk-pn-type trk-t-"+trkTypeSlug(e.type)+"'>"+trkEsc(e.type)+"</span>"+trkAmtTag(e)+
        "<a href='#' class='trk-tl-edit' title='Edit' aria-label='Edit entry' onclick='trkEditEntry(event,\""+e._id+"\")'>"+EDIT_ICO+"</a></div>"+
      (e.title?"<div class='trk-tl-title'>"+trkEsc(e.title)+"</div>":"")+
      (e.details?"<div class='trk-tl-details'>"+trkLines(e.details)+"</div>":"")+
      (atts?"<div class='trk-tl-atts'>"+atts+"</div>":"")+
    "</div></div>";
  }).join("");

  document.getElementById("content").innerHTML=header+
    "<div class='trk-tl-head'><span>Timeline</span>"+
      "<button class='btn-add' onclick='trkOpenEntryModal()'>"+
        "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5' style='width:13px;height:13px'><line x1='12' y1='5' x2='12' y2='19'/><line x1='5' y1='12' x2='19' y2='12'/></svg>"+
        " Add entry</button></div>"+
    (tl?"<div class='trk-timeline trk-tl-simple'>"+tl+"</div>"
       :"<div class='empty'>No timeline entries yet. Click <strong>+ Add entry</strong> to record the enquiry, meeting minutes or a quotation &mdash; that's also where you attach the PDF / Excel files.</div>");
}

/* ===== in-app file viewer =====
   Clicking an attachment chip previews the file right here instead of
   downloading it: PDFs and images render inline, Excel/CSV are parsed
   with SheetJS (lazy-loaded from the CDN on first use) and shown as
   tables with one tab per sheet. Anything else falls back to a link. */

function trkViewFile(a){
  trkOpenViewer(a.getAttribute("href"),a.getAttribute("data-name")||"");
  return false; /* cancel the default navigation/download */
}
function trkToggleViewSize(){
  var mm=document.querySelector("#modal-trk-view .modal");
  var full=mm.classList.toggle("trk-view-full");
  document.getElementById("trk-view-expand").textContent=full?"Shrink":"Expand";
  pdfvLayout();
}
function trkOpenViewer(url,name){
  var m=document.getElementById("modal-trk-view");
  /* each file starts at the normal size */
  var mm=m.querySelector(".modal");
  if(mm)mm.classList.remove("trk-view-full");
  var ex=document.getElementById("trk-view-expand");
  if(ex)ex.textContent="Expand";
  document.getElementById("trk-view-title").textContent=name;
  document.getElementById("trk-view-open").href=url;
  document.getElementById("trk-view-tabs").innerHTML="";
  document.getElementById("trk-view-fzctl").style.display=/\.(xlsx|xlsm|xls|csv)$/i.test(String(name))?"flex":"none";
  var body=document.getElementById("trk-view-body");
  var n=String(name).toLowerCase();
  /* older attachments can have a bare name — fall back to the URL's extension */
  var isPdf=/\.pdf$/.test(n)||/\.pdf(\?|#|$)/i.test(String(url));
  document.getElementById("trk-view-pdfctl").style.display=isPdf?"flex":"none";
  body.classList.toggle("pdfv-body",isPdf);
  pdfvReset();
  m.classList.add("open");
  if(isPdf){
    body.innerHTML="<div class='empty'>Loading PDF&hellip;</div>";
    pdfvOpen(url,name);
  }else if(/\.(png|jpe?g|gif|webp)$/.test(n)){
    body.innerHTML="<div class='empty'>Loading image&hellip;</div>";
    (typeof sbFileObjectUrl==="function"?sbFileObjectUrl(url):Promise.resolve(url)).then(function(src){
      body.innerHTML="<img src='"+trkEsc(src)+"' alt='"+trkEsc(name)+"' style='max-width:100%;height:auto;display:block;margin:0 auto'>";
    }).catch(function(e){
      body.innerHTML="<div class='empty'>Couldn&rsquo;t show this image: "+trkEsc(e.message)+". Try reloading the page, or use Open in new tab.</div>";
    });
  }else if(/\.(xlsx|xlsm|xls|csv)$/.test(n)){
    body.innerHTML="<div class='empty'>Loading spreadsheet&hellip;</div>";
    trkRenderSpreadsheet(url,name);
  }else{
    body.innerHTML="<div class='empty'>No inline preview for this file type. <a href='"+trkEsc(url)+"' target='_blank' rel='noopener'>Open / download it</a> instead.</div>";
  }
}
/* ===== PDF viewer =====
   pdf.js draws each page onto a canvas instead of using an <iframe>:
   phone browsers either won't show a PDF inside an iframe at all
   (Android) or show it stuck at one size (iOS). Zoom is relative to
   "fit width" (1 = page as wide as the viewer). Pinch, double-tap,
   ctrl+wheel (trackpad pinch) and the − / + / Fit buttons all go
   through pdfvSetZoom; one-finger panning stays native scrolling. */
var PDFV={doc:null,sizes:[],zoom:1,base:1,token:0};
var PDFV_MIN=0.5,PDFV_MAX=5;
function pdfvReset(){
  PDFV.token++;
  if(PDFV.doc){try{PDFV.doc.destroy();}catch(e){}}
  PDFV.doc=null;PDFV.sizes=[];PDFV.zoom=1;
}
async function pdfvOpen(url,name){
  var body=document.getElementById("trk-view-body");
  var tok=++PDFV.token;
  try{
    await loadPdfJs();
    /* fetched here (not by pdf.js) so a private file goes out with the sign-in */
    var fr=await fetch(url);
    if(!fr.ok)throw new Error("could not download the PDF ("+fr.status+")");
    var doc=await window.pdfjsLib.getDocument({data:new Uint8Array(await fr.arrayBuffer())}).promise;
    var sizes=[];
    for(var i=1;i<=doc.numPages;i++){
      var vp=(await doc.getPage(i)).getViewport({scale:1});
      sizes.push([vp.width,vp.height]);
    }
    if(tok!==PDFV.token){doc.destroy();return;}
    PDFV.doc=doc;PDFV.sizes=sizes;
    body.innerHTML="<div class='pdfv-pages'>"+sizes.map(function(s,k){
      return "<canvas class='pdfv-page' data-page='"+(k+1)+"'></canvas>";
    }).join("")+"</div>";
    pdfvLayout();
  }catch(err){
    if(tok!==PDFV.token)return;
    /* offline / pdf.js failed — the browser's own viewer beats nothing */
    body.classList.remove("pdfv-body");
    document.getElementById("trk-view-pdfctl").style.display="none";
    body.innerHTML="<iframe class='trk-view-frame' src='"+trkEsc(url)+"' title='"+trkEsc(name)+"'></iframe>";
  }
}
/* fit-width depends on the viewer's width (rotate, Expand) — recompute and redraw */
function pdfvLayout(){
  if(!PDFV.doc)return;
  var avail=document.getElementById("trk-view-body").clientWidth-16;
  if(avail<=0)return;
  PDFV.base=avail/Math.max.apply(null,PDFV.sizes.map(function(s){return s[0];}));
  pdfvRender();
}
/* canvases are resized synchronously (so callers can fix the scroll
   position straight after); the drawing itself is async */
function pdfvRender(){
  var doc=PDFV.doc;if(!doc)return;
  var tok=++PDFV.token;
  document.getElementById("trk-view-zoom").textContent=Math.round(PDFV.zoom*100)+"%";
  var scale=PDFV.base*PDFV.zoom;
  var canvases=document.querySelectorAll("#trk-view-body .pdfv-page");
  PDFV.sizes.forEach(function(s,i){
    canvases[i].style.width=Math.floor(s[0]*scale)+"px";
    canvases[i].style.height=Math.floor(s[1]*scale)+"px";
  });
  var dpr=window.devicePixelRatio||1;
  (async function(){
    for(var i=0;i<canvases.length;i++){
      var page=await doc.getPage(i+1);
      if(tok!==PDFV.token)return;
      var vp=page.getViewport({scale:scale});
      /* iOS refuses canvases over ~16M pixels — past that, draw at a
         lower resolution and let CSS stretch it (soft only at extreme zoom) */
      var px=Math.min(dpr,Math.sqrt(12e6/(vp.width*vp.height)));
      var off=document.createElement("canvas");
      off.width=Math.floor(vp.width*px);off.height=Math.floor(vp.height*px);
      await page.render({canvasContext:off.getContext("2d"),viewport:vp,transform:[px,0,0,px,0,0]}).promise;
      if(tok!==PDFV.token)return;
      /* swap the finished bitmap in at once so pages never flash blank */
      var c=canvases[i];
      c.width=off.width;c.height=off.height;
      c.getContext("2d").drawImage(off,0,0);
    }
  })().catch(function(){});
}
/* zoom keeping the point (fx,fy) — viewer coordinates — under the finger/cursor */
function pdfvSetZoom(z,fx,fy){
  if(!PDFV.doc)return;
  z=Math.max(PDFV_MIN,Math.min(PDFV_MAX,z));
  var body=document.getElementById("trk-view-body");
  if(fx==null){fx=body.clientWidth/2;fy=body.clientHeight/2;}
  var r=z/PDFV.zoom;
  var cx=body.scrollLeft+fx,cy=body.scrollTop+fy;
  PDFV.zoom=z;
  pdfvRender();
  body.scrollLeft=cx*r-fx;
  body.scrollTop=cy*r-fy;
}
function pdfvStep(dir){pdfvSetZoom(PDFV.zoom*(dir>0?1.25:0.8));}
function pdfvFit(){pdfvSetZoom(1,0,0);}
(function(){
  var body=document.getElementById("trk-view-body");
  if(!body)return;
  var pinch=null,lastTap=0,tapX=0,tapY=0;
  function mid(e){
    var r=body.getBoundingClientRect(),a=e.touches[0],b=e.touches[1];
    return{d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),
      x:(a.clientX+b.clientX)/2-r.left,y:(a.clientY+b.clientY)/2-r.top};
  }
  body.addEventListener("touchstart",function(e){
    if(!PDFV.doc||e.touches.length!==2)return;
    var p=mid(e),wrap=body.querySelector(".pdfv-pages");
    pinch={d:p.d,x:p.x,y:p.y,r:1,wrap:wrap};
    /* while pinching, just CSS-scale the pages about the pinch centre;
       the sharp redraw happens once the fingers lift */
    if(wrap)wrap.style.transformOrigin=(body.scrollLeft+p.x)+"px "+(body.scrollTop+p.y)+"px";
  },{passive:true});
  body.addEventListener("touchmove",function(e){
    if(!pinch||e.touches.length!==2)return;
    e.preventDefault();
    var z=Math.max(PDFV_MIN,Math.min(PDFV_MAX,PDFV.zoom*mid(e).d/pinch.d));
    pinch.r=z/PDFV.zoom;
    if(pinch.wrap)pinch.wrap.style.transform="scale("+pinch.r+")";
  },{passive:false});
  body.addEventListener("touchend",function(e){
    if(pinch){
      if(e.touches.length<2){
        var p=pinch;pinch=null;
        if(p.wrap)p.wrap.style.transform="";
        if(Math.abs(p.r-1)>0.01)pdfvSetZoom(PDFV.zoom*p.r,p.x,p.y);
        lastTap=0;
      }
      return;
    }
    /* double-tap toggles fit-width <-> 2.5x at the tapped spot */
    if(!PDFV.doc||e.changedTouches.length!==1||e.touches.length)return;
    var t=e.changedTouches[0],r=body.getBoundingClientRect();
    var x=t.clientX-r.left,y=t.clientY-r.top,now=Date.now();
    if(now-lastTap<320&&Math.abs(x-tapX)<30&&Math.abs(y-tapY)<30){
      e.preventDefault();lastTap=0;
      pdfvSetZoom(PDFV.zoom>1.2?1:2.5,x,y);
    }else{lastTap=now;tapX=x;tapY=y;}
  });
  /* iOS Safari: stop its own page-zoom gesture from kicking in over the viewer */
  body.addEventListener("gesturestart",function(e){if(PDFV.doc)e.preventDefault();});
  body.addEventListener("dblclick",function(e){
    if(!PDFV.doc)return;
    var r=body.getBoundingClientRect();
    pdfvSetZoom(PDFV.zoom>1.2?1:2.5,e.clientX-r.left,e.clientY-r.top);
  });
  /* trackpad pinch arrives as ctrl+wheel */
  body.addEventListener("wheel",function(e){
    if(!PDFV.doc||!e.ctrlKey)return;
    e.preventDefault();
    var r=body.getBoundingClientRect();
    pdfvSetZoom(PDFV.zoom*Math.exp(-e.deltaY*0.01),e.clientX-r.left,e.clientY-r.top);
  },{passive:false});
  var rt=null;
  window.addEventListener("resize",function(){clearTimeout(rt);rt=setTimeout(pdfvLayout,200);});
})();
function trkLoadScript(src){
  return new Promise(function(res,rej){
    var s=document.createElement("script");
    s.src=src;s.onload=res;
    s.onerror=function(){rej(new Error("could not load the spreadsheet viewer (offline?)"));};
    document.head.appendChild(s);
  });
}
function trkLoadSheetJS(){
  return window.XLSX?Promise.resolve():trkLoadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
}
function trkLoadExcelJS(){
  return window.ExcelJS?Promise.resolve():trkLoadScript("https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js");
}
/* SheetJS (free) gives the displayed VALUES ("USD 220.95") but no styling;
   ExcelJS gives the STYLING (fills, bold, merges via theme) but doesn't
   apply number formats. So: values from SheetJS, colors from ExcelJS. */
var TRK_VIEW_SJS=null,TRK_VIEW_EJS=null,TRK_VIEW_THEME=null;
async function trkRenderSpreadsheet(url,name){
  var body=document.getElementById("trk-view-body");
  try{
    var styled=/\.(xlsx|xlsm)$/i.test(name);
    await Promise.all(styled?[trkLoadSheetJS(),trkLoadExcelJS()]:[trkLoadSheetJS()]);
    var r=await fetch(url);
    if(!r.ok)throw new Error("could not fetch the file (HTTP "+r.status+")");
    var buf=await r.arrayBuffer();
    TRK_VIEW_SJS=XLSX.read(new Uint8Array(buf),{type:"array"});
    TRK_VIEW_EJS=null;TRK_VIEW_THEME=null;
    if(styled){
      try{
        var ewb=new ExcelJS.Workbook();
        await ewb.xlsx.load(buf);
        TRK_VIEW_EJS=ewb;
        TRK_VIEW_THEME=trkParseTheme(ewb);
      }catch(e){/* styling is best-effort — values still render */}
    }
    var tabs=document.getElementById("trk-view-tabs");
    tabs.innerHTML=TRK_VIEW_SJS.SheetNames.length>1
      ?TRK_VIEW_SJS.SheetNames.map(function(sn,i){
        return "<button class='trk-chip' data-sheet='"+i+"' onclick='trkShowSheet("+i+")'>"+trkEsc(sn)+"</button>";
      }).join("")
      :"";
    trkShowSheet(0);
  }catch(err){
    body.innerHTML="<div class='empty'>Preview failed: "+trkEsc(err.message)+"<br><a href='"+trkEsc(url)+"' target='_blank' rel='noopener'>Open / download it</a> instead.</div>";
  }
}
/* Theme palette from the workbook's theme XML. Theme color indexes swap
   the dark/light pairs (0↔1, 2↔3) relative to the XML order — an Excel
   quirk, not a bug here. */
function trkParseTheme(ewb){
  try{
    var xml=ewb.model&&ewb.model.themes&&ewb.model.themes.theme1;
    if(!xml)return null;
    var scheme=xml.match(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/);
    if(!scheme)return null;
    var cols=[],re=/<a:(?:srgbClr val="([0-9A-Fa-f]{6})"|sysClr[^>]*lastClr="([0-9A-Fa-f]{6})")/g,m;
    while((m=re.exec(scheme[0]))&&cols.length<12)cols.push(m[1]||m[2]);
    if(cols.length<10)return null;
    return [cols[1],cols[0],cols[3],cols[2]].concat(cols.slice(4));
  }catch(e){return null;}
}
function trkThemeColor(idx,tint){
  if(!TRK_VIEW_THEME||idx==null||idx>=TRK_VIEW_THEME.length)return null;
  var hex=TRK_VIEW_THEME[idx];
  var r=parseInt(hex.slice(0,2),16),g=parseInt(hex.slice(2,4),16),b=parseInt(hex.slice(4,6),16);
  if(tint>0){r=Math.round(r+(255-r)*tint);g=Math.round(g+(255-g)*tint);b=Math.round(b+(255-b)*tint);}
  else if(tint<0){r=Math.round(r*(1+tint));g=Math.round(g*(1+tint));b=Math.round(b*(1+tint));}
  return "rgb("+r+","+g+","+b+")";
}
function trkCellColor(c){
  if(!c)return null;
  if(c.argb)return "#"+(c.argb.length===8?c.argb.slice(2):c.argb);
  if(c.theme!==undefined)return trkThemeColor(c.theme,c.tint||0);
  return null;
}
/* ---- freeze panes ----
   Priority: the freeze the file's author set in Excel; otherwise a guess
   (leading mostly-text columns = labels, leading number-free rows =
   titles/headers); the +/- controls override either for the open sheet. */
var TRK_VIEW_SHEET=0,TRK_VIEW_FZ={cols:1,rows:0};
function trkGuessFreeze(ws,range,es){
  if(es&&es.views&&es.views[0]&&es.views[0].state==="frozen"){
    return {cols:es.views[0].xSplit||0,rows:es.views[0].ySplit||0};
  }
  var maxR=Math.min(range.e.r,range.s.r+80);
  var cols=0;
  for(var c=range.s.c;c<=Math.min(range.s.c+3,range.e.c);c++){
    var num=0,txt=0;
    for(var r=range.s.r;r<=maxR;r++){
      var cell=ws[XLSX.utils.encode_cell({r:r,c:c})];
      if(!cell||cell.v==null||cell.v==="")continue;
      if(cell.t==="n")num++;else txt++;
    }
    if(txt>num&&txt>0)cols++;else break;
  }
  var rows=0;
  for(var r2=range.s.r;r2<=Math.min(range.e.r,range.s.r+4);r2++){
    var hasNum=false,hasAny=false;
    for(var c2=range.s.c;c2<=Math.min(range.e.c,range.s.c+59);c2++){
      var cl=ws[XLSX.utils.encode_cell({r:r2,c:c2})];
      if(cl&&cl.v!=null&&cl.v!==""){hasAny=true;if(cl.t==="n"){hasNum=true;break;}}
    }
    if(hasNum)break;
    rows++;
    if(!hasAny&&rows>2)break; /* stop drifting through blank space */
  }
  return {cols:Math.max(1,Math.min(cols,3)),rows:Math.min(rows,4)};
}
function trkFreezeLabels(){
  var ec=document.getElementById("trk-fz-cols"),er=document.getElementById("trk-fz-rows");
  if(ec)ec.textContent=TRK_VIEW_FZ.cols;
  if(er)er.textContent=TRK_VIEW_FZ.rows;
}
function trkFreezeAdj(which,d){
  TRK_VIEW_FZ[which]=Math.max(0,Math.min(6,TRK_VIEW_FZ[which]+d));
  trkFreezeLabels();
  trkShowSheet(TRK_VIEW_SHEET,true);
}
/* Sticky offsets need real cell widths/heights, so they're measured after
   the table is in the DOM: each frozen column/row cell gets left/top from
   the column's rendered position. */
function trkApplyFreezeOffsets(holder){
  var table=holder.querySelector("table");
  if(!table)return;
  holder.scrollLeft=0;holder.scrollTop=0;
  /* sticky cells are "positioned", so offsetTop/Left would measure from the
     modal, not the table — use rect differences instead */
  var tRect=table.getBoundingClientRect();
  var lefts={},tops={};
  table.querySelectorAll("td[data-fc]").forEach(function(td){
    var j=td.getAttribute("data-fc");
    if(lefts[j]===undefined)lefts[j]=td.getBoundingClientRect().left-tRect.left;
  });
  table.querySelectorAll("td[data-fc]").forEach(function(td){
    td.style.left=(lefts[td.getAttribute("data-fc")]||0)+"px";
  });
  table.querySelectorAll("td[data-fr]").forEach(function(td){
    var j=td.getAttribute("data-fr");
    if(tops[j]===undefined)tops[j]=td.getBoundingClientRect().top-tRect.top;
  });
  table.querySelectorAll("td[data-fr]").forEach(function(td){
    td.style.top=(tops[td.getAttribute("data-fr")]||0)+"px";
  });
}
function trkShowSheet(i,keepFreeze){
  var wb=TRK_VIEW_SJS;
  if(!wb)return;
  TRK_VIEW_SHEET=i;
  document.querySelectorAll("#trk-view-tabs .trk-chip").forEach(function(b){
    b.classList.toggle("active",Number(b.dataset.sheet)===i);
  });
  var body=document.getElementById("trk-view-body");
  var name=wb.SheetNames[i],ws=wb.Sheets[name];
  if(!ws||!ws["!ref"]){body.innerHTML="<div class='empty'>This sheet is empty.</div>";return;}
  var range=XLSX.utils.decode_range(ws["!ref"]);
  var maxR=Math.min(range.e.r,range.s.r+499),maxC=Math.min(range.e.c,range.s.c+59);
  var covered={},span={};
  (ws["!merges"]||[]).forEach(function(m){
    span[m.s.r+"_"+m.s.c]={cs:m.e.c-m.s.c+1,rs:m.e.r-m.s.r+1};
    for(var r=m.s.r;r<=m.e.r;r++)for(var c=m.s.c;c<=m.e.c;c++)
      if(r!==m.s.r||c!==m.s.c)covered[r+"_"+c]=1;
  });
  var es=TRK_VIEW_EJS?TRK_VIEW_EJS.getWorksheet(name):null;
  if(!keepFreeze)TRK_VIEW_FZ=trkGuessFreeze(ws,range,es);
  trkFreezeLabels();
  var fzC=range.s.c+TRK_VIEW_FZ.cols,fzR=range.s.r+TRK_VIEW_FZ.rows;
  var html="<table>";
  for(var r=range.s.r;r<=maxR;r++){
    html+="<tr>";
    for(var c=range.s.c;c<=maxC;c++){
      if(covered[r+"_"+c])continue;
      var cell=ws[XLSX.utils.encode_cell({r:r,c:c})];
      var text=cell?(cell.w!==undefined?cell.w:(cell.v!=null?String(cell.v):"")):"";
      var st="",attrs="";
      var sp=span[r+"_"+c];
      if(sp){
        if(sp.cs>1)attrs+=" colspan='"+sp.cs+"'";
        if(sp.rs>1)attrs+=" rowspan='"+sp.rs+"'";
      }
      try{
        if(es){
          var ec=es.getRow(r+1).getCell(c+1);
          var bg=(ec.fill&&ec.fill.type==="pattern"&&ec.fill.pattern!=="none")?trkCellColor(ec.fill.fgColor):null;
          var fc=ec.font?trkCellColor(ec.font.color):null;
          if(bg)st+="background:"+bg+";";
          /* excel fills are designed for dark-on-light — keep the text dark
             on a colored cell even when the app is in a dark theme */
          if(bg&&!fc)fc="#2a2a2a";
          if(fc)st+="color:"+fc+";";
          if(ec.font&&ec.font.bold)st+="font-weight:600;";
          var al=ec.alignment&&ec.alignment.horizontal;
          if(al&&al!=="fill")st+="text-align:"+al+";";
          else if(cell&&cell.t==="n")st+="text-align:right;";
        }else if(cell&&cell.t==="n")st+="text-align:right;";
      }catch(e){/* style of one cell failing shouldn't kill the table */}
      var cls=[];
      if(c<fzC){cls.push("trk-fz-col");attrs+=" data-fc='"+(c-range.s.c)+"'";}
      if(r<fzR){cls.push("trk-fz-row");attrs+=" data-fr='"+(r-range.s.r)+"'";}
      if(cls.length)attrs+=" class='"+cls.join(" ")+"'";
      html+="<td"+attrs+(st?" style='"+st+"'":"")+">"+trkEsc(text)+"</td>";
    }
    html+="</tr>";
  }
  html+="</table>";
  if(range.e.r>maxR||range.e.c>maxC)html+="<div class='empty'>Large sheet — preview truncated. Use &quot;Open in new tab&quot; for the full file.</div>";
  body.innerHTML="<div class='trk-sheet-holder'>"+html+"</div>";
  trkApplyFreezeOffsets(body);
}

/* ===== global "+ Add entry" button (toolbar) ===== */
function trkOpenAdd(){
  if(TRK_SEL&&TRK_VIEW==="cal")trkOpenEntryModal();
  else trkOpenProjectModal();
}

/* ===== project modal ===== */
function trkAlpha(a,b){return a.localeCompare(b,undefined,{sensitivity:"base"});}
function trkComboValues(field){
  var vals=TRK_PROJECTS.map(function(p){return p[field];});
  if(field==="customer"&&typeof allDealCustomers==="function")vals=vals.concat(allDealCustomers());
  if(field==="country"&&typeof allDealCountries==="function")vals=vals.concat(allDealCountries());
  var seen={},out=[];
  vals.forEach(function(v){
    v=String(v||"").trim();
    if(!v||seen[v.toLowerCase()])return;
    seen[v.toLowerCase()]=1;out.push(v);
  });
  return out.sort(trkAlpha);
}
/* Type-ahead: plain text input + the shared drop-down list (js/dropdown.js)
   of existing values; typing a brand-new value just works. With onPick
   (multi-value mode, e.g. products), choosing or pressing Enter hands the
   value to onPick instead of filling the input. Safe to call repeatedly. */
function trkSuggestInit(inputId,getValues,onPick){
  ddSuggest(document.getElementById(inputId),getValues,onPick);
}
function trkInitProjectSuggests(){
  trkSuggestInit("tp-customer",trkCustomerNames);
  document.getElementById("tp-customer")._ddAlso=trkCustomerAlso;
  trkSuggestInit("tp-country",function(){return trkComboValues("country");});
  trkSuggestInit("tp-solution",trkSolutionValues);
  var solEl=document.getElementById("tp-solution");
  if(!solEl._prodVis){solEl._prodVis=1;solEl.addEventListener("input",trkSyncProductsVis);solEl.addEventListener("change",trkSyncProductsVis);}
  trkSuggestInit("tp-product",function(){
    /* Vocabulary = the master model list PLUS products free-typed on any
       tracker project (qty prefixes like "79× " stripped), minus what's
       already on this project. */
    function bare(s){return String(s||"").replace(/^\s*\d+\s*[x×]\s*/i,"").trim();}
    var seen={},list=[];
    function add(name){
      var b=bare(name);
      if(b&&!seen[b.toLowerCase()]){seen[b.toLowerCase()]=true;list.push(b);}
    }
    (typeof getModelList==="function"?getModelList():[]).forEach(add);
    TRK_PROJECTS.forEach(function(p){(p.products||[]).forEach(add);});
    var have={};
    TRK_PROD.forEach(function(p){have[bare(p).toLowerCase()]=true;});
    return list.filter(function(m){return !have[m.toLowerCase()];}).sort(trkAlpha);
  },function(v){trkAddProduct(v);});
}
/* Products of interest — staged chips, saved as a jsonb string array */
var TRK_PROD=[];
function trkRenderProducts(){
  document.getElementById("tp-products").innerHTML=TRK_PROD.map(function(pr,i){
    return "<span class='att-item'>"+trkEsc(pr)+" <a href='#' class='att-remove' title='Remove' onclick='trkRemoveProduct(event,"+i+")'>&#10005;</a></span>";
  }).join("")||"<span class='att-empty'>Nothing added yet.</span>";
}
function trkAddProduct(v){
  var inp=document.getElementById("tp-product");
  var qEl=document.getElementById("tp-product-qty");
  v=String(v!==undefined?v:inp.value).trim();
  if(!v)return;
  var q=qEl?qEl.value.trim():"";
  if(q)v=q+"× "+v;                       /* "50× TK180" */
  if(TRK_PROD.map(function(p){return p.toLowerCase();}).indexOf(v.toLowerCase())===-1)TRK_PROD.push(v);
  inp.value="";
  if(qEl)qEl.value="";
  trkRenderProducts();
  trkAutoName();
}
function trkRemoveProduct(e,i){
  if(e)e.preventDefault();
  TRK_PROD.splice(i,1);
  trkRenderProducts();
  trkAutoName();
}

/* ===== auto project name =====
   Standard format: "Customer — 50× Model" (the card appends the first
   entry date on its own). The name field live-fills from the customer
   and product fields, but stops as soon as the user types their own
   name; it resumes if they clear the field. */
function trkComposedName(){
  var cEl=document.getElementById("tp-customer");
  var customer=cEl?cEl.value.trim():"";
  var prods=TRK_PROD.slice(0,3).join(", ")+(TRK_PROD.length>3?" +"+(TRK_PROD.length-3):"");
  if(!customer)return TRK_PROD.length?prods:"";
  return customer+(TRK_PROD.length?" — "+prods:"");
}
var TRK_NAME_AUTO="";
function trkAutoName(){
  var el=document.getElementById("tp-name");
  if(!el)return;
  var cur=el.value.trim();
  if(cur&&cur!==TRK_NAME_AUTO)return;       /* user wrote their own */
  TRK_NAME_AUTO=trkComposedName();
  el.value=TRK_NAME_AUTO;
}
/* The "↻ Auto" button: regenerate the name from the current fields.
   Setting the field to the composed value also re-arms live auto-fill
   (a hand-written name normally switches it off). */
function trkResetAutoName(){
  TRK_NAME_AUTO=trkComposedName();
  document.getElementById("tp-name").value=TRK_NAME_AUTO;
}
(function trkWireAutoName(){
  var c=document.getElementById("tp-customer");
  if(!c)return;
  c.addEventListener("input",trkAutoName);
  c.addEventListener("blur",trkAutoName);   /* suggest clicks set the value programmatically */
})();
function trkProductChips(p,max){
  var prods=p.products||[];
  if(!prods.length)return"";
  var shown=max?prods.slice(0,max):prods;
  return shown.map(function(pr){return "<span class='trk-badge trk-prod'>"+trkEsc(pr)+"</span>";}).join(" ")+
    (max&&prods.length>max?" <span class='trk-value-usd'>+"+(prods.length-max)+" more</span>":"");
}
/* ===== project kind =====
   "Customer" (the default sales pipeline) or "Other" (not customer
   related — internal tasks, admin, anything). Other hides every
   customer/deal/contact field and stores the project with the fixed
   status "Other", so the modal's toggle is the only place the kind is
   chosen; it round-trips through the status column, no schema change. */
var TRK_KIND="Customer";
function trkSetKind(k){
  TRK_KIND=k;
  if(k==="Other")trkClearRequired();
  var other=k==="Other";
  document.getElementById("tp-kind-customer").classList.toggle("active",!other);
  document.getElementById("tp-kind-other").classList.toggle("active",other);
  document.querySelectorAll("#modal-trk-project .tp-cust-only").forEach(function(el){
    el.style.display=other?"none":"";
  });
  document.getElementById("tp-name-hint").style.display=other?"none":"";
  document.getElementById("tp-name-auto").style.display=other?"none":"";
  document.getElementById("tp-kind-hint").style.display=other?"":"none";
  document.getElementById("tp-name").placeholder=other
    ?"e.g. Office renovation — contractor updates"
    :"e.g. Biman — 50× TK180 — boarding pass printers";
  if(other)trkSyncPaymentVis("Other"); /* payment row is Won-only */
  trkSyncProductsVis();
  trkAutoFill();
}
/* Fire fighting projects have no printer models — hide Products of interest */
function trkSyncProductsVis(){
  var g=document.getElementById("tp-products-group");
  if(!g)return;
  var fire=/^\s*fire\s*fight/i.test(document.getElementById("tp-solution").value);
  g.style.display=(TRK_KIND==="Other"||fire)?"none":"";
}
/* ===== extra contacts ===== */
var TRK_XC=[];
/* main contact first, then the extras; empty ones left out */
function trkAllContacts(p){
  var all=[{name:p.contactName,position:p.contactPosition,info:p.contactInfo}].concat(p.extraContacts||[]);
  return all.filter(function(c){return c&&(c.name||c.info||c.position);});
}
function trkRenderContacts(){
  var el=document.getElementById("tp-xc-list");
  if(!el)return;
  var attrs=" autocomplete='off' data-1p-ignore data-lpignore='true' data-bwignore data-form-type='other'";
  el.innerHTML=TRK_XC.map(function(c,i){
    return "<div class='trk-xc-row'>"+
      "<div class='trk-xc-head'><span>Contact "+(i+2)+"</span><button type='button' class='trk-xc-del' title='Remove this contact' onclick='trkRemoveContact("+i+")'>Remove</button></div>"+
      "<div class='trk-xc-grid'>"+
        "<input"+attrs+" data-xc='"+i+"' data-k='name' placeholder='Contact person' value='"+trkEsc(c.name)+"' oninput='trkXcInput(this)'>"+
        "<input"+attrs+" data-xc='"+i+"' data-k='position' placeholder='Position (optional)' value='"+trkEsc(c.position)+"' oninput='trkXcInput(this)'>"+
        "<input"+attrs+" class='trk-xc-info' data-xc='"+i+"' data-k='info' placeholder='Email / phone' value='"+trkEsc(c.info)+"' oninput='trkXcInput(this)'>"+
      "</div></div>";
  }).join("");
}
function trkXcInput(inp){var c=TRK_XC[+inp.getAttribute("data-xc")];if(c)c[inp.getAttribute("data-k")]=inp.value;}
function trkAddContact(){
  TRK_XC.push({name:"",position:"",info:""});
  trkRenderContacts();
  var ins=document.querySelectorAll("#tp-xc-list input[data-k='name']");
  if(ins.length)ins[ins.length-1].focus();
}
function trkRemoveContact(i){TRK_XC.splice(i,1);trkRenderContacts();}
function trkClearRequired(){
  document.querySelectorAll("#modal-trk-project .trk-missing").forEach(function(g){g.classList.remove("trk-missing");});
  trkReqMsg("");
}
function trkOpenProjectModal(){
  var m=document.getElementById("modal-trk-project");
  trkClearRequired();
  m.removeAttribute("data-edit-id");
  document.getElementById("trk-project-modal-title").textContent="Add Project";
  document.getElementById("btn-delete-trk-project").style.display="none";
  m.querySelectorAll("input,textarea").forEach(function(el){el.value="";});
  trkInitProjectSuggests();
  TRK_PROD=[];trkRenderProducts();
  TRK_XC=[];trkRenderContacts();
  TRK_NAME_AUTO="";
  trkSetKind("Customer");
  document.getElementById("tp-office").value="";
  document.getElementById("tp-close-period").value="";
  trkSetStatusDisplay("Enquiry");
  trkSetPaymentDisplay("");
  trkSyncPaymentVis("Enquiry");
  document.getElementById("btn-lost-trk-project").style.display="none";
  document.getElementById("tp-currency").value="USD";
  trkAutoFillReset();
  trkFollowupMin(document.getElementById("tp-followup"));
  m.classList.add("open");
}
/* the Payment field only applies to Won projects */
function trkSyncPaymentVis(status){
  var wrap=document.getElementById("tp-payment-wrap");
  if(wrap)wrap.style.display=status==="Won"?"":"none";
}
/* Status is read-only in the editor — the timeline drives it. */
function trkSetStatusDisplay(status){
  var el=document.getElementById("tp-status-display");
  if(!el)return;
  el.innerHTML=trkStatusBadge(status)+
    " <span style='font-size:10.5px;color:var(--text-faint)'>from the timeline &mdash; quotation &rArr; Quoted; PO, invoice, payment or delivery &rArr; Won</span>";
}
/* Mark as lost / Reopen — the only manual status action. Reopening
   re-derives from the timeline. */
async function trkToggleLost(){
  var m=document.getElementById("modal-trk-project");
  var id=m.getAttribute("data-edit-id");
  var p=TRK_PROJECTS.find(function(x){return x._id===id;});
  if(!p)return;
  var was=p.status,next=was==="Lost"?(p.status="Enquiry",trkDerivedStatus(p)):"Lost";
  p.status=was;
  showLoad("Saving...");
  try{await sbPatch("tracker_projects",p._id,{status:next});}
  catch(err){sbNotSaved(err,"The status");return;}
  p.status=next;
  hideLoad();
  closeModal("modal-trk-project");
  renderTracker();
}
/* Payment is read-only here — it is driven by "Payment received"
   timeline entries, so the modal just shows the current state. */
function trkSetPaymentDisplay(pay){
  var el=document.getElementById("tp-payment-display");
  if(!el)return;
  el.innerHTML=trkPaymentBadge({status:"Won",payment:pay})+
    " <span style='font-size:10.5px;color:var(--text-faint)'>set by &ldquo;Payment received&rdquo; entries in the timeline</span>";
}
function trkEditProject(){
  trkClearRequired();
  var p=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
  if(!p)return;
  var m=document.getElementById("modal-trk-project");
  m.setAttribute("data-edit-id",p._id);
  document.getElementById("trk-project-modal-title").textContent="Edit Project";
  document.getElementById("btn-delete-trk-project").style.display="inline-flex";
  document.getElementById("tp-name").value=p.name;
  trkInitProjectSuggests();
  trkSetKind(p.status==="Other"?"Other":"Customer");
  document.getElementById("tp-customer").value=p.customer;
  document.getElementById("tp-country").value=p.country;
  document.getElementById("tp-solution").value=p.solution||"";
  trkSyncProductsVis();
  TRK_PROD=(p.products||[]).slice();trkRenderProducts();
  /* if the stored name matches the composed format, keep it in sync
     with later customer/product edits; a custom name stays untouched */
  TRK_NAME_AUTO=trkComposedName();
  document.getElementById("tp-office").value=p.office||"";
  trkSetStatusDisplay(p.status);
  trkSetPaymentDisplay(p.payment);
  trkSyncPaymentVis(p.status);
  var lostBtn=document.getElementById("btn-lost-trk-project");
  lostBtn.style.display=p.status==="Other"?"none":"inline-flex"; /* no pipeline to lose */
  lostBtn.textContent=p.status==="Lost"?"Reopen project":"Mark as lost";
  document.getElementById("tp-value").value=p.estValue===null?"":p.estValue;
  document.getElementById("tp-currency").value=p.currency||"USD";
  /* period picker: prefer the stored period; legacy date-only projects
     load as their month */
  var perM=/^(\d{4})-(Q[1-4]|\d{2})$/.exec(p.expectedPeriod||"");
  if(perM){
    document.getElementById("tp-close-period").value=perM[2];
    document.getElementById("tp-close-year").value=perM[1];
  }else if(p.expectedDate){
    document.getElementById("tp-close-period").value=String(p.expectedDate).slice(5,7);
    document.getElementById("tp-close-year").value=String(p.expectedDate).slice(0,4);
  }else{
    document.getElementById("tp-close-period").value="";
    document.getElementById("tp-close-year").value="";
  }
  document.getElementById("tp-contact").value=p.contactName;
  document.getElementById("tp-position").value=p.contactPosition;
  document.getElementById("tp-contact-info").value=p.contactInfo;
  TRK_XC=(p.extraContacts||[]).map(function(c){return {name:c.name||"",position:c.position||"",info:c.info||""};});
  trkRenderContacts();
  document.getElementById("tp-notes").value=p.notes;
  document.getElementById("tp-followup").value=trkActiveFollowup(p);
  trkFollowupMin(document.getElementById("tp-followup"));
  m.classList.add("open");
}
var TRK_REQUIRED=[["tp-customer","Customer"],["tp-country","Country"],["tp-office","Handling office"],["tp-solution","Solution type"]];
/* marks empty required fields red, focuses the first, says which */
function trkCheckRequired(){
  var miss=[];
  TRK_REQUIRED.forEach(function(f){
    var el=document.getElementById(f[0]);
    var empty=!el.value.trim();
    el.closest(".form-group").classList.toggle("trk-missing",empty);
    if(empty){
      miss.push(f[1]);
      if(!el._reqWired){el._reqWired=1;el.addEventListener(el.tagName==="SELECT"?"change":"input",function(){
        if(el.value.trim())el.closest(".form-group").classList.remove("trk-missing");
        var left=document.querySelectorAll("#modal-trk-project .trk-missing").length;
        if(!left)trkReqMsg("");
      });}
    }
  });
  if(!miss.length){trkReqMsg("");return true;}
  trkReqMsg("Please fill in: "+miss.join(", "));
  var first=document.getElementById(TRK_REQUIRED.filter(function(f){return miss.indexOf(f[1])>-1;})[0][0]);
  first.scrollIntoView({block:"center",behavior:"smooth"});
  first.removeAttribute("readonly");first.focus({preventScroll:true});
  return false;
}
function trkReqMsg(t){
  var m=document.getElementById("tp-req-msg");
  if(!m)return;
  m.textContent=t;m.style.display=t?"":"none";
}
async function trkSaveProject(){
  var other=TRK_KIND==="Other";
  var name=document.getElementById("tp-name").value.trim();
  var customer=document.getElementById("tp-customer").value.trim();
  /* customer projects need customer, country, office and solution */
  if(!other&&!trkCheckRequired())return;
  /* a product typed but never added shouldn't be lost */
  if(!other&&document.getElementById("tp-product").value.trim())trkAddProduct();
  if(!name){
    /* Standard auto-name; the card appends the first entry date itself. */
    name=other?"":trkComposedName();
    if(!name){alert(other?"Please give it a name.":"Please pick a customer or give the project a name.");return;}
  }
  var valRaw=document.getElementById("tp-value").value;
  /* payment is owned by "Payment received" entries — carry it over
     untouched when editing, start empty on a new project */
  var mEl=document.getElementById("modal-trk-project");
  var prevId=mEl.getAttribute("data-edit-id");
  var prev=prevId?TRK_PROJECTS.find(function(x){return x._id===prevId;}):null;
  /* An Other project keeps none of the customer/deal fields — switching
     kind on an existing project deliberately clears them. Its status is
     the fixed "Other"; switching back to Customer starts at Enquiry and
     the reconcile pass re-derives from the timeline on the next render. */
  var p={
    name:name,
    customer:other?"":customer,
    country:other?"":document.getElementById("tp-country").value.trim(),
    office:document.getElementById("tp-office").value,
    solution:document.getElementById("tp-solution").value.trim(), /* applies to Other too — e.g. fire fighting */
    status:other?"Other":(prev&&prev.status!=="Other"?prev.status:"Enquiry"),
    payment:prev?(prev.payment||""):"",
    lowPriority:prev?!!prev.lowPriority:false,
    done:prev?!!prev.done:false,
    products:other?[]:TRK_PROD.slice(),
    estValue:(other||valRaw==="")?null:parseFloat(valRaw),
    currency:document.getElementById("tp-currency").value,
    expectedPeriod:other?"":(function(){
      var per=document.getElementById("tp-close-period").value;
      var yr=document.getElementById("tp-close-year").value.trim();
      return (per&&/^\d{4}$/.test(yr))?yr+"-"+per:"";
    })(),
    contactName:other?"":document.getElementById("tp-contact").value.trim(),
    contactPosition:other?"":document.getElementById("tp-position").value.trim(),
    contactInfo:other?"":document.getElementById("tp-contact-info").value.trim(),
    extraContacts:other?[]:TRK_XC.map(function(c){return {name:(c.name||"").trim(),position:(c.position||"").trim(),info:(c.info||"").trim()};}).filter(function(c){return c.name||c.info;}),
    notes:document.getElementById("tp-notes").value.trim(),
    nextFollowup:document.getElementById("tp-followup").value||""
  };
  /* keep expected_date at the period's last day for overdue checks */
  p.expectedDate=trkPeriodEnd(p.expectedPeriod);
  var m=document.getElementById("modal-trk-project");
  var editId=m.getAttribute("data-edit-id");
  showLoad("Saving...");
  try{
    if(editId){
      var r1=await fetch(SB_URL+"/rest/v1/tracker_projects?id=eq."+editId,{method:"PATCH",headers:sbH(),body:JSON.stringify(trkPToDb(p))});
      if(!r1.ok)throw new Error("HTTP "+r1.status);
      var idx=TRK_PROJECTS.findIndex(function(x){return x._id===editId;});
      if(idx>-1){p._id=editId;p.createdAt=TRK_PROJECTS[idx].createdAt;TRK_PROJECTS[idx]=p;}
    }else{
      var r=await trkInsert("tracker_projects",trkPToDb(p));
      if(!r||!r[0])throw new Error("insert failed");
      p._id=r[0].id;p.createdAt=r[0].created_at;
      TRK_PROJECTS.push(p);
    }
  }catch(err){hideLoad();alert("Save failed: "+err.message);return;}
  hideLoad();
  closeModal("modal-trk-project");
  renderTracker();
}
async function trkDeleteProject(){
  var m=document.getElementById("modal-trk-project");
  var editId=m.getAttribute("data-edit-id");
  if(!editId)return;
  var p=TRK_PROJECTS.find(function(x){return x._id===editId;});
  if(!confirm("Delete \""+(p?p.name:"this project")+"\" and its whole timeline permanently?"))return;
  showLoad("Deleting...");
  if(!(await sbDelete("tracker_projects",editId))){hideLoad();alert("Couldn't delete it: no answer from the database (connection or sign-in). Nothing was changed.");return;} /* entries cascade in DB */
  TRK_PROJECTS=TRK_PROJECTS.filter(function(x){return x._id!==editId;});
  TRK_ENTRIES=TRK_ENTRIES.filter(function(e){return e.projectId!==editId;});
  TRK_SEL=null;
  hideLoad();
  closeModal("modal-trk-project");
  renderTracker();
}

/* ===== entry modal ===== */
function trkRenderAttList(){
  var el=document.getElementById("te-att-list");
  if(!el)return;
  el.innerHTML=TRK_ATT.map(function(a,i){
    var name=a.url
      ?"<a href='"+trkEsc(a.url)+"' target='_blank' rel='noopener'>"+trkEsc(a.name)+"</a>"
      :trkEsc(a.name)+" <em>(uploads on save)</em>";
    return "<span class='att-item"+(a.url?"":" att-pending")+"'>"+trkFileIcon(a.name)+" "+name+
      (/\.pdf$/i.test(a.name||"")&&typeof trkPoRescan==="function"?" <a href='#' class='att-read' title='Read this PDF again and fill in the details' onclick='trkPoRescan(event,"+i+")'>&#9889; Read</a>":"")+
      " <a href='#' class='att-remove' title='Remove' onclick='trkRemoveAtt(event,"+i+")'>&#10005;</a></span>";
  }).join("")||"<span class='att-empty'>No files yet. Attach the meeting minutes, quotation PDF or Excel.</span>";
}
function trkAddFiles(){
  var input=document.getElementById("te-files");
  var files=input&&input.files?Array.prototype.slice.call(input.files):[];
  files.forEach(function(f){TRK_ATT.push({name:f.name||"file",file:f});});
  if(input)input.value="";
  trkRenderAttList();
  if(typeof trkPoScan==="function")trkPoScan(files);
}
function trkRemoveAtt(e,i){
  if(e)e.preventDefault();
  var gone=TRK_ATT[i];
  TRK_ATT.splice(i,1);
  if(gone&&typeof trkPoDropped==="function")trkPoDropped(gone.name);
  trkRenderAttList();
}
/* Drag & drop onto the open entry modal stages files exactly like the
   file picker. The overlay covers the screen while open, so a drop
   anywhere lands here instead of the browser opening the file. */
(function trkInitDrop(){
  var zone=document.getElementById("modal-trk-entry");
  var box=document.getElementById("te-drop");
  if(!zone)return;
  ["dragenter","dragover"].forEach(function(ev){
    zone.addEventListener(ev,function(e){
      if(!zone.classList.contains("open"))return;
      e.preventDefault();e.stopPropagation();
      if(box)box.classList.add("trk-dragover");
    });
  });
  zone.addEventListener("dragleave",function(e){
    if(!zone.classList.contains("open"))return;
    e.preventDefault();
    if(box&&(!e.relatedTarget||!zone.contains(e.relatedTarget)))box.classList.remove("trk-dragover");
  });
  zone.addEventListener("drop",function(e){
    if(!zone.classList.contains("open"))return;
    e.preventDefault();e.stopPropagation();
    if(box)box.classList.remove("trk-dragover");
    var files=(e.dataTransfer&&e.dataTransfer.files)?Array.prototype.slice.call(e.dataTransfer.files):[];
    files.forEach(function(f){TRK_ATT.push({name:f.name||"file",file:f});});
    if(files.length){trkRenderAttList();if(typeof trkPoScan==="function")trkPoScan(files);}
  });
})();
async function trkUploadFile(file){
  var safe=(file.name||"file").replace(/[^a-zA-Z0-9._-]/g,"_");
  var path="tracker/"+Date.now()+"-"+safe;
  var r=await fetch(SB_URL+"/storage/v1/object/documents/"+path,{
    method:"POST",
    headers:{"apikey":SB_KEY,"Authorization":"Bearer "+sbToken(),"Content-Type":file.type||"application/octet-stream"},
    body:file
  });
  if(!r.ok)throw new Error("upload failed (HTTP "+r.status+")");
  return SB_URL+"/storage/v1/object/public/documents/"+path;
}
function trkOpenEntryModal(){
  var m=document.getElementById("modal-trk-entry");
  m.removeAttribute("data-edit-id");
  document.getElementById("trk-entry-modal-title").textContent="Add Timeline Entry";
  document.getElementById("btn-delete-trk-entry").style.display="none";
  document.getElementById("te-date").value=new Date().toISOString().slice(0,10);
  document.getElementById("te-type").value="Note";
  document.getElementById("te-title").value="";
  document.getElementById("te-details").value="";
  document.getElementById("te-payment").value="Partially paid";
  document.getElementById("te-amount").value="";
  document.getElementById("te-forpo").dataset.want="";
  trkSyncEntryPaymentVis();
  trkPrefillFollowup();
  var fi=document.getElementById("te-files");if(fi)fi.value="";
  TRK_ATT=[];
  trkRenderAttList();
  if(typeof trkPoReset==="function")trkPoReset();
  m.classList.add("open");
}
/* The follow-up date lives on the project (shared, not per entry). The
   entry form's box starts with the upcoming follow-up, if there is one:
   a new date replaces it, and emptying the box removes it (a note under
   the box says so). */
function trkPrefillFollowup(){
  var p=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
  var el=document.getElementById("te-followup");
  el.value=trkUpcomingFollowup(p);el.dataset.cleared="";
  if(!el._fuWired){el._fuWired=1;el.addEventListener("input",function(){
    /* a half-typed date also reads as empty, but removes nothing */
    el.dataset.cleared=!el.value&&!el.validity.badInput&&trkUpcomingFollowup(TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;}))?"1":"";
    trkFuHint();
  });}
  trkFollowupMin(el);
  trkFuHint();
}
/* the follow-up still ahead; one due or overdue is answered by this entry,
   so the form starts without it */
function trkUpcomingFollowup(p){
  var f=p?trkActiveFollowup(p):"";
  return f>trkToday()?f:"";
}
function trkFuHint(){
  var el=document.getElementById("te-followup");
  var p=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
  var cur=trkUpcomingFollowup(p);
  var g=el.closest(".form-group"),h=g.querySelector(".trk-fu-hint");
  if(!h){h=document.createElement("div");h.className="trk-fu-hint";g.appendChild(h);}
  var t=cur&&el.dataset.cleared==="1"?"The follow-up on "+trkFmtDate(cur)+" will be removed when you save.":"";
  h.innerHTML=t;h.style.display=t?"":"none";
}
/* An entry on/after the date counts as the follow-up done, so the picker
   starts tomorrow — a date already covered would clear itself at once. */
function trkFollowupMin(el){var d=new Date();d.setDate(d.getDate()+1);el.min=d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2);}
function trkFollowupIn(id,days){
  var el=document.getElementById(id);
  if(id==="te-followup"){el.dataset.cleared=days===null?"1":"";setTimeout(trkFuHint,0);}
  if(days===null){el.value="";return;}
  var d=new Date();d.setDate(d.getDate()+days);
  el.value=d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2);
}
/* the payment-level select only applies to Payment received entries */
function trkSyncEntryPaymentVis(){
  var ty=document.getElementById("te-type").value,on=ty==="Payment received",po=ty==="Purchase order";
  var show=function(id,yes){var w=document.getElementById(id);if(w)w.style.display=yes?"":"none";};
  show("te-payment-wrap",on);show("te-amount-wrap",on||po);
  var lb=document.getElementById("te-amount-lbl");if(lb)lb.textContent=po?"PO value, incl. tax":"Amount received";
  trkForPoSync(on||ty==="Invoice"||ty==="Delivery",ty);
  if(on||po)trkAmountHint();
}
/* "For which PO": only for a payment, invoice or delivery on a project with several POs */
function trkForPoSync(on,ty){
  var w=document.getElementById("te-forpo-wrap"),s=document.getElementById("te-forpo");
  if(!w||!s)return;
  var L=on&&TRK_PO_LINK?trkValuedPos(TRK_SEL):[],p=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
  w.style.display=L.length>1?"":"none";
  var keep=s.dataset.want||"",names=trkPoNames(L);
  s.innerHTML="<option value=''>"+(ty==="Payment received"?"Oldest unpaid PO first":"Not set")+"</option>"+L.map(function(e){
    return "<option value='"+e._id+"'>"+trkEsc(names[e._id])+" ("+Number(e.amount).toLocaleString()+" "+trkEsc((p&&p.currency)||"")+")</option>";}).join("");
  s.value=L.some(function(e){return e._id===keep;})?keep:"";
}
/* under the amount: the project's currency and what is left after the
   payments already recorded (and this one) */
function trkAmountHint(){
  var p=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
  var cur=document.getElementById("te-amount-cur"),hint=document.getElementById("te-amount-hint");
  if(!cur||!hint)return;
  cur.textContent=(p&&p.currency)||"";
  if(document.getElementById("te-type").value==="Purchase order"){
    hint.textContent="With two or more POs, the project lists each one with its payment status. Leave empty for a PO that isn't paid to us. To show a delivery date there, add a line to the details: Estimated delivery: 21 Jan 2027";
    return;
  }
  if(!p||p.estValue===null){hint.textContent="";return;}
  var editId=document.getElementById("modal-trk-entry").getAttribute("data-edit-id");
  var paid=trkEntriesFor(p._id).filter(function(e){return e.type==="Payment received"&&e._id!==editId&&e.amount!==null&&e.amount!==undefined;})
    .reduce(function(n,e){return n+Number(e.amount);},0);
  var now=parseFloat(document.getElementById("te-amount").value)||0;
  var left=p.estValue-paid-now;
  hint.textContent=(paid?"Already received "+paid.toLocaleString()+" "+p.currency+". ":"")+
    (left>0.005?"Left after this: "+left.toLocaleString()+" "+p.currency+" of "+p.estValue.toLocaleString()+".":"This covers the full "+p.estValue.toLocaleString()+" "+p.currency+".");
  /* paying the rest suggests Fully paid */
  if(now&&left<=0.005)document.getElementById("te-payment").value="Fully paid";
}
function trkEditEntry(ev,id){
  if(ev)ev.preventDefault();
  var e=TRK_ENTRIES.find(function(x){return x._id===id;});
  if(!e)return;
  var m=document.getElementById("modal-trk-entry");
  m.setAttribute("data-edit-id",id);
  document.getElementById("trk-entry-modal-title").textContent="Edit Timeline Entry";
  document.getElementById("btn-delete-trk-entry").style.display="inline-flex";
  document.getElementById("te-date").value=e.date?String(e.date).slice(0,10):"";
  document.getElementById("te-type").value=e.type;
  document.getElementById("te-amount").value=e.amount===null||e.amount===undefined?"":e.amount;
  document.getElementById("te-forpo").dataset.want=e.poId||"";
  trkSyncEntryPaymentVis();
  trkPrefillFollowup();
  document.getElementById("te-title").value=e.title;
  document.getElementById("te-details").value=e.details;
  var fi=document.getElementById("te-files");if(fi)fi.value="";
  TRK_ATT=(e.attachments||[]).map(function(a){return{name:a.name,url:a.url};});
  if(typeof trkPoReset==="function")trkPoReset();
  trkRenderAttList();
  m.classList.add("open");
}
async function trkSaveEntry(){
  if(!TRK_SEL){alert("Open a project first.");return;}
  var date=document.getElementById("te-date").value;
  if(!date){alert("Please pick a date.");return;}
  var title=document.getElementById("te-title").value.trim();
  var details=document.getElementById("te-details").value.trim();
  if(!title&&!details&&!TRK_ATT.length){alert("Add a title, some details or a file.");return;}
  /* upload staged files first */
  try{
    var pending=TRK_ATT.filter(function(a){return a.file&&!a.url;});
    for(var i=0;i<pending.length;i++){
      showLoad("Uploading file "+(i+1)+" of "+pending.length+"...");
      pending[i].url=await trkUploadFile(pending[i].file);
      delete pending[i].file;
    }
  }catch(err){hideLoad();alert("File upload failed: "+err.message+"\nEntry was not saved — please try again.");return;}
  var entry={
    projectId:TRK_SEL,
    date:date,
    type:document.getElementById("te-type").value,
    title:title,
    details:details,
    attachments:TRK_ATT.map(function(a){return{name:a.name,url:a.url};}),
    amount:(function(){var v=document.getElementById("te-amount").value;return v===""?null:parseFloat(v);})(),
    poId:/^(Payment received|Invoice|Delivery)$/.test(document.getElementById("te-type").value)?document.getElementById("te-forpo").value:""
  };
  var m=document.getElementById("modal-trk-entry");
  var editId=m.getAttribute("data-edit-id");
  var oldType="";
  showLoad("Saving...");
  try{
    if(editId){
      var r1=await fetch(SB_URL+"/rest/v1/tracker_entries?id=eq."+editId,{method:"PATCH",headers:sbH(),body:JSON.stringify(trkEToDb(entry))});
      if(!r1.ok)throw new Error("HTTP "+r1.status);
      var idx=TRK_ENTRIES.findIndex(function(x){return x._id===editId;});
      if(idx>-1)oldType=TRK_ENTRIES[idx].type;
      if(idx>-1){entry._id=editId;entry.createdAt=TRK_ENTRIES[idx].createdAt;TRK_ENTRIES[idx]=entry;}
    }else{
      var r=await trkInsert("tracker_entries",trkEToDb(entry));
      if(!r||!r[0])throw new Error("insert failed");
      entry._id=r[0].id;entry.createdAt=r[0].created_at;
      TRK_ENTRIES.push(entry);
    }
  }catch(err){hideLoad();alert("Save failed: "+err.message);return;}
  /* The follow-up date lives on the project; save it when it changed. */
  var fuProj=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
  var fuEl=document.getElementById("te-followup"),fu=fuEl.value||"";
  /* empty without having been cleared = keep what the project has */
  var fuKeep=!fu&&fuEl.dataset.cleared!=="1";
  if(fuProj&&!fuKeep&&fu!==(fuProj.nextFollowup||"")){
    try{
      var rf=await fetch(SB_URL+"/rest/v1/tracker_projects?id=eq."+fuProj._id,{method:"PATCH",headers:sbH(),body:JSON.stringify({next_followup:fu||null})});
      if(!rf.ok)throw new Error("HTTP "+rf.status);
      fuProj.nextFollowup=fu;
    }catch(err){console.error("Follow-up update failed:",err);alert("The entry was saved, but the follow-up date wasn't: "+err.message);}
  }
  /* Status re-derives in renderTracker below; payment is event-driven
     and only a Payment received entry moves it. */
  if(entry.type==="Payment received"){
    var proj=TRK_PROJECTS.find(function(x){return x._id===TRK_SEL;});
    var lvl=document.getElementById("te-payment").value;
    if(proj&&proj.payment!==lvl){
      try{await sbPatch("tracker_projects",proj._id,{payment:lvl});proj.payment=lvl;}
      catch(err){console.error("Payment update failed:",err);alert("The entry was saved, but the project's payment status wasn't: "+err.message);}
    }
  }else if(oldType==="Payment received")await trkResyncPayment(TRK_SEL);
  if(typeof trkPoApply==="function")await trkPoApply(TRK_SEL);
  hideLoad();
  closeModal("modal-trk-entry");
  renderTracker();
}
/* A Payment received entry was deleted or retyped: with none left the
   project goes back to Not paid (otherwise the badge would stay stuck).
   The level itself lives on the project, so remaining ones keep it. */
async function trkResyncPayment(projId){
  var proj=TRK_PROJECTS.find(function(x){return x._id===projId;});
  if(!proj||!proj.payment)return;
  if(TRK_ENTRIES.some(function(e){return e.projectId===projId&&e.type==="Payment received";}))return;
  try{await sbPatch("tracker_projects",projId,{payment:null});proj.payment="";}
  catch(err){console.error("Payment reset failed:",err);alert("The project's payment status couldn't be reset: "+err.message);}
}
async function trkDeleteEntry(){
  var m=document.getElementById("modal-trk-entry");
  var editId=m.getAttribute("data-edit-id");
  if(!editId)return;
  if(!confirm("Delete this timeline entry permanently?"))return;
  showLoad("Deleting...");
  if(!(await sbDelete("tracker_entries",editId))){hideLoad();alert("Couldn't delete it: no answer from the database (connection or sign-in). Nothing was changed.");return;}
  var gone=TRK_ENTRIES.find(function(x){return x._id===editId;});
  TRK_ENTRIES=TRK_ENTRIES.filter(function(x){return x._id!==editId;});
  if(gone&&gone.type==="Payment received")await trkResyncPayment(gone.projectId);
  hideLoad();
  closeModal("modal-trk-entry");
  renderTracker();
}
