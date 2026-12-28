/* ============================================================
   ADD PROJECT: FILL IN COUNTRY, OFFICE AND SOLUTION
   Works on the Add Project form only (never when editing). As soon as
   the customer is known, the three fields fill themselves:
   - Country: from past projects and sales with that customer; for a new
     customer, from the name ("... Pte Ltd", "PT ...", a country name)
     or the contact's phone code / email ending.
   - Office and solution: from past projects with that customer in that
     country, otherwise the country's usual ones (TRK_AF_COUNTRY, then
     what the tracker shows for that country).
   A customer in the customer_defaults table uses that row instead, and
   a blank there stays blank for the person to pick.
   Records that disagree fill nothing. A field the person has set
   themselves is never touched.
   ============================================================ */
var TRK_AF_COUNTRY={"singapore":{office:"Singapore",solution:"Custom"}};
/* phone code and email ending of the main markets */
var TRK_AF_DIAL={"65":"sg","62":"id","60":"my","63":"ph","66":"th","84":"vn","86":"cn","852":"hk","886":"tw","91":"in","880":"bd","81":"jp","82":"kr","61":"au"};
/* country names that are also people, places or common words */
var TRK_AF_SKIP={"georgia":1,"jordan":1,"chad":1,"america":1,"england":1,"guinea":1,"mali":1,"cuba":1,"uk":1};
var TRK_AF_FIELDS={country:["tp-country","country"],office:["tp-office","handling office"],solution:["tp-solution","solution type"]};
var TRK_AF={auto:{},manual:{}};

