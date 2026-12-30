"use strict";
/* ============ PrepPilot Standalone v1.3.3 — all data in this browser (localStorage) ============ */
var LS_KEY="preppilot-standalone-v2";
var TABS=[{id:"today",label:"Dashboard"},{id:"subjects",label:"Subjects"},{id:"practice",label:"Practice"},{id:"revise",label:"Revise"},{id:"learn",label:"Learn Hub"},{id:"sources",label:"Sources"},{id:"tests",label:"Tests"},{id:"log",label:"Progress"}];
var STRATEGIES=[{id:"balanced",label:"Balanced",desc:"All subjects equally, in exam date order"},{id:"exam_first",label:"Exam first",desc:"Closest exam first, the rest after"},{id:"weak_first",label:"Weak topics first",desc:"Topics where you made the most mistakes, first"},{id:"rotation",label:"Rotation",desc:"A little of every subject every day, round-robin"}];
var COLORS=["#0071e3","#248a3d","#bf4800","#8944ab","#d70015","#008299","#c41e6b","#5a5ac8"];
function emptyState(){return{subjects:[],topics:[],tasks:[],questions:[],sessions:[],unitTests:[],formulas:[],flashcards:[],mockAttempts:[],sources:[],promoSubscribers:[],dailyQuizAttempts:[],pyqs:[],videoLessons:[],handwrittenNotes:[],repeatedQuestions:[],preppoChat:[],settings:{dailyMinutes:120,ttStartTime:"09:00",ttFocus:45,ttBreak:10,ttStrategy:"balanced"},onboardingDismissed:false}}

/* ============ Security helpers (H4, 17 Dec 2026) ============
   Backup files and stored data are untrusted input. esc() alone cannot stop
   javascript: URLs or attribute break-out through crafted ids, so URLs,
   YouTube ids and record ids are allowlist-checked here at import/load time
   and again at render time. Legit backups from older versions still import:
   missing newer sections fall back to empty, unknown extra fields are kept
   (type/length cleaned), and only unsafe values are dropped or neutralised. */
