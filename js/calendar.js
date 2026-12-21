/* ============================================================
   CALENDAR — replaces the browser's own calendar on every date
   field (input type=date), in the dashboard's look. The field stays
   a normal date field: dates can still be typed, and picking a day
   fires the usual input + change events. Touch screens keep the
   phone's own date picker.
   ============================================================ */
var CAL={el:null,inp:null,y:0,m:0,day:"",months:false,typed:false};
var CAL_MON=["January","February","March","April","May","June","July","August","September","October","November","December"];

function calIso(y,m,d){var x=new Date(y,m,d);return x.getFullYear()+"-"+("0"+(x.getMonth()+1)).slice(-2)+"-"+("0"+x.getDate()).slice(-2);}
function calToday(){var d=new Date();return calIso(d.getFullYear(),d.getMonth(),d.getDate());}
function calIsField(t){return !!t&&t.tagName==="INPUT"&&t.type==="date"&&!t.disabled&&!t.readOnly;}
/* the invisible field laid over a button or a date (Notes) */
function calHidden(inp){return !!inp.closest(".nt-dpick");}
function calOk(iso){var i=CAL.inp;return (!i.min||iso>=i.min)&&(!i.max||iso<=i.max);}
function calShow(iso){var p=iso.split("-");CAL.day=iso;CAL.y=+p[0];CAL.m=+p[1]-1;}
function calClose(){
  if(!CAL.el)return;
  var i=CAL.inp;CAL.el.remove();CAL.el=null;CAL.inp=null;
  i.removeAttribute("aria-expanded");
}
function calOpen(inp){
  calClose();
  CAL.inp=inp;CAL.months=false;CAL.typed=false;
  var t=calToday(),d=inp.value||t;
  if(!calOk(d))d=inp.min&&d<inp.min?inp.min:inp.max;
  calShow(d);
  var el=document.createElement("div");
  el.className="cal-pop";el.setAttribute("role","dialog");el.setAttribute("aria-label","Choose a date");
  CAL.el=el;document.body.appendChild(el);
  inp.setAttribute("aria-expanded","true");
  calRender();calPlace();
}
function calPlace(){
  var a=(CAL.inp.closest(".nt-dpick")||CAL.inp).getBoundingClientRect(),el=CAL.el,h=innerHeight,w=document.documentElement.clientWidth;
  var top=a.bottom+6;
  if(top+el.offsetHeight>h-8)top=a.top-el.offsetHeight-6>=8?a.top-el.offsetHeight-6:Math.max(8,h-el.offsetHeight-8);
  el.style.left=Math.max(8,Math.min(a.left,w-el.offsetWidth-8))+"px";
  el.style.top=top+"px";
}
function calRender(){
  var y=CAL.y,m=CAL.m,sel=CAL.inp.value,t=calToday(),h="";
  var arrow=function(n,label,d){return "<button type='button' tabindex='-1' class='cal-nav' data-step='"+n+"' aria-label='"+label+"' title='"+label+"'><svg viewBox='0 0 16 16' width='16' height='16' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='"+d+"'/></svg></button>";};
  var unit=CAL.months?"year":"month";
  h="<div class='cal-head'>"+arrow(-1,"Previous "+unit,"M10 3.5L5.5 8l4.5 4.5")+
    "<button type='button' tabindex='-1' class='cal-title' data-months='1' title='"+(CAL.months?"Back to the days":"Choose a month")+"'>"+(CAL.months?y:CAL_MON[m]+" "+y)+
    "<svg viewBox='0 0 16 16' width='13' height='13' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='"+(CAL.months?"M4 10l4-4 4 4":"M4 6l4 4 4-4")+"'/></svg></button>"+
    arrow(1,"Next "+unit,"M6 3.5L10.5 8 6 12.5")+"</div>";
  if(CAL.months){
    h+="<div class='cal-months'>"+CAL_MON.map(function(n,k){
      var out=!calOkMonth(y,k);
      return "<button type='button' tabindex='-1' class='cal-m"+(sel.slice(0,7)===calIso(y,k,1).slice(0,7)?" on":"")+(t.slice(0,7)===calIso(y,k,1).slice(0,7)?" now":"")+"' data-month='"+k+"'"+(out?" disabled":"")+">"+n.slice(0,3)+"</button>";
    }).join("")+"</div>";
  }else{
    h+="<div class='cal-grid'>"+["Mo","Tu","We","Th","Fr","Sa","Su"].map(function(w){return "<span class='cal-wd'>"+w+"</span>";}).join("");
    var lead=(new Date(y,m,1).getDay()+6)%7,cells=Math.ceil((lead+new Date(y,m+1,0).getDate())/7)*7;
    for(var i=0;i<cells;i++){
      var iso=calIso(y,m,1-lead+i),mo=+iso.slice(5,7)-1,d=+iso.slice(8);
      h+="<button type='button' tabindex='-1' class='cal-d"+(mo!==m?" out":i%7>4?" we":"")+(iso===t?" now":"")+(iso===sel?" on":"")+(iso===CAL.day?" cur":"")+
        "' data-d='"+iso+"' aria-label='"+d+" "+CAL_MON[mo]+" "+iso.slice(0,4)+"'"+(iso===sel?" aria-pressed='true'":"")+(calOk(iso)?"":" disabled")+">"+d+"</button>";
    }
    h+="</div>";
  }
  /* fields that can't be left empty, or have their own clear button, get no Clear */
  var clr=sel&&!calHidden(CAL.inp)&&!CAL.inp.closest(".trk-fu-field")&&CAL.inp.id!=="te-date";
  h+="<div class='cal-foot'><button type='button' tabindex='-1' class='cal-link' data-d='"+t+"'"+(calOk(t)?"":" disabled")+">Today</button>"+
    (clr?"<button type='button' tabindex='-1' class='cal-link cal-clear' data-d=''>Clear</button>":"")+"</div>";
  CAL.el.innerHTML=h;
}
function calOkMonth(y,k){var i=CAL.inp;return (!i.min||calIso(y,k+1,0)>=i.min)&&(!i.max||calIso(y,k,1)<=i.max);}
function calPick(iso){
  var i=CAL.inp;calClose();
  /* also when the day was already filled in: the follow-up menu suggests
     tomorrow, and clicking it has to count */
  i.value=iso;
  i.dispatchEvent(new Event("input",{bubbles:true}));
  i.dispatchEvent(new Event("change",{bubbles:true}));
  if(calHidden(i))i.blur();
}
function calStep(n){
  if(CAL.months)CAL.y+=n;
  else{var d=new Date(CAL.y,CAL.m+n,1);CAL.y=d.getFullYear();CAL.m=d.getMonth();}
  CAL.day="";calRender();calPlace();
}
function calMove(n){
  var p=(CAL.day||calIso(CAL.y,CAL.m,1)).split("-"),iso=calIso(+p[0],+p[1]-1,+p[2]+n);
  if(!calOk(iso))return;
  CAL.months=false;calShow(iso);calRender();calPlace();
}
/* On window, before every other handler: a press inside the calendar is no
   "click outside" for the menu or form it was opened from, and the date
   field keeps the focus. */
