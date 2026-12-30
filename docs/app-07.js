"use strict";
/* ============ SYLLABUS TRACKER ============ */
function syllabusTrackerHTML(){
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="Syllabus tracker"><h2 class="sec">☰ Syllabus tracker</h2><p class="dim small" style="margin:6px 0 0">How much of each subject’s syllabus is complete — built automatically from your topic statuses.</p>';
  if(!state.subjects.length){h+='<div class="mt4">'+emptyHTML("No subjects yet","Add subjects and each subject’s completion % will show here.")+"</div></section>";return h}
  h+='<div style="margin-top:16px;display:grid;gap:14px">';
  state.subjects.forEach(function(s){
    var tops=subjTopics(s.id),done=tops.filter(function(t){return t.status==="done"}).length,learning=tops.filter(function(t){return t.status==="learning"}).length;
    var pct=tops.length?done/tops.length*100:0;
    h+='<div><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><span style="font-weight:600;font-size:14.5px">'+esc(s.code)+" — "+esc(s.name)+'</span><span class="small dim">'+done+"/"+tops.length+" done"+(learning?" · "+learning+" learning":"")+" · "+Math.round(pct)+'%</span></div><div style="margin-top:6px">'+barHTML(pct,pct===100)+"</div></div>";
  });
  return h+"</div></section>";
}
/* ============ EXAM COUNTDOWN + PYQ ============ */
function examCountdownPyqHTML(){
  var today=todayStr();
  if(!ui.pyqSubject||!subjById(ui.pyqSubject))ui.pyqSubject=(state.subjects.filter(function(s){return s.examDate>=today})[0]||state.subjects[0]||{}).id||null;
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="Exam countdown and previous year questions"><h2 class="sec">🗓 Exam countdown &amp; PYQ</h2><p class="dim small" style="margin:6px 0 0;max-width:560px">A live countdown for every exam, and that subject’s previous year papers in one place. The PYQ bank does not come from outside — only the papers you save (from college, from a senior, or from the portal) will stay here.</p>';
  if(!state.subjects.length){h+='<div class="mt4">'+emptyHTML("No subjects yet","As soon as you add a subject, its countdown and PYQ section will appear here.")+"</div></section>";return h}
  h+='<div style="display:grid;gap:12px;margin-top:16px">';
  state.subjects.slice().sort(function(a,b){return a.examDate<b.examDate?-1:1}).forEach(function(s){
    var left=daysBetween(today,s.examDate),pyqCount=state.pyqs.filter(function(p){return p.subjectId===s.id}).length;
    var label=left<0?"Exam is over":left===0?"Exam is today!":left+" days left";
    h+='<div style="background:var(--bg);border-radius:14px;padding:14px 16px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><span style="font-weight:600">'+esc(s.code)+" — "+esc(s.name)+'</span><span style="display:flex;gap:6px;align-items:center"><span class="badge '+(left<0?"grey":left<=7?"red":"blue")+'">'+label+'</span><span class="badge grey">'+pyqCount+' PYQ</span></span></div><p class="dim small" style="margin:4px 0 0">'+esc(fmtDate(s.examDate))+(s.examTime?" · "+esc(s.examTime):"")+"</p></div>";
  });
  h+='</div><h3 class="sub" style="margin-top:22px">Previous year questions (PYQ)</h3><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px" role="group" aria-label="Choose a subject for PYQs">'
    +state.subjects.map(function(s){return '<button type="button" class="chip'+(ui.pyqSubject===s.id?" active":"")+'" data-action="pyq-subject" data-id="'+esc(s.id)+'">'+esc(s.code)+"</button>"}).join("")+"</div>";
  var mine=state.pyqs.filter(function(p){return p.subjectId===ui.pyqSubject});
  if(!mine.length)h+='<p class="dim small" style="margin-top:12px">No PYQ is saved for this subject yet. Save the paper link or paste the questions below — you will find it here before the exam.</p>';
  mine.forEach(function(p){
    h+='<div class="task" style="margin-top:10px"><div class="t-main"><div class="t-title" style="font-size:14.5px">'+esc(p.title)+(p.year?' <span class="badge grey">'+esc(p.year)+"</span>":"")+'</div><div class="t-meta">'+(p.kind==="link"?"Paper link":"Pasted questions")+"</div>"
      +(p.kind==="link"&&safeHttpUrl(p.link)?'<a href="'+esc(safeHttpUrl(p.link))+'" target="_blank" rel="noopener noreferrer" class="small">Open paper →</a>':"")
      +(p.kind==="note"&&p.note?'<details class="src-body"><summary>View questions</summary><pre>'+esc(p.note)+"</pre></details>":"")
      +'</div><button class="icon-btn" type="button" data-action="delete-pyq" data-id="'+esc(p.id)+'" aria-label="Delete PYQ">✕</button></div>';
  });
  h+='<div style="margin-top:16px;border-top:1px solid color-mix(in srgb,var(--border) 50%,transparent);padding-top:16px"><div class="err" id="pyqError"></div>'
    +'<div class="form-row"><label class="field"><span>Paper title</span><input type="text" id="pyqTitle" placeholder="End Term Paper" /></label><label class="field"><span>Year (optional)</span><input type="text" id="pyqYear" placeholder="2025" /></label></div>'
    +'<span class="seg" role="group" aria-label="PYQ type"><button type="button" class="active" data-action="pyq-kind" data-kind="link" id="pyqKindLink">Link</button><button type="button" data-action="pyq-kind" data-kind="note" id="pyqKindNote">Paste questions</button></span>'
    +'<input type="hidden" id="pyqKind" value="link" />'
    +'<div id="pyqLinkWrap"><input type="url" id="pyqLink" placeholder="https://… (paper link from Drive / college portal)" style="margin-top:12px" /></div>'
    +'<div id="pyqNoteWrap" style="display:none"><textarea id="pyqNote" placeholder="Paste the paper questions here…" style="margin-top:12px"></textarea></div>'
    +'<button class="btn primary" type="button" data-action="add-pyq" style="margin-top:14px">+ Save PYQ</button></div></section>';
  return h;
}
/* ============ CUSTOMISED TIMETABLE BUILDER ============ */
function timetableBuilderHTML(){
  var st=state.settings;
  var h='<section id="build-plan" class="card mt4" style="padding:24px 28px" aria-label="Customised learning timetable"><h2 class="sec">Customised learning timetable</h2>'
    +'<p class="dim small" style="margin:6px 0 0;max-width:560px">Set your timing and style — the timetable will be built automatically from your exam dates, weak topics and daily time.</p>'
    +'<div class="err" id="ttError" style="margin-top:14px"></div><div class="okmsg" id="ttOk"></div>'
    +'<div class="form-row" style="margin-top:6px"><label class="field"><span>When do you start studying each day?</span><input type="time" id="ttStart" value="'+esc(st.ttStartTime||"09:00")+'" /></label>'
    +'<label class="field"><span>How many minutes will you study each day?</span><input type="number" id="ttDaily" value="'+(st.dailyMinutes||120)+'" min="30" max="720" step="15" /></label></div>'
    +'<div class="form-row"><label class="field"><span>How long is one focus block?</span><span class="seg" id="ttFocusSeg">'
    +[25,45,60,90].map(function(n){return '<button type="button" data-action="tt-focus" data-n="'+n+'" class="'+((st.ttFocus||45)===n?"active":"")+'">'+n+" min</button>"}).join("")
    +'</span><span class="small dim" style="display:block;margin-top:6px">25 = Pomodoro style · 45–60 = best for normal study</span></label>'
    +'<label class="field"><span>Break between blocks</span><span class="seg" id="ttBreakSeg">'
    +[0,5,10,15].map(function(n){return '<button type="button" data-action="tt-break" data-n="'+n+'" class="'+((st.ttBreak==null?10:st.ttBreak)===n?"active":"")+'">'+n+" min</button>"}).join("")
    +"</span></label></div>"
    +'<span style="display:block;font-size:13px;font-weight:500;color:var(--dim);margin-bottom:8px">Which style should the timetable use?</span><div class="strat-grid" role="group" aria-label="Timetable strategy">'
    +STRATEGIES.map(function(s){return '<button type="button" class="strat'+(st.ttStrategy===s.id?" active":"")+'" data-action="tt-strategy" data-id="'+esc(s.id)+'"><span class="s-label">'+s.label+'</span><span class="s-desc" style="display:block">'+s.desc+"</span></button>"}).join("")
    +'</div><p class="small dim" style="margin:14px 0 0;line-height:1.6"><b style="color:var(--text)">How this works:</b> The closer the exam, the earlier the subject · Weak topics get more weight · Each day has only as many focus blocks as fit in your daily minutes, with your break between each block · On days with fewer topics, the day ends early — no block is stretched forcibly. Rebuilding does not remove anything already ticked.</p>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px"><button class="btn primary" type="button" data-action="build-timetable">✦ Build my custom timetable</button><button class="btn" type="button" data-action="build-plan-simple">Build a simple daily plan</button></div>'
    +'<input type="hidden" id="ttFocus" value="'+(st.ttFocus||45)+'" /><input type="hidden" id="ttBreak" value="'+(st.ttBreak==null?10:st.ttBreak)+'" /><input type="hidden" id="ttStrategy" value="'+esc(st.ttStrategy||"balanced")+'" />'
    +"</section>";
  return h;
}
