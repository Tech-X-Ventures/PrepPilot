"use strict";
/* ============ UI state (not saved) ============ */
var ui={view:"today",learnSubject:null,learnPlay:null,learnPlaySaved:null,topicGuideTopicId:null,topicGuidePlay:false,pendingNoteImage:null,crash:null,expandedSubject:null,practiceSubject:null,practiceFilter:"all",reviseSubject:null,flashIdx:0,flashFlipped:false,flashTopic:"all",srcSelected:{},chat:[],guide:null,guideSelKey:"",quiz:null,pomo:{mode:"focus",running:false,left:25*60,focusMin:25,breakMin:5,subjectId:""},mock:null,pyqSubject:null,notesDraft:null,formulaDraft:null,syllabusDraft:null};
function nextExam(){var t=todayStr();var fut=state.subjects.filter(function(s){return s.examDate>=t});fut.sort(function(a,b){return a.examDate<b.examDate?-1:1});return fut[0]||null}
function renderNav(){
  var links=TABS.map(function(t){return '<button type="button" class="'+(ui.view===t.id?"active":"")+'" data-action="goto" data-view="'+esc(t.id)+'">'+t.label+"</button>"}).join("");
  document.getElementById("navLinks").innerHTML=links;
  document.getElementById("mobileNav").innerHTML=links;
  var ne=nextExam(),btn=document.getElementById("navNextExam");
  if(ne){btn.textContent=daysBetween(todayStr(),ne.examDate)+" days to "+ne.code;btn.className="nav-right"}
  else{btn.textContent="Private workspace";btn.className="nav-right plain"}
}
function switchView(name){ui.view=name;renderAll();window.scrollTo({top:0,behavior:"smooth"})}
function renderAll(){
  renderNav();
  var main=document.getElementById("appMain");
  if(ui.view==="today")main.innerHTML=viewDashboard();
  else if(ui.view==="subjects")main.innerHTML=viewSubjects();
  else if(ui.view==="practice")main.innerHTML=viewPractice();
  else if(ui.view==="revise")main.innerHTML=viewRevise();
  else if(ui.view==="learn")main.innerHTML=viewLearn();
  else if(ui.view==="sources")main.innerHTML=viewSources();
  else if(ui.view==="tests")main.innerHTML=viewTests();
  else if(ui.view==="log")main.innerHTML=viewProgress();
  document.getElementById("globalCards").innerHTML=globalCardsHTML();
  afterRender();
}
function afterRender(){
  if(ui.view==="today"){startCountdownTick()}
  if(ui.view==="revise"){/* flashcard state kept in ui */}
}
/* ---- countdown tick ---- */
var cdTimer=null;
function startCountdownTick(){
  if(cdTimer)clearInterval(cdTimer);
  function tick(){
    var el=document.getElementById("cdCells");if(!el){clearInterval(cdTimer);cdTimer=null;return}
    var ne=nextExam();if(!ne)return;
    var target=parseD(ne.examDate);if(ne.examTime){var tm=ne.examTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);if(tm){var h=parseInt(tm[1],10)%12;if(/PM/i.test(tm[3]||""))h+=12;target.setHours(h,parseInt(tm[2],10),0,0)}}
    var diff=Math.max(0,target-new Date());
    var d=Math.floor(diff/86400000),h=Math.floor(diff%86400000/3600000),m=Math.floor(diff%3600000/60000),s=Math.floor(diff%60000/1000);
    el.innerHTML=cdCell(d,"days")+cdCell(h,"hrs")+cdCell(m,"min")+cdCell(s,"sec");
  }
  tick();cdTimer=setInterval(tick,1000);
}
function cdCell(v,l){return '<div class="cd-cell"><div class="v">'+v+'</div><div class="l">'+l+"</div></div>"}
function taskHTML(t,showDate){
  var s=subjById(t.subjectId);
  var overdue=!t.done&&t.date<todayStr(),isToday=t.date===todayStr();
  var badge=overdue?' <span class="badge red">Overdue</span>':isToday?' <span class="badge blue">Today</span>':"";
  var time=t.startTime?fmtClock(t.startTime)+(t.endTime?" – "+fmtClock(t.endTime):"")+" · ":"";
  return '<div class="task"><button class="toggle-btn'+(t.done?" on":"")+'" type="button" data-action="toggle-task" data-id="'+esc(t.id)+'" aria-label="Mark task done">✓</button>'
   +'<div class="t-main"><div class="t-title'+(t.done?" done":"")+'">'+esc(t.title)+badge+'</div>'
   +'<div class="t-meta">'+(s?esc(s.code)+" · ":"")+time+(showDate?esc(fmtDate(t.date))+" · ":"")+esc(t.minutes)+' min'+(t.kind==="revise"?" · Full revision":"")+'</div></div>'
   +'<button class="icon-btn" type="button" data-action="delete-task" data-id="'+esc(t.id)+'" aria-label="Delete task">✕</button></div>';
}
