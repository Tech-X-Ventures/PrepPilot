/* PrepPilot find bars (29 Dec 2026).
   Live-filter bars for Subjects/Topics, PYQ, Practice questions,
   Flashcards and the Formula sheet. The app re-renders #appMain on
   every action, so bars are re-inserted by a MutationObserver and
   each query is kept here so filtering survives re-renders and
   tab switches. No data is read or written except, for flashcards,
   jumping the deck to the first matching card. */
(function () {
  "use strict";
  if (window.__prepFindBars) return;
  window.__prepFindBars = true;

  var queries = {};      /* bar id -> current query text */
  var lastFocusId = null;
  var scheduled = false;
  var flashTimer = null;

  var ICON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">' +
    '<circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>';

  function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }
  function matches(el, q) { return norm(el.textContent).indexOf(q) !== -1; }

  function makeBar(cfg) {
    var wrap = document.createElement("div");
    wrap.className = "findbar-wrap";
    wrap.setAttribute("data-findbar", cfg.id);
    var bar = document.createElement("div");
    bar.className = "findbar";
    bar.innerHTML = ICON;
    var input = document.createElement("input");
    input.type = "search";
    input.placeholder = cfg.placeholder;
    input.setAttribute("aria-label", cfg.placeholder);
    input.autocomplete = "off";
    input.value = queries[cfg.id] || "";
    var clear = document.createElement("button");
    clear.type = "button";
    clear.className = "findbar-clear";
    clear.textContent = "Clear";
    clear.hidden = !input.value;
    var status = document.createElement("p");
    status.className = "findbar-status";
    status.setAttribute("aria-live", "polite");
    status.hidden = true;
    bar.appendChild(input);
    bar.appendChild(clear);
    wrap.appendChild(bar);
    wrap.appendChild(status);

    input.addEventListener("input", function () {
      queries[cfg.id] = input.value;
      clear.hidden = !input.value;
      if (cfg.onInput) cfg.onInput(input.value, wrap);
      else applyBar(cfg, wrap);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && input.value) {
        input.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    clear.addEventListener("click", function () {
      input.value = "";
      queries[cfg.id] = "";
      clear.hidden = true;
      if (cfg.onInput) cfg.onInput("", wrap);
      else applyBar(cfg, wrap);
      input.focus();
    });
    return wrap;
  }

  function setStatus(wrap, text) {
    var status = wrap.querySelector(".findbar-status");
    if (!status) return;
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
  }

  /* Generic list filtering. cfg.items() returns the current items. */
  function applyBar(cfg, wrap) {
    var q = norm(queries[cfg.id]);
    var items = cfg.items();
    var visible = 0;
    items.forEach(function (el) {
      var show = !q || matches(el, q);
      if (cfg.itemVisible) show = cfg.itemVisible(el, q);
      el.style.display = show ? "" : "none";
      if (show) visible++;
    });
    if (cfg.afterApply) cfg.afterApply(q, items);
    if (!q) setStatus(wrap, "");
    else if (!items.length) setStatus(wrap, "");
    else if (!visible) setStatus(wrap, "No matches for \u201C" + (queries[cfg.id] || "").trim() +
      "\u201D. Clear the search to see everything again.");
    else setStatus(wrap, visible + " of " + items.length + " shown");
    return visible;
  }

  function headingByText(root, texts) {
    var hs = root.querySelectorAll("h1,h2,h3");
    for (var i = 0; i < hs.length; i++) {
      if (texts.indexOf(norm(hs[i].textContent)) !== -1) return hs[i];
    }
    return null;
  }

  /* ---- Flashcards: the deck shows one card, so search jumps to the
         first matching card and reports how many match. ---- */
  function flashDeck() {
    try {
      if (typeof state === "undefined" || typeof ui === "undefined") return [];
      return state.flashcards.filter(function (c) {
        return c.subjectId === ui.reviseSubject &&
          (ui.flashTopic === "all" || c.topicId === ui.flashTopic);
      });
    } catch (e) { return []; }
  }
  function flashMatches(q) {
    if (!q) return [];
    return flashDeck().filter(function (c) {
      return norm(c.front + " " + c.back).indexOf(q) !== -1;
    });
  }
  function flashStatus(wrap) {
    var q = norm(queries.flashcards);
    if (!q) { setStatus(wrap, ""); return; }
    var found = flashMatches(q);
    if (!found.length) {
      setStatus(wrap, "No flashcard matches \u201C" + (queries.flashcards || "").trim() +
        "\u201D. Clear the search to see the whole deck again.");
    } else {
      setStatus(wrap, found.length + (found.length === 1 ? " matching flashcard" : " matching flashcards") +
        " \u2014 showing the first match. Use Next to keep browsing the deck.");
    }
  }
  function flashOnInput(value, wrap) {
    flashStatus(wrap);
    if (flashTimer) clearTimeout(flashTimer);
    var q = norm(value);
    if (!q) return;
    flashTimer = setTimeout(function () {
      var deck = flashDeck();
      for (var i = 0; i < deck.length; i++) {
        if (norm(deck[i].front + " " + deck[i].back).indexOf(q) !== -1) {
          if (ui.flashIdx !== i || ui.flashFlipped) {
            ui.flashIdx = i;
            ui.flashFlipped = false;
            if (typeof renderAll === "function") renderAll();
          }
          break;
        }
      }
    }, 300);
  }

  var CONFIGS = [
    {
      id: "subjects",
      placeholder: "Search subjects or topics",
      anchor: function (main) {
        var h = headingByText(main, ["subjects & syllabus."]);
        return h ? { after: h.closest("section") || h } : null;
      },
      items: function () {
        return Array.prototype.slice.call(
          document.querySelectorAll("#appMain > div > section.glass"));
      },
      itemVisible: function (card, q) {
        if (!q) {
          card.querySelectorAll(".topic-row").forEach(function (r) { r.style.display = ""; });
          return true;
        }
        var head = card.querySelector("button[data-action='toggle-subject']");
        var headMatch = head ? matches(head, q) : false;
        var anyRow = false;
        card.querySelectorAll(".topic-row").forEach(function (r) {
          if (!r.querySelector(".status-btn")) return; /* syllabus draft rows stay */
          var show = headMatch || matches(r, q);
          r.style.display = show ? "" : "none";
          if (show) anyRow = true;
        });
        return headMatch || anyRow || matches(card, q);
      }
    },
    {
      id: "pyq",
      placeholder: "Search PYQ papers",
      anchor: function (main) {
        var sec = main.querySelector('section[aria-label="Exam countdown and previous year questions"]');
        if (!sec) return null;
        var h = headingByText(sec, ["previous year questions (pyq)"]);
        if (!h) return null;
        var chips = h.nextElementSibling;
        return { after: chips && chips.getAttribute("role") === "group" ? chips : h };
      },
      items: function () {
        var sec = document.querySelector(
          '#appMain section[aria-label="Exam countdown and previous year questions"]');
        return sec ? Array.prototype.slice.call(sec.querySelectorAll(".task")) : [];
      }
    },
    {
      id: "practice",
      placeholder: "Search practice questions",
      anchor: function (main) {
        var h = headingByText(main,
          ["all questions", "mastered questions", "still learning"]);
        return h ? { after: h.parentElement.parentElement } : null;
      },
      items: function () {
        return Array.prototype.slice.call(document.querySelectorAll("#appMain .qcard"));
      }
    },
    {
      id: "flashcards",
      placeholder: "Search flashcards",
      anchor: function (main) {
        var sec = main.querySelector('section[aria-label="Flashcards"]');
        if (!sec) return null;
        var h = sec.querySelector("h2");
        var sub = h ? h.nextElementSibling : null;
        return { after: sub && sub.tagName === "P" ? sub : h };
      },
      items: function () { return flashDeck().length ? [document.body] : []; },
      onInput: flashOnInput,
      apply: function (wrap) { flashStatus(wrap); }
    },
    {
      id: "formulas",
      placeholder: "Search formulas",
      anchor: function (main) {
        var sec = main.querySelector('section[aria-label="Formula sheet"]');
        if (!sec) return null;
        var h = sec.querySelector("h2");
        return h ? { after: h } : null;
      },
      items: function () {
        var sec = document.querySelector('#appMain section[aria-label="Formula sheet"]');
        return sec ? Array.prototype.slice.call(sec.querySelectorAll(".qcard")) : [];
      }
    }
  ];

  function ensure() {
    scheduled = false;
    var main = document.getElementById("appMain");
    if (!main) return;
    CONFIGS.forEach(function (cfg) {
      var existing = main.querySelector('[data-findbar="' + cfg.id + '"]');
      var anchor = cfg.anchor(main);
      if (!anchor || !anchor.after || !cfg.items().length) {
        if (existing) existing.remove();
        return;
      }
      var wrap = existing;
      if (!wrap) {
        wrap = makeBar(cfg);
        anchor.after.parentNode.insertBefore(wrap, anchor.after.nextSibling);
      }
      if (cfg.apply) cfg.apply(wrap);
      else applyBar(cfg, wrap);
    });
    /* Restore focus after a re-render destroyed the bar being typed in. */
    if (lastFocusId && document.activeElement === document.body) {
      var input = main.querySelector('[data-findbar="' + lastFocusId + '"] input');
      if (input && queries[lastFocusId]) {
        input.focus();
        try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
      }
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    if (window.requestAnimationFrame) requestAnimationFrame(ensure);
    else setTimeout(ensure, 30);
  }

  document.addEventListener("focusin", function (e) {
    var wrap = e.target && e.target.closest ? e.target.closest("[data-findbar]") : null;
    lastFocusId = wrap ? wrap.getAttribute("data-findbar") : null;
  });

  function start() {
    var main = document.getElementById("appMain");
    if (!main) { setTimeout(start, 200); return; }
    new MutationObserver(function (muts) {
      var relevant = muts.some(function (m) {
        return !(m.target.closest && m.target.closest("[data-findbar]"));
      });
      if (relevant) schedule();
    }).observe(main, { childList: true, subtree: true });
    ensure();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else start();
})();
