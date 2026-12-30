"use strict";
/* ============ PROGRESS / STUDY LOG ============ */
function viewProgress(){
  var today=todayStr(),h='<section class="hero"><h1>Study log.</h1><p class="lede">Every session counts. Log minutes, watch your streak grow, and see topics turn done.</p></section>';
  var totalMin=state.sessions.reduce(function(s,x){return s+x.minutes},0);
  var weekMin=state.sessions.filter(function(x){return x.date>=addDaysStr(today,-6)}).reduce(function(s,x){return s+x.minutes},0);
  h+='<section class="grid2 mt6"><div class="card" style="padding:24px 28px"><h2 class="sec" style="font-size:15px">Your streak &amp; totals</h2><div class="stat-grid" style="margin-top:18px">'
    +statCell(streakCount()+" days","Current streak")+statCell(totalMin+" min","Total logged ("+(totalMin/60).toFixed(1)+" hrs)")+statCell(weekMin+" min","Last 7 days")+statCell(state.sessions.length,"Sessions logged")
    +"</div></div>"
    +'<div class="card" style="padding:24px 28px"><h2 class="sec" style="font-size:15px">Log a session</h2><div class="err" id="logError" style="margin-top:12px"></div><div class="form-row"><label class="field"><span>Minutes studied</span><input type="number" id="logMinutes" min="5" max="720" step="5" placeholder="45" /></label><label class="field"><span>Subject (optional)</span><select id="logSubject"><option value="">General study</option>'+state.subjects.map(function(s){return '<option value="'+esc(s.id)+'">'+esc(s.code)+" — "+esc(s.name)+"</option>"}).join("")+'</select></label></div><label class="field"><span>Note (optional)</span><input type="text" id="logNote" placeholder="e.g. Python Unit 3 — file handling" /></label><button class="btn primary" type="button" data-action="add-log">Add to study log</button></div></section>';
  h+=weeklyReportHTML();
  h+='<section style="margin-top:32px"><h2 class="sec" style="font-size:17px">Recent sessions</h2>';
  if(!state.sessions.length)h+='<div class="mt4">'+emptyHTML("No sessions yet","Log your first session above — your minutes and streak will be built from here.")+"</div>";
  state.sessions.slice(0,15).forEach(function(l){
    var s=l.subjectId?subjById(l.subjectId):null;
    h+='<div class="task" style="margin-top:8px"><div class="t-main"><div class="t-title" style="font-size:14.5px">'+esc(l.minutes)+" min"+(l.note?" — "+esc(l.note):"")+'</div><div class="t-meta">'+esc(fmtDate(l.date))+(s?" · "+esc(s.code):"")+'</div></div><button class="icon-btn" type="button" data-action="delete-log" data-id="'+esc(l.id)+'" aria-label="Delete log entry">✕</button></div>';
  });
  return h+"</section>";
}
function weeklyReportHTML(){
  var today=todayStr(),weekStart=addDaysStr(today,-6),prevStart=addDaysStr(today,-13),prevEnd=addDaysStr(today,-7);
  var weekSessions=state.sessions.filter(function(x){return x.date>=weekStart});
  var prevSessions=state.sessions.filter(function(x){return x.date>=prevStart&&x.date<=prevEnd});
  var weekMin=weekSessions.reduce(function(s,x){return s+x.minutes},0),prevMin=prevSessions.reduce(function(s,x){return s+x.minutes},0);
  var weekTasks=state.tasks.filter(function(t){return t.date>=weekStart&&t.date<=today});
  var weekDone=weekTasks.filter(function(t){return t.done}).length;
  var weekQuizzes=state.dailyQuizAttempts.filter(function(a){return a.date>=weekStart});
  var quizAvg=weekQuizzes.length?Math.round(weekQuizzes.reduce(function(s,a){return s+a.correct/Math.max(1,a.total)},0)/weekQuizzes.length*100):null;
  var weekMocks=state.mockAttempts.filter(function(a){return a.takenAt.slice(0,10)>=weekStart});
  var overdue=state.tasks.filter(function(t){return!t.done&&t.date<today});
  var unfinished=unfinishedTopics().length;
  var hasData=state.sessions.length||weekTasks.length||weekQuizzes.length||weekMocks.length;
  var h='<section class="glass mt6" style="padding:20px 24px;border-radius:16px" aria-label="Weekly report"><h2 class="sec" style="font-size:16px">📊 Weekly report</h2>';
  if(!hasData){h+='<p class="dim small" style="margin:8px 0 0;line-height:1.6">For this week’s report, something needs to be logged first — log a session, run the Pomodoro or take the daily quiz. As data comes in, the full week’s summary will show here.</p></section>';return h}
  var byDay={};for(var i=0;i<7;i++)byDay[addDaysStr(today,-6+i)]=0;
  weekSessions.forEach(function(x){if(byDay[x.date]!=null)byDay[x.date]+=x.minutes});
  var maxDay=Math.max(1,Math.max.apply(null,Object.values(byDay)));
  h+='<div class="week-bars">'+Object.keys(byDay).sort().map(function(d){var v=byDay[d];return '<div class="wb"><div class="small" style="font-weight:600">'+v+'</div><div class="col" style="height:'+Math.max(3,Math.round(v/maxDay*64))+'px"></div><div class="d">'+parseD(d).toLocaleDateString("en-IN",{weekday:"narrow"})+"</div></div>"}).join("")+"</div>"
    +'<p style="font-size:14.5px;line-height:1.65;margin:14px 0 0">This week <b>'+weekMin+' min</b> studied'+(prevMin?" (last week "+prevMin+" min — "+(weekMin>=prevMin?"▲ "+(weekMin-prevMin)+" min more":"▼ "+(prevMin-weekMin)+" min less")+")":"")+" · Plan tasks: <b>"+weekDone+"/"+weekTasks.length+"</b> done"
    +(quizAvg!=null?" · Daily quiz average: <b>"+quizAvg+"%</b> ("+weekQuizzes.length+" quiz)":"")
    +(weekMocks.length?" · Mock tests: <b>"+weekMocks.length+"</b> ("+weekMocks.reduce(function(s,a){return s+a.correct},0)+"/"+weekMocks.reduce(function(s,a){return s+a.total},0)+" correct)":"")+"</p>"
    +'<h3 class="sub" style="margin-top:16px;font-size:14px">What is left</h3><ul style="margin:8px 0 0;padding-left:20px;line-height:1.7;font-size:14.5px">'
    +(overdue.length?'<li><b style="color:var(--red)">'+overdue.length+" overdue block</b> <span class='dim'>— blocks from past days are still unticked. You will find them in “Overdue — catch up” on the Dashboard.</span></li>":"")
    +(unfinished?'<li><b>'+unfinished+" topics</b> <span class='dim'>are still unfinished — rebuilding the timetable will bring them into the coming days.</span></li>":"")
    +(!overdue.length&&!unfinished?'<li><span class="dim">All clear — no overdue blocks, all topics done. 🎉</span></li>':"")
    +"</ul></section>";
  return h;
}
