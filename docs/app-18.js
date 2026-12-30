"use strict";
/* ============ LEARN HUB: verified video picks ============
   Every pick is a specific video/playlist that has been verified in advance.
   For a topic with no verified video, no pick is created —
   only an honest note plus the "Search YouTube for this topic" option is shown.
   No link has been guessed or invented. */
var PY_VIDEO_ID="gfDE2a7MKjA";
var PY_WATCH="https://www.youtube.com/watch?v=gfDE2a7MKjA";
var PY_CHAPTERS=[
 {keys:["inheritance","polymorphism","encapsulation","abstraction"],start:35310,label:"Chapter 11 — Inheritance"},
 {keys:["oop","object oriented","object-oriented","class","classes","object"],start:29318,label:"Chapter 10 — Object Oriented Programming"},
 {keys:["file handling","file i/o","file io","files","file"],start:25615,label:"Chapter 9 — File I/O"},
 {keys:["function","recursion","lambda","args","kwargs"],start:22055,label:"Chapter 8 — Functions & Recursion"},
 {keys:["loop","loops","iteration","flowchart","while"],start:18874,label:"Chapter 7 — Loops in Python"},
 {keys:["conditional","conditionals","if else","if-else","decision","match case","switch"],start:15561,label:"Chapter 6 — Conditional Expressions"},
 {keys:["dictionary","dictionaries","dict","sets","set "],start:12012,label:"Chapter 5 — Dictionary & Sets"},
 {keys:["list","lists","tuple","tuples"],start:9304,label:"Chapter 4 — Lists & Tuples"},
 {keys:["string","strings","slicing"],start:5950,label:"Chapter 3 — Strings"},
 {keys:["variable","variables","datatype","data type","data types","type casting","input"],start:2675,label:"Chapter 2 — Variables & Data Types"},
 {keys:["module","modules","pip","comment","comments"],start:857,label:"Chapter 1 — Modules, Comments & pip"},
 {keys:["introduction","basics","programming","setup","install","jupyter","environment","virtual env","venv","algorithm","pseudocode","history"],start:538,label:"Chapter 0 — What is Programming"}
];
function topicHasKey(tt,key){
  if(key.indexOf(" ")>=0||key.indexOf("-")>=0)return tt.indexOf(key)>=0;
  return new RegExp("(^|[^a-z])"+key.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"([^a-z]|$)").test(tt);
}
function subjectFamily(s){
  if(!s)return "other";
  var t=(s.code+" "+s.name).toLowerCase();
  if(/python|problem solving|cse ?101/.test(t))return "python";
  if(/web|html|cse ?102/.test(t))return "web";
  if(/electronic|digital logic|ece/.test(t))return "electronics";
  if(/math|probab|statistic|algebra|mat ?001/.test(t))return "maths";
  return "other";
}
function recommendedChannel(topic,subj){
  var fam=subjectFamily(subj),tt=((topic&&topic.title)||"").toLowerCase();
  if(fam==="python")return "CodeWithHarry";
  if(fam==="web")return "Apna College";
  if(fam==="electronics")return "Neso Academy";
  if(fam==="maths")return /linear|vector|matrix|matrices|determinant|eigen/.test(tt)?"3Blue1Brown":"NPTEL";
  return "";
}
function youtubeSearchURL(topic,subj){
  var ch=recommendedChannel(topic,subj);
  var q=(topic?topic.title:"")+(ch?" "+ch:"");
  return "https://www.youtube.com/results?search_query="+encodeURIComponent(q);
}
function pickEmbedSrc(pick){
  if(!pick)return"";
  if(validPlaylistId(pick.playlistId))return "https://www.youtube-nocookie.com/embed/videoseries?list="+encodeURIComponent(pick.playlistId)+"&rel=0";
  if(validVideoId(pick.videoId)){var st=Math.max(0,Math.floor(Number(pick.start)||0));return "https://www.youtube-nocookie.com/embed/"+encodeURIComponent(pick.videoId)+"?rel=0"+(st>0?"&start="+st:"")}
  return"";
}
function getVideoPick(topic,subj){
  var fam=subjectFamily(subj),tt=(topic.title||"").toLowerCase();
  if(/numpy|pandas|matplotlib/.test(tt))return null;
  if(fam==="python"){
    for(var i=0;i<PY_CHAPTERS.length;i++){
      var ch=PY_CHAPTERS[i];
      for(var j=0;j<ch.keys.length;j++){
        if(topicHasKey(tt,ch.keys[j]))return{videoId:PY_VIDEO_ID,playlistId:"",start:ch.start,watch:PY_WATCH,title:"Python Tutorial for Beginners in Hindi (With Notes) — "+ch.label,channel:"CodeWithHarry"};
      }
    }
    return{videoId:PY_VIDEO_ID,playlistId:"",start:0,watch:PY_WATCH,title:"Python Tutorial for Beginners in Hindi (With Notes) — full course, choose your topic from the chapter list",channel:"CodeWithHarry"};
  }
  if(fam==="web"){
    if(/css|flex|grid|responsive|bootstrap|selector|box model|animation/.test(tt))return{videoId:"ESnrn1kAD4E",playlistId:"",start:0,watch:"https://www.youtube.com/watch?v=ESnrn1kAD4E",title:"CSS Tutorial for Beginners | Complete CSS with Project, Notes & Code",channel:"Apna College"};
    if(/html/.test(tt))return{videoId:"HcOc7P5BMi4",playlistId:"",start:0,watch:"https://www.youtube.com/watch?v=HcOc7P5BMi4",title:"HTML Tutorial for Beginners | Complete HTML with Notes & Code",channel:"Apna College"};
    if(/javascript|\bjs\b|dom|event|function|array|object/.test(tt))return{videoId:"",playlistId:"PLfqMhTWNBTe3H6c9OGXb5_6wcc1Mca52n",start:0,watch:"http://www.youtube.com/playlist?list=PLfqMhTWNBTe3H6c9OGXb5_6wcc1Mca52n",title:"Apna College — Web Development Course (JavaScript lectures are in this playlist)",channel:"Apna College"};
    return{videoId:"",playlistId:"PLfqMhTWNBTe3H6c9OGXb5_6wcc1Mca52n",start:0,watch:"http://www.youtube.com/playlist?list=PLfqMhTWNBTe3H6c9OGXb5_6wcc1Mca52n",title:"Apna College — Web Development Course (poori playlist)",channel:"Apna College"};
  }
  if(fam==="electronics"){
    if(/intro|basic|number system|binary|decimal|introduction/.test(tt))return{videoId:"2xXErGeeb_Q",playlistId:"",start:0,watch:"https://www.youtube.com/watch?v=2xXErGeeb_Q",title:"Introduction to Digital Electronics — Neso Academy",channel:"Neso Academy"};
    return{videoId:"",playlistId:"PLBlnK6fEyqRjMH3mWf6kwqiTbT798eAOm",start:0,watch:"https://www.youtube-nocookie.com/embed/videoseries?list=PLBlnK6fEyqRjMH3mWf6kwqiTbT798eAOm",title:"Neso Academy — Digital Electronics playlist (the lecture for this topic is in this playlist)",channel:"Neso Academy"};
  }
  if(fam==="maths"){
    if(/linear|vector|matrix|matrices|determinant|eigen|span|basis/.test(tt))return{videoId:"fNk_zzaMoSs",playlistId:"",start:0,watch:"https://www.youtube.com/watch?v=fNk_zzaMoSs",title:"Vectors | Chapter 1, Essence of Linear Algebra — 3Blue1Brown",channel:"3Blue1Brown"};
    if(/probab|statistic|distribution|bayes|random|expectation|variance|sampling|hypothesis|regression|correlation|sets/.test(tt))return{videoId:"VVYLpmKRfQ8",playlistId:"",start:0,watch:"https://www.youtube.com/watch?v=VVYLpmKRfQ8",title:"Probability and Statistics — NPTEL (Dr. Somesh Kumar, IIT Kharagpur), start from Lecture 1",channel:"NPTEL"};
    return null;
  }
  return null;
}
function parseYouTube(url){
  if(!url)return null;
  var pm=url.match(/[?&]list=([A-Za-z0-9_-]{10,64})(?![A-Za-z0-9_-])/);
  var vm=url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  if(vm)return{videoId:vm[1],playlistId:""};
  if(pm)return{videoId:"",playlistId:pm[1]};
  return null;
}
function savedForTopic(topicId,videoId,playlistId){
  return state.videoLessons.some(function(v){return v.topicId===topicId&&((videoId&&v.videoId===videoId)||(playlistId&&v.playlistId===playlistId))});
}
/* ============ LEARN HUB VIEW ============ */
function topicWordsForGuide(topic){
  if(!topic)return[];
  return (topic.title||"").toLowerCase().replace(/[^a-z0-9\s]/g," ").split(/\s+/).filter(function(w){return w.length>2&&["the","and","for","with","introduction","basics"].indexOf(w)<0});
}
function textMatchesTopicWords(text,words){
  if(!words.length||!text)return 0;
  var low=(text||"").toLowerCase(),score=0;
  words.forEach(function(w){if(low.indexOf(w)>=0)score++});
  return score;
}
function buildTopicGuideNotes(sid,topic){
  var words=topicWordsForGuide(topic);
  var need=Math.max(1,Math.ceil(words.length*0.34));
  var exactSources=state.sources.filter(function(s){return s.subjectId===sid&&s.topicId===topic.id});
  var otherSources=state.sources.filter(function(s){return s.subjectId===sid&&s.topicId!==topic.id});
  var relevantSentences=[],relevantLines=[],seenSent={};
  function addSentencesFrom(text){
    splitSentences(text).forEach(function(sent){
      var k=sent.toLowerCase();if(seenSent[k])return;seenSent[k]=1;relevantSentences.push(sent);
    });
    (text||"").split(/\n+/).forEach(function(l){var t=cleanLine(l);if(t.length>=18&&t.length<=220)relevantLines.push(t)});
  }
  exactSources.forEach(function(s){addSentencesFrom(s.content)});
  var scored=[];
  otherSources.forEach(function(src){
    splitSentences(src.content).forEach(function(sent){
      var sc=textMatchesTopicWords(sent,words);
      if(sc>=need)scored.push({sent:sent,score:sc});
    });
    (src.content||"").split(/\n+/).forEach(function(l){
      var t=cleanLine(l);if(t.length>=18&&t.length<=220&&textMatchesTopicWords(t,words)>=need)relevantLines.push(t);
    });
    if(textMatchesTopicWords(src.title,words)>=1)addSentencesFrom(src.content);
  });
  scored.sort(function(a,b){return b.score-a.score});
  scored.slice(0,8).forEach(function(x){var k=x.sent.toLowerCase();if(!seenSent[k]){seenSent[k]=1;relevantSentences.push(x.sent)}});
  var dedupLines=[],seenLine={};
  relevantLines.forEach(function(l){var k=l.toLowerCase();if(!seenLine[k]){seenLine[k]=1;dedupLines.push(l)}});
  var summary=relevantSentences.length?relevantSentences.slice(0,4).join(" "):null;
  var points=[];
  if(dedupLines.length)points=dedupLines.slice(0,8);
  else if(relevantSentences.length)points=relevantSentences.slice(0,8);
  var topicFormulas=state.formulas.filter(function(f){
    if(f.subjectId!==sid)return false;
    if(f.topicId===topic.id)return true;
    return textMatchesTopicWords((f.title||"")+" "+(f.formula||"")+" "+(f.note||""),words)>=1;
  });
  var topicQuestions=state.questions.filter(function(q){return q.subjectId===sid&&q.topicId===topic.id});
  var exampleQ=topicQuestions.length?topicQuestions.slice().sort(function(a,b){return (b.answer||"").length-(a.answer||"").length})[0]:null;
  if(!exampleQ){
    var bestQ=null,bestSc=0;
    state.questions.filter(function(q){return q.subjectId===sid}).forEach(function(q){
      var sc=textMatchesTopicWords((q.question||"")+" "+(q.answer||""),words);
      if(sc>bestSc){bestSc=sc;bestQ=q}
    });
    if(bestQ&&bestSc>=need)exampleQ=bestQ;
  }
  var hasAny=!!(summary||points.length||topicFormulas.length||exampleQ);
  return{summary:summary,points:points,formulas:topicFormulas,example:exampleQ,hasAny:hasAny,sourceCount:exactSources.length+(scored.length?otherSources.length:0)};
}
function topicGuideHTML(sid,subj){
  var tops=subjTopics(sid);
  var h='<section class="card mt6" style="padding:24px 28px" aria-label="Topic Guide"><h2 class="sec">🧭 Topic Guide</h2><p class="dim small" style="margin:6px 0 0;max-width:640px;line-height:1.6">Pick one topic and get everything in one place — the verified video for it, plus study notes built <b style="color:var(--text)">only from your own material</b>: your saved sources, practice questions and formula sheet. Nothing is invented. Where your material does not cover the topic, it will say <b style="color:var(--text)">Not in your material</b> clearly.</p>';
  if(!tops.length){h+='<div class="mt4">'+emptyHTML("Topics needed first","Add this subject\u2019s topics in the Subjects tab — then pick a topic here for its video and notes guide.")+"</div></section>";return h}
  if(!ui.topicGuideTopicId||!topicById(ui.topicGuideTopicId)||topicById(ui.topicGuideTopicId).subjectId!==sid)ui.topicGuideTopicId=tops[0].id;
  var selTopic=topicById(ui.topicGuideTopicId);
  h+='<div class="form-row" style="margin-top:16px"><label class="field" style="margin-bottom:0"><span>Subject</span><input type="text" value="'+esc(subj.code+" — "+subj.name)+'" disabled /></label><label class="field" style="margin-bottom:0"><span>Topic</span><select id="topicGuideTopicSelect">'+tops.map(function(t){return '<option value="'+esc(t.id)+'"'+(t.id===selTopic.id?" selected":"")+'>'+esc(t.title)+(t.unit?" ("+esc(t.unit)+")":"")+"</option>"}).join("")+'</select></label></div><button class="btn primary" type="button" data-action="topic-guide-show" style="margin-top:14px">Show Topic Guide</button>';
  if(selTopic){
    var pick=getVideoPick(selTopic,subj),ch=recommendedChannel(selTopic,subj),isSaved=pick?savedForTopic(selTopic.id,pick.videoId,pick.playlistId):false;
    var guide=buildTopicGuideNotes(sid,selTopic);
    h+='<div style="margin-top:20px;border-top:1px solid color-mix(in srgb,var(--border) 45%,transparent);padding-top:18px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><b style="font-size:16px">'+esc(selTopic.title)+'</b>'+(selTopic.unit?'<span class="badge grey">'+esc(selTopic.unit)+"</span>":"")+'</div>';
    /* Video part */
    h+='<h3 class="sub" style="margin-top:18px">🎬 Video for this topic</h3>';
    if(pick){
      h+='<p class="small" style="margin:8px 0 0"><span class="badge blue">PrepPilot pick</span> <b>'+esc(pick.title)+'</b> <span class="dim">· '+esc(pick.channel)+'</span>'+(isSaved?' <span class="badge green">Saved ✓</span>':"")+"</p>";
      var tgSrc=pickEmbedSrc(pick);if(ui.topicGuidePlay&&tgSrc)h+='<div class="video-frame" style="margin-top:10px"><iframe src="'+esc(tgSrc)+'" title="'+esc(pick.title)+'" loading="lazy" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
      h+='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn primary small" type="button" data-action="topic-guide-play">'+(ui.topicGuidePlay?"Close player":"▶ Play PrepPilot pick")+'</button>'+(isSaved?'<button class="btn small" type="button" disabled>Saved ✓</button>':'<button class="btn small" type="button" data-action="topic-guide-save-pick" data-id="'+esc(selTopic.id)+'">＋ Save video</button>')+'<a class="btn small ghost" href="'+esc(safeHttpUrl(pick.watch))+'" target="_blank" rel="noopener noreferrer">Open on YouTube →</a><a class="btn small" href="'+youtubeSearchURL(selTopic,subj)+'" target="_blank" rel="noopener noreferrer">🔍 Search YouTube for this topic</a></div><p class="dim" style="font-size:12.5px;margin:8px 0 0">Search is separate from the pick — PrepPilot '+(ch?"recommends "+esc(ch):"does not recommend a channel")+", you choose the video there.</p>";
    } else {
      h+='<p class="small" style="margin:8px 0 0"><span class="badge amber">Not in your material</span> <span class="dim">— for video, read: no verified pick yet.</span></p><p class="small dim" style="margin:8px 0 0;line-height:1.6">There is no verified PrepPilot pick for this topic yet — no fake link will be created. Use search to '+(ch?esc(ch)+" channel\u2019s ":"")+'choose a video yourself, then save it from “Add your own video” in Video lessons below.</p><div style="margin-top:10px"><a class="btn small" href="'+youtubeSearchURL(selTopic,subj)+'" target="_blank" rel="noopener noreferrer">🔍 Search YouTube for this topic</a> <span class="dim" style="font-size:12.5px">PrepPilot '+(ch?esc(ch)+" is recommended":"does not recommend a channel")+" — you choose the video.</span></div>";
    }
    /* Notes part */
    h+='<h3 class="sub" style="margin-top:22px">📝 Study notes — from your material only</h3>';
    if(!guide.hasAny){
      h+='<div style="margin-top:10px;background:var(--bg);border-radius:14px;padding:14px 16px"><span class="badge amber">Not in your material</span><p class="small" style="margin:8px 0 0;line-height:1.6">Your saved sources, practice questions and formula sheet do not cover “'+esc(selTopic.title)+'” yet — so no notes have been made up for it. Add notes for this topic in <b>Sources</b>, generate questions in <b>Practice</b>, or add a formula in <b>Revise</b>, then open this guide again.</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn small" type="button" data-action="goto" data-view="sources">Add notes in Sources →</button><button class="btn small ghost" type="button" data-action="goto" data-view="practice">Go to Practice →</button></div></div>';
    } else {
      h+='<div style="margin-top:10px"><span class="badge green">From your material</span> <span class="dim small">Built only from your sources, questions and formulas for this subject — nothing added from outside.</span></div>';
      h+='<h4 style="font-size:14px;margin:16px 0 0">Summary</h4>';
      if(guide.summary)h+='<p style="font-size:14.5px;line-height:1.65;margin:6px 0 0">'+esc(guide.summary)+"</p>";
      else h+='<p class="small" style="margin:6px 0 0"><span class="badge amber">Not in your material</span> <span class="dim">No summary could be built — your sources do not have enough connected text for this topic.</span></p>';
      h+='<h4 style="font-size:14px;margin:16px 0 0">Key points</h4>';
      if(guide.points.length)h+='<ul style="margin:6px 0 0;padding-left:20px;line-height:1.65;font-size:14.5px">'+guide.points.map(function(p){return "<li>"+esc(p)+"</li>"}).join("")+"</ul>";
      else h+='<p class="small" style="margin:6px 0 0"><span class="badge amber">Not in your material</span> <span class="dim">No key points found for this topic in your sources.</span></p>';
      h+='<h4 style="font-size:14px;margin:16px 0 0">Formulas</h4>';
      if(guide.formulas.length)h+=guide.formulas.map(function(f){return '<div class="topic-row" style="background:var(--bg);margin-top:7px"><span class="tt"><b>'+esc(f.title)+'</b> — <span style="font-family:ui-monospace,monospace">'+esc(f.formula)+"</span>"+(f.note?' <span class="dim">· '+esc(f.note)+"</span>":"")+"</span></div>"}).join("");
      else h+='<p class="small" style="margin:6px 0 0"><span class="badge amber">Not in your material</span> <span class="dim">No formula for this topic is on your formula sheet yet — add one in the Revise tab.</span></p>';
      h+='<h4 style="font-size:14px;margin:16px 0 0">Worked example</h4>';
      if(guide.example)h+='<div class="qcard" style="margin-top:8px"><div class="q-text" style="font-size:14.5px">'+esc(guide.example.question)+'</div><div style="font-size:14px;margin-top:8px;line-height:1.6;white-space:pre-wrap">'+esc(guide.example.answer)+"</div><div class=\"q-meta\">From your practice questions for this topic</div></div>";
      else h+='<p class="small" style="margin:6px 0 0"><span class="badge amber">Not in your material</span> <span class="dim">No worked example found — you have no practice question with a model answer for this topic yet. Generate questions in Practice.</span></p>';
    }
    h+="</div>";
  }
  return h+"</section>";
}
function viewLearn(){
  var h='<section class="hero"><h1>Learn Hub.</h1><p class="lede">Start with the Topic Guide — video and notes for one topic in one place — plus the most useful video for every topic, your handwritten notes, the most repeated questions, doubts with Preppo, and a crash sheet before the exam.</p></section>';
  if(!state.subjects.length){h+='<div class="card mt6" style="padding:28px;text-align:center"><h2 class="sec" style="font-size:18px">Learn Hub</h2><p class="dim small" style="margin:8px auto 0;max-width:420px">Add a subject first — video picks and everything else is built from your subjects and topics.</p><div style="margin-top:16px"><button class="btn primary" type="button" data-action="goto" data-view="subjects">Add a subject</button></div></div>';return h}
  ui.learnSubject=effSubject(ui.learnSubject,state.subjects);
  var sid=ui.learnSubject,subj=subjById(sid);
  h+='<div class="mt6"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 class="sub" style="color:var(--dim);text-transform:uppercase;font-size:13px;letter-spacing:.05em">Choose subject</h3><span class="small dim">'+esc(subj.code)+" — "+esc(subj.name)+'</span></div><div style="margin-top:10px">'+subjectChips(sid,"learn-subject")+"</div></div>";
  h+=topicGuideHTML(sid,subj)+learnVideosHTML(sid,subj)+learnNotesHTML(sid)+learnRepeatedHTML(sid,subj)+learnPreppoHTML(sid,subj)+learnCrashHTML(sid,subj);
  return h;
}
function learnVideosHTML(sid,subj){
  var tops=subjTopics(sid);
  var saved=state.videoLessons.filter(function(v){return v.subjectId===sid});
  var h='<section class="card mt6" style="padding:24px 28px" aria-label="Video lessons"><h2 class="sec">🎬 Video lessons</h2><p class="dim small" style="margin:6px 0 0;max-width:600px;line-height:1.6"><b style="color:var(--text)">PrepPilot pick</b> = one specific verified video for that topic, chosen to maximise your score. <b style="color:var(--text)">Search YouTube for this topic</b> = PrepPilot recommends a channel, you choose the video yourself — this is not a pick.</p>';
  if(!tops.length)h+='<div class="mt4">'+emptyHTML("Topics needed first","Add this subject’s topics in the Subjects tab — below each topic you will find its PrepPilot pick and the search option.")+"</div>";
  tops.forEach(function(t){
    var pick=getVideoPick(t,subj),ch=recommendedChannel(t,subj);
    var isSaved=pick?savedForTopic(t.id,pick.videoId,pick.playlistId):false;
    h+='<div style="border-top:1px solid color-mix(in srgb,var(--border) 45%,transparent);padding:14px 0 4px;margin-top:10px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start"><span style="font-weight:600;font-size:15px">'+esc(t.title)+(t.unit?' <span class="badge grey">'+esc(t.unit)+"</span>":"")+'</span>'+(isSaved?'<span class="badge green">Saved ✓</span>':"")+"</div>";
    if(pick){
      h+='<p class="small" style="margin:8px 0 0"><span class="badge blue">PrepPilot pick</span> <b>'+esc(pick.title)+'</b> <span class="dim">· '+esc(pick.channel)+'</span></p>';
      var pickSrc=pickEmbedSrc(pick);if(ui.learnPlay===t.id&&pickSrc)h+='<div class="video-frame" style="margin-top:10px"><iframe src="'+esc(pickSrc)+'" title="'+esc(pick.title)+'" loading="lazy" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
      h+='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn primary small" type="button" data-action="learn-play" data-id="'+esc(t.id)+'">'+(ui.learnPlay===t.id?"Close player":"▶ Play PrepPilot pick")+'</button>'
        +(isSaved?'<button class="btn small" type="button" disabled>Saved ✓</button>':'<button class="btn small" type="button" data-action="learn-save-pick" data-id="'+esc(t.id)+'">＋ Save video</button>')
        +'<a class="btn small ghost" href="'+esc(safeHttpUrl(pick.watch))+'" target="_blank" rel="noopener noreferrer">Open on YouTube →</a></div>';
    } else {
      h+='<p class="small dim" style="margin:8px 0 0;line-height:1.6">There is no verified PrepPilot pick for this topic yet — we will not create a fake link. Use the search below to '+(ch?esc(ch)+" channel’s ":"")+'choose a video yourself, then save it below with “Add your own video”.</p>';
    }
    h+='<div style="margin-top:8px"><a class="btn small" href="'+youtubeSearchURL(t,subj)+'" target="_blank" rel="noopener noreferrer">🔍 Search YouTube for this topic</a> <span class="dim" style="font-size:12.5px">PrepPilot '+(ch?esc(ch)+" is recommended":"does not recommend a channel")+' — you choose the video.</span></div></div>';
  });
  /* Saved videos */
  h+='<h3 class="sub" style="margin-top:22px">Saved videos ('+saved.length+")</h3>";
  if(!saved.length)h+='<p class="dim small" style="margin:8px 0 0">No video saved yet. Save a topic’s PrepPilot pick, or add a link to a video of your choice below.</p>';
  saved.forEach(function(v){
    var t=v.topicId?topicById(v.topicId):null;
    h+='<div class="qcard" style="margin-top:10px"><div class="q-text" style="font-size:15px">'+esc(v.title)+'</div><div class="q-meta">'+(v.channel?esc(v.channel)+" · ":"")+(t?esc(t.title)+" · ":"")+(safeHttpUrl(v.url)?'<a href="'+esc(safeHttpUrl(v.url))+'" target="_blank" rel="noopener noreferrer">Open on YouTube →</a>':"")+"</div>";
    var savedSrc=pickEmbedSrc(v);if(ui.learnPlaySaved===v.id&&savedSrc)h+='<div class="video-frame" style="margin-top:10px"><iframe src="'+esc(savedSrc)+'" title="'+esc(v.title)+'" loading="lazy" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
    h+='<div class="q-actions"><button class="btn small" type="button" data-action="learn-play-saved" data-id="'+esc(v.id)+'">'+(ui.learnPlaySaved===v.id?"Close player":"▶ Play")+'</button><button class="icon-btn" type="button" data-action="learn-delete-video" data-id="'+esc(v.id)+'" aria-label="Delete saved video">✕</button></div></div>';
  });
  /* Add own */
  h+='<div style="margin-top:18px;border-top:1px solid color-mix(in srgb,var(--border) 50%,transparent);padding-top:16px"><h3 class="sub">Add your own video</h3><div class="err" id="learnVideoError" style="margin-top:10px"></div><div class="form-row" style="margin-top:10px"><label class="field"><span>Video title</span><input type="text" id="learnVideoTitle" placeholder="e.g. K-Map one-shot revision" /></label><label class="field"><span>Topic (optional)</span><select id="learnVideoTopic"><option value="">No topic</option>'+tops.map(function(t){return '<option value="'+esc(t.id)+'">'+esc(t.title)+"</option>"}).join("")+'</select></label></div><label class="field"><span>YouTube link</span><input type="url" id="learnVideoUrl" placeholder="https://www.youtube.com/watch?v=…" /></label><button class="btn primary small" type="button" data-action="learn-add-video" data-id="'+esc(sid)+'">Save video</button></div></section>';
  return h;
}
function learnNotesHTML(sid){
  var tops=subjTopics(sid);
  var notes=state.handwrittenNotes.filter(function(n){return n.subjectId===sid});
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="Handwritten notes"><h2 class="sec">✍️ Handwritten notes</h2><p class="dim small" style="margin:6px 0 0;max-width:600px;line-height:1.6">Upload photos of your handwritten notes — everything will be in one place before the exam. <b style="color:var(--text)">Note:</b> only the photo is saved — the text inside the photo cannot be read or searched (there is no OCR). Large photos are resized smaller in the browser so storage does not fill up.</p>';
  if(notes.length){
    h+='<div class="note-grid" style="margin-top:16px">';
    notes.forEach(function(n){
      var t=n.topicId?topicById(n.topicId):null;
      h+='<figure class="note-card"><img class="note-img" src="'+esc(safeImageSrc(n.image))+'" alt="'+esc(n.title)+'" loading="lazy" /><figcaption style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;margin-top:8px"><span><b style="font-size:14px">'+esc(n.title)+'</b>'+(t?'<span class="dim small" style="display:block">'+esc(t.title)+"</span>":"")+'</span><button class="icon-btn" type="button" data-action="learn-delete-note" data-id="'+esc(n.id)+'" aria-label="Delete note photo">✕</button></figcaption></figure>';
    });
    h+="</div>";
  } else h+='<p class="dim small" style="margin-top:12px">No note photo is saved for this subject yet.</p>';
  h+='<div style="margin-top:16px;border-top:1px solid color-mix(in srgb,var(--border) 50%,transparent);padding-top:16px"><div class="err" id="learnNoteError"></div><div class="form-row"><label class="field"><span>Note title</span><input type="text" id="learnNoteTitle" placeholder="e.g. Unit 2 — class notes, page 1" /></label><label class="field"><span>Topic (optional)</span><select id="learnNoteTopic"><option value="">No topic</option>'+tops.map(function(t){return '<option value="'+esc(t.id)+'">'+esc(t.title)+"</option>"}).join("")+"</select></label></div>"
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><label class="file-label" for="learnNoteFile">📷 Choose a note photo</label><input type="file" id="learnNoteFile" accept="image/*" /></div>'
    +(ui.pendingNoteImage?'<div style="margin-top:12px"><img class="note-img" style="max-width:340px" src="'+esc(safeImageSrc(ui.pendingNoteImage))+'" alt="Selected note preview" /><p class="dim small" style="margin:6px 0 0">This photo will be saved — give it a title and press Save below.</p></div>':'<p class="dim small" id="learnNoteHint" style="margin:8px 0 0">After choosing a photo, the preview will show here.</p>')
    +'<button class="btn primary small" type="button" data-action="learn-add-note" data-id="'+esc(sid)+'" style="margin-top:12px">Save note photo</button></div></section>';
  return h;
}
function learnRepeatedHTML(sid,subj){
  var tops=subjTopics(sid);
  var reps=state.repeatedQuestions.filter(function(r){return r.subjectId===sid}).slice().sort(function(a,b){return (b.repeatCount||1)-(a.repeatCount||1)});
  var pyqs=state.pyqs.filter(function(p){return p.subjectId===sid});
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="PYQ and most repeated questions"><h2 class="sec">📄 PYQ &amp; most repeated questions</h2><p class="dim small" style="margin:6px 0 0;max-width:600px;line-height:1.6">The question that appears again and again in papers is the one that earns the most marks. You set the repeat count manually with +/− — the count is not derived automatically from PYQs, so fill it based on the papers you have seen.</p>';
  h+='<h3 class="sub" style="margin-top:18px">Most repeated — '+esc(subj.code)+'</h3>';
  if(!reps.length)h+='<p class="dim small" style="margin-top:8px">No repeated question saved yet. Add a question below from PYQs you have seen and say how many times it has appeared.</p>';
  reps.forEach(function(r){
    var t=r.topicId?topicById(r.topicId):null,c=r.repeatCount||1;
    h+='<div class="topic-row" style="margin-top:8px"><span class="tt">'+esc(r.question)+(t?' <span class="badge grey">'+esc(t.title)+"</span>":"")+'</span><span class="stepper"><button type="button" data-action="rep-dec" data-id="'+esc(r.id)+'" aria-label="Decrease repeat count">−</button><span class="badge '+(c>=4?"red":c>=2?"amber":"grey")+'">'+c+'× appeared</span><button type="button" data-action="rep-inc" data-id="'+esc(r.id)+'" aria-label="Increase repeat count">+</button></span><button class="icon-btn" type="button" data-action="rep-delete" data-id="'+esc(r.id)+'" aria-label="Delete repeated question">✕</button></div>';
  });
  h+='<div style="margin-top:16px;background:var(--bg);border-radius:14px;padding:14px 16px"><div class="err" id="repError"></div><label class="field"><span>Question (as it appeared in the paper)</span><textarea id="repQ" placeholder="e.g. Simplify f = Σm(0,1,2,5,7) using a K-map…" style="min-height:64px"></textarea></label><div class="form-row"><label class="field"><span>Topic (optional)</span><select id="repTopic"><option value="">No topic</option>'+tops.map(function(t){return '<option value="'+esc(t.id)+'">'+esc(t.title)+"</option>"}).join("")+'</select></label><label class="field"><span>How many times has it appeared?</span><input type="number" id="repCount" value="2" min="1" max="50" /></label></div><button class="btn primary small" type="button" data-action="rep-add" data-id="'+esc(sid)+'">Save repeated question</button></div>';
  h+='<h3 class="sub" style="margin-top:22px">Saved PYQ papers — '+esc(subj.code)+' ('+pyqs.length+")</h3>";
  if(!pyqs.length)h+='<p class="dim small" style="margin-top:8px">No PYQ paper is saved for this subject. Papers are saved in the Dashboard’s “Exam countdown &amp; PYQ” card.</p><button class="btn small" type="button" data-action="goto" data-view="today" style="margin-top:8px">Save a PYQ on the Dashboard →</button>';
  pyqs.forEach(function(p){
    h+='<div class="task" style="margin-top:8px"><div class="t-main"><div class="t-title" style="font-size:14.5px">'+esc(p.title)+(p.year?' <span class="badge grey">'+esc(p.year)+"</span>":"")+'</div><div class="t-meta">'+(p.kind==="link"?"Paper link":"Pasted questions")+"</div></div>"+(p.kind==="link"&&safeHttpUrl(p.link)?'<a class="btn small ghost" href="'+esc(safeHttpUrl(p.link))+'" target="_blank" rel="noopener noreferrer">Open paper →</a>':"")+"</div>";
  });
  return h+"</section>";
}
function askPreppoLocal(question,sid){
  var srcs=state.sources.filter(function(s){return s.subjectId===sid});
  if(srcs.length){
    var r=askNotesLocal(question,srcs);
    if(r.inSources)return{text:r.answer,from:true};
  }
  var words=question.toLowerCase().replace(/[^a-z0-9\s]/g," ").split(/\s+/).filter(function(w){return w.length>2});
  var best=null,bestScore=0;
  state.questions.filter(function(q){return q.subjectId===sid}).forEach(function(q){
    var low=(q.question+" "+q.answer).toLowerCase(),sc=0;
    words.forEach(function(w){if(low.indexOf(w)>=0)sc++});
    if(sc>bestScore){bestScore=sc;best=q}
  });
  if(best&&bestScore>=Math.max(1,Math.ceil(words.length*0.3)))return{text:best.answer,from:true};
  var forms=state.formulas.filter(function(f){return f.subjectId===sid});
  for(var i=0;i<forms.length;i++){
    var fl=(forms[i].title+" "+forms[i].formula).toLowerCase(),hit=false;
    words.forEach(function(w){if(fl.indexOf(w)>=0)hit=true});
    if(hit)return{text:forms[i].title+": "+forms[i].formula+(forms[i].note?" — "+forms[i].note:""),from:true};
  }
  return{text:"This doubt was not found in your saved material — Preppo answers only from your sources, questions and formulas, and adds nothing from outside. Add notes for this topic in Sources or generate questions in Practice, then ask again.",from:false};
}
function learnPreppoHTML(sid,subj){
  var chat=state.preppoChat.filter(function(m){return m.subjectId===sid});
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="Ask Preppo"><h2 class="sec">🤖 Ask Preppo</h2><p class="dim small" style="margin:6px 0 0;max-width:600px;line-height:1.6">'+esc(subj.code)+' — ask any doubt — the answer will come only from your saved sources, practice questions and formula sheet. If it is not in the material, Preppo will say so clearly.</p><div style="margin-top:14px">'
    +(chat.length?chat.map(function(m){
      if(m.role==="user")return '<div class="chat-msg chat-user">'+esc(m.text)+"</div>";
      return '<div class="chat-msg chat-bot"><span class="badge '+(m.from?"green":"amber")+'">'+(m.from?"From your material":"Not in your material")+'</span><div style="margin-top:6px">'+esc(m.text)+"</div></div>";
    }).join(""):'<p class="dim small">No doubt asked yet — write your first doubt below.</p>')
    +'</div><div style="display:flex;gap:10px;flex-wrap:wrap"><input type="text" id="preppoInput" placeholder="'+esc(subj.code)+' — ask a doubt…" style="flex:1;min-width:200px" /><button class="btn primary" type="button" data-action="preppo-ask" data-id="'+esc(sid)+'">Ask Preppo</button></div></section>';
  return h;
}
function buildCrashSheet(sid){
  var subj=subjById(sid);if(!subj)return null;
  var weak=subjTopics(sid).map(function(t){return{topic:t,score:weakScore(t.id)}}).filter(function(r){return r.score>0}).sort(function(a,b){return b.score-a.score}).slice(0,5).map(function(r){return r.topic});
  var undone=subjTopics(sid).filter(function(t){return t.status!=="done"});
  var reps=state.repeatedQuestions.filter(function(r){return r.subjectId===sid}).slice().sort(function(a,b){return (b.repeatCount||1)-(a.repeatCount||1)}).slice(0,8);
  var forms=state.formulas.filter(function(f){return f.subjectId===sid});
  var left=daysBetween(todayStr(),subj.examDate);
  return{subjectId:sid,left:left,weak:weak,undone:undone,reps:reps,forms:forms};
}
function crashSheetText(cs,subj){
  var lines=["PrepPilot crash sheet — "+subj.code+" ("+subj.name+")","Exam: "+fmtDate(subj.examDate)+(cs.left>=0?" · "+cs.left+" days left":" · exam is over"),""];
  lines.push("START WITH THESE (most repeated):");
  if(cs.reps.length)cs.reps.forEach(function(r,i){lines.push((i+1)+". ["+(r.repeatCount||1)+"×] "+r.question)});else lines.push("No repeated question saved.");
  lines.push("","WEAK TOPICS:");
  if(cs.weak.length)cs.weak.forEach(function(t,i){lines.push((i+1)+". "+t.title)});else lines.push("No weak topic record — it is built from practice mistakes.");
  lines.push("","FORMULAS / KEY LINES:");
  if(cs.forms.length)cs.forms.forEach(function(f){lines.push("• "+f.title+": "+f.formula)});else lines.push("The formula sheet is empty.");
  lines.push("","TOPICS STILL LEFT ("+cs.undone.length+"):");
  cs.undone.forEach(function(t){lines.push("• "+t.title)});
  return lines.join("\n");
}
function learnCrashHTML(sid,subj){
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="Last-minute prep"><h2 class="sec">⚡ Last-minute prep</h2><p class="dim small" style="margin:6px 0 0;max-width:600px;line-height:1.6">A crash sheet for before the exam — the most repeated questions, your weak topics, all formulas and the remaining topics, on one page. This sheet is built from your own data.</p><button class="btn primary" type="button" data-action="crash-build" data-id="'+esc(sid)+'" style="margin-top:14px">⚡ '+esc(subj.code)+' Build crash sheet</button>';
  var cs=ui.crash;
  if(cs&&cs.subjectId===sid){
    h+='<div style="margin-top:16px;background:var(--bg);border-radius:16px;padding:18px 20px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><b style="font-size:16px">Crash sheet — '+esc(subj.code)+'</b><span class="badge '+(cs.left<0?"grey":cs.left<=3?"red":"blue")+'">'+(cs.left<0?"Exam is over":cs.left===0?"Exam is today":cs.left+" days left")+'</span></div>'
      +'<h3 class="sub" style="margin-top:16px;font-size:14px">1 · Start with these — most repeated</h3>'
      +(cs.reps.length?cs.reps.map(function(r){return '<div class="topic-row" style="background:var(--surface);margin-top:7px"><span class="tt">'+esc(r.question)+'</span><span class="badge red">'+(r.repeatCount||1)+"×</span></div>"}).join(""):'<p class="dim small" style="margin-top:6px">No repeated question saved — add one in the section above.</p>')
      +'<h3 class="sub" style="margin-top:18px;font-size:14px">2 · Weak topics — tackle these first</h3>'
      +(cs.weak.length?cs.weak.map(function(t){return '<div class="topic-row" style="background:var(--surface);margin-top:7px"><span class="tt">'+esc(t.title)+'</span><span class="badge amber">weak score '+weakScore(t.id)+"</span></div>"}).join(""):'<p class="dim small" style="margin-top:6px">No weak topic record yet.</p>')
      +'<h3 class="sub" style="margin-top:18px;font-size:14px">3 · Formulas — at a glance</h3>'
      +(cs.forms.length?cs.forms.map(function(f){return '<div class="topic-row" style="background:var(--surface);margin-top:7px"><span class="tt"><b>'+esc(f.title)+'</b> — <span style="font-family:ui-monospace,monospace">'+esc(f.formula)+"</span></span></div>"}).join(""):'<p class="dim small" style="margin-top:6px">This subject’s formula sheet is empty — add formulas in the Revise tab.</p>')
      +'<h3 class="sub" style="margin-top:18px;font-size:14px">4 · Topics still left ('+cs.undone.length+")</h3>"
      +(cs.undone.length?'<p style="font-size:14.5px;line-height:1.9;margin:6px 0 0">'+cs.undone.map(function(t){return "• "+esc(t.title)}).join("<br/>")+"</p>":'<p class="dim small" style="margin-top:6px">All topics are done. 🎉</p>')
      +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px"><button class="btn small" type="button" data-action="crash-copy" data-id="'+esc(sid)+'">Copy crash sheet</button></div></div>';
  }
  return h+"</section>";
}
/* ============ LEARN HUB ACTIONS ============ */
function handleNoteImageFile(input){
  var file=input.files&&input.files[0];input.value="";
  if(!file)return;
  if(!/^image\//.test(file.type)){toast("Choose only an image file — a photo of your notes.");return}
  var url=URL.createObjectURL(file);
  var img=new Image();
  img.onload=function(){
    try{
      var max=1100,scale=Math.min(1,max/Math.max(img.width,img.height));
      var c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);
      ui.pendingNoteImage=c.toDataURL("image/jpeg",0.78);
      URL.revokeObjectURL(url);renderAll();toast("Photo is ready — give it a title and press Save.");
    }catch(e){URL.revokeObjectURL(url);toast("The photo could not be processed — try again.")}
  };
  img.onerror=function(){URL.revokeObjectURL(url);toast("This image could not be opened.")};
  img.src=url;
}
function handleAction4(action,el){
  var id=el.getAttribute("data-id");
  switch(action){
  case "learn-subject":ui.learnSubject=id;ui.learnPlay=null;ui.learnPlaySaved=null;ui.topicGuideTopicId=null;ui.topicGuidePlay=false;ui.crash=null;renderAll();break;
  case "topic-guide-show":{var sel=document.getElementById("topicGuideTopicSelect");if(sel&&sel.value)ui.topicGuideTopicId=sel.value;ui.topicGuidePlay=false;renderAll();toast("Topic Guide updated — video and notes for this topic are below.");break}
  case "topic-guide-play":ui.topicGuidePlay=!ui.topicGuidePlay;renderAll();break;
  case "topic-guide-save-pick":{
    var tgTopic=topicById(id);if(!tgTopic)break;
    var tgSubj=subjById(tgTopic.subjectId);var tgPick=getVideoPick(tgTopic,tgSubj);
    if(!tgPick){toast("There is no verified pick for this topic.");break}
    if(savedForTopic(tgTopic.id,tgPick.videoId,tgPick.playlistId)){toast("This video is already saved.");break}
    state.videoLessons.unshift({id:uid(),subjectId:tgTopic.subjectId,topicId:tgTopic.id,title:tgPick.title,url:tgPick.watch,videoId:tgPick.videoId,playlistId:tgPick.playlistId,start:tgPick.start||0,channel:tgPick.channel});
    save();renderAll();toast("Video saved ✓ — find it in Saved videos below.");break}
  case "learn-play":ui.learnPlay=ui.learnPlay===id?null:id;renderAll();break;
  case "learn-play-saved":ui.learnPlaySaved=ui.learnPlaySaved===id?null:id;renderAll();break;
  case "learn-save-pick":{
    var t=topicById(id);if(!t)break;
    var s=subjById(t.subjectId);var pick=getVideoPick(t,s);
    if(!pick){toast("There is no verified pick for this topic.");break}
    if(savedForTopic(t.id,pick.videoId,pick.playlistId)){toast("This video is already saved.");break}
    state.videoLessons.unshift({id:uid(),subjectId:t.subjectId,topicId:t.id,title:pick.title,url:pick.watch,videoId:pick.videoId,playlistId:pick.playlistId,start:pick.start||0,channel:pick.channel});
    save();renderAll();
    /* reload assertion: read back from localStorage */
    var ok=false;try{var chk=JSON.parse(localStorage.getItem(LS_KEY)||"{}");ok=(chk.videoLessons||[]).some(function(v){return v.topicId===t.id&&v.videoId===pick.videoId&&v.playlistId===pick.playlistId})}catch(e){}
    toast(ok?"Video saved ✓ (confirmed in storage)":"Video saved — check it in the list.");
    break}
  case "learn-add-video":{
    var title=capTxt(val("learnVideoTitle"),200),url=capTxt(val("learnVideoUrl"),1000);
    if(!title){showErr("learnVideoError","Write the video title first.");break}
    var parsed=parseYouTube(url);
    if(!parsed||!safeHttpUrl(url)){showErr("learnVideoError","Add a valid YouTube link (youtube.com/watch?v=… or youtu.be/…).");break}
    url=safeHttpUrl(url);
    var vtopic=val("learnVideoTopic")||null;if(state.videoLessons.some(function(v){return v.subjectId===id&&v.url===url&&v.topicId===vtopic&&normTxt(v.title)===normTxt(title)})){toast("That video is already saved.");break}state.videoLessons.unshift({id:uid(),subjectId:id,topicId:vtopic,title:title,url:url,videoId:parsed.videoId,playlistId:parsed.playlistId,start:0,channel:"Your choice"});
    save();renderAll();toast("Video saved — it is in Saved videos.");break}
  case "learn-delete-video":askConfirm("Delete this saved video?","This video will be removed from Saved videos.","Delete video",function(){state.videoLessons=state.videoLessons.filter(function(v){return v.id!==id});save();renderAll()});break;
  case "learn-add-note":{
    if(!ui.pendingNoteImage){showErr("learnNoteError","Choose a note photo first — press Save after the preview appears.");break}
    var ntitle=val("learnNoteTitle");
    if(!ntitle){showErr("learnNoteError","Give the note a title (e.g. Unit 2 — class notes).");break}
    if(state.handwrittenNotes.some(function(n){return n.subjectId===id&&n.image===ui.pendingNoteImage})){toast("That note photo is already saved.");break}state.handwrittenNotes.unshift({id:uid(),subjectId:id,topicId:val("learnNoteTopic")||null,title:capTxt(ntitle,160),image:ui.pendingNoteImage,createdAt:new Date().toISOString()});
    ui.pendingNoteImage=null;save();renderAll();toast("Note photo saved.");break}
  case "learn-delete-note":askConfirm("Delete this note photo?","This photo will be removed from Learn Hub.","Delete photo",function(){state.handwrittenNotes=state.handwrittenNotes.filter(function(n){return n.id!==id});save();renderAll()});break;
  case "rep-add":{
    var q=val("repQ");
    if(q.length<5){showErr("repError","Write the question — as it appeared in the paper.");break}
    var cnt=Math.max(1,Math.min(50,parseInt(val("repCount"),10)||1));
    state.repeatedQuestions.unshift({id:uid(),subjectId:id,topicId:val("repTopic")||null,question:q,repeatCount:cnt});
    save();renderAll();toast("Repeated question saved.");break}
  case "rep-inc":case "rep-dec":{
    var r=state.repeatedQuestions.filter(function(x){return x.id===id})[0];
    if(r){r.repeatCount=Math.max(1,Math.min(50,(r.repeatCount||1)+(action==="rep-inc"?1:-1)));save();renderAll()}break}
  case "rep-delete":askConfirm("Delete this repeated question?","This will be removed from the most-repeated list.","Delete question",function(){state.repeatedQuestions=state.repeatedQuestions.filter(function(x){return x.id!==id});save();renderAll()});break;
  case "preppo-ask":{
    var qt=val("preppoInput");if(!qt)break;
    state.preppoChat.push({id:uid(),subjectId:id,role:"user",text:qt});
    var ans=askPreppoLocal(qt,id);
    state.preppoChat.push({id:uid(),subjectId:id,role:"assistant",text:ans.text,from:ans.from});
    if(state.preppoChat.length>60)state.preppoChat=state.preppoChat.slice(-60);
    save();renderAll();break}
  case "crash-build":ui.crash=buildCrashSheet(id);renderAll();toast("Crash sheet built — see below.");break;
  case "crash-copy":{
    var cs=ui.crash,subj=subjById(id);
    if(cs&&subj&&navigator.clipboard)navigator.clipboard.writeText(crashSheetText(cs,subj)).then(function(){toast("Crash sheet copied.")});
    break}
  }
}
var _hPrev=handleAction;
handleAction=function(action,el){_hPrev(action,el);handleAction4(action,el)};
document.addEventListener("change",function(e){
  if(e.target&&e.target.id==="learnNoteFile")handleNoteImageFile(e.target);
  if(e.target&&e.target.id==="topicGuideTopicSelect"){ui.topicGuideTopicId=e.target.value;ui.topicGuidePlay=false;renderAll()}
});
document.addEventListener("keydown",function(e){
  if(e.key==="Enter"&&e.target&&e.target.id==="preppoInput"){e.preventDefault();var sid=ui.learnSubject;if(sid)handleAction4("preppo-ask",{getAttribute:function(){return sid}})}
});
