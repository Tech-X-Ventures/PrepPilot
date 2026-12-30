"use strict";
/* ============ Plan builders (rule-based) ============ */
function unfinishedTopics(){return state.topics.filter(function(t){return t.status!=="done"})}
function buildPlan(dailyMinutes){
  var unfinished=unfinishedTopics();
  if(!unfinished.length)throw new Error("Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your plan.");
  var start=todayStr();
  var plannable={};
  state.subjects.forEach(function(s){if(addDaysStr(s.examDate,-1)>=start&&unfinished.some(function(t){return t.subjectId===s.id}))plannable[s.id]=1});
  state.tasks=state.tasks.filter(function(t){return!(t.date>=start&&!t.done&&plannable[t.subjectId])});
  var doneRev={};state.tasks.forEach(function(t){if(t.kind==="revise"&&t.done)doneRev[t.subjectId+"|"+t.date]=1});
  var drafts=[];
  state.subjects.slice().sort(function(a,b){return a.examDate<b.examDate?-1:1}).forEach(function(s){
    var lastDay=addDaysStr(s.examDate,-1);if(lastDay<start)return;
    var days=[];for(var d=start;d<=lastDay;d=addDaysStr(d,1))days.push(d);
    if(!days.length)return;
    var pending=unfinished.filter(function(t){return t.subjectId===s.id});
    if(!pending.length)return;
    pending.forEach(function(topic,i){var idx=Math.min(days.length-1,Math.floor(i*days.length/Math.max(1,pending.length)));drafts.push({date:days[idx],subjectId:s.id,topicId:topic.id,title:topic.title,kind:"learn"})});
    if(!doneRev[s.id+"|"+lastDay])drafts.push({date:lastDay,subjectId:s.id,topicId:null,title:"Full revision — "+s.name,kind:"revise"});
  });
  if(!drafts.length)throw new Error("Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your plan.");
  var distinctDays={};drafts.forEach(function(d){distinctDays[d.date]=1});
  var totalBudget=Object.keys(distinctDays).length*dailyMinutes;
  var base=Math.floor(totalBudget/drafts.length),rem=totalBudget-base*drafts.length;
  drafts.forEach(function(d){var extra=rem>0?1:0;rem-=extra;state.tasks.push({id:uid(),date:d.date,subjectId:d.subjectId,topicId:d.topicId,title:d.title,kind:d.kind,minutes:Math.max(1,base+extra),startTime:"",endTime:"",done:false})});
  state.tasks.sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:(a.startTime||"")<(b.startTime||"")?-1:1});
  return drafts.length;
}
function buildCustomTimetable(opts){
  var unfinished=unfinishedTopics();
  if(!unfinished.length)throw new Error("Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your timetable.");
  state.settings.dailyMinutes=opts.dailyMinutes;state.settings.ttStartTime=opts.startTime;state.settings.ttFocus=opts.focusMinutes;state.settings.ttBreak=opts.breakMinutes;state.settings.ttStrategy=opts.strategy;
  var start=todayStr();
  var plannableIds=state.subjects.filter(function(s){return addDaysStr(s.examDate,-1)>=start&&unfinished.some(function(t){return t.subjectId===s.id})}).map(function(s){return s.id});
  if(!plannableIds.length)throw new Error("No upcoming exams with unfinished topics — add topics or check your exam dates.");
  var doneRev={};state.tasks.forEach(function(t){if(t.kind==="revise"&&t.done)doneRev[t.subjectId+"|"+t.date]=1});
  state.tasks=state.tasks.filter(function(t){return!(t.date>=start&&!t.done&&plannableIds.indexOf(t.subjectId)>=0)});
  var enriched=unfinished.filter(function(t){return plannableIds.indexOf(t.subjectId)>=0}).map(function(t){var s=subjById(t.subjectId);return{topic:t,examDate:s.examDate,lastDay:addDaysStr(s.examDate,-1),weak:weakScore(t.id)}});
  var queue=[];
  if(opts.strategy==="weak_first")queue=enriched.slice().sort(function(a,b){return b.weak-a.weak||(a.examDate<b.examDate?-1:1)||0});
  else if(opts.strategy==="exam_first")queue=enriched.slice().sort(function(a,b){return(a.examDate<b.examDate?-1:a.examDate>b.examDate?1:b.weak-a.weak)});
  else if(opts.strategy==="rotation"){
    var bySubj={};enriched.forEach(function(e){(bySubj[e.topic.subjectId]=bySubj[e.topic.subjectId]||[]).push(e)});
    var order=Object.keys(bySubj).sort(function(a,b){var sa=subjById(a),sb=subjById(b);return sa.examDate<sb.examDate?-1:1});
    var progressed=true;while(progressed){progressed=false;order.forEach(function(sid){var nxt=bySubj[sid].shift();if(nxt){queue.push(nxt);progressed=true}})}
  } else queue=enriched.slice().sort(function(a,b){return(a.examDate<b.examDate?-1:a.examDate>b.examDate?1:0)});
  var blocksPerDay=Math.max(1,Math.floor(opts.dailyMinutes/opts.focusMinutes));
  var maxLastDay=enriched.reduce(function(m,e){return e.lastDay>m?e.lastDay:m},start);
  var revSlots={};
  plannableIds.forEach(function(sid){var s=subjById(sid);var rd=addDaysStr(s.examDate,-1);if(!doneRev[sid+"|"+rd])revSlots[rd]=(revSlots[rd]||0)+1});
  var draftsByDate={};
  function addDraft(d){(draftsByDate[d.date]=draftsByDate[d.date]||[]).push(d)}
  var remaining=queue.slice();
  for(var date=start;date<=maxLastDay&&remaining.length;date=addDaysStr(date,1)){
    var capacity=Math.max(0,blocksPerDay-(revSlots[date]||0));
    var todays=[],next=[],picked={},deferred=[];
    remaining.forEach(function(e){
      if(todays.length>=capacity){next.push(e);return}
      if((opts.strategy==="rotation"||opts.strategy==="balanced")&&picked[e.topic.subjectId]&&remaining.some(function(r){return r!==e&&!picked[r.topic.subjectId]&&todays.indexOf(r)<0})){deferred.push(e);return}
      todays.push(e);picked[e.topic.subjectId]=1;
    });
    deferred.forEach(function(e){if(todays.length<capacity)todays.push(e);else next.push(e)});
    remaining=next.filter(function(e){return todays.indexOf(e)<0});
    deferred.forEach(function(e){if(todays.indexOf(e)<0&&remaining.indexOf(e)<0)remaining.push(e)});
    todays.forEach(function(e){addDraft({date:date,subjectId:e.topic.subjectId,topicId:e.topic.id,title:e.topic.title,kind:"learn"})});
  }
  remaining.forEach(function(e){addDraft({date:e.lastDay,subjectId:e.topic.subjectId,topicId:e.topic.id,title:e.topic.title,kind:"learn"})});
  plannableIds.forEach(function(sid){var s=subjById(sid);var rd=addDaysStr(s.examDate,-1);if(!doneRev[sid+"|"+rd])addDraft({date:rd,subjectId:sid,topicId:null,title:"Full revision — "+s.name,kind:"revise"})});
  var all=[],dates=Object.keys(draftsByDate).sort();
  dates.forEach(function(d){
    var day=draftsByDate[d];day.sort(function(a,b){return a.kind===b.kind?0:a.kind==="revise"?1:-1});
    var overflow=day.length>blocksPerDay+(revSlots[d]||0);
    var cursor=timeToMin(opts.startTime);
    day.forEach(function(draft,idx){
      var mins;
      if(overflow){mins=Math.max(15,Math.floor(opts.dailyMinutes/day.length));if(idx===day.length-1)mins=Math.max(15,opts.dailyMinutes-mins*(day.length-1))}
      else mins=Math.min(opts.focusMinutes,opts.dailyMinutes);
      draft.minutes=mins;draft.startTime=minToTime(cursor);draft.endTime=minToTime(cursor+mins);cursor+=mins+opts.breakMinutes;all.push(draft);
    });
  });
  if(!all.length)throw new Error("Add syllabus topics first — there are no unfinished topics to plan yet.");
  all.forEach(function(d){state.tasks.push({id:uid(),date:d.date,subjectId:d.subjectId,topicId:d.topicId,title:d.title,kind:d.kind,minutes:d.minutes,startTime:d.startTime,endTime:d.endTime,done:false})});
  state.tasks.sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:(a.startTime||"")<(b.startTime||"")?-1:1});
  return{taskCount:all.length,daysCount:dates.length};
}
function toggleTaskDone(id,done){
  var t=null;state.tasks.forEach(function(x){if(x.id===id)t=x});if(!t)return;
  t.done=done;
  if(t.topicId&&t.kind==="learn"){var topic=topicById(t.topicId);if(topic)topic.status=done?"done":"learning"}
  save();
}
function streakCount(){
  var active={};state.tasks.forEach(function(t){if(t.done)active[t.date]=1});state.sessions.forEach(function(s){active[s.date]=1});
  var streak=0,cursor=new Date();if(!active[toStr(cursor)])cursor.setDate(cursor.getDate()-1);
  while(active[toStr(cursor)]){streak++;cursor.setDate(cursor.getDate()-1)}return streak;
}
