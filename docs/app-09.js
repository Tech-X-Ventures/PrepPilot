"use strict";
/* ============ PRACTICE ============ */
function effSubject(saved,list){if(saved&&subjById(saved))return saved;var t=todayStr();var fut=state.subjects.filter(function(s){return s.examDate>=t});return(fut[0]||list[0]||{}).id||null}
function subjectChips(current,action){
  return '<div style="display:flex;gap:6px;flex-wrap:wrap" role="group">'+state.subjects.map(function(s){return '<button type="button" class="chip'+(current===s.id?" active":"")+'" data-action="'+action+'" data-id="'+esc(s.id)+'">'+esc(s.code)+"</button>"}).join("")+"</div>";
}
function viewPractice(){
  var h='<section class="hero"><h1>Practice like it\'s the real exam.</h1><p class="lede">Exam-style questions with model answers, generated from your own syllabus topics. Mark yourself honestly — your mistakes are what create your weak topics.</p></section>';
  if(!state.subjects.length){h+='<div class="mt6">'+emptyHTML("Practice questions","Add a subject first — questions are generated from your own syllabus topics.",'<button class="btn primary" type="button" data-action="goto" data-view="subjects">Add a subject</button>')+"</div>";return h}
  ui.practiceSubject=effSubject(ui.practiceSubject,state.subjects);
  var sid=ui.practiceSubject,subj=subjById(sid),tops=subjTopics(sid);
  var allQ=state.questions.filter(function(q){return q.subjectId===sid});
  var mastered=allQ.filter(function(q){return q.mastered}).length;
  h+='<div class="mt6"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 class="sub" style="color:var(--dim);text-transform:uppercase;font-size:13px;letter-spacing:.05em">Choose subject</h3><span class="small dim">'+state.subjects.length+' subjects</span></div><div style="margin-top:10px">'+subjectChips(sid,"practice-subject")+"</div></div>";
  /* Generate */
  h+='<section class="glass hover-lift mt6" style="padding:20px 24px" aria-label="Generate questions"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h2 class="sec" style="font-size:17px">✦ Generate a practice set</h2><p class="dim small" style="margin:4px 0 0">Pick a topic, choose how many, and get exam-style questions with model answers.</p></div><span class="badge grey">From your topics</span></div>'
    +'<div class="err" id="qError" style="margin-top:12px"></div><div class="form-row" style="margin-top:12px"><label class="field"><span>Topic</span><select id="genTopic"><option value="all">All topics</option>'+tops.map(function(t){return '<option value="'+esc(t.id)+'">'+esc(t.title)+"</option>"}).join("")+'</select></label><label class="field"><span>How many</span><span class="seg" id="genCountSeg">'+[5,10,15].map(function(n){return '<button type="button" data-action="gen-count" data-n="'+n+'" class="'+(n===10?"active":"")+'">'+n+"</button>"}).join("")+'</span></label></div>'
    +'<input type="hidden" id="genCount" value="10" /><button class="btn primary" type="button" data-action="generate-questions">Generate questions</button></section>';
  /* Filter + list */
  var filter=ui.practiceFilter;
  var qs=allQ.filter(function(q){return filter==="all"?true:filter==="mastered"?q.mastered:!q.mastered});
  h+='<div style="margin-top:32px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><h2 class="sec" style="font-size:19px">'+(filter==="all"?"All questions":filter==="mastered"?"Mastered questions":"Still learning")+'</h2><p class="dim small" style="margin:2px 0 0">'+qs.length+" shown • "+mastered+"/"+allQ.length+" mastered in "+esc(subj.code)+'</p></div><span class="seg"><button type="button" data-action="q-filter" data-f="all" class="'+(filter==="all"?"active":"")+'">All</button><button type="button" data-action="q-filter" data-f="learning" class="'+(filter==="learning"?"active":"")+'">Learning</button><button type="button" data-action="q-filter" data-f="mastered" class="'+(filter==="mastered"?"active":"")+'">Mastered</button></span></div>';
  if(!qs.length)h+='<div class="mt4">'+emptyHTML("No questions here yet",tops.length?"Generate a practice set above — questions from your topics will land here.":"Add topics for this subject first (Subjects tab), then questions will be generated.")+"</div>";
  qs.forEach(function(q){h+=questionCardHTML(q)});
  h+=addQuestionHTML(sid)+weakTopicsHTML();
  return h;
}
function questionCardHTML(q){
  var t=q.topicId?topicById(q.topicId):null,s=subjById(q.subjectId);
  return '<div class="qcard" style="margin-top:10px"><div class="q-text">'+esc(q.question)+(q.mastered?' <span class="badge green">Mastered</span>':"")+(q.wrongCount?' <span class="badge red">'+esc(q.wrongCount)+"× wrong</span>":"")+'</div><div class="q-meta">'+(s?esc(s.code)+" · ":"")+(t?esc(t.title)+" · ":"")+"Self-check question</div>"
    +'<div class="q-ans" id="ans-'+esc(q.id)+'"><b>Model answer:</b>\n'+esc(q.answer)+"</div>"
    +'<div class="q-actions"><button class="btn small" type="button" data-action="q-reveal" data-id="'+esc(q.id)+'">Model answer</button>'
    +'<button class="btn small" type="button" data-action="q-right" data-id="'+esc(q.id)+'">✓ I got it right</button>'
    +'<button class="btn small danger" type="button" data-action="q-wrong" data-id="'+esc(q.id)+'">✕ I got it wrong</button>'
    +'<button class="btn small ghost" type="button" data-action="q-mastered" data-id="'+esc(q.id)+'">'+(q.mastered?"Unmark mastered":"Mark mastered")+"</button>"
    +'<button class="icon-btn" type="button" data-action="delete-question" data-id="'+esc(q.id)+'" aria-label="Delete question">✕</button></div></div>';
}
function addQuestionHTML(sid){
  return '<section class="glass mt6" style="padding:20px 24px"><h2 class="sec" style="font-size:16px">Add your own question</h2><p class="dim small" style="margin:4px 0 12px">From class, PYQs, or your notes — save it here for revision.</p><div class="err" id="addQError"></div><label class="field"><span>Question</span><textarea id="ownQ" placeholder="e.g. What is the difference between a list and a tuple?"></textarea></label><label class="field"><span>Model answer</span><textarea id="ownA" placeholder="Write the answer here…"></textarea></label><button class="btn primary small" type="button" data-action="add-question" data-id="'+esc(sid)+'">Save question</button></section>';
}
function weakTopicsHTML(){
  var rows=state.topics.map(function(t){return{topic:t,score:weakScore(t.id),subj:subjById(t.subjectId)}}).filter(function(r){return r.score>0}).sort(function(a,b){return b.score-a.score}).slice(0,10);
  var h='<section class="card mt8" style="padding:24px 28px" aria-label="Weak topics"><h2 class="sec">Weak topics</h2><p class="dim small" style="margin:6px 0 0">This list is built from your actual mistakes — questions you got wrong in practice/mocks and flashcard misses. Weakest first.</p>';
  if(!rows.length){h+='<p class="dim" style="font-size:14.5px;margin-top:12px">No weak topics yet — as soon as you get questions wrong or miss flashcards, those topics will appear here.</p></section>';return h}
  rows.forEach(function(r){h+='<div class="topic-row" style="margin-top:8px"><span class="tt">'+esc(r.topic.title)+' <span class="badge grey">'+esc(r.subj?r.subj.code:"")+'</span></span><span class="badge red">weak score '+r.score+"</span></div>"});
  return h+"</section>";
}