function safeHttpUrl(u){if(typeof u!=="string")return"";var t=u.trim();if(!t||t.length>2048)return"";try{var p=new URL(t);if(p.protocol!=="http:"&&p.protocol!=="https:")return"";return p.href}catch(e){return""}}
function validVideoId(v){return typeof v==="string"&&/^[A-Za-z0-9_-]{6,20}$/.test(v)}
function validPlaylistId(v){return typeof v==="string"&&/^[A-Za-z0-9_-]{10,64}$/.test(v)}
function safeRecordId(v){return typeof v==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(v)?v:""}
function safeImageSrc(v){return typeof v==="string"&&v.length<=3000000&&/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:""}
function cleanImportedValue(v,depth,key){
  if(v==null||typeof v==="boolean")return v;
  if(typeof v==="number")return isFinite(v)?v:0;
  if(typeof v==="string")return v.slice(0,key==="image"?3000000:200000);
  if(Array.isArray(v)){if(depth>=3)return[];return v.slice(0,1000).map(function(x){return cleanImportedValue(x,depth+1,"")})}
  if(typeof v==="object"){if(depth>=3)return{};var o={};Object.keys(v).slice(0,100).forEach(function(k){if(k==="__proto__"||k==="constructor"||k==="prototype")return;o[k]=cleanImportedValue(v[k],depth+1,k)});return o}
  return null;
}
var NUMERIC_FIELDS={minutes:1,marks:1,maxMarks:1,wrongCount:1,misses:1,repeatCount:1,start:1,total:1,correct:1,durationSeconds:1};
function sanitizeImportedState(data){
  if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("bad backup");
  if(!Array.isArray(data.subjects))throw new Error("bad backup");
  var base=emptyState();
  Object.keys(base).forEach(function(key){
    if(key==="settings"||key==="onboardingDismissed")return;
    var list=data[key];
    if(list==null)return; /* older backups may not have newer sections */
    if(!Array.isArray(list))throw new Error("bad backup");
    base[key]=list.slice(0,10000).filter(function(entry){return entry&&typeof entry==="object"&&!Array.isArray(entry)}).map(function(entry){
      var clean=cleanImportedValue(entry,0,"");
      clean.id=safeRecordId(clean.id);
      ["subjectId","topicId"].forEach(function(f){if(clean[f]!=null)clean[f]=safeRecordId(clean[f])||null});
      Object.keys(NUMERIC_FIELDS).forEach(function(f){if(clean[f]!=null){var n=Number(clean[f]);clean[f]=isFinite(n)?n:0}});
      return clean;
    }).filter(function(entry){return entry.id});
  });
  base.subjects.forEach(function(s){
    if(!/^#[0-9a-fA-F]{6}$/.test(s.color||""))s.color=COLORS[0];
    if(!/^\d{4}-\d{2}-\d{2}$/.test(s.examDate||""))s.examDate="";
  });
  base.topics.forEach(function(t){if(["todo","learning","done"].indexOf(t.status)<0)t.status="todo"});
  base.pyqs.forEach(function(p){p.kind=p.kind==="note"?"note":"link";p.link=safeHttpUrl(p.link)});
  base.videoLessons.forEach(function(v){
    v.videoId=validVideoId(v.videoId)?v.videoId:"";
    v.playlistId=validPlaylistId(v.playlistId)?v.playlistId:"";
    v.url=safeHttpUrl(v.url);
    if(!v.url&&v.videoId)v.url="https://www.youtube.com/watch?v="+v.videoId;
    if(!v.url&&v.playlistId)v.url="https://www.youtube.com/playlist?list="+v.playlistId;
    v.start=Math.max(0,Math.floor(Number(v.start)||0));
  });
  base.handwrittenNotes=base.handwrittenNotes.filter(function(n){n.image=safeImageSrc(n.image);return !!n.image});
  var st=data.settings&&typeof data.settings==="object"&&!Array.isArray(data.settings)?data.settings:{};
  var settings=emptyState().settings;
  var dm=Number(st.dailyMinutes);if(isFinite(dm)&&dm>0)settings.dailyMinutes=Math.max(30,Math.min(720,Math.round(dm)));
  if(/^\d{2}:\d{2}$/.test(st.ttStartTime||""))settings.ttStartTime=st.ttStartTime;
  var tf=Number(st.ttFocus);if(isFinite(tf)&&tf>0)settings.ttFocus=Math.max(5,Math.min(240,Math.round(tf)));
  var tb=Number(st.ttBreak);if(isFinite(tb)&&tb>=0)settings.ttBreak=Math.max(0,Math.min(120,Math.round(tb)));
  if(STRATEGIES.some(function(s){return s.id===st.ttStrategy}))settings.ttStrategy=st.ttStrategy;
  base.settings=settings;
  base.onboardingDismissed=data.onboardingDismissed===true;
  return base;
}
/* ============ Password-encrypted backups (M2, security round 3) ============
   Envelope: {app:"PrepPilot",encrypted:true,version:1,kdf:"PBKDF2-SHA256",
   iterations,salt,iv,data} with salt/iv/data base64. The key is derived with
   PBKDF2-HMAC-SHA256 (600,000 iterations, random 16-byte salt) and the data
   is encrypted with AES-256-GCM (random 12-byte IV). The envelope metadata
   is bound as GCM additional data, so iterations/salt/iv cannot be tampered
   with silently. The password is never stored anywhere — a forgotten
   password means the backup cannot be recovered, by design. Plain backups
   from older versions still import: isEncryptedBackup() tells them apart.
   These helpers are pure (no DOM) so tests can extract and run them in Node,
   where WebCrypto is available as globalThis.crypto. */
var BACKUP_KDF_ITERATIONS=600000;
var BACKUP_MIN_PASSWORD=8;
function backupCrypto(){var c=(typeof crypto!=="undefined")?crypto:null;if(!c||!c.subtle||!c.getRandomValues)throw new Error("backup-crypto-unavailable");return c}
function bytesToBase64(bytes){var s="";for(var i=0;i<bytes.length;i+=0x8000){s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000))}return btoa(s)}
function base64ToBytes(b64){
  if(typeof b64!=="string"||!b64.length||b64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw new Error("bad backup envelope");
  var bin;try{bin=atob(b64)}catch(e){throw new Error("bad backup envelope")}
  var out=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;
}
function isEncryptedBackup(data){return !!data&&typeof data==="object"&&!Array.isArray(data)&&data.encrypted===true}
function backupAad(env){return new TextEncoder().encode(JSON.stringify([env.app,env.version,env.kdf,env.iterations,env.salt,env.iv]))}
async function deriveBackupKey(password,salt,iterations){
  var subtle=backupCrypto().subtle;
  var material=await subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveKey"]);
  return subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:iterations,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function encryptBackupData(data,password){
  if(typeof password!=="string"||password.length<BACKUP_MIN_PASSWORD)throw new Error("backup-password-too-short");
  var c=backupCrypto();
  var salt=c.getRandomValues(new Uint8Array(16));
  var iv=c.getRandomValues(new Uint8Array(12));
  var env={app:"PrepPilot",encrypted:true,version:1,kdf:"PBKDF2-SHA256",iterations:BACKUP_KDF_ITERATIONS,salt:bytesToBase64(salt),iv:bytesToBase64(iv),data:""};
  var key=await deriveBackupKey(password,salt,env.iterations);
  var plain=new TextEncoder().encode(JSON.stringify(data));
  var cipher=await c.subtle.encrypt({name:"AES-GCM",iv:iv,additionalData:backupAad(env)},key,plain);
  env.data=bytesToBase64(new Uint8Array(cipher));
  return env;
}
async function decryptBackupData(env,password){
  if(!isEncryptedBackup(env)||env.app!=="PrepPilot"||env.version!==1||env.kdf!=="PBKDF2-SHA256")throw new Error("bad backup envelope");
  var iterations=env.iterations;
  /* Iteration bounds: refuse downgraded KDF settings and absurd values that
     would hang the import (a crafted file must not lock up the page). */
  if(!Number.isInteger(iterations)||iterations<210000||iterations>2000000)throw new Error("bad backup envelope");
  if(typeof env.data!=="string"||env.data.length>40000000)throw new Error("bad backup envelope");
  var salt=base64ToBytes(env.salt),iv=base64ToBytes(env.iv),cipher=base64ToBytes(env.data);
  if(salt.length<16||salt.length>64||iv.length<12||iv.length>16||cipher.length<17)throw new Error("bad backup envelope");
  var key=await deriveBackupKey(String(password==null?"":password),salt,iterations);
  var plain;
  try{plain=await backupCrypto().subtle.decrypt({name:"AES-GCM",iv:iv,additionalData:backupAad(env)},key,cipher)}
  catch(e){throw new Error("backup-wrong-password")}
  try{return JSON.parse(new TextDecoder().decode(plain))}catch(e){throw new Error("bad backup envelope")}
}
var state=emptyState();
try{var raw=localStorage.getItem(LS_KEY);if(raw){state=sanitizeImportedState(JSON.parse(raw))}}catch(e){}
function save(){try{localStorage.setItem(LS_KEY,JSON.stringify(state))}catch(e){toast("Storage is full — export a backup and delete some data.")}}
var uidN=Date.now()%100000;
function uid(){return "id"+(++uidN)+"_"+Date.now().toString(36)}
function todayStr(off){var d=new Date();d.setDate(d.getDate()+(off||0));return toStr(d)}
function toStr(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function parseD(s){return new Date(s+"T00:00:00")}
function addDaysStr(s,n){var d=parseD(s);d.setDate(d.getDate()+n);return toStr(d)}
function daysBetween(a,b){return Math.round((parseD(b)-parseD(a))/86400000)}
function fmtDate(s){if(!s)return"No date set";var d=parseD(s);if(isNaN(d))return s;return d.toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short",year:"numeric"})}
function fmtShort(s){var d=parseD(s);if(isNaN(d))return s;return d.toLocaleDateString("en-IN",{day:"numeric",month:"short"})}
function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}
function subjById(id){for(var i=0;i<state.subjects.length;i++)if(state.subjects[i].id===id)return state.subjects[i];return null}
function topicById(id){for(var i=0;i<state.topics.length;i++)if(state.topics[i].id===id)return state.topics[i];return null}
function subjTopics(sid){return state.topics.filter(function(t){return t.subjectId===sid})}
function subjColor(s){return s&&/^#[0-9a-fA-F]{6}$/.test(s.color||"")?s.color:"#0071e3"}
function timeToMin(v){var p=(v||"09:00").split(":");return(parseInt(p[0],10)||0)*60+(parseInt(p[1],10)||0)}
function minToTime(t){t=((t%1440)+1440)%1440;var h=Math.floor(t/60),m=t%60;return String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")}
function fmtClock(v){if(!v)return"";var p=v.split(":"),h=parseInt(p[0],10)||0,m=p[1]||"00";var per=h>=12?"PM":"AM";var h12=h%12===0?12:h%12;return h12+":"+m+" "+per}
function weakScore(topicId){var w=0;state.questions.forEach(function(q){if(q.topicId===topicId)w+=q.wrongCount*2});state.flashcards.forEach(function(c){if(c.topicId===topicId)w+=c.misses});return w}
var toastTimer=null;
function toast(msg){var t=document.getElementById("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.classList.remove("show")},2800)}
function showErr(id,msg){var el=document.getElementById(id);if(!el)return;el.textContent=msg;el.classList.add("show")}
function showOk(id,msg){var el=document.getElementById(id);if(!el)return;el.textContent=msg;el.classList.add("show")}
var confirmCb=null;
function askConfirm(title,text,yesLabel,cb){document.getElementById("confirmTitle").textContent=title;document.getElementById("confirmText").textContent=text;document.getElementById("confirmYesBtn").textContent=yesLabel||"Delete";confirmCb=cb;document.getElementById("confirmOverlay").classList.add("show")}
document.getElementById("confirmYesBtn").addEventListener("click",function(){document.getElementById("confirmOverlay").classList.remove("show");if(confirmCb){var cb=confirmCb;confirmCb=null;cb()}});
document.getElementById("confirmNoBtn").addEventListener("click",function(){document.getElementById("confirmOverlay").classList.remove("show");confirmCb=null});
/* Encrypted-backup password modal (export + import share it). The password
   fields are read raw (never trimmed — spaces can be part of a password)
   and cleared whenever the modal closes. */
var backupPasswordMode=null;
var pendingBackupImport=null; /* encrypted envelope waiting for its password */
function downloadBackupJSON(obj,filename){
  var blob=new Blob([JSON.stringify(obj,null,2)],{type:"application/json"});
  var a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=filename;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href)},2000);
}
function openBackupPasswordModal(mode){
  backupPasswordMode=mode;
  if(mode==="export")pendingBackupImport=null;
  var pw=document.getElementById("backupPassword"),cf=document.getElementById("backupPasswordConfirm");
  pw.value="";cf.value="";
  document.getElementById("backupPasswordError").classList.remove("show");
  var yes=document.getElementById("backupPasswordYesBtn");yes.disabled=false;
  if(mode==="export"){
    document.getElementById("backupPasswordTitle").textContent="Export encrypted backup";
    document.getElementById("backupPasswordText").textContent="Choose a password for this backup. Only someone with the password can open the file. Keep the password somewhere safe — if you forget it, the backup cannot be recovered.";
    document.getElementById("backupPasswordConfirmWrap").style.display="";
    pw.setAttribute("autocomplete","new-password");cf.setAttribute("autocomplete","new-password");
    yes.textContent="Export encrypted backup";
  }else{
    document.getElementById("backupPasswordTitle").textContent="Open encrypted backup";
    document.getElementById("backupPasswordText").textContent="This backup is encrypted. Enter the password it was exported with. Importing will replace everything currently in this browser.";
    document.getElementById("backupPasswordConfirmWrap").style.display="none";
    pw.setAttribute("autocomplete","current-password");
    yes.textContent="Import backup";
  }
  document.getElementById("backupPasswordOverlay").classList.add("show");
  pw.focus();
}
function closeBackupPasswordModal(){
  document.getElementById("backupPasswordOverlay").classList.remove("show");
  document.getElementById("backupPassword").value="";
  document.getElementById("backupPasswordConfirm").value="";
  backupPasswordMode=null;pendingBackupImport=null;
}
async function submitBackupPassword(){
  var yes=document.getElementById("backupPasswordYesBtn");
  if(yes.disabled||!backupPasswordMode)return;
  var mode=backupPasswordMode;
  var pw=document.getElementById("backupPassword").value;
  document.getElementById("backupPasswordError").classList.remove("show");
  if(mode==="export"){
    if(pw.length<BACKUP_MIN_PASSWORD){showErr("backupPasswordError","Use a password of at least 8 characters — longer is stronger.");return}
    if(pw!==document.getElementById("backupPasswordConfirm").value){showErr("backupPasswordError","The two passwords do not match. Type the same password in both boxes.");return}
  }else if(!pw){showErr("backupPasswordError","Enter the password this backup was exported with.");return}
  yes.disabled=true;yes.textContent=mode==="export"?"Encrypting…":"Opening…";
  try{
    if(mode==="export"){
      var env=await encryptBackupData(state,pw);
      downloadBackupJSON(env,"preppilot-backup-encrypted-"+todayStr()+".json");
      closeBackupPasswordModal();
      toast("Encrypted backup downloaded — keep the password safe, without it this file cannot be opened.");
    }else{
      var data=await decryptBackupData(pendingBackupImport,pw);
      state=sanitizeImportedState(data);
      save();closeBackupPasswordModal();renderAll();
      toast("Backup imported — all data is back.");
    }
  }catch(e){
    yes.disabled=false;
    yes.textContent=mode==="export"?"Export encrypted backup":"Import backup";
    if(e&&e.message==="backup-wrong-password")showErr("backupPasswordError","Wrong password, or this backup file is damaged. Check the password and try again — nothing has been changed.");
    else if(e&&e.message==="backup-crypto-unavailable")showErr("backupPasswordError","Encryption is not available in this browser context. Open PrepPilot over HTTPS (or localhost) and try again.");
    else if(mode==="import")showErr("backupPasswordError","This file does not look like a valid PrepPilot backup — choose an exported .json file.");
    else showErr("backupPasswordError","Could not create the encrypted backup. Please try again.");
  }
}
document.getElementById("backupPasswordYesBtn").addEventListener("click",submitBackupPassword);
document.getElementById("backupPasswordNoBtn").addEventListener("click",closeBackupPasswordModal);
["backupPassword","backupPasswordConfirm"].forEach(function(id){
  document.getElementById(id).addEventListener("keydown",function(e){if(e.key==="Enter"){e.preventDefault();submitBackupPassword()}});
});
function barHTML(pct,green){return '<div class="bar"><div class="'+(green?"green":"")+'" style="width:'+Math.max(0,Math.min(100,Math.round(pct)))+'%"></div></div>'}
function emptyHTML(title,text,btnHTML){return '<div class="empty"><strong>'+esc(title)+'</strong><p>'+esc(text)+'</p>'+(btnHTML||"")+"</div>"}
