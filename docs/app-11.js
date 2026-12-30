"use strict";
/* ============ TESTS: MOCK + UT TRACKER ============ */
function viewTests(){
  var h='<section class="hero"><h1>Test yourself.</h1><p class="lede">Mock tests in exam conditions, and a complete record of unit tests in one place.</p></section>';
  if(!state.subjects.length){h+='<div class="card mt6" style="padding:28px;text-align:center"><h2 class="sec" style="font-size:18px">Mock tests &amp; unit tests</h2><p class="dim small" style="margin:8px auto 0;max-width:420px">Add a subject first — mock tests are built from your saved practice questions.</p><div style="margin-top:16px"><button class="btn primary" type="button" data-action="goto" data-view="subjects">Add a subject</button></div></div>';return h}
  return h+mockHTML()+utHTML();
}
function mockHTML(){
  var m=ui.mock;
  var h='<section style="margin-top:40px" aria-label="Mock test"><h2 class="sec">⏱ Mock test mode</h2><p class="dim small" style="margin:6px 0 0;max-width:560px">Exam conditions: a timer, your saved questions one at a time, no peeking until you reveal — then a score at the end.</p>';
  if(!m||m.phase==="setup"){
    var sid=effSubject(m?m.subjectId:null,state.subjects);ui.mock=Object.assign({},m||{},{phase:"setup",subjectId:sid,count:(m&&m.count||10),minsPerQ:(m&&m.minsPerQ||2)});
    m=ui.mock;
    var sq=state.questions.filter(function(q){return q.subjectId===sid});
    var attempts=state.mockAttempts.filter(function(a){return a.subjectId===sid});
    h+='<div class="card mt4" style="padding:20px 24px"><div style="display:flex;gap:6px;flex-wrap:wrap" role="group">'
      +state.subjects.map(function(s){var n=state.questions.filter(function(q){return q.subjectId===s.id}).length;return '<button type="button" class="chip'+(sid===s.id?" active":"")+'" data-action="mock-subject" data-id="'+esc(s.id)+'">'+esc(s.code)+" · "+n+" Qs</button>"}).join("")+"</div>";
    if(!sq.length){
      h+='<div style="margin-top:16px;background:var(--bg);border-radius:18px;padding:16px 18px" class="small dim">No saved questions for this subject yet — a mock test needs questions to draw from. Generate a practice set first.<div style="margin-top:10px"><button class="btn small primary" type="button" data-action="goto" data-view="practice">Go to Practice →</button></div></div>';
    } else {
      h+='<div class="form-row" style="margin-top:18px"><label class="field"><span>Questions</span><span class="seg">'+[5,10,15,20].map(function(n){return '<button type="button" data-action="mock-count" data-n="'+n+'" class="'+(m.count===n?"active":"")+'">'+n+"</button>"}).join("")+'</span><span class="small dim" style="display:block;margin-top:6px">'+sq.length+" questions available — the test uses up to "+Math.min(m.count,sq.length)+".</span></label>"
        +'<label class="field"><span>Minutes per question</span><span class="seg">'+[1,2,3].map(function(n){return '<button type="button" data-action="mock-mpq" data-n="'+n+'" class="'+(m.minsPerQ===n?"active":"")+'">'+n+"m</button>"}).join("")+'</span><span class="small dim" style="display:block;margin-top:6px">Total time: '+Math.min(m.count,sq.length)*m.minsPerQ+" minutes. When it runs out, the test ends.</span></label></div>"
        +'<button class="btn primary" type="button" data-action="mock-start">▶ Start mock test</button>';
    }
    if(attempts.length){
      h+='<div style="margin-top:20px;border-top:1px solid color-mix(in srgb,var(--border) 50%,transparent);padding-top:14px"><h3 class="sub" style="font-size:14px">Past attempts — '+esc(subjById(sid).code)+"</h3>"
        +attempts.slice(0,5).map(function(a){return '<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0" class="small"><span>'+a.correct+"/"+a.total+" correct · "+(a.total?Math.round(a.correct/a.total*100):0)+'%</span><span class="dim">'+esc(fmtShort(a.takenAt.slice(0,10)))+" · "+fmtClockSec(a.durationSeconds)+"</span></div>"}).join("")+"</div>";
    }
    return h+"</div></section>";
  }
  if(m.phase==="running"){
    var cur=m.qs[m.idx];
    var answered=Object.keys(m.answers).length;
    h+='<div class="card mt4" style="padding:20px 24px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><span class="small dim" style="font-weight:500">Question '+(m.idx+1)+" of "+m.qs.length+" · "+answered+' answered</span><span class="badge '+(m.left<=60?"red":"grey")+'" id="mockClock" style="font-size:13px;padding:5px 12px">⏱ '+fmtClockSec(m.left)+"</span></div>"
      +'<div style="margin-top:12px">'+barHTML(m.qs.length?answered/m.qs.length:0)+'</div><h3 class="sub" style="font-size:19px;margin-top:18px;line-height:1.45">'+esc(cur.question)+"</h3>";
    var tp=cur.topicId?topicById(cur.topicId):null;
    if(tp)h+='<p class="dim small" style="margin-top:6px">'+esc(tp.unit?tp.unit+" • ":"")+esc(tp.title)+"</p>";
    if(m.revealed){
      h+='<div class="qcard" style="margin-top:14px"><div class="small" style="font-weight:700;color:var(--dim)">MODEL ANSWER</div><div style="white-space:pre-wrap;margin-top:6px;font-size:14.5px;line-height:1.6">'+esc(cur.answer)+'</div></div><p style="font-weight:500;margin:14px 0 8px">Be honest — did you get it right?</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn go" type="button" data-action="mock-mark" data-ok="1" style="flex:1">✓ I got it right</button><button class="btn danger" type="button" data-action="mock-mark" data-ok="0" style="flex:1">✕ I got it wrong</button></div>';
    } else h+='<button class="btn" type="button" data-action="mock-reveal" style="margin-top:16px">Reveal model answer →</button>';
    h+='<div style="margin-top:16px"><button class="btn ghost small" type="button" data-action="mock-finish">End test early</button></div></div></section>';
    return h;
  }
  /* done */
  var correct=m.qs.filter(function(q){return m.answers[q.id]===true}).length;
  h+='<div class="card mt4" style="padding:28px;text-align:center"><p class="dim small" style="margin:0">Your score — '+esc(subjById(m.subjectId).code)+'</p><p style="font-size:56px;font-weight:700;line-height:1;margin:8px 0">'+correct+'<span class="dim">/'+m.qs.length+'</span></p><p class="dim">'+(m.qs.length?Math.round(correct/m.qs.length*100):0)+"% · finished in "+fmtClockSec(m.elapsed)+'</p><div style="max-width:380px;margin:18px auto 0">'+barHTML(m.qs.length?correct/m.qs.length:0)+"</div>"
    +'<div style="max-width:520px;margin:20px auto 0;text-align:left">'+m.qs.map(function(q,i){var a=m.answers[q.id];return '<div class="task"><span style="flex:none;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;color:#fff;background:'+(a===true?"var(--go)":"var(--red)")+'">'+(a===true?"✓":"✕")+'</span><span style="flex:1;font-size:14px"><b>Q'+(i+1)+".</b> "+esc(q.question)+(a===undefined?' <span class="dim">(not answered)</span>':"")+"</span></div>"}).join("")+"</div>"
    +'<button class="btn primary" type="button" data-action="mock-reset" style="margin-top:20px">Take another test</button></div></section>';
  return h;
}
var mockTimer=null;
function mockStartTimer(){
  if(mockTimer)clearInterval(mockTimer);
  mockTimer=setInterval(function(){
    var m=ui.mock;if(!m||m.phase!=="running"){clearInterval(mockTimer);mockTimer=null;return}
    m.left--;m.elapsed++;
    var el=document.getElementById("mockClock");if(el){el.textContent="⏱ "+fmtClockSec(m.left);if(m.left<=60)el.className="badge red"}
    if(m.left<=0)mockFinish();
  },1000);
}
function mockFinish(){
  var m=ui.mock;if(!m||m.phase!=="running")return;
  if(mockTimer){clearInterval(mockTimer);mockTimer=null}
  var correct=m.qs.filter(function(q){return m.answers[q.id]===true}).length;
  state.mockAttempts.unshift({id:uid(),subjectId:m.subjectId,total:m.qs.length,correct:correct,durationSeconds:m.elapsed,takenAt:new Date().toISOString()});
  m.phase="done";save();renderAll();toast("Mock test saved — score: "+correct+"/"+m.qs.length);
}
function utHTML(){
  var today=todayStr();
  var upcoming=state.unitTests.filter(function(u){return u.date>=today}).sort(function(a,b){return a.date<b.date?-1:1});
  var results=state.unitTests.filter(function(u){return u.date<today||u.marks!=null}).sort(function(a,b){return a.date>b.date?-1:1});
  function utRow(u,showMarks){
    var s=subjById(u.subjectId);
    var h='<div class="task"><div class="t-main"><div class="t-title" style="font-size:14.5px">'+esc(u.title)+' <span class="badge grey">'+esc(s?s.code:"")+'</span></div><div class="t-meta">'+esc(fmtDate(u.date))+"</div></div>";
    if(showMarks){
      if(u.marks!=null)h+='<span class="badge '+(u.marks/u.maxMarks>=0.6?"green":u.marks/u.maxMarks>=0.4?"amber":"red")+'">'+esc(u.marks)+"/"+esc(u.maxMarks)+" · "+Math.round(u.marks/u.maxMarks*100)+"%</span>";
      else h+='<span style="display:flex;gap:6px;align-items:center"><input type="number" id="utMarks-'+esc(u.id)+'" placeholder="Marks" min="0" max="'+esc(u.maxMarks)+'" style="width:90px;padding:6px 10px" /><button class="btn small" type="button" data-action="ut-save-marks" data-id="'+esc(u.id)+'">Save</button></span>';
    } else h+='<span class="badge blue">'+daysBetween(today,u.date)+" days</span>";
    return h+'<button class="icon-btn" type="button" data-action="delete-ut" data-id="'+esc(u.id)+'" aria-label="Delete unit test">✕</button></div>';
  }
  var h='<section style="margin-top:48px" aria-label="Unit test tracker"><h2 class="sec">▤ Unit test tracker</h2>'
    +'<h3 class="sub" style="margin-top:18px;font-size:14px">Coming up</h3>'+(upcoming.length?upcoming.map(function(u){return utRow(u,false)}).join(""):'<p class="dim small" style="margin-top:8px">No upcoming UT.</p>')
    +'<h3 class="sub" style="margin-top:22px;font-size:14px">Results</h3>'+(results.length?results.map(function(u){return utRow(u,true)}).join(""):'<p class="dim small" style="margin-top:8px">No results yet — once a UT is done, save the marks here.</p>')
    +'<section class="glass mt6" style="padding:20px 24px"><h3 class="sub" style="font-size:16px">Add a unit test</h3><div class="err" id="utError" style="margin-top:10px"></div><div class="form-row" style="margin-top:10px"><label class="field"><span>Subject</span><select id="utSubject">'+state.subjects.map(function(s){return '<option value="'+esc(s.id)+'">'+esc(s.code)+" — "+esc(s.name)+"</option>"}).join("")+'</select></label><label class="field"><span>Title</span><input type="text" id="utTitle" placeholder="UT-1" /></label></div><div class="form-row"><label class="field"><span>Date</span><input type="date" id="utDate" /></label><label class="field"><span>Max marks</span><input type="number" id="utMax" value="20" min="1" max="200" /></label></div><button class="btn primary small" type="button" data-action="add-ut">Add unit test</button></section></section>';
  return h;
}
