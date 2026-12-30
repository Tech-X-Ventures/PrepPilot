"use strict";
/* ============ File reading in the browser (PDF / .docx / .txt / .md) ============ */
var NOTES_ACCEPT=".pdf,.docx,.txt,.md,.markdown";
var libPromises={};
function loadLib(key,url){if(!libPromises[key]){libPromises[key]=new Promise(function(res,rej){var s=document.createElement("script");s.src=url;s.onload=function(){res()};s.onerror=function(){delete libPromises[key];rej(new Error("The library failed to load — please try again."))};document.head.appendChild(s)})}return libPromises[key]}
/* pdf.js 6.4.299 and mammoth 1.13.1 are self-hosted in vendor/ (same
   origin — no CDN trust, works offline once the page is cached). Versions,
   source URLs and SHA-256 hashes are recorded in vendor/README.md; bump
   all three files together and update that record. pdf.js versions before
   4.2.67 have CVE-2024-4367 (a crafted PDF could run JavaScript in this
   page), so never downgrade. From 4.x pdf.js is an ES module with no
   window global, hence the dynamic import; the worker must be the exact
   same version as the library. */
var pdfjsPromise=null;
function loadPdfjs(){
  if(!pdfjsPromise){
    pdfjsPromise=import("./vendor/pdf.min.mjs").then(function(pdfjs){
      pdfjs.GlobalWorkerOptions.workerSrc="./vendor/pdf.worker.min.mjs";
      return pdfjs;
    }).catch(function(e){pdfjsPromise=null;throw new Error("The PDF library failed to load — please try again.")});
  }
  return pdfjsPromise;
}
async function extractFileText(file){
  if(file.size>10*1024*1024)throw new Error("That file is too big — pick one under 10 MB.");
  var name=file.name.toLowerCase();
  var text="";
  if(/\.(txt|md|markdown)$/.test(name)){text=await file.text()}
  else if(/\.docx$/.test(name)){
    await loadLib("mammoth","vendor/mammoth.browser.min.js");
    var buf=await file.arrayBuffer();
    var r=await window.mammoth.extractRawText({arrayBuffer:buf});
    text=r.value||"";
  } else if(/\.pdf$/.test(name)){
    var pdfjs=await loadPdfjs();
    var data=await file.arrayBuffer();
    var pdf=await pdfjs.getDocument({data:new Uint8Array(data)}).promise;
    var pages=[];
    for(var p=1;p<=pdf.numPages;p++){
      var page=await pdf.getPage(p);
      var tc=await page.getTextContent();
      var lines={},order=[];
      tc.items.forEach(function(it){if(!it||typeof it.str!=="string"||!it.transform)return;var y=Math.round(it.transform[5]);if(!(y in lines)){lines[y]=[];order.push(y)}lines[y].push(it.str)});
      order.sort(function(a,b){return b-a});
      pages.push(order.map(function(y){return lines[y].join(" ")}).join("\n"));
    }
    text=pages.join("\n\n");
    if(!text.trim())throw new Error("No text was found in this PDF — it looks like a scanned/image PDF. Upload a text-based PDF, or paste your notes.");
  } else {throw new Error("That file type isn't supported — upload a PDF, a Word .docx, a .txt or a .md file.")}
  var truncated=false;
  if(text.length>20000){text=text.slice(0,20000);truncated=true}
  return{text:text,truncated:truncated};
}
function handleNotesFile(input,textareaId,noteId){
  var file=input.files&&input.files[0];input.value="";
  if(!file)return;
  var note=document.getElementById(noteId);
  if(note)note.textContent="Reading “"+file.name+"”…";
  extractFileText(file).then(function(r){
    var ta=document.getElementById(textareaId);
    if(ta){ta.value=r.text;ta.dispatchEvent(new Event("input"))}
    if(note)note.textContent="“"+file.name+"” — text extracted"+(r.truncated?" — the file was long, only the first 20,000 characters were taken.":"")+" Review it below and continue.";
  }).catch(function(e){if(note)note.textContent="";toast(e.message||"Could not read the file.")});
}
/* ============ Local extraction: topics / formulas from text ============ */
function cleanLine(s){return s.replace(/^[\s•\-*▪◦]+/,"").replace(/^\d+[\).\:\-]\s*/,"").replace(/\s+/g," ").trim()}
function extractTopicsLocal(text){
  var lines=text.split(/\n+/).map(function(l){return l.trim()}).filter(Boolean);
  var topics=[],unit="",seen={};
  function push(title,u){title=cleanLine(title);if(title.length<3||title.length>180)return;var k=title.toLowerCase();if(seen[k])return;seen[k]=1;topics.push({unit:u||"",title:title})}
  lines.forEach(function(line){
    var um=line.match(/^(unit|chapter|module|section|part)\s*[\d\-–.:)]*\s*(.*)$/i);
    if(um&&line.length<90){unit=line.replace(/:$/,"");return}
    if(/^(syllabus|course|subject|contents?|index)\b/i.test(line)&&line.length<60)return;
    if(line.length>180)return;
    var parts=line.split(/;|,(?![^()]*\))/);
    if(parts.length>1&&line.length<220){parts.forEach(function(p){push(p,unit)});return}
    push(line,unit);
  });
  return topics.slice(0,200);
}
function extractFormulasLocal(text){
  var out=[],seen={};
  text.split(/\n+/).forEach(function(raw){
    var line=raw.trim();
    if(!line)return;
    var hasEq=line.indexOf("=")>=0;
    var hasMath=/[∑√πθλΔΩ±×÷≤≥→]|(\^|_)\{|sin|cos|tan|log|integral|derivative/i.test(line);
    if(!hasEq&&!hasMath)return;
    if(line.length>220)return;
    var title="",formula=line,note="";
    var m=line.match(/^([^:=]{3,60})[:\-]\s*(.+)$/);
    if(m&&m[2].indexOf("=")>=0){title=m[1].trim();formula=m[2].trim()}
    if(!title){var before=formula.split("=")[0].trim();title=before.length<=50?before:"Formula"}
    var k=formula.toLowerCase();if(seen[k])return;seen[k]=1;
    out.push({title:title,formula:formula,note:note});
  });
  return out.slice(0,100);
}
var Q_TEMPLATES=[
 {kind:"Explain",marks:5,q:function(t){return"Explain "+t+" with a suitable example."},a:function(t){return"Definition: Start with a precise one-line definition of "+t+".\nKey points: List the main features / steps in order.\nExample: Give one worked example and show the result.\nUse: Close with where "+t+" is used in practice."}},
 {kind:"Short note",marks:5,q:function(t){return"Write a short note on "+t+". Include syntax, steps or a diagram wherever applicable."},a:function(t){return"Definition → main features → syntax/steps → one example → one common mistake to avoid when writing about "+t+"."}},
 {kind:"Program",marks:8,q:function(t){return"Write a program / worked solution that demonstrates "+t+", and show its output."},a:function(t){return"Write clean code for "+t+", then dry-run it line by line in a small table and state the final output. Step marks are given for the dry run."}},
 {kind:"Output",marks:3,q:function(t){return"Predict the output of a code snippet based on "+t+" and justify each step."},a:function(t){return"Track values step by step in a table. Most marks are in the justification, not just the final answer."}},
 {kind:"Compare",marks:5,q:function(t,o){return o?"Differentiate between "+t+" and "+o+" with examples.":"Compare "+t+" with an alternative approach, with examples."},a:function(t){return"Use a table: basis of comparison down the side, the two items across the top, and an example in the last row."}},
 {kind:"Why / How",marks:3,q:function(t){return"Why is "+t+" important? Explain with a real-world use case."},a:function(t){return"Reason first, then the mechanism, then one concrete real-world example of "+t+"."}},
 {kind:"Define",marks:2,q:function(t){return"Define "+t+" and give two examples."},a:function(t){return"A precise one-or-two-line definition earns the first mark; two correct, distinct examples earn the second."}},
 {kind:"Application",marks:5,q:function(t){return"Solve a problem using "+t+": state the approach, work through the steps, and verify the result."},a:function(t){return"Approach in words first, then the steps, then a quick check that the result makes sense."}}
];
function makeQuestionsForTopic(topic,otherTitle,count,offset){
  var out=[];
  for(var i=0;i<count;i++){var tpl=Q_TEMPLATES[(offset+i)%Q_TEMPLATES.length];out.push({question:tpl.q(topic.title,otherTitle),answer:tpl.a(topic.title),kind:tpl.kind,marks:tpl.marks,topicId:topic.id})}
  return out;
}
function splitSentences(text){return text.replace(/\s+/g," ").split(/(?<=[.!?])\s+/).map(function(s){return s.trim()}).filter(function(s){return s.length>25})}
function buildStudyGuide(sourceList){
  var allText=sourceList.map(function(s){return s.content}).join("\n");
  var sentences=splitSentences(allText);
  var summary=sentences.slice(0,4).join(" ");
  var points=[],seen={};
  allText.split(/\n+/).forEach(function(l){var t=cleanLine(l);if(t.length>=20&&t.length<=220){var k=t.toLowerCase();if(!seen[k]){seen[k]=1;points.push(t)}}});
  if(points.length<4)sentences.forEach(function(s){if(s.length<=220&&points.indexOf(s)<0)points.push(s)});
  points=points.slice(0,10);
  var faqs=[];
  points.slice(0,5).forEach(function(p,idx){
    var core=p.replace(/[.:]+$/,"");
    faqs.push({q:"Q"+(idx+1)+". "+(core.length>90?core.slice(0,90)+"…":core)+" — explain?",a:p});
  });
  return{summary:summary||"There is not enough text in the selected sources to build a summary — select longer notes.",points:points,faqs:faqs};
}
function askNotesLocal(question,sourceList){
  var words=question.toLowerCase().replace(/[^a-z0-9\s]/g," ").split(/\s+/).filter(function(w){return w.length>2});
  var scored=[];
  sourceList.forEach(function(src){
    splitSentences(src.content).forEach(function(sent){
      var low=sent.toLowerCase(),score=0;
      words.forEach(function(w){if(low.indexOf(w)>=0)score++});
      if(score>0)scored.push({sent:sent,score:score,src:src.title});
    });
  });
  scored.sort(function(a,b){return b.score-a.score});
  var top=scored.slice(0,4);
  var need=Math.max(1,Math.ceil(words.length*0.25));
  if(!top.length||top[0].score<need)return{answer:"This was not found in your selected sources. Answers come only from what is in your sources — add notes for this topic and ask again.",inSources:false};
  return{answer:top.map(function(t){return t.sent}).join(" "),inSources:true};
}
