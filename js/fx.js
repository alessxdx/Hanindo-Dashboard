/* ============================================================
   FX — USD equivalents for display only.
   Live rates from open.er-api.com (free, no key), cached in
   localStorage for 12h, with hardcoded fallback rates if the
   API is unreachable. Stored native prices are NEVER modified.
   Rates are USD-based: FX.rates[CODE] = units of CODE per 1 USD.
   ============================================================ */
var FX_FALLBACK_RATES={USD:1,SGD:1.29,CNY:7.10,IDR:16300,EUR:0.86};
var FX={rates:Object.assign({},FX_FALLBACK_RATES),dateLabel:"",live:false};

function fxApiCode(cur){return cur==="RMB"?"CNY":cur;}
function fxRate(cur){return FX.rates[fxApiCode(cur)]||null;}
function fxToUSD(amount,cur){
  if(typeof amount!=="number"||isNaN(amount))return null;
  var r=fxRate(cur);
  return r?amount/r:null;
}
function fxFormatUSD(v){
  if(v===null||v===undefined||isNaN(v))return"";
  return "$"+v.toLocaleString(undefined,{maximumFractionDigits:Math.abs(v)>=100?0:2});
}
/* "≈ $1,234 USD" (empty string for USD or unknown currency) */
function fxUsdText(amount,cur){
  if(cur==="USD")return"";
  var v=fxToUSD(amount,cur);
  if(v===null)return"";
  return "≈ "+fxFormatUSD(v)+" USD";
}
/* "1 USD = 16,300 IDR (as of 7 Jul 2026)" */
function fxNote(cur){
  if(cur==="USD")return"";
  var r=fxRate(cur);
  if(!r)return"";
  var rStr=r.toLocaleString(undefined,{maximumFractionDigits:r>=100?0:4});
  var when=FX.live?"as of "+FX.dateLabel:"offline estimate";
  return "1 USD = "+rStr+" "+cur+" ("+when+")";
}

(function fxInit(){
  var CACHE_KEY="cpd_fx",MAX_AGE=12*3600*1000;
  try{
    var cached=JSON.parse(localStorage.getItem(CACHE_KEY)||"null");
    if(cached&&cached.rates&&cached.rates.USD&&(Date.now()-cached.ts)<MAX_AGE){
      FX.rates=cached.rates;FX.dateLabel=cached.dateLabel;FX.live=true;
      return;
    }
  }catch(e){}
  fetch("https://open.er-api.com/v6/latest/USD")
    .then(function(r){return r.ok?r.json():null;})
    .then(function(d){
      if(!d||d.result!=="success"||!d.rates||!d.rates.IDR)return;
      FX.rates=d.rates;FX.live=true;
      var dt=d.time_last_update_utc?new Date(d.time_last_update_utc):new Date();
      FX.dateLabel=isNaN(dt)?new Date().toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):dt.toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
      try{localStorage.setItem(CACHE_KEY,JSON.stringify({rates:FX.rates,dateLabel:FX.dateLabel,ts:Date.now()}));}catch(e){}
      /* refresh whatever is on screen so equivalents use live rates */
      if(typeof renderContent==="function"&&document.getElementById("content")){
        try{renderContent();}catch(e){}
      }
    })
    .catch(function(){/* fallback rates stay in place */});
})();

/* ============================================================
   Past rates: the USD equivalent on the day a price was agreed.
   Rates of the dates in use are kept here (past rates never change);
   any other date is fetched once per browser and then remembered.
   Source: github.com/fawazahmed0/exchange-api, one file per day,
   weekends included. Only the date is sent. Starts 2 Mar 2024.
   ============================================================ */
