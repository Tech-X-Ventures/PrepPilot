"use strict";
function handleAction2(action,el){
  var id=el.getAttribute("data-id");
  switch(action){
  /* Subjects */
  case "toggle-subject":ui.expandedSubject=ui.expandedSubject===id?null:id;renderAll();break;
  case "save-exam":{var s=subjById(id);var d=val("examDate-"+id),tm=val("examTime-"+id);if(!d){showErr("examErr-"+id,"Choose the exam date first.");break}s.examDate=d;s.examTime=tm;save();renderAll();toast("Exam date saved.");break}
  case "add-subject":{
    var name=capTxt(val("subName"),120),code=capTxt(val("subCode").toUpperCase(),12),exam=val("subExam");
    if(!name){showErr("subjectError","Enter a subject name first.");break}
    if(!code){showErr("subjectError","Enter a subject code (like CSE101).");break}
    if(state.subjects.some(function(s){return s.code===code})){showErr("subjectError","A subject with code "+code+" already exists. Duplicate codes are blocked.");break}
    if(state.subjects.length>=50){showErr("subjectError","You already have 50 subjects — delete one before adding another.");break}if(!exam){showErr("subjectError","Choose the exam date — the plan is built from it.");break}
    var ns={id:uid(),code:code,name:name,examDate:exam,examTime:capTxt(val("subExamTime"),40),color:val("subColor")||COLORS[0]};
    state.subjects.push(ns);ui.expandedSubject=ns.id;save();renderAll();toast(code+" added — now add its syllabus.");break}
  case "delete-subject":{var s2=subjById(id);if(!s2)break;askConfirm("Delete "+s2.code+"?","This removes the subject, its topics, and every plan task, question, flashcard, formula, source, PYQ and unit test made from it.","Delete subject",function(){
    state.subjects=state.subjects.filter(function(x){return x.id!==id});state.topics=state.topics.filter(function(x){return x.subjectId!==id});state.tasks=state.tasks.filter(function(x){return x.subjectId!==id});state.questions=state.questions.filter(function(x){return x.subjectId!==id});state.flashcards=state.flashcards.filter(function(x){return x.subjectId!==id});state.formulas=state.formulas.filter(function(x){return x.subjectId!==id});state.sources=state.sources.filter(function(x){return x.subjectId!==id});state.pyqs=state.pyqs.filter(function(x){return x.subjectId!==id});state.unitTests=state.unitTests.filter(function(x){return x.subjectId!==id});state.mockAttempts=state.mockAttempts.filter(function(x){return x.subjectId!==id});state.videoLessons=state.videoLessons.filter(function(x){return x.subjectId!==id});state.handwrittenNotes=state.handwrittenNotes.filter(function(x){return x.subjectId!==id});state.repeatedQuestions=state.repeatedQuestions.filter(function(x){return x.subjectId!==id});state.preppoChat=state.preppoChat.filter(function(x){return x.subjectId!==id});
    if(ui.expandedSubject===id)ui.expandedSubject=null;save();renderAll();toast(s2.code+" deleted.")});break}
  case "extract-syllabus":{var txt=val("syllabusText-"+id);if(txt.length<10){toast("Paste the syllabus or upload a file first (at least a few lines).");break}ui.syllabusDraft={subjectId:id,topics:extractTopicsLocal(txt)};renderAll();break}
  case "draft-topic-remove":if(ui.syllabusDraft){ui.syllabusDraft.topics.splice(parseInt(el.getAttribute("data-i"),10),1);renderAll()}break;
  case "save-syllabus-draft":{if(ui.syllabusDraft){var added=saveTopicsTo(id,ui.syllabusDraft.topics);ui.syllabusDraft=null;save();renderAll();toast(added+" topics saved.")}break}
  case "make-studyset":{
    var ntxt=val("notesText-"+id);if(ntxt.length<10){toast("Paste notes or upload a file first.");break}
    var tops=extractTopicsLocal(ntxt).slice(0,30),qs=[],off=0;
    tops.slice(0,8).forEach(function(t){var tmpTopic={id:"draft-"+t.title,subjectId:id,title:t.title};makeQuestionsForTopic({id:null,title:t.title},null,2,off).forEach(function(q){qs.push({question:q.question,answer:q.answer,topicTitle:t.title})});off+=2});
    ui.notesDraft={subjectId:id,topics:tops,questions:qs,formulas:extractFormulasLocal(ntxt)};renderAll();toast("Study set is ready — review it and save.");break}
  case "save-studyset-topics":if(ui.notesDraft){var a2=saveTopicsTo(id,ui.notesDraft.topics);save();renderAll();toast(a2+" topics saved.")}break;
  case "save-studyset-questions":if(ui.notesDraft){var addedQ=0;ui.notesDraft.questions.forEach(function(q){var topic=state.topics.filter(function(t){return t.subjectId===id&&t.title===q.topicTitle})[0];if(state.questions.some(function(x){return x.question===q.question&&x.subjectId===id}))return;state.questions.unshift({id:uid(),subjectId:id,topicId:topic?topic.id:null,question:q.question,answer:q.answer,mastered:false,wrongCount:0});addedQ++});save();renderAll();toast(addedQ+" questions saved in Practice.")}break;
  case "save-studyset-formulas":if(ui.notesDraft){var af=0;ui.notesDraft.formulas.forEach(function(f){if(state.formulas.some(function(x){return x.formula===f.formula&&x.subjectId===id}))return;state.formulas.push({id:uid(),subjectId:id,topicId:null,title:f.title,formula:f.formula,note:f.note||""});af++});save();renderAll();toast(af+" formulas saved in Revise.")}break;
  case "clear-studyset":ui.notesDraft=null;renderAll();break;
  case "cycle-topic":{var t=topicById(id);if(!t)break;t.status=t.status==="todo"?"learning":t.status==="learning"?"done":"todo";state.tasks.forEach(function(x){if(x.topicId===id&&x.kind==="learn")x.done=t.status==="done"});save();renderAll();break}
  case "delete-topic":{var t3=topicById(id);if(!t3)break;askConfirm("Delete this topic?","“"+t3.title+"” will be removed. Tasks already planned for it stay in your planner.","Delete topic",function(){state.topics=state.topics.filter(function(x){return x.id!==id});state.tasks.forEach(function(x){if(x.topicId===id)x.topicId=null});state.questions.forEach(function(x){if(x.topicId===id)x.topicId=null});state.flashcards.forEach(function(x){if(x.topicId===id)x.topicId=null});state.formulas.forEach(function(x){if(x.topicId===id)x.topicId=null});state.sources.forEach(function(x){if(x.topicId===id)x.topicId=null});save();renderAll();toast("Topic deleted.")});break}
  case "add-topic":{var title=capTxt(val("newTopicTitle-"+id),200);if(!title){toast("Write the topic title first.");break}if(subjTopics(id).some(function(t){return t.title.toLowerCase()===title.toLowerCase()})){toast("That topic is already in this subject’s list.");break}state.topics.push({id:uid(),subjectId:id,unit:capTxt(val("newTopicUnit-"+id),80),title:title,status:"todo"});save();renderAll();toast("Topic added.");break}
  /* Practice */
  case "practice-subject":ui.practiceSubject=id;renderAll();break;
  case "gen-count":document.getElementById("genCount").value=el.getAttribute("data-n");el.parentNode.querySelectorAll("button").forEach(function(b){b.classList.toggle("active",b===el)});break;
  case "generate-questions":{
    var sid=ui.practiceSubject,tops=subjTopics(sid);
    if(!tops.length){showErr("qError","Add topics for this subject first (Subjects → paste syllabus → Extract topics). Questions can't be generated from an empty syllabus.");break}
    var topicSel=val("genTopic"),count=parseInt(val("genCount"),10)||10,made=0;
    var pool=topicSel==="all"?tops:tops.filter(function(t){return t.id===topicSel});
    for(var i=0;i<count;i++){var topic=pool[i%pool.length];var other=pool.length>1?pool[(i+1)%pool.length].title:null;var made1=makeQuestionsForTopic(topic,other,1,i*2+pool.length)[0];if(state.questions.some(function(q){return q.question===made1.question&&q.subjectId===sid}))continue;state.questions.unshift({id:uid(),subjectId:sid,topicId:topic.id,question:made1.question,answer:made1.answer,mastered:false,wrongCount:0});made++}
    save();renderAll();toast(made?made+" questions generated.":"Those questions are already in your bank.");break}
  case "q-filter":ui.practiceFilter=el.getAttribute("data-f");renderAll();break;
  case "q-reveal":{var ans=document.getElementById("ans-"+id);if(ans)ans.classList.toggle("show");break}
  case "q-right":case "q-wrong":{var q=state.questions.filter(function(x){return x.id===id})[0];if(q){if(action==="q-right"){q.mastered=true}else{q.wrongCount=(q.wrongCount||0)+1;q.mastered=false}save();renderAll();toast(action==="q-right"?"Correct answer — marked as mastered.":"Marked wrong — this topic will go to weak topics.")}break}
  case "q-mastered":{var q2=state.questions.filter(function(x){return x.id===id})[0];if(q2){q2.mastered=!q2.mastered;save();renderAll()}break}
  case "delete-question":askConfirm("Delete this question?","It will be removed from your question bank.","Delete question",function(){state.questions=state.questions.filter(function(x){return x.id!==id});save();renderAll()});break;
  case "add-question":{var qq=capTxt(val("ownQ"),1000),aa=capTxt(val("ownA"),4000);if(!qq||!aa){showErr("addQError","Write both the question and the model answer.");break}if(state.questions.some(function(x){return x.subjectId===id&&normTxt(x.question)===normTxt(qq)&&normTxt(x.answer)===normTxt(aa)})){toast("That question is already in your bank.");break}state.questions.unshift({id:uid(),subjectId:id,topicId:null,question:qq,answer:aa,mastered:false,wrongCount:0});save();renderAll();toast("Question saved.");break}
  }
}
var _handleAction=handleAction;
handleAction=function(action,el){if(["goto","toggle-task","delete-task","pomo-start","pomo-pause","pomo-reset","pomo-skip","pomo-focus","pomo-break","quiz-start","quiz-reveal","quiz-mark","pyq-subject","pyq-kind","add-pyq","delete-pyq","tt-focus","tt-break","tt-strategy","build-timetable","build-plan-simple","dismiss-onboarding","goto-quiz"].indexOf(action)>=0)_handleAction(action,el);else handleAction2(action,el)};
