"use strict";
/* ============ DASHBOARD ============ */
function onboardingHTML(){
  if(state.onboardingDismissed)return "";
  var steps=[
    {label:"Add your first subject",hint:"A subject with its exam date — everything else builds on it.",done:state.subjects.length>0,action:"Add a subject",view:"subjects"},
    {label:"Save your first notes",hint:"Paste or upload your notes in Sources — guides and answers come only from these.",done:state.sources.length>0,action:"Open Sources",view:"sources"},
    {label:"Generate your first questions",hint:"Practice questions made from your own topics, in Practice.",done:state.questions.length>0,action:"Open Practice",view:"practice"},
    {label:"Take your first quiz",hint:"The daily quiz below — five questions from your own set.",done:state.dailyQuizAttempts.length>0,action:"Go to the quiz",view:null}
  ];
  var doneCount=steps.filter(function(s){return s.done}).length,allDone=doneCount===steps.length;
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="Getting started checklist">'
    +'<div style="display:flex;align-items:flex-start;gap:8px"><div style="flex:1;min-width:0"><h2 class="sec">Getting started</h2>'
    +'<p class="dim small" style="margin:6px 0 0;line-height:1.6">'+(allDone?"All four steps done — your study space is set up. Dismiss this card whenever you're ready.":doneCount+" of "+steps.length+" steps done. Each step ticks itself off as you do it.")+' Sign in with Google or a 6-digit email code so your study space syncs to your account. A phone number is required for your account. GitHub sign-in is coming soon.</p></div>'
    +'<button class="btn small ghost" type="button" data-action="dismiss-onboarding" aria-label="Dismiss the getting started checklist" style="flex:none">'+(allDone?"Done":"Dismiss")+'</button></div>'
    +'<div style="margin-top:16px;display:grid;gap:8px">';
  steps.forEach(function(s){
    h+='<div style="display:flex;align-items:center;gap:12px;border-radius:16px;background:var(--bg);padding:12px 16px">'
      +'<span aria-hidden="true" style="display:flex;height:24px;width:24px;flex:none;align-items:center;justify-content:center;border-radius:50%;font-size:13px;font-weight:700;'+(s.done?"background:var(--go);color:#fff":"border:1.5px solid var(--border);color:transparent")+'">\u2713</span>'
      +'<div style="flex:1;min-width:0"><div style="font-size:14.5px;font-weight:600;'+(s.done?"color:var(--dim);text-decoration:line-through":"")+'">'+s.label+'</div><div class="dim" style="font-size:13px;line-height:1.5">'+s.hint+'</div></div>'
      +(s.done?'<span style="flex:none;font-size:12.5px;font-weight:600;color:var(--go)">Done</span>':'<button class="btn primary small" type="button" data-action="'+(s.view?"goto":"goto-quiz")+'"'+(s.view?' data-view="'+s.view+'"':"")+' aria-label="'+s.action+' — step: '+s.label+'" style="flex:none">'+s.action+'</button>')
      +'</div>';
  });
  return h+"</div></section>";
}
function viewDashboard(){
  var today=todayStr(),ne=nextExam(),h="";
  h+=onboardingHTML();
  /* HERO */
  h+='<section class="hero">';
  if(ne){
    var dleft=daysBetween(today,ne.examDate);
    h+='<p class="eyebrow">'+esc(fmtDate(today))+" · "+esc(ne.code)+(ne.examTime?" · "+esc(ne.examTime):"")+'</p>'
      +'<h1>'+dleft+" "+(dleft===1?"day":"days")+" to your "+esc(ne.code)+" exam.</h1>"
      +'<p class="lede">'+esc(ne.name)+" — "+esc(fmtDate(ne.examDate))+". A plan for every day between now and then.</p>"
      +'<div style="margin-top:20px"><div class="countdown" id="cdCells"></div></div>'
      +'<div style="margin-top:28px;display:flex;flex-wrap:wrap;gap:12px;justify-content:center"><button class="btn primary" type="button" data-action="goto" data-view="subjects">Add syllabus topics →</button><a class="btn" href="#build-plan">Build my plan</a></div>';
  } else if(state.subjects.length===0){
    h+='<p class="eyebrow">'+esc(fmtDate(today))+" · Your workspace starts empty</p>"
      +"<h1>Your exams. Your dates. Your plan.</h1>"
      +'<p class="lede">This private workspace starts empty on purpose — everyone has different exams and different unit tests. Add your own subjects with their exam dates and times, add your syllabus (upload the file or paste it), and PrepPilot builds your daily plan from that.</p>'
      +'<div class="steps">'
      +'<div class="step"><span class="n">1</span><span>Add your subjects with their exam dates &amp; times</span></div>'
      +'<div class="step"><span class="n">2</span><span>Paste each syllabus — topics are extracted for you</span></div>'
      +'<div class="step"><span class="n">3</span><span>Build your daily plan and practise with questions</span></div></div>'
      +'<div style="margin-top:28px"><button class="btn primary" type="button" data-action="goto" data-view="subjects">Add my first subject →</button></div>';
  } else {
    h+="<h1>All your exams are behind you — nice work.</h1>";
  }
  h+="</section>";
  /* OVERVIEW + EXAM SCHEDULE */
  var todaysTasks=state.tasks.filter(function(t){return t.date===today});
  var doneToday=todaysTasks.filter(function(t){return t.done});
  var plannedMinutes=todaysTasks.reduce(function(s,t){return s+t.minutes},0);
  var doneTopics=state.topics.filter(function(t){return t.status==="done"}).length;
  var mastered=state.questions.filter(function(q){return q.mastered}).length;
  h+='<section class="grid2" style="margin-top:40px"><div class="card" style="padding:24px 28px"><h2 class="sec" style="font-size:15px">Your overview</h2><div class="stat-grid" style="margin-top:20px">'
    +statCell(doneToday.length+"/"+todaysTasks.length,"Tasks done today")+statCell(plannedMinutes,"Minutes planned today")+statCell(doneTopics+"/"+state.topics.length,"Topics done")+statCell(mastered,"Questions mastered")
    +'</div></div><div class="card" style="padding:24px 28px"><h2 class="sec" style="font-size:15px">Exam schedule</h2><div style="margin-top:14px">';
  if(!state.subjects.length)h+='<p class="dim small" style="margin:0">No subjects yet — add one in Subjects and its exam will show here.</p>';
  state.subjects.slice().sort(function(a,b){return a.examDate<b.examDate?-1:1}).forEach(function(s){
    var left=daysBetween(today,s.examDate);
    var badge=left<0?' <span class="badge grey">Done</span>':left===0?' <span class="badge red">Today</span>':left<=7?' <span class="badge amber">'+left+" days left</span>":' <span class="badge blue">'+left+" days left</span>";
    h+='<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid color-mix(in srgb,var(--border) 40%,transparent)"><span style="font-weight:600;font-size:14.5px">'+esc(s.code)+'</span><span class="small dim">'+esc(fmtShort(s.examDate))+(s.examTime?" · "+esc(s.examTime):"")+badge+"</span></div>";
  });
  h+="</div></div></section>";
  /* TODAY'S TIMETABLE */
  h+='<section class="card mt6" style="overflow:hidden"><div style="padding:24px 28px 8px"><h2 class="sec">Today’s timetable</h2><p class="dim small" style="margin:4px 0 0">'+esc(fmtDate(today))+" · "+todaysTasks.length+" block"+(todaysTasks.length===1?"":"s")+" · "+plannedMinutes+' min planned</p></div><div style="padding:8px 20px 20px">';
  if(todaysTasks.length)h+=todaysTasks.map(function(t){return taskHTML(t,false)}).join("");
  else h+='<p class="dim" style="font-size:14.5px;padding:8px">Nothing scheduled yet. Paste your syllabus in Subjects, PrepPilot will extract the topics, then build your plan below.</p>';
  h+="</div></section>";
  /* OVERDUE */
  var overdue=state.tasks.filter(function(t){return!t.done&&t.date<today});
  if(overdue.length){
    h+='<section class="card mt4" style="padding:24px 28px"><h2 class="sec">Overdue — catch up</h2><p class="dim small" style="margin:4px 0 14px">'+overdue.length+" block"+(overdue.length===1?"":"s")+" from past days are still unticked.</p>"+overdue.slice(0,10).map(function(t){return taskHTML(t,true)}).join("")+"</section>";
  }
  h+=pomodoroHTML()+dailyQuizHTML()+syllabusTrackerHTML()+examCountdownPyqHTML()+timetableBuilderHTML()+comingDaysHTML();
  return h;
}
function statCell(v,l){return '<div><p class="stat-num" style="margin:0">'+esc(v)+'</p><p class="stat-label">'+esc(l)+"</p></div>"}
function comingDaysHTML(){
  var today=todayStr();
  var future=state.tasks.filter(function(t){return t.date>today});
  var h='<section style="margin-top:48px"><h2 class="sec">Coming days — full timetable</h2>';
  if(!future.length){h+='<div class="mt4">'+emptyHTML("No upcoming blocks","Build your plan or custom timetable above and the coming days will fill in here.")+"</div></section>";return h}
  var byDate={};future.forEach(function(t){(byDate[t.date]=byDate[t.date]||[]).push(t)});
  Object.keys(byDate).sort().slice(0,14).forEach(function(d){
    h+='<div class="day-head">'+esc(fmtDate(d))+"</div>"+byDate[d].map(function(t){return taskHTML(t,false)}).join("");
  });
  return h+"</section>";
}
