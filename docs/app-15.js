"use strict";
/* ============ ACTIONS ============ */
function val(id){var el=document.getElementById(id);return el?el.value.trim():""}
/* v1.3.3 hardening — replay / double-click guards and input size caps, mirroring the live app: a full identical payload returns the existing entry instead of creating a duplicate. */
function normTxt(s){return String(s==null?"":s).trim().toLowerCase()}
function capTxt(s,n){return String(s==null?"":s).slice(0,n)}
function saveTopicsTo(sid,list){
  var existing={};subjTopics(sid).forEach(function(t){existing[t.title.toLowerCase()]=1});
  var added=0,total=subjTopics(sid).length;list.forEach(function(t){if(total>=1000)return;var k=t.title.toLowerCase();if(existing[k])return;existing[k]=1;state.topics.push({id:uid(),subjectId:sid,unit:capTxt(t.unit||"",80),title:capTxt(t.title,200),status:"todo"});added++;total++});
  return added;
}
function handleAction(action,el){
  var id=el.getAttribute("data-id"),today=todayStr();
  switch(action){
  case "goto":switchView(el.getAttribute("data-view"));break;   case "dismiss-onboarding":state.onboardingDismissed=true;save();renderAll();break;   case "goto-quiz":{var qz=document.getElementById("daily-quiz");if(qz)qz.scrollIntoView({behavior:"smooth",block:"start"});break}
  case "toggle-task":{var t=state.tasks.filter(function(x){return x.id===id})[0];if(t){toggleTaskDone(id,!t.done);renderAll()}break}
  case "delete-task":{var t2=state.tasks.filter(function(x){return x.id===id})[0];if(t2)askConfirm("Delete this task?","“"+t2.title+"” on "+fmtDate(t2.date)+" will be removed from your plan.","Delete task",function(){state.tasks=state.tasks.filter(function(x){return x.id!==id});save();renderAll();toast("Task deleted.")});break}
  /* Pomodoro */
  case "pomo-start":pomoStart();break;
  case "pomo-pause":pomoPause();break;
  case "pomo-reset":{ui.pomo.running=false;if(pomoTimer){clearInterval(pomoTimer);pomoTimer=null}ui.pomo.left=(ui.pomo.mode==="focus"?ui.pomo.focusMin:ui.pomo.breakMin)*60;renderAll();break}
  case "pomo-skip":{var wasFocus=ui.pomo.mode==="focus";ui.pomo.running=false;if(pomoTimer){clearInterval(pomoTimer);pomoTimer=null}ui.pomo.mode=wasFocus?"break":"focus";ui.pomo.left=(ui.pomo.mode==="focus"?ui.pomo.focusMin:ui.pomo.breakMin)*60;renderAll();break}
  case "pomo-focus":ui.pomo.focusMin=parseInt(el.getAttribute("data-n"),10);if(ui.pomo.mode==="focus"&&!ui.pomo.running)ui.pomo.left=ui.pomo.focusMin*60;renderAll();break;
  case "pomo-break":ui.pomo.breakMin=parseInt(el.getAttribute("data-n"),10);if(ui.pomo.mode==="break"&&!ui.pomo.running)ui.pomo.left=ui.pomo.breakMin*60;renderAll();break;
  /* Daily quiz */
  case "quiz-start":quizStart();break;
  case "quiz-reveal":if(ui.quiz){ui.quiz.revealed=true;renderAll()}break;
  case "quiz-mark":quizMark(el.getAttribute("data-ok")==="1");break;
  /* PYQ */
  case "pyq-subject":ui.pyqSubject=id;renderAll();break;
  case "pyq-kind":{document.getElementById("pyqKind").value=el.getAttribute("data-kind");document.getElementById("pyqKindLink").classList.toggle("active",el.getAttribute("data-kind")==="link");document.getElementById("pyqKindNote").classList.toggle("active",el.getAttribute("data-kind")==="note");document.getElementById("pyqLinkWrap").style.display=el.getAttribute("data-kind")==="link"?"":"none";document.getElementById("pyqNoteWrap").style.display=el.getAttribute("data-kind")==="note"?"":"none";break}
  case "add-pyq":{
    if(!ui.pyqSubject){showErr("pyqError","Add a subject first — the PYQ will be saved under it.");break}
    var title=capTxt(val("pyqTitle"),160),kind=val("pyqKind")||"link",link=capTxt(val("pyqLink"),1000),note=capTxt(val("pyqNote"),20000),yr=capTxt(val("pyqYear"),20);
    if(!title){showErr("pyqError","Write the paper title (e.g. End Term Paper).");break}
    if(kind==="link"&&!link){showErr("pyqError","Add the paper link, or choose “Paste questions” and paste the questions.");break}
    if(kind==="link"&&!safeHttpUrl(link)){showErr("pyqError","Add a valid paper link starting with http:// or https://.");break}
    if(kind==="note"&&!note){showErr("pyqError","Paste the questions, or choose “Link” and add the paper link.");break}
    var slink=kind==="link"?safeHttpUrl(link):"",snote=kind==="note"?note:"";if(state.pyqs.some(function(p){return p.subjectId===ui.pyqSubject&&p.kind===kind&&p.year===yr&&p.link===slink&&p.note===snote&&normTxt(p.title)===normTxt(title)})){toast("That PYQ is already saved.");break}state.pyqs.unshift({id:uid(),subjectId:ui.pyqSubject,title:title,year:yr,kind:kind,link:slink,note:snote});save();renderAll();toast("PYQ saved — it is in the list below.");break}
  case "delete-pyq":askConfirm("Delete this PYQ?","This paper entry will be removed.","Delete PYQ",function(){state.pyqs=state.pyqs.filter(function(p){return p.id!==id});save();renderAll()});break;
  /* Timetable */
  case "tt-focus":document.getElementById("ttFocus").value=el.getAttribute("data-n");el.parentNode.querySelectorAll("button").forEach(function(b){b.classList.toggle("active",b===el)});break;
  case "tt-break":document.getElementById("ttBreak").value=el.getAttribute("data-n");el.parentNode.querySelectorAll("button").forEach(function(b){b.classList.toggle("active",b===el)});break;
  case "tt-strategy":document.getElementById("ttStrategy").value=id;document.querySelectorAll(".strat").forEach(function(b){b.classList.toggle("active",b.getAttribute("data-id")===id)});break;
  case "build-timetable":{
    try{var r=buildCustomTimetable({dailyMinutes:Math.max(30,parseInt(val("ttDaily"),10)||120),startTime:val("ttStart")||"09:00",focusMinutes:parseInt(val("ttFocus"),10)||45,breakMinutes:parseInt(val("ttBreak"),10)||0,strategy:val("ttStrategy")||"balanced"});save();renderAll();showOk("ttOk","Timetable built — "+r.taskCount+" blocks, "+r.daysCount+" days. The full schedule is in “Coming days” below.");toast("Custom timetable built — "+r.taskCount+" blocks.")}
    catch(e){renderAll();showErr("ttError",e.message)}break}
  case "build-plan-simple":{
    try{var daily=Math.max(30,parseInt(val("ttDaily"),10)||state.settings.dailyMinutes||120);var n=buildPlan(daily);state.settings.dailyMinutes=daily;save();renderAll();showOk("ttOk","Simple plan built — "+n+" tasks. See today’s blocks on the Dashboard.");toast("Plan built — "+n+" tasks.")}
    catch(e){renderAll();showErr("ttError",e.message)}break}
  }
}
document.addEventListener("click",function(e){
  var el=e.target.closest("[data-action]");if(!el)return;
  handleAction(el.getAttribute("data-action"),el);
});
