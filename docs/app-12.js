"use strict";
/* ============ SOURCES ============ */
function viewSources(){
  var h='<section class="hero"><h1>Your notes, working for you.</h1><p class="lede">Save your notes as sources — upload a PDF, Word, .txt or .md file, or paste the text — one per subject or topic. Then build a study guide from them, or ask questions and get answers grounded only in what you saved. If it\'s not in your sources, PrepPilot will say so.</p></section>';
  if(!state.subjects.length){h+='<div class="card mt6" style="padding:28px;text-align:center"><h2 class="sec" style="font-size:18px">Sources</h2><p class="dim small" style="margin:8px auto 0;max-width:420px">Add a subject first — sources are filed under your subjects and topics.</p><div style="margin-top:16px"><button class="btn primary" type="button" data-action="goto" data-view="subjects">Add a subject</button></div></div>';return h}
  h+='<section style="margin-top:40px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2 class="sec">Your sources</h2><span class="small dim">'+state.sources.length+" saved</span></div>";
  if(!state.sources.length)h+='<div class="mt4">'+emptyHTML("No sources yet","Add your notes below — upload a file or paste. Then a study guide and answers to your questions will be built from them.")+"</div>";
  state.sources.forEach(function(src){
    var s=subjById(src.subjectId),t=src.topicId?topicById(src.topicId):null,sel=!!ui.srcSelected[src.id];
    h+='<div class="qcard" style="margin-top:10px"><label class="checkline" style="padding:0"><input type="checkbox" data-action-change="src-select" data-id="'+esc(src.id)+'"'+(sel?" checked":"")+' /><span style="font-weight:600">'+esc(src.title)+'</span></label><div class="q-meta">'+esc(s?s.code:"")+(t?" · "+esc(t.title):"")+" · "+src.content.length+' characters</div><details class="src-body"><summary>View notes</summary><pre>'+esc(src.content)+'</pre></details><div class="q-actions"><button class="btn small danger" type="button" data-action="delete-source" data-id="'+esc(src.id)+'">Delete source</button></div></div>';
  });
  h+="</section>";
  /* Study guide */
  var selSources=state.sources.filter(function(s){return ui.srcSelected[s.id]});
  h+='<section class="card mt8" style="padding:24px 28px" aria-label="Study guide"><h2 class="sec">📖 Study guide</h2><p class="dim small" style="margin:6px 0 0">Tick sources above, then build a summary, key points and FAQs from them — only from your notes.</p><button class="btn primary" type="button" data-action="make-guide" style="margin-top:14px">Build study guide ('+selSources.length+' selected)</button><div id="guideOut">';
  if(ui.guide){
    var g=ui.guide;
    h+='<h3 class="sub" style="margin-top:20px">Summary</h3><p style="line-height:1.65;margin:8px 0 0">'+esc(g.summary)+'</p><h3 class="sub" style="margin-top:18px">Key points</h3><ul style="margin:8px 0 0;padding-left:20px;line-height:1.65">'+g.points.map(function(p){return "<li>"+esc(p)+"</li>"}).join("")+'</ul>';
    if(g.faqs.length)h+='<h3 class="sub" style="margin-top:18px">FAQs from your sources</h3>'+g.faqs.map(function(f){return '<div class="qcard" style="margin-top:8px"><div class="q-text" style="font-size:14.5px">'+esc(f.q)+'</div><div style="font-size:14px;margin-top:6px;line-height:1.6">'+esc(f.a)+"</div></div>"}).join("");
  }
  h+="</div></section>";
  /* Ask your notes */
  h+='<section class="card mt4" style="padding:24px 28px" aria-label="Ask your notes"><h2 class="sec">✎ Ask your notes</h2><p class="dim small" style="margin:6px 0 0">Ask a question — the answer will come only from the selected sources. If it is not in the sources, that will be stated clearly.</p><div style="margin-top:14px" id="chatBox">'
    +(ui.chat.length?ui.chat.map(function(m){
      if(m.role==="user")return '<div class="chat-msg chat-user">'+esc(m.text)+"</div>";
      return '<div class="chat-msg chat-bot"><span class="badge '+(m.inSources?"green":"amber")+'">'+(m.inSources?"From your sources":"Not in your sources")+'</span><div style="margin-top:6px">'+esc(m.text)+"</div></div>";
    }).join(""):'<p class="dim small">No questions yet — write your first question below.</p>')
    +'</div><div style="display:flex;gap:10px;flex-wrap:wrap"><input type="text" id="askInput" placeholder="Ask something from your notes…" style="flex:1;min-width:200px" /><button class="btn primary" type="button" data-action="ask-notes">Ask</button></div></section>';
  /* Add a source */
  var firstSubj=state.subjects[0];
  h+='<section class="glass mt6" style="padding:20px 24px"><h2 class="sec" style="font-size:17px">Add a source</h2><p class="dim small" style="margin:4px 0 12px;max-width:560px">Upload your notes file — PDF, Word (.docx), .txt or .md — or paste the text, give it a title, and file it under a subject (and a topic, if it belongs to one). PrepPilot reads the text out of the file; the file itself isn\'t stored.</p><div class="err" id="srcError"></div>'
    +'<div class="form-row"><label class="field"><span>Subject</span><select id="srcSubject">'+state.subjects.map(function(s){return '<option value="'+esc(s.id)+'">'+esc(s.code)+" — "+esc(s.name)+"</option>"}).join("")+'</select></label><label class="field"><span>Title</span><input type="text" id="srcTitle" placeholder="e.g. Unit 3 class notes" /></label></div>'
    +'<label class="field"><span>Notes text</span><textarea id="srcText" placeholder="Paste notes here, or upload a file…" style="min-height:130px"></textarea></label>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><label class="file-label" for="srcFile">📄 Upload notes file</label><input type="file" id="srcFile" accept="'+NOTES_ACCEPT+'" data-file-for="srcText" data-note-for="srcNote" /><button class="btn primary small" type="button" data-action="add-source">Save source</button></div><p class="dim small" id="srcNote" style="margin:8px 0 0"></p></section>';
  return h;
}
