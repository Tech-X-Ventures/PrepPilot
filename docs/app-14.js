"use strict";
/* ============ GLOBAL CARDS: INSTALL + PROMO + WORKSPACE ============ */
var deferredInstallPrompt=null;
window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();deferredInstallPrompt=e;if(ui.view)renderAll()});
function isStandaloneMode(){return window.matchMedia&&window.matchMedia("(display-mode: standalone)").matches||window.navigator.standalone===true}
function globalCardsHTML(){
  var h="";
  /* INSTALL */
  var standalone=isStandaloneMode();
  h+='<section class="card mt4" style="padding:24px 28px" aria-label="Install PrepPilot as an app"><h2 class="sec">Install as app</h2>';
  if(standalone)h+='<p class="dim small" style="margin:6px 0 0;line-height:1.6"><b style="color:var(--go)">You are already in app mode</b> — PrepPilot is open from your home screen, without browser UI. Study data is saved in this browser, so export your backup (from the Workspace card below) from time to time.</p>';
  else h+='<p class="dim small" style="margin:6px 0 0;line-height:1.6;max-width:560px">Install PrepPilot on your phone like an app — an icon will appear on your home screen and the app will open full-screen, without browser UI. When you open PrepPilot in your phone’s browser (Chrome/Safari), install from there; study data stays in this browser, so remember to export a backup.</p>'
    +'<div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button class="btn primary" type="button" data-action="install-app">'+(deferredInstallPrompt?"Install PrepPilot":"Install options dikhao")+'</button></div><div id="installHelp"></div>';
  h+="</section>";
  /* PROMO */
  var mine=state.promoSubscribers[0]||null;
  var subscribed=mine&&mine.status==="subscribed";
  h+='<section class="card mt4" style="padding:24px 28px" aria-label="Promotional mails"><h2 class="sec">Promotional mails</h2><p class="dim small" style="margin:6px 0 0;max-width:560px;line-height:1.6">Get PrepPilot mails about website changes, new features and study offers on your email. Only the kinds you tick — unsubscribe anytime.</p><div class="err" id="promoError" style="margin-top:12px"></div><div class="okmsg" id="promoOk"></div>';
  if(subscribed){
    h+='<p style="font-size:14.5px;margin:12px 0 0">✓ <b>'+esc(mine.email)+'</b> is subscribed — '+( [mine.updates?"Product updates":null,mine.features?"New features":null,mine.tips?"Study tips & offers":null].filter(Boolean).join(", ")||"no kind selected")+'</p><button class="btn small" type="button" data-action="promo-unsubscribe" style="margin-top:12px">Unsubscribe</button>';
  } else {
    if(mine&&mine.status==="unsubscribed")h+='<p class="dim small" style="margin:10px 0 0">You have already unsubscribed — you can subscribe again.</p>';
    h+='<label class="field" style="margin-top:12px"><span>Your email</span><input type="email" id="promoEmail" placeholder="you@example.com" value="'+(mine?esc(mine.email):"")+'" /></label>'
      +'<label class="checkline"><input type="checkbox" id="promoUpdates" checked /> Product updates</label>'
      +'<label class="checkline"><input type="checkbox" id="promoFeatures" checked /> New features</label>'
      +'<label class="checkline"><input type="checkbox" id="promoTips" /> Study tips &amp; offers</label>'
      +'<button class="btn primary" type="button" data-action="promo-subscribe" style="margin-top:10px">Subscribe</button>';
  }
  h+='<p class="dim" style="font-size:12.5px;margin:14px 0 0;line-height:1.6">Subscribing saves your email and choices here — promotional emails are not sent automatically yet. Update mails are sent by the PrepPilot team from their own mailbox, only to people who opted in.</p>'
    +"</section>"
    +promoOwnerHTML();
  /* WORKSPACE */
  var counts=state.subjects.length+" subjects · "+state.topics.length+" topics · "+state.questions.length+" questions · "+state.flashcards.length+" flashcards · "+state.formulas.length+" formulas · "+state.sources.length+" sources · "+state.pyqs.length+" PYQs · "+state.videoLessons.length+" saved videos · "+state.handwrittenNotes.length+" note photos · "+state.repeatedQuestions.length+" repeated questions · "+state.dailyQuizAttempts.length+" daily quizzes · "+state.unitTests.length+" unit tests · "+state.sessions.length+" logged sessions";
  h+='<section class="card mt4" style="padding:24px 28px" aria-label="Your workspace"><h2 class="sec">Your private workspace</h2><p class="dim small" style="margin:6px 0 0;line-height:1.6">'+counts+" — all stored only in this browser on this device, visible only to you.</p>"
    +'<h3 class="sub" style="margin-top:18px">Backup — export / import</h3><p class="dim small" style="margin:4px 0 12px;line-height:1.6">This standalone file will run on GitHub Pages — data stays in the browser’s localStorage. Export a JSON backup before clearing browser data; import the same backup on a new browser/device and everything will come back. <b>Recommended:</b> export an encrypted backup protected with a password — only someone with the password can open it, and if you forget the password it cannot be recovered. <b style="color:var(--amber)">Please note:</b> a plain backup file is not encrypted — anyone who gets the file can read everything in it, so keep it somewhere private.</p>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary" type="button" data-action="export-backup-encrypted">Export backup (encrypted)</button><button class="btn" type="button" data-action="export-backup">Export backup (plain .json)</button><label class="file-label" for="importFile">Import backup</label><input type="file" id="importFile" accept=".json,application/json" /></div><div class="err" id="importError" style="margin-top:12px"></div>'
    +'<h3 class="sub" style="margin-top:20px">Start fresh</h3><p class="dim small" style="margin:4px 0 12px">Remove all data from this browser and start with an empty workspace. This cannot be undone — take a backup first.</p><button class="btn danger" type="button" data-action="wipe-all">Delete everything &amp; start fresh</button></section>';
  return h;
}
function promoOwnerHTML(){
  var subs=state.promoSubscribers.filter(function(s){return s.status==="subscribed"});
  var h='<section class="card mt4" style="padding:24px 28px" aria-label="Send promotional mail"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><h2 class="sec">Send promotional mail</h2><span class="badge amber" style="margin-left:auto">Private</span></div><p class="dim small" style="margin:6px 0 0;max-width:560px;line-height:1.6">This card is separate from the signup card and is only for you — visitors never see it.</p>';
  if(!subs.length){h+='<p class="dim small" style="margin:12px 0 0">No subscribers yet — the first subscription will come from the Promotional mails card above.</p></section>';return h}
  h+='<p class="dim small" style="margin:6px 0 10px">'+subs.length+" subscriber"+(subs.length===1?"":"s")+": "+subs.map(function(s){return esc(s.email)}).join(", ")+'</p>'
    +'<label class="field"><span>Audience</span><select id="promoAudience"><option value="all">All subscribers</option><option value="updates">Product updates subscribers</option><option value="features">New features subscribers</option><option value="tips">Study tips &amp; offers subscribers</option></select></label>'
    +'<label class="field"><span>Subject</span><input type="text" id="promoSubject" placeholder="What\'s new in PrepPilot" /></label>'
    +'<label class="field"><span>Message</span><textarea id="promoMessage" placeholder="Write the update details here…"></textarea></label>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary small" type="button" data-action="promo-send">Open in my mail app</button><button class="btn small" type="button" data-action="promo-copy">Copy recipient list</button></div>'
    +'<p class="dim" style="font-size:12.5px;margin:10px 0 0">Sending opens your own mail app with recipients in BCC — PrepPilot itself doesn\'t send promotional mail yet; real bulk sending will need a verified domain + email service.</p></section>';
  return h;
}
function promoRecipients(){
  var aud=(document.getElementById("promoAudience")||{}).value||"all";
  return state.promoSubscribers.filter(function(s){return s.status==="subscribed"&&(aud==="all"||s[aud])}).map(function(s){return s.email});
}
