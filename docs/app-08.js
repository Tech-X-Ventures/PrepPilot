"use strict";
/* ============ SUBJECTS ============ */
function viewSubjects(){
  var today=todayStr(),h="";
  h+='<section class="hero"><h1>Subjects &amp; syllabus.</h1><p class="lede">Paste a subject\'s syllabus or your notes and PrepPilot pulls out the topic list for you. Tap a topic\'s status to move it from To do → Learning → Done.</p></section>';
  if(!state.subjects.length){
    h+='<div class="card mt6" style="padding:24px 28px;text-align:center"><h2 class="sec" style="font-size:18px">Set up your own subjects</h2><p class="dim small" style="margin:8px auto 0;max-width:460px;line-height:1.6">Your workspace starts empty because it\'s private to you — nobody\'s subjects, exam dates or unit tests are loaded in. Add your own:</p><div class="steps">'
      +'<div class="step"><span class="n">1</span><span>Add each subject below with its exam date and time</span></div>'
      +'<div class="step"><span class="n">2</span><span>Open the subject and add your syllabus — upload the file or paste it, topics are extracted for you</span></div>'
      +'<div class="step"><span class="n">3</span><span>Go to the Dashboard and build your daily plan</span></div></div>'
      +'<div style="margin-top:20px"><a class="btn primary" href="#add-subject">Add your first subject</a></div></div>';
  }
  h+='<div style="margin-top:40px;display:grid;gap:16px">';
  state.subjects.forEach(function(s){h+=subjectCardHTML(s,today)});
  h+="</div>"+addSubjectHTML();
  return h;
}
function subjectCardHTML(s,today){
  var tops=subjTopics(s.id),done=tops.filter(function(t){return t.status==="done"}).length,left=daysBetween(today,s.examDate);
  var open=ui.expandedSubject===s.id;
  var h='<section class="glass hover-lift-sm" style="overflow:hidden"><button type="button" data-action="toggle-subject" data-id="'+esc(s.id)+'" aria-expanded="'+open+'" style="width:100%;background:none;border:0;cursor:pointer;text-align:left;padding:14px 18px;min-height:0">'
    +'<div style="display:flex;justify-content:space-between;gap:12px"><div style="min-width:0"><p style="margin:0;font-family:ui-monospace,monospace;font-size:12px;font-weight:700;letter-spacing:.08em;color:var(--accent)">'+esc(s.code)+'</p><h2 style="margin:2px 0 0;font-size:16px;font-weight:700;line-height:1.3">'+esc(s.name)+'</h2><p class="dim" style="margin:2px 0 0;font-family:ui-monospace,monospace;font-size:12px">EXAM '+esc(fmtDate(s.examDate).toUpperCase())+(s.examTime?" · "+esc(s.examTime):"")+" · "+(left<0?"DONE":left===0?"TODAY":left+" DAYS LEFT")+'</p></div><span aria-hidden="true" style="color:var(--dim)">'+(open?"▴":"▾")+"</span></div>"
    +'<div style="display:flex;align-items:center;gap:8px;margin-top:10px">'+barHTML(tops.length?done/tops.length*100:0)+'<span class="small dim" style="font-family:ui-monospace,monospace">'+done+"/"+tops.length+"</span></div></button>";
  if(open){
    h+='<div style="border-top:1px solid color-mix(in srgb,var(--border) 50%,transparent);padding:18px">'
      +examEditorHTML(s)+syllabusHTML(s)+notesStudySetHTML(s)+topicListHTML(s)+addTopicHTML(s)
      +'<div style="margin-top:18px;border-top:1px solid color-mix(in srgb,var(--border) 50%,transparent);padding-top:14px"><button class="btn danger small" type="button" data-action="delete-subject" data-id="'+esc(s.id)+'">Delete '+esc(s.code)+" and all its data</button></div></div>";
  }
  return h+"</section>";
}
function examEditorHTML(s){
  return '<div style="margin-bottom:20px"><h3 class="sub">Exam date &amp; time</h3><div class="err" id="examErr-'+esc(s.id)+'" style="margin-top:10px"></div><div class="okmsg" id="examOk-'+esc(s.id)+'"></div><div class="form-row" style="margin-top:10px"><label class="field"><span>Exam date</span><input type="date" id="examDate-'+esc(s.id)+'" value="'+esc(s.examDate)+'" /></label><label class="field"><span>Exam time (e.g. 10:00 AM – 12:30 PM)</span><input type="text" id="examTime-'+esc(s.id)+'" value="'+esc(s.examTime||"")+'" placeholder="10:00 AM" /></label></div><button class="btn small" type="button" data-action="save-exam" data-id="'+esc(s.id)+'">Save exam date</button></div>';
}
function syllabusHTML(s){
  var h='<div style="margin-bottom:20px"><h3 class="sub">Add topics from your syllabus</h3><p class="dim small" style="margin:4px 0 10px">Upload the syllabus file — PDF, Word, .txt or .md — or paste the text. Topics will be extracted and shown for review first.</p>'
    +'<textarea id="syllabusText-'+esc(s.id)+'" placeholder="Paste the syllabus here — with Unit 1, Unit 2 topics…"></textarea>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;align-items:center"><label class="file-label" for="syllabusFile-'+esc(s.id)+'">📄 Upload syllabus file</label><input type="file" id="syllabusFile-'+esc(s.id)+'" accept="'+NOTES_ACCEPT+'" data-file-for="syllabusText-'+esc(s.id)+'" data-note-for="syllabusNote-'+esc(s.id)+'" /><button class="btn primary small" type="button" data-action="extract-syllabus" data-id="'+esc(s.id)+'">Extract topics</button></div>'
    +'<p class="dim small" id="syllabusNote-'+esc(s.id)+'" style="margin:8px 0 0"></p>';
  var d=ui.syllabusDraft;
  if(d&&d.subjectId===s.id){
    if(!d.topics.length)h+='<p class="small" style="color:var(--red);margin-top:10px">Nothing extractable found in that text — try pasting a longer section.</p>';
    else{
      h+='<div style="margin-top:12px;background:var(--bg);border-radius:14px;padding:14px 16px"><b style="font-size:14.5px">'+d.topics.length+' topics found — review them:</b>';
      d.topics.forEach(function(t,i){h+='<div class="topic-row" style="background:var(--surface)"><span class="tt">'+esc(t.title)+(t.unit?' <span class="badge grey">'+esc(t.unit)+"</span>":"")+'</span><button class="icon-btn" type="button" data-action="draft-topic-remove" data-i="'+i+'" aria-label="Remove topic">✕</button></div>'});
      h+='<button class="btn go small" type="button" data-action="save-syllabus-draft" data-id="'+esc(s.id)+'">Save '+d.topics.length+" topics</button></div>";
    }
  }
  return h+"</div>";
}
function notesStudySetHTML(s){
  var h='<div style="margin-bottom:20px"><h3 class="sub">Turn your notes into a study set</h3><p class="dim small" style="margin:4px 0 10px">Upload your notes file — PDF, Word, .txt or .md — or paste the text. PrepPilot pulls out the topics, writes practice questions with model answers, and collects every formula — review each set, then save what you want.</p>'
    +'<textarea id="notesText-'+esc(s.id)+'" placeholder="Paste your notes here…"></textarea>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;align-items:center"><label class="file-label" for="notesFile-'+esc(s.id)+'">📄 Upload notes file</label><input type="file" id="notesFile-'+esc(s.id)+'" accept="'+NOTES_ACCEPT+'" data-file-for="notesText-'+esc(s.id)+'" data-note-for="notesNote-'+esc(s.id)+'" /><button class="btn primary small" type="button" data-action="make-studyset" data-id="'+esc(s.id)+'">Make study set</button></div>'
    +'<p class="dim small" id="notesNote-'+esc(s.id)+'" style="margin:8px 0 0"></p>';
  var d=ui.notesDraft;
  if(d&&d.subjectId===s.id){
    h+='<div style="margin-top:12px;background:var(--bg);border-radius:14px;padding:14px 16px"><b style="font-size:14.5px">Study set ready — review:</b>'
      +'<p class="small" style="margin:8px 0">Topics: <b>'+d.topics.length+'</b> · Practice questions: <b>'+d.questions.length+'</b> · Formulas: <b>'+d.formulas.length+"</b></p>"
      +'<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn small" type="button" data-action="save-studyset-topics" data-id="'+esc(s.id)+'">Save topics</button><button class="btn small" type="button" data-action="save-studyset-questions" data-id="'+esc(s.id)+'">Save questions</button><button class="btn small" type="button" data-action="save-studyset-formulas" data-id="'+esc(s.id)+'">Save formulas</button><button class="btn ghost small" type="button" data-action="clear-studyset">Discard</button></div></div>';
  }
  return h+"</div>";
}
function topicListHTML(s){
  var tops=subjTopics(s.id);
  var h='<div><h3 class="sub">Topics ('+tops.length+")</h3>";
  if(!tops.length)h+='<p class="dim small" style="margin:8px 0 0">No topics yet — extract them from the syllabus above or add them manually below.</p>';
  tops.forEach(function(t){
    var label=t.status==="done"?"Done":t.status==="learning"?"Learning":"To do";
    h+='<div class="topic-row" style="margin-top:7px"><span class="tt'+(t.status==="done"?" done":"")+'">'+esc(t.title)+(t.unit?' <span class="badge grey">'+esc(t.unit)+"</span>":"")+'</span><button class="status-btn status-'+esc(t.status)+'" type="button" data-action="cycle-topic" data-id="'+esc(t.id)+'" title="Tap to change status">'+label+'</button><button class="icon-btn" type="button" data-action="delete-topic" data-id="'+esc(t.id)+'" aria-label="Delete topic">✕</button></div>';
  });
  return h+"</div>";
}
function addTopicHTML(s){
  return '<div style="margin-top:16px"><h3 class="sub">Add a topic by hand</h3><div class="form-row" style="margin-top:10px"><label class="field"><span>Topic title</span><input type="text" id="newTopicTitle-'+esc(s.id)+'" placeholder="e.g. Loops and conditionals" /></label><label class="field"><span>Unit (optional)</span><input type="text" id="newTopicUnit-'+esc(s.id)+'" placeholder="Unit 2" /></label></div><button class="btn small" type="button" data-action="add-topic" data-id="'+esc(s.id)+'">Add topic</button></div>';
}
function addSubjectHTML(){
  var h='<div id="add-subject" class="card mt8" style="padding:24px 28px"><h2 class="sec" style="font-size:16px">Add a subject</h2><div class="err" id="subjectError" style="margin-top:12px"></div>'
    +'<label class="field" style="margin-top:12px"><span>Subject name</span><input type="text" id="subName" placeholder="e.g. Programming for Problem Solving Using Python" /></label>'
    +'<div class="form-row"><label class="field"><span>Subject code</span><input type="text" id="subCode" placeholder="e.g. CSE101" /></label><label class="field"><span>Colour</span><select id="subColor">'
    +COLORS.map(function(c,i){return '<option value="'+c+'">'+["Blue","Green","Orange","Purple","Red","Teal","Pink","Indigo"][i]+"</option>"}).join("")
    +'</select></label></div>'
    +'<div class="form-row"><label class="field"><span>Exam date</span><input type="date" id="subExam" /></label><label class="field"><span>Exam time (optional)</span><input type="text" id="subExamTime" placeholder="10:00 AM – 12:30 PM" /></label></div>'
    +'<button class="btn primary" type="button" data-action="add-subject">Add subject</button></div>';
  return h;
}
