"use strict";
function handleAction3(action,el){
  var id=el.getAttribute("data-id");
  switch(action){
  /* Revise */
  case "revise-subject":ui.reviseSubject=id;ui.flashIdx=0;ui.flashFlipped=false;renderAll();break;
  case "generate-flashcards":{
    var tops=subjTopics(id);if(!tops.length){toast("Add topics for this subject first — flashcards are built from them.");break}
    var sel=val("flashGenTopic"),pool=sel==="all"?tops:tops.filter(function(t){return t.id===sel}),made=0;
    pool.forEach(function(t){
      var qs=state.questions.filter(function(q){return q.topicId===t.id});
      var front="Explain: "+t.title,back=qs.length?qs[0].answer:"Explain "+t.title+" with its definition, key points and one example — this card is built from your topic, verify the answer from your own notes.";
      if(state.flashcards.some(function(c){return c.front===front&&c.subjectId===id}))return;
      state.flashcards.push({id:uid(),subjectId:id,topicId:t.id,front:front,back:back,known:false,misses:0});made++;
      var front2="Key terms: "+t.title,back2="Learn the 3–5 most important terms of this topic, with their one-line definitions.";
      if(!state.flashcards.some(function(c){return c.front===front2&&c.subjectId===id})){state.flashcards.push({id:uid(),subjectId:id,topicId:t.id,front:front2,back:back2,known:false,misses:0});made++}
    });
    save();renderAll();toast(made?made+" flashcards created.":"Flashcards already exist.");break}
  case "flash-flip":ui.flashFlipped=!ui.flashFlipped;renderAll();break;
  case "flash-prev":{var n=state.flashcards.filter(function(c){return c.subjectId===ui.reviseSubject&&(ui.flashTopic==="all"||c.topicId===ui.flashTopic)}).length;ui.flashIdx=(ui.flashIdx-1+n)%Math.max(1,n);ui.flashFlipped=false;renderAll();break}
  case "flash-next":{var n2=state.flashcards.filter(function(c){return c.subjectId===ui.reviseSubject&&(ui.flashTopic==="all"||c.topicId===ui.flashTopic)}).length;ui.flashIdx=(ui.flashIdx+1)%Math.max(1,n2);ui.flashFlipped=false;renderAll();break}
  case "flash-known":case "flash-miss":{var c=state.flashcards.filter(function(x){return x.id===id})[0];if(c){if(action==="flash-known")c.known=true;else{c.known=false;c.misses=(c.misses||0)+1}save();
    var list=state.flashcards.filter(function(x){return x.subjectId===ui.reviseSubject&&(ui.flashTopic==="all"||x.topicId===ui.flashTopic)});ui.flashIdx=Math.min(ui.flashIdx+1,list.length-1);if(ui.flashIdx<0)ui.flashIdx=0;ui.flashFlipped=false;renderAll()}break}
  case "delete-flashcard":askConfirm("Delete this flashcard?","This card will be removed from the deck.","Delete card",function(){state.flashcards=state.flashcards.filter(function(x){return x.id!==id});save();renderAll()});break;
  case "add-flashcard":{var f=capTxt(val("flashFront"),300),b=capTxt(val("flashBack"),600);if(!f||!b){showErr("flashError","Write both the front and the back.");break}if(state.flashcards.some(function(x){return x.subjectId===id&&normTxt(x.front)===normTxt(f)&&normTxt(x.back)===normTxt(b)})){toast("That flashcard is already in your deck.");break}state.flashcards.push({id:uid(),subjectId:id,topicId:null,front:f,back:b,known:false,misses:0});save();renderAll();toast("Flashcard saved.");break}
  case "extract-formulas":{var ft=val("formulaText-"+id);if(ft.length<5){toast("Paste notes or upload a file first.");break}ui.formulaDraft={subjectId:id,formulas:extractFormulasLocal(ft)};renderAll();break}
  case "save-formula-draft":{if(ui.formulaDraft){var af=0;ui.formulaDraft.formulas.forEach(function(f){if(state.formulas.some(function(x){return x.formula===f.formula&&x.subjectId===id}))return;state.formulas.push({id:uid(),subjectId:id,topicId:null,title:f.title,formula:f.formula,note:f.note||""});af++});ui.formulaDraft=null;save();renderAll();toast(af+" formulas saved.")}break}
  case "delete-formula":askConfirm("Delete this formula?","This will be removed from the formula sheet.","Delete formula",function(){state.formulas=state.formulas.filter(function(x){return x.id!==id});save();renderAll()});break;
  case "add-formula":{var ft2=capTxt(val("formulaTitle"),120),fv=capTxt(val("formulaValue"),500),fn=capTxt(val("formulaNoteText"),300);if(!ft2||!fv){showErr("formulaError","Write both the name and the formula.");break}if(state.formulas.some(function(x){return x.subjectId===id&&normTxt(x.title)===normTxt(ft2)&&normTxt(x.formula)===normTxt(fv)&&normTxt(x.note)===normTxt(fn)})){toast("That formula is already on the sheet.");break}state.formulas.push({id:uid(),subjectId:id,topicId:null,title:ft2,formula:fv,note:fn});save();renderAll();toast("Formula saved.");break}
  /* Mock test */
  case "mock-subject":ui.mock.subjectId=id;renderAll();break;
  case "mock-count":ui.mock.count=parseInt(el.getAttribute("data-n"),10);renderAll();break;
  case "mock-mpq":ui.mock.minsPerQ=parseInt(el.getAttribute("data-n"),10);renderAll();break;
  case "mock-start":{
    var sq=state.questions.filter(function(q){return q.subjectId===ui.mock.subjectId});
    var qs=sq.slice(0,Math.min(ui.mock.count,sq.length));
    ui.mock={phase:"running",subjectId:ui.mock.subjectId,count:ui.mock.count,minsPerQ:ui.mock.minsPerQ,qs:qs,idx:0,revealed:false,answers:{},left:qs.length*ui.mock.minsPerQ*60,elapsed:0};
    renderAll();mockStartTimer();break}
  case "mock-reveal":ui.mock.revealed=true;renderAll();break;
  case "mock-mark":{var m=ui.mock,cur=m.qs[m.idx],ok=el.getAttribute("data-ok")==="1";m.answers[cur.id]=ok;if(!ok)cur.wrongCount=(cur.wrongCount||0)+1;if(m.idx+1<m.qs.length){m.idx++;m.revealed=false;save();renderAll()}else{save();mockFinish()}break}
  case "mock-finish":mockFinish();break;
  case "mock-reset":ui.mock={phase:"setup",subjectId:ui.mock.subjectId,count:10,minsPerQ:2};renderAll();break;
  /* UT tracker */
  case "add-ut":{var usid=val("utSubject"),ut=capTxt(val("utTitle"),80),ud=val("utDate"),umm=Math.min(1000,Math.max(1,parseInt(val("utMax"),10)||20));if(!usid){showErr("utError","Add a subject first.");break}if(!ut){showErr("utError","Write the UT title (e.g. UT-1).");break}if(!ud){showErr("utError","Choose the UT date.");break}if(state.unitTests.some(function(x){return x.subjectId===usid&&x.date===ud&&normTxt(x.title)===normTxt(ut)&&x.maxMarks===umm&&x.marks==null})){toast("That unit test is already in the tracker.");break}state.unitTests.push({id:uid(),subjectId:usid,title:ut,date:ud,maxMarks:umm,marks:null});save();renderAll();toast("Unit test added.");break}
  case "ut-save-marks":{var u=state.unitTests.filter(function(x){return x.id===id})[0];var mv=parseInt(val("utMarks-"+id),10);if(u&&!isNaN(mv)){u.marks=Math.max(0,Math.min(u.maxMarks,mv));save();renderAll();toast("Marks saved.")}break}
  case "delete-ut":askConfirm("Delete this unit test?","This UT entry will be removed.","Delete UT",function(){state.unitTests=state.unitTests.filter(function(x){return x.id!==id});save();renderAll()});break;
  /* Sources */
  case "make-guide":{var sel=state.sources.filter(function(s){return ui.srcSelected[s.id]});if(!sel.length){toast("Tick at least one source first.");break}ui.guide=buildStudyGuide(sel);renderAll();toast("Study guide built.");break}
  case "ask-notes":{
    var qtext=val("askInput");if(!qtext)break;
    var sel2=state.sources.filter(function(s){return ui.srcSelected[s.id]});
    ui.chat.push({role:"user",text:qtext});
    if(!sel2.length)ui.chat.push({role:"assistant",text:"Tick at least one source above first — the answer will come only from the selected sources.",inSources:false});
    else{var ans=askNotesLocal(qtext,sel2);ui.chat.push({role:"assistant",text:ans.answer,inSources:ans.inSources})}
    renderAll();break}
  case "delete-source":askConfirm("Delete this source?","This notes source will be removed — it will not appear in the study guide or Ask answers.","Delete source",function(){state.sources=state.sources.filter(function(x){return x.id!==id});delete ui.srcSelected[id];save();renderAll()});break;
  case "add-source":{var ssid=val("srcSubject"),stitle=val("srcTitle"),stext=val("srcText");if(!ssid){showErr("srcError","Add a subject first.");break}if(!stitle){showErr("srcError","Give the source a title.");break}if(stext.length<10){showErr("srcError","Paste notes or upload a file (a somewhat longer text is needed).");break}var ctitle=capTxt(stitle,120),ccontent=stext.slice(0,20000);var dupeSrc=state.sources.filter(function(x){return x.subjectId===ssid&&x.topicId===null&&x.title===ctitle&&x.content===ccontent})[0];if(dupeSrc){ui.srcSelected[dupeSrc.id]=true;save();renderAll();toast("That source is already saved.");break}if(state.sources.length>=300){showErr("srcError","You already have 300 saved sources — delete some before adding more.");break}var nsrc={id:uid(),subjectId:ssid,topicId:null,title:ctitle,content:ccontent,createdAt:new Date().toISOString()};state.sources.unshift(nsrc);ui.srcSelected[nsrc.id]=true;save();renderAll();toast("Source saved — you can now build a study guide.");break}
  /* Progress */
  case "add-log":{var mins=parseInt(val("logMinutes"),10);if(isNaN(mins)||mins<1){showErr("logError","Enter how many minutes you studied.");break}mins=Math.min(1440,mins);var lsubj=val("logSubject")||null,lnote=capTxt(val("logNote"),300);if(state.sessions.some(function(x){return x.date===todayStr()&&x.subjectId===lsubj&&x.minutes===mins&&normTxt(x.note)===normTxt(lnote)})){toast("That session is already logged.");break}state.sessions.unshift({id:uid(),date:todayStr(),subjectId:lsubj,minutes:mins,note:lnote});save();renderAll();toast(mins+" minutes logged. Keep the streak alive.");break}
  case "delete-log":state.sessions=state.sessions.filter(function(x){return x.id!==id});save();renderAll();break;
  /* Global cards */
  case "install-app":{
    if(deferredInstallPrompt){deferredInstallPrompt.prompt();deferredInstallPrompt.userChoice.then(function(){deferredInstallPrompt=null;toast("Installing — PrepPilot will appear on your home screen / app list.")});}
    else{var help=document.getElementById("installHelp");if(help)help.innerHTML='<div style="margin-top:12px;background:var(--bg);border-radius:14px;padding:14px 16px" class="small"><b>Android (Chrome):</b> Browser menu (⋮) → “Install app” / “Add to Home screen”.<br/><br/><b>iPhone (Safari):</b> Tap the <b>Share</b> button below → choose <b>“Add to Home Screen”</b> → Add. PrepPilot will appear on your home screen with an app icon.</div>'}
    break}
  case "promo-subscribe":{
    var email=val("promoEmail");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){showErr("promoError","Write a valid email (e.g. you@example.com).");break}
    var kinds={updates:document.getElementById("promoUpdates").checked,features:document.getElementById("promoFeatures").checked,tips:document.getElementById("promoTips").checked};
    if(!kinds.updates&&!kinds.features&&!kinds.tips){showErr("promoError","Tick at least one kind.");break}
    state.promoSubscribers=[{id:(state.promoSubscribers[0]||{}).id||uid(),email:email,updates:kinds.updates,features:kinds.features,tips:kinds.tips,status:"subscribed"}];
    save();renderAll();toast("Subscribed! Only the mails you ticked will be sent.");break}
  case "promo-unsubscribe":if(state.promoSubscribers[0]){state.promoSubscribers[0].status="unsubscribed";save();renderAll();toast("Unsubscribed — no promotional mail will be sent now.")}break;
  case "promo-send":{var recips=promoRecipients();if(!recips.length){toast("There are no recipients in this audience.");break}var subj=val("promoSubject")||"PrepPilot update",msg=val("promoMessage");window.location.href="mailto:?bcc="+encodeURIComponent(recips.join(","))+"&subject="+encodeURIComponent(subj)+"&body="+encodeURIComponent(msg);toast(recips.length+" recipients — opening your mail app.");break}
  case "promo-copy":{var recips2=promoRecipients();if(!recips2.length){toast("There are no recipients in this audience.");break}if(navigator.clipboard)navigator.clipboard.writeText(recips2.join(", ")).then(function(){toast("Recipient list copied ("+recips2.length+").")});break}
  case "export-backup-encrypted":openBackupPasswordModal("export");break;
  case "export-backup":{
    var blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="preppilot-backup-"+todayStr()+".json";document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},2000);toast("Backup downloaded — keep it private, it is not encrypted.");break}
  case "wipe-all":askConfirm("Delete everything?","Subjects, topics, plan, questions, sources — everything will be removed from this browser. Export a backup first.","Delete everything",function(){state=emptyState();ui.chat=[];ui.guide=null;ui.srcSelected={};ui.learnPlay=null;ui.learnPlaySaved=null;ui.topicGuideTopicId=null;ui.topicGuidePlay=false;ui.pendingNoteImage=null;ui.crash=null;save();renderAll();toast("Workspace cleared — fresh start.")});break;
  }
}
var _h2=handleAction;
handleAction=function(action,el){_h2(action,el);handleAction3(action,el)};
/* Change events: file uploads, selects, checkboxes, import */
document.addEventListener("change",function(e){
  var el=e.target;
  if(el.hasAttribute("data-file-for")){handleNotesFile(el,el.getAttribute("data-file-for"),el.getAttribute("data-note-for"));return}
  if(el.id==="importFile"){
    var file=el.files&&el.files[0];el.value="";if(!file)return;
    if(file.size>25*1024*1024){showErr("importError","That file is too big to be a PrepPilot backup — choose an exported .json file.");return}
    file.text().then(function(txt){
      var parsed;
      try{parsed=JSON.parse(txt)}catch(err){showErr("importError","This file does not look like a valid PrepPilot backup — choose an exported .json file.");return}
      if(isEncryptedBackup(parsed)){pendingBackupImport=parsed;openBackupPasswordModal("import");return}
      try{state=sanitizeImportedState(parsed);
        save();renderAll();toast("Backup imported — all data is back.");
      }catch(err){showErr("importError","This file does not look like a valid PrepPilot backup — choose an exported .json file.")}
    }).catch(function(){showErr("importError","Could not read that file — choose an exported .json backup.")});return;
  }
  if(el.getAttribute("data-action-change")==="src-select"){ui.srcSelected[el.getAttribute("data-id")]=el.checked;renderAll();return}
  if(el.id==="flashFilter"){ui.flashTopic=el.value;ui.flashIdx=0;ui.flashFlipped=false;renderAll();return}
});
document.addEventListener("keydown",function(e){
  if(e.key==="Enter"&&e.target&&e.target.id==="askInput"){e.preventDefault();handleAction("ask-notes",e.target)}
});
  }catch(e){}
})();
renderAll();
