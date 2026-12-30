"use strict";
/* ============ POMODORO ============ */
function fmtClockSec(sec){sec=Math.max(0,Math.round(sec));return String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0")}
function pomodoroHTML(){
  var p=ui.pomo;
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="Pomodoro focus timer"><div style="display:flex;align-items:center;gap:8px"><h2 class="sec">🍅 Pomodoro timer</h2>'
    +(p.running?'<span class="badge green" style="margin-left:auto">'+(p.mode==="focus"?"Focusing":"Break")+" · running</span>":'<span class="badge grey" style="margin-left:auto">Ready</span>')
    +'</div><p class="dim small" style="margin:6px 0 0">As soon as the focus block ends, the session will be auto-saved to your study log.</p>'
    +'<div class="pomo-clock" id="pomoClock" style="margin:18px 0 4px">'+fmtClockSec(p.left)+'</div>'
    +'<p class="dim small" style="text-align:center;margin:0 0 16px" id="pomoModeLabel">'+(p.mode==="focus"?"Focus time — study only":"Break — take some rest")+"</p>"
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">'
    +(p.running?'<button class="btn" type="button" data-action="pomo-pause">Pause</button>':'<button class="btn primary" type="button" data-action="pomo-start">▶ Start '+(p.mode==="focus"?"focus":"break")+"</button>")
    +'<button class="btn" type="button" data-action="pomo-reset">Reset</button>'
    +'<button class="btn ghost" type="button" data-action="pomo-skip">Skip → '+(p.mode==="focus"?"break":"focus")+"</button></div>"
    +'<div class="form-row" style="margin-top:20px"><label class="field"><span>Focus length</span><span class="seg" role="group" aria-label="Pomodoro focus length">'
    +[15,25,45,60].map(function(n){return '<button type="button" class="'+(p.focusMin===n?"active":"")+'" data-action="pomo-focus" data-n="'+n+'">'+n+" min</button>"}).join("")
    +'</span></label><label class="field"><span>Break length</span><span class="seg" role="group" aria-label="Pomodoro break length">'
    +[5,10,15].map(function(n){return '<button type="button" class="'+(p.breakMin===n?"active":"")+'" data-action="pomo-break" data-n="'+n+'">'+n+" min</button>"}).join("")
    +'</span></label></div>'
    +'<label class="field" style="margin-bottom:0"><span>Subject (for auto-log)</span><select id="pomoSubject"><option value="">General study</option>'
    +state.subjects.map(function(s){return '<option value="'+esc(s.id)+'"'+(p.subjectId===s.id?" selected":"")+">"+esc(s.code)+" — "+esc(s.name)+"</option>"}).join("")
    +"</select></label></section>";
  return h;
}
var pomoTimer=null;
function pomoTick(){
  var p=ui.pomo;
  if(!p.running){clearInterval(pomoTimer);pomoTimer=null;return}
  p.left--;
  var el=document.getElementById("pomoClock");if(el)el.textContent=fmtClockSec(p.left);
  if(p.left<=0){
    clearInterval(pomoTimer);pomoTimer=null;p.running=false;
    if(p.mode==="focus"){
      var mins=p.focusMin;
      state.sessions.unshift({id:uid(),date:todayStr(),subjectId:p.subjectId||null,minutes:mins,note:"Pomodoro focus session"});
      save();p.mode="break";p.left=p.breakMin*60;
      toast("Focus complete — "+mins+" min saved to your study log. Break time!");
    }else{p.mode="focus";p.left=p.focusMin*60;toast("Break over — ready for the next focus block?")}
    if(ui.view==="today")renderAll();
  }
}
function pomoStart(){var p=ui.pomo;var sel=document.getElementById("pomoSubject");if(sel)p.subjectId=sel.value;p.running=true;if(pomoTimer)clearInterval(pomoTimer);pomoTimer=setInterval(pomoTick,1000);renderAll()}
function pomoPause(){ui.pomo.running=false;if(pomoTimer){clearInterval(pomoTimer);pomoTimer=null}renderAll()}
/* ============ DAILY QUIZ ============ */
function dailyQuizPick(){
  var today=todayStr();
  var pool=state.questions.slice();
  pool.sort(function(a,b){return weakScore(b.topicId)-weakScore(a.topicId)||(a.id<b.id?-1:1)});
  var seed=0;for(var i=0;i<today.length;i++)seed+=today.charCodeAt(i);
  var rotated=pool.length?pool.slice(seed%pool.length).concat(pool.slice(0,seed%pool.length)):pool;
  return rotated.slice(0,5);
}
function quizStreak(){
  var days={};state.dailyQuizAttempts.forEach(function(a){days[a.date]=1});
  var cursor=days[todayStr()]?todayStr():addDaysStr(todayStr(),-1),n=0;
  while(days[cursor]){n++;cursor=addDaysStr(cursor,-1)}return n;
}
function dailyQuizHTML(){
  var today=todayStr(),attempt=state.dailyQuizAttempts.filter(function(a){return a.date===today})[0];
  var qs=dailyQuizPick(),streak=quizStreak(),q=ui.quiz;
  var h='<section class="card mt4" id="daily-quiz" style="padding:24px 28px;scroll-margin-top:104px" aria-label="Daily quiz"><div style="display:flex;align-items:center;gap:8px"><h2 class="sec">✦ Daily quiz</h2>'
    +(streak>0?'<span class="badge amber" style="margin-left:auto">🔥 '+streak+" day"+(streak===1?"":"s")+"</span>":"")
    +'</div><p class="dim small" style="margin:6px 0 0">One small quiz every day — from your own topics and saved questions. Questions from weak topics come first.</p>';
  if(!qs.length){
    h+='<div class="mt4">'+emptyHTML("Questions needed for the quiz","Generate questions from your topics in Practice first — then your daily quiz will be built from them here.",'<button class="btn primary" type="button" data-action="goto" data-view="practice">Go to Practice</button>')+"</div>";
  } else if(attempt&&(!q||!q.finished)){
    h+='<div class="mt4" style="background:var(--bg);border-radius:14px;padding:16px 18px"><b>Today’s quiz is done ✓</b><p class="dim small" style="margin:4px 0 10px">Score: '+attempt.correct+"/"+attempt.total+" ("+Math.round(attempt.correct/attempt.total*100)+'%) — a new quiz will be available tomorrow.</p><button class="btn small" type="button" data-action="quiz-start">Try again</button></div>';
  } else if(!q||(!q.started&&!q.finished)){
    h+='<div class="mt4"><button class="btn primary" type="button" data-action="quiz-start">Start today\'s quiz ('+qs.length+' questions)</button></div>';
  } else if(q.finished){
    var correct=qs.filter(function(x){return q.answers[x.id]===true}).length;
    h+='<div class="mt4" style="text-align:center"><p class="dim small" style="margin:0">Today’s score</p><p style="font-size:52px;font-weight:700;margin:4px 0;line-height:1">'+correct+'<span class="dim">/'+qs.length+'</span></p><p class="dim">'+Math.round(correct/qs.length*100)+"% correct — your result has been saved.</p><button class=\"btn\" type=\"button\" data-action=\"quiz-start\">Once more</button></div>";
  } else {
    var cur=qs[q.idx];
    h+='<p class="dim small" style="margin:14px 0 0">Question '+(q.idx+1)+" of "+qs.length+"</p>"+barHTML(q.idx/qs.length)
      +'<h3 class="sub" style="font-size:17px;margin-top:14px;line-height:1.45">'+esc(cur.question)+"</h3>";
    if(q.revealed){
      h+='<div class="qcard" style="margin-top:12px"><div class="small" style="font-weight:700;color:var(--dim)">MODEL ANSWER</div><div style="white-space:pre-wrap;margin-top:6px;font-size:14.5px;line-height:1.6">'+esc(cur.answer)+'</div></div>'
        +'<p style="font-weight:500;margin:14px 0 8px">Be honest — did you get it right?</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn go" type="button" data-action="quiz-mark" data-ok="1" style="flex:1">✓ I got it right</button><button class="btn danger" type="button" data-action="quiz-mark" data-ok="0" style="flex:1">✕ I got it wrong</button></div>';
    } else {
      h+='<button class="btn" type="button" data-action="quiz-reveal" style="margin-top:14px">Reveal model answer →</button>';
    }
  }
  return h+"</section>";
}
function quizStart(){ui.quiz={started:true,idx:0,revealed:false,answers:{},finished:false};renderAll()}
function quizMark(ok){
  var qs=dailyQuizPick(),q=ui.quiz;if(!q)return;
  var cur=qs[q.idx];if(!cur)return;
  q.answers[cur.id]=ok;
  if(!ok)cur.wrongCount=(cur.wrongCount||0)+1;
  if(q.idx+1<qs.length){q.idx++;q.revealed=false}
  else{
    q.finished=true;
    var correct=qs.filter(function(x){return q.answers[x.id]===true}).length;
    state.dailyQuizAttempts=state.dailyQuizAttempts.filter(function(a){return a.date!==todayStr()});
    state.dailyQuizAttempts.unshift({id:uid(),date:todayStr(),total:qs.length,correct:correct});
  }
  save();renderAll();
}