var FXD_FIRST="2024-03-02";
var FXD_RATES={
  "2025-07-31":{IDR:16437.63,CNY:7.1913,SGD:1.2937,EUR:0.8748},
  "2025-10-17":{IDR:16593.77,CNY:7.1238,SGD:1.2934,EUR:0.8545},
  "2025-11-12":{IDR:16704.04,CNY:7.1186,SGD:1.3027,EUR:0.8638},
  "2026-01-15":{IDR:16859.11,CNY:6.9683,SGD:1.2877,EUR:0.8592},
  "2026-02-03":{IDR:16774.90,CNY:6.9398,SGD:1.2713,EUR:0.8470},
  "2026-02-25":{IDR:16831.53,CNY:6.8722,SGD:1.2655,EUR:0.8484},
  "2026-04-13":{IDR:17125.49,CNY:6.8280,SGD:1.2762,EUR:0.8556},
  "2026-04-17":{IDR:17177.21,CNY:6.8216,SGD:1.2728,EUR:0.8492},
  "2026-05-14":{IDR:17530.84,CNY:6.7866,SGD:1.2727,EUR:0.8537},
  "2026-06-01":{IDR:17817.15,CNY:6.7684,SGD:1.2777,EUR:0.8586},
  "2026-06-02":{IDR:17860.67,CNY:6.7622,SGD:1.2786,EUR:0.8593},
  "2026-07-15":{IDR:18052.25,CNY:6.7676,SGD:1.2900,EUR:0.8740},
  "2026-08-26":{IDR:17689.03,CNY:6.7211,SGD:1.2694,EUR:0.8569},
  "2026-09-21":{IDR:17814.84,CNY:6.6961,SGD:1.2755,EUR:0.8713},
  "2026-09-30":{IDR:17868.48,CNY:6.7052,SGD:1.2781,EUR:0.8824},
  "2026-10-09":{IDR:17891.32,CNY:6.6974,SGD:1.2791,EUR:0.8898},
  "2026-10-12":{IDR:17912.82,CNY:6.6931,SGD:1.2802,EUR:0.8928},
  "2026-10-16":{IDR:18035.71,CNY:6.6895,SGD:1.2812,EUR:0.8899}
};
var FXD_ASKED={};
(function(){
  try{
    var c=JSON.parse(localStorage.getItem("cpd_fxd")||"{}");
    Object.keys(c).forEach(function(d){if(!FXD_RATES[d]&&c[d]&&c[d].IDR)FXD_RATES[d]=c[d];});
  }catch(e){}
})();
/* The day whose rate a dated price uses, as {iso, month}. "17 Apr 2026" is that
   day; a month alone ("Jan 2026") uses the 15th; anything else has no day (null). */
function fxDay(date){
  var s=String(date||"").trim(),M="janfebmaraprmayjunjulaugsepoctnovdec",m,mo;
  var p=function(n){return (n<10?"0":"")+n;};
  if((m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(s)))return {iso:s,month:false};
  if(!(m=/^(?:(\d{1,2})\s+)?([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/.exec(s)))return null;
  mo=M.indexOf(m[2].toLowerCase());
  if(mo<0||mo%3)return null;
  return {iso:m[3]+"-"+p(mo/3+1)+"-"+p(m[1]?+m[1]:15),month:!m[1]};
}
/* Rate for a price's date: {rate, note}. Without a usable past rate (no date,
   too old, still loading) it falls back to today's rate and the note says so. */
function fxRateOn(cur,date){
  if(cur==="USD")return {rate:1,note:""};
  var code=fxApiCode(cur),day=fxDay(date),today=new Date().toISOString().slice(0,10);
  var txt=function(r){return "1 USD = "+r.toLocaleString(undefined,{maximumFractionDigits:r>=100?0:4})+" "+cur;};
  if(day&&day.iso>=FXD_FIRST&&day.iso<today){
    var r=(FXD_RATES[day.iso]||{})[code];
    if(r)return {rate:r,note:txt(r)+" on "+new Date(day.iso+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).replace("Sept","Sep")+(day.month?" (middle of the month)":"")};
    if(!FXD_RATES[day.iso]&&FX_FALLBACK_RATES[code])fxFetchDay(day.iso);
  }
  var t=fxRate(cur);
  return t?{rate:t,note:txt(t)+(FX.live?" (today's rate"+(day?"":", no date on this price")+")":" (offline estimate)")}:{rate:null,note:""};
}
/* one request per date; a day with no file uses the nearest day before it */
function fxFetchDay(iso){
  if(FXD_ASKED[iso]||typeof fetch!=="function")return;
  FXD_ASKED[iso]=true;
  var get=function(u){return fetch(u).then(function(r){if(!r.ok)throw new Error(r.status);return r.json();});};
  var back=function(n){
    var d=new Date(Date.parse(iso)-n*864e5).toISOString().slice(0,10);
    return get("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@"+d+"/v1/currencies/usd.min.json")
      .catch(function(){return get("https://"+d+".currency-api.pages.dev/v1/currencies/usd.min.json");})
      .catch(function(e){if(n>=4)throw e;return back(n+1);});
  };
  back(0).then(function(j){
    var u=j&&j.usd,o={};
    if(!u||!u.idr)return;
    ["IDR","CNY","SGD","EUR"].forEach(function(c){o[c]=u[c.toLowerCase()];});
    FXD_RATES[iso]=o;
    try{var c=JSON.parse(localStorage.getItem("cpd_fxd")||"{}");c[iso]=o;localStorage.setItem("cpd_fxd",JSON.stringify(c));}catch(e){}
    if(document.getElementById("model-search")&&typeof renderModel==="function")renderModel();
  }).catch(function(){/* today's rate stays, and says so */});
}