function trkAfCtyKey(c){return countryCode(c)||String(c||"").trim().toLowerCase();}
/* the spelling already used in the dashboard, else "New Zealand" from the code */
function trkAfCtyName(code){
  var used=trkComboValues("country").filter(function(v){return countryCode(v)===code;})[0];
  if(used)return used;
  var k=Object.keys(COUNTRY_CODES).filter(function(n){return COUNTRY_CODES[n]===code;})[0]||"";
  return k.length<4?k.toUpperCase():k.replace(/(^|[\s-])([a-z])/g,function(m,a,b){return a+b.toUpperCase();});
}
/* the value (nearly) all records share; "" when there are too few or they disagree */
function trkAfShared(vals,share,min,keyOf){
  var n={},first={},total=0,best="";
  vals.forEach(function(v){
    v=String(v||"").trim();if(!v)return;
    var k=keyOf?keyOf(v):v.toLowerCase();
    total++;n[k]=(n[k]||0)+1;first[k]=first[k]||v;
    if(!best||n[k]>n[best])best=k;
  });
  return total>=(min||1)&&n[best]/total>=share?first[best]:"";
}
/* country code a new customer's name points to; "" when nothing or two things do */
function trkAfFromName(name){
  var raw=String(name||""),found={};
  if(/\bpte\b/i.test(raw)||/\bSG\b/.test(raw)||/\bs'pore\b/i.test(raw))found.sg=1;
  if(/^\s*pt\b\.?\s*\S/i.test(raw)||/\btbk\b/i.test(raw))found.id=1;
  if(/\bsdn\b/i.test(raw))found.my=1;
  var s=" "+raw.toLowerCase().replace(/[^a-z]+/g," ")+" ";
  /* longest first, so "South Korea" is not also read as something shorter */
  Object.keys(COUNTRY_CODES).sort(function(a,b){return b.length-a.length;}).forEach(function(c){
    var w=" "+c.replace(/[^a-z]+/g," ")+" ";
    if(s.indexOf(w)<0)return;
    s=s.split(w).join(" | ");
    if(!TRK_AF_SKIP[c])found[COUNTRY_CODES[c]]=1;
  });
  var k=Object.keys(found);
  return k.length===1?k[0]:"";
}
function trkAfFromContact(info){
  var s=String(info||""),found={},m;
  var codes=Object.keys(TRK_AF_DIAL).map(function(d){return TRK_AF_DIAL[d];});
  var mail=/@[\w.-]+\.([a-z]{2})(?![\w-]|\.\w)/gi,tel=/\+\s?\(?(\d{2,3})/g;
  while((m=mail.exec(s)))if(codes.indexOf(m[1].toLowerCase())>-1)found[m[1].toLowerCase()]=1;
  while((m=tel.exec(s))){var c=TRK_AF_DIAL[m[1]]||TRK_AF_DIAL[m[1].slice(0,2)];if(c)found[c]=1;}
  var k=Object.keys(found);
  return k.length===1?k[0]:"";
}
/* the row agreed for this customer in customer_defaults, if there is one */
function trkAfSaved(customer){
  var n=cbNorm(customer);
  if(!n)return null;
  return TRK_CUST_DEFAULTS.filter(function(r){return cbNorm(r.customer)===n;})[0]||
    TRK_CUST_DEFAULTS.filter(function(r){return r.short_name&&cbNorm(r.short_name)===n;})[0]||null;
}
/* Customer suggestions: every company in customer_defaults by its full
   name, plus anyone else in the tracker and sales records. A short name
   ("Acme") gives way to its full one ("Acme Pte Ltd"). */
function trkCustomerNames(){
  var full={},short={};
  TRK_CUST_DEFAULTS.forEach(function(r){full[cbNorm(r.customer)]=r.customer;if(r.short_name)short[cbNorm(r.short_name)]=1;});
  var rest=trkComboValues("customer").filter(function(v){var n=cbNorm(v);return !full[n]&&!short[n];});
  return Object.keys(full).map(function(n){return full[n];}).concat(rest).sort(trkAlpha);
}
/* typing the short name finds the full one, even when it isn't part of it */
function trkCustomerAlso(name){
  var n=cbNorm(name),r=TRK_CUST_DEFAULTS.filter(function(x){return cbNorm(x.customer)===n;})[0];
  return r&&r.short_name||"";
}
function trkAfCountry(customer,info){
  var key=cbKey(customer),saved=trkAfSaved(customer);
  if(saved)return {value:saved.country||"",why:"from this customer's saved defaults"};
  if(key){
    var recs=TRK_PROJECTS.concat(TX,PROJECTS).filter(function(r){return cbKey(r.customer)===key;});
    var past=trkAfShared(recs.map(function(r){return r.country;}),1,1,trkAfCtyKey);
    if(past)return {value:past,why:"from past records with this customer"};
  }
  var code=trkAfFromName(customer);
  if(code)return {value:trkAfCtyName(code),why:"from the customer name"};
  code=trkAfFromContact(info);
  if(code)return {value:trkAfCtyName(code),why:"from the contact info"};
  return {value:"",why:""};
}
function trkAfDefaults(customer,country){
  var out={office:"",solution:""},saved=trkAfSaved(customer);
  /* the saved office belongs to the saved country; another country picked
     by hand uses the normal rules for its office */
  if(saved&&(!saved.country||!String(country||"").trim()||trkAfCtyKey(saved.country)===trkAfCtyKey(country)))
    return {office:TRK_OFFICES.indexOf(saved.office)>-1?saved.office:"",solution:saved.solution||""};
  if(!String(country||"").trim())return out;
  var cty=trkAfCtyKey(country),key=cbKey(customer);
  var there=TRK_PROJECTS.filter(function(p){return p.status!=="Other"&&trkAfCtyKey(p.country)===cty;});
  var own=key?there.filter(function(p){return cbKey(p.customer)===key;}):[];
  var sold=!!key&&TX.concat(PROJECTS).some(function(r){return cbKey(r.customer)===key&&trkAfCtyKey(r.country)===cty;});
  var usual=TRK_AF_COUNTRY[String(country).trim().toLowerCase()]||{};
  ["office","solution"].forEach(function(f){
    function vals(list){return list.map(function(p){return p[f];});}
    out[f]=trkAfShared(vals(own),1)||usual[f]||
      /* the sales records only hold CUSTOM printers */
      (f==="solution"&&sold&&!own.length?"Custom":"")||
      /* China and Indonesia have an office of their own */
      (f==="office"?TRK_OFFICES.filter(function(o){return trkAfCtyKey(o)===cty;})[0]:"")||
      trkAfShared(vals(there),0.8,3);
  });
  if(TRK_OFFICES.indexOf(out.office)<0)out.office="";
  if(saved)out.solution=saved.solution||"";
  return out;
}

/* ===== the form ===== */
function trkAfOn(){
  return TRK_KIND!=="Other"&&!document.getElementById("modal-trk-project").hasAttribute("data-edit-id");
}
function trkAfSet(f,v){
  var el=document.getElementById(TRK_AF_FIELDS[f][0]);
  if(TRK_AF.manual[f])return;
  /* only replace an empty field or what was filled in here before */
  if(el.value&&el.value!==TRK_AF.auto[f])return;
  TRK_AF.auto[f]=v;
  if(el.value===v)return;
  el.value=v;
  if(v){
    el.closest(".form-group").classList.remove("trk-missing");
    if(!document.querySelector("#modal-trk-project .trk-missing"))trkReqMsg("");
  }
}
function trkAutoFill(){
  var val=function(id){return document.getElementById(id).value.trim();};
  var on=trkAfOn(),editing=document.getElementById("modal-trk-project").hasAttribute("data-edit-id");
  var c={value:"",why:""};
  if(!editing){
    /* "Other" projects have no customer: take back what was filled in */
    if(on)c=trkAfCountry(val("tp-customer"),val("tp-contact-info"));
    trkAfSet("country",c.value);
    var d=on?trkAfDefaults(val("tp-customer"),val("tp-country")):{office:"",solution:""};
    trkAfSet("office",d.office);
    trkAfSet("solution",d.solution);
    trkSyncProductsVis();
  }
  var done=!on?[]:Object.keys(TRK_AF_FIELDS).filter(function(f){return !TRK_AF.manual[f]&&TRK_AF.auto[f];});
  var hint=document.getElementById("tp-af-hint"),names=done.map(function(f){return TRK_AF_FIELDS[f][1];});
  var list=names.length>1?names.slice(0,-1).join(", ")+" and "+names[names.length-1]:names[0]||"";
  hint.textContent=list?"Filled in for you: "+list+(done[0]==="country"&&c.why?" ("+c.why+")":"")+". Change anything that is wrong.":"";
  hint.style.display=list?"":"none";
}
/* a fresh form: forget what was filled in or set by hand last time */
function trkAutoFillReset(){TRK_AF={auto:{},manual:{}};trkAutoFill();}
(function trkWireAutoFill(){
  var cust=document.getElementById("tp-customer");
  if(!cust)return;
  cust.addEventListener("input",function(){
    /* another customer: a field left empty may be filled again */
    Object.keys(TRK_AF_FIELDS).forEach(function(f){
      if(!document.getElementById(TRK_AF_FIELDS[f][0]).value)TRK_AF.manual[f]=false;
    });
    trkAutoFill();
  });
  document.getElementById("tp-contact-info").addEventListener("input",trkAutoFill);
  Object.keys(TRK_AF_FIELDS).forEach(function(f){
    ["input","change"].forEach(function(ev){
      document.getElementById(TRK_AF_FIELDS[f][0]).addEventListener(ev,function(){
        /* leaving a field also fires "change"; only a new value counts */
        if(this.value!==(TRK_AF.auto[f]||""))TRK_AF.manual[f]=true;
        trkAutoFill();
      });
    });
  });
})();