["pointerdown","mousedown"].forEach(function(ev){
  window.addEventListener(ev,function(e){
    if(ev==="pointerdown")CAL.touch=e.pointerType==="touch";
    if(!CAL.el)return;
    if(CAL.el.contains(e.target)){e.stopPropagation();if(ev==="mousedown")e.preventDefault();return;}
    if(e.target!==CAL.inp)calClose();
  },true);
});
window.addEventListener("click",function(e){
  var t=e.target;
  if(CAL.el&&CAL.el.contains(t)){
    e.stopPropagation();
    var b=t.closest("button");if(!b||b.disabled)return;
    if(b.hasAttribute("data-d"))calPick(b.getAttribute("data-d"));
    else if(b.hasAttribute("data-step"))calStep(+b.getAttribute("data-step"));
    else if(b.hasAttribute("data-months")){CAL.months=!CAL.months;calRender();calPlace();}
    else if(b.hasAttribute("data-month")){CAL.m=+b.getAttribute("data-month");CAL.months=false;CAL.day="";calRender();calPlace();}
    return;
  }
  if(!calIsField(t))return;
  if(CAL.touch){if(calHidden(t))try{t.showPicker();}catch(x){}return;}
  e.preventDefault(); /* the browser's own calendar stays closed */
  if(CAL.inp===t)calClose();else calOpen(t);
},true);
window.addEventListener("keydown",function(e){
  var t=e.target;
  if(!CAL.el){
    if(calIsField(t)&&(e.key===" "||e.key==="F4"||(e.altKey&&e.key==="ArrowDown")||(e.key==="Enter"&&calHidden(t)))){e.preventDefault();e.stopPropagation();calOpen(t);}
    return;
  }
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();calClose();return;}
  if(e.key==="Tab"){calClose();return;}
  if(t!==CAL.inp)return;
  if(/^\d$/.test(e.key)){CAL.typed=true;return;} /* typing the date in the field */
  if(CAL.typed)return;
  var n={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
  if(n){e.preventDefault();e.stopPropagation();calMove(n);}
  else if(e.key==="PageUp"||e.key==="PageDown"){e.preventDefault();e.stopPropagation();calStep(e.key==="PageUp"?-1:1);}
  else if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();if(CAL.day)calPick(CAL.day);}
},true);
/* a date typed in the field shows in the open calendar */
document.addEventListener("input",function(e){
  if(CAL.el&&e.target===CAL.inp&&/^[12]\d{3}-/.test(CAL.inp.value)){CAL.months=false;calShow(CAL.inp.value);calRender();calPlace();}
},true);
window.addEventListener("scroll",function(e){if(CAL.el&&!CAL.el.contains(e.target))calClose();},true);
window.addEventListener("resize",calClose);
