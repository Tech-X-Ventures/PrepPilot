"use strict";
/* ============ REVISE: FLASHCARDS + FORMULA SHEET ============ */
function viewRevise(){
  var h='<section class="hero"><h1>Revise in minutes.</h1><p class="lede">Flashcards and formula sheet — for fast revision before the exam.</p></section>';
  if(!state.subjects.length){h+='<div class="card mt6" style="padding:28px;text-align:center"><h2 class="sec" style="font-size:18px">Flashcards &amp; formula sheet</h2><p class="dim small" style="margin:8px auto 0;max-width:420px">Add a subject first — flashcards and formulas are made from your own topics and notes.</p><div style="margin-top:16px"><button class="btn primary" type="button" data-action="goto" data-view="subjects">Add a subject</button></div></div>';return h}
  ui.reviseSubject=effSubject(ui.reviseSubject,state.subjects);
  var sid=ui.reviseSubject;
  h+='<div class="mt6"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 class="sub" style="color:var(--dim);text-transform:uppercase;font-size:13px;letter-spacing:.05em">Choose subject</h3><span class="small dim">'+state.subjects.length+' subjects</span></div><div style="margin-top:10px">'+subjectChips(sid,"revise-subject")+"</div></div>";
  h+=flashcardsHTML(sid)+formulaSheetHTML(sid);
  return h;
}
function flashcardsHTML(sid){
  var tops=subjTopics(sid);
  var cards=state.flashcards.filter(function(c){return c.subjectId===sid&&(ui.flashTopic==="all"||c.topicId===ui.flashTopic)});
  var allCards=state.flashcards.filter(function(c){return c.subjectId===sid});
  var known=allCards.filter(function(c){return c.known}).length;
  if(ui.flashIdx>=cards.length)ui.flashIdx=0;
  var card=cards[ui.flashIdx];
  var h='<section style="margin-top:40px" aria-label="Flashcards"><h2 class="sec">▦ Flashcards</h2><p class="dim small" style="margin:6px 0 0">'+known+"/"+allCards.length+" known · Tap a card to see the answer, then mark yourself honestly.</p>"
    +'<div class="form-row" style="margin-top:14px"><label class="field"><span>Topic</span><select id="flashGenTopic"><option value="all">All topics</option>'+tops.map(function(t){return '<option value="'+esc(t.id)+'">'+esc(t.title)+"</option>"}).join("")+'</select></label><label class="field"><span>Deck filter</span><select id="flashFilter"><option value="all"'+(ui.flashTopic==="all"?" selected":"")+">All topics</option>"+tops.map(function(t){return '<option value="'+esc(t.id)+'"'+(ui.flashTopic===t.id?" selected":"")+">"+esc(t.title)+"</option>"}).join("")+"</select></label></div>"
    +'<div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary small" type="button" data-action="generate-flashcards" data-id="'+esc(sid)+'">Generate flashcards</button></div>';
  if(card){
    h+='<div class="flash-stage" data-action="flash-flip" role="button" aria-label="Flashcard — tap to flip" style="margin-top:16px">'
      +(ui.flashFlipped?'<div class="small" style="font-weight:700;color:var(--dim)">ANSWER</div><div class="f-back">'+esc(card.back)+'</div><div class="small dim">Tap to see the question again</div>':'<div class="f-front">'+esc(card.front)+'</div><div class="small dim">Tap to reveal the answer</div>')
      +"</div>"
      +'<p class="dim small" style="text-align:center;margin:10px 0 0">Card '+(ui.flashIdx+1)+" of "+cards.length+(card.known?' · <span class="badge green">Known</span>':"")+(card.misses?' · <span class="badge red">'+card.misses+" misses</span>":"")+"</p>"
      +'<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:12px"><button class="btn" type="button" data-action="flash-prev">← Prev</button><button class="btn go" type="button" data-action="flash-known" data-id="'+esc(card.id)+'">✓ I know this</button><button class="btn danger" type="button" data-action="flash-miss" data-id="'+esc(card.id)+'">✕ Still learning</button><button class="btn" type="button" data-action="flash-next">Next →</button><button class="icon-btn" type="button" data-action="delete-flashcard" data-id="'+esc(card.id)+'" aria-label="Delete flashcard">✕</button></div>';
  } else {
    h+='<div class="mt4">'+emptyHTML("No flashcards yet","Generate flashcards from this subject’s topics, or add your own below.")+"</div>";
  }
  h+='<section class="glass mt6" style="padding:20px 24px"><h3 class="sub" style="font-size:16px">Add your own flashcard</h3><div class="err" id="flashError" style="margin-top:10px"></div><label class="field" style="margin-top:10px"><span>Front (question / prompt)</span><textarea id="flashFront" placeholder="e.g. What does len() do in Python?"></textarea></label><label class="field"><span>Back (answer)</span><textarea id="flashBack" placeholder="Returns the number of items in a list, string, tuple…"></textarea></label><button class="btn primary small" type="button" data-action="add-flashcard" data-id="'+esc(sid)+'">Save flashcard</button></section></section>';
  return h;
}
function formulaSheetHTML(sid){
  var forms=state.formulas.filter(function(f){return f.subjectId===sid});
  var h='<section style="margin-top:48px" aria-label="Formula sheet"><h2 class="sec">∑ Formula sheet</h2>';
  if(!forms.length)h+='<div class="mt4">'+emptyHTML("No formulas yet for this subject","Add your notes below — upload a file or paste — and PrepPilot will pull the formulas out.")+"</div>";
  forms.forEach(function(f){
    h+='<div class="qcard" style="margin-top:10px"><div style="display:flex;justify-content:space-between;gap:10px"><div><div style="font-weight:600">'+esc(f.title)+'</div><div style="font-family:ui-monospace,monospace;font-size:15px;margin-top:4px">'+esc(f.formula)+"</div>"+(f.note?'<div class="dim small" style="margin-top:4px">'+esc(f.note)+"</div>":"")+'</div><button class="icon-btn" type="button" data-action="delete-formula" data-id="'+esc(f.id)+'" aria-label="Delete formula">✕</button></div></div>';
  });
  var d=ui.formulaDraft;
  h+='<section class="glass mt6" style="padding:20px 24px"><h3 class="sub">Extract formulas from notes</h3><textarea id="formulaText-'+esc(sid)+'" placeholder="Paste the part of your notes with formulas and equations — or upload the file below…" style="margin-top:12px"></textarea>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;align-items:center"><label class="file-label" for="formulaFile-'+esc(sid)+'">📄 Upload notes file</label><input type="file" id="formulaFile-'+esc(sid)+'" accept="'+NOTES_ACCEPT+'" data-file-for="formulaText-'+esc(sid)+'" data-note-for="formulaNote-'+esc(sid)+'" /><button class="btn primary small" type="button" data-action="extract-formulas" data-id="'+esc(sid)+'">Extract formulas</button></div><p class="dim small" id="formulaNote-'+esc(sid)+'" style="margin:8px 0 0"></p>';
  if(d&&d.subjectId===sid){
    if(!d.formulas.length)h+='<p class="small" style="color:var(--red);margin-top:10px">No formula was found in these notes — paste lines with equations (containing =).</p>';
    else{h+='<div style="margin-top:12px;background:var(--bg);border-radius:14px;padding:14px 16px"><b style="font-size:14.5px">'+d.formulas.length+" formulas mile:</b>"+d.formulas.map(function(f){return '<div class="topic-row" style="background:var(--surface)"><span class="tt"><b>'+esc(f.title)+'</b> — <span style="font-family:ui-monospace,monospace">'+esc(f.formula)+"</span></span></div>"}).join("")+'<button class="btn go small" type="button" data-action="save-formula-draft" data-id="'+esc(sid)+'">Save '+d.formulas.length+" formulas</button></div>"}
  }
  h+='</section><section class="glass mt4" style="padding:20px 24px"><h3 class="sub" style="font-size:16px">Add a formula</h3><div class="err" id="formulaError" style="margin-top:10px"></div><div class="form-row" style="margin-top:10px"><label class="field"><span>Name</span><input type="text" id="formulaTitle" placeholder="e.g. Bayes\' theorem" /></label><label class="field"><span>Formula</span><input type="text" id="formulaValue" placeholder="P(A|B) = P(B|A) × P(A) / P(B)" /></label></div><label class="field"><span>Note (optional)</span><input type="text" id="formulaNoteText" placeholder="What it\'s used for…" /></label><button class="btn primary small" type="button" data-action="add-formula" data-id="'+esc(sid)+'">Save formula</button></section></section>';
  return h;
}
