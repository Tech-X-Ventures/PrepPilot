/*
 * Tech-X-Ventures shared email-OTP login UI.
 * Reel-pattern state machine, recreated in each app's own branding:
 *   welcome -> sending -> check your email (6 boxes, resend countdown)
 *   -> checking (boxes morph into a rotating petal ring)
 *   -> error (red borders, clear, refocus) / success seal -> app.
 *
 * Vanilla JS, plain <script> tag, works from file:// (Android WebView)
 * and on github.io. Pure English UI, no emoji.
 *
 * Usage:
 *   var login = TechXAuthUI.create({
 *     auth: auth,                    // TechXAuth instance (or compatible)
 *     theme: "preppilot",            // preppilot | pocket | family | codevault
 *     mode: "auto",                  // auto | light | dark (see below)
 *     appName: "PrepPilot",
 *     logoText: "P",                 // initial/mark shown in the logo square
 *     tagline: "Your AI Study Copilot",
 *     allowGuest: true,
 *     onSuccess: function (session) {},
 *     onGuest: function () {}
 *   });
 *   login.open();
 */
(function (global) {
  "use strict";

  var ENVELOPE_SVG =
    '<svg viewBox="0 0 64 64" aria-hidden="true">' +
    '<rect x="4" y="14" width="56" height="38" rx="6" fill="none" ' +
    'stroke="currentColor" stroke-width="4"/>' +
    '<path d="M6 18 L32 38 L58 18" fill="none" stroke="currentColor" ' +
    'stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="50" cy="44" r="9" fill="currentColor"/>' +
    '<path d="M46 44 l3 3 l5 -6" fill="none" stroke="#fff" stroke-width="2.6" ' +
    'stroke-linecap="round" stroke-linejoin="round"/></svg>';

  var SEAL_SVG =
    '<svg viewBox="0 0 120 120" aria-hidden="true">' +
    '<circle class="txa-seal-edge" cx="60" cy="60" r="52"/>' +
    '<circle class="txa-seal-disc" cx="60" cy="60" r="46"/>' +
    '<path class="txa-seal-check" d="M40 62 L54 76 L82 46"/></svg>';

  function el(html) {
    var wrap = document.createElement("div");
    wrap.innerHTML = html;
    return wrap.firstElementChild;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function create(config) {
    if (!config || !config.auth) {
      throw new Error("TechXAuthUI.create needs { auth, theme, appName, ... }");
    }
    var auth = config.auth;
    var theme = config.theme || "preppilot";
    var appName = config.appName || "Tech-X-Ventures";
    var logoText = config.logoText || appName.charAt(0);
    var tagline = config.tagline || "";
    var allowGuest = config.allowGuest !== false;
    var onSuccess = config.onSuccess || function () {};
    var onGuest = config.onGuest || function () {};
    var reducedMotion = typeof global.matchMedia === "function" &&
      global.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Mode blending: "auto" follows the app itself — CodeVault's
    // body.dark class, a data-theme/class on <html>, then the system
    // scheme for the apps that follow it (PrepPilot, Family Health).
    // Pocket has no dark mode, so it always stays light.
    var modeOption = config.mode || "auto";
    var SYSTEM_DARK_THEMES = { preppilot: true, family: true };

    function resolveMode() {
      if (theme === "pocket") return "light";
      if (modeOption === "light" || modeOption === "dark") return modeOption;
      var body = document.body;
      var html = document.documentElement;
      if ((body && body.classList.contains("dark")) ||
          html.classList.contains("dark") ||
          html.getAttribute("data-theme") === "dark" ||
          html.getAttribute("data-mode") === "dark") return "dark";
      if (SYSTEM_DARK_THEMES[theme] &&
          typeof global.matchMedia === "function" &&
          global.matchMedia("(prefers-color-scheme: dark)").matches) {
        return "dark";
      }
      return "light";
    }

    function applyMode() {
      root.setAttribute("data-mode", resolveMode());
    }

    var state = "welcome"; // welcome|sending|code|checking|error|success
    var email = "";
    var session = null;
    var resendTimer = null;
    var resendLeft = 0;
    var errorTimer = null;
    var destroyed = false;

    var root = el(
      '<div class="txa" data-theme="' + escapeHtml(theme) + '" data-mode="light" data-state="welcome" ' +
      'role="dialog" aria-modal="true" aria-label="Sign in to ' + escapeHtml(appName) + '" hidden>' +
        '<div class="txa-card">' +
          // Welcome view
          '<section class="txa-view txa-view-welcome">' +
            '<div class="txa-logo" aria-hidden="true">' + escapeHtml(logoText) + '</div>' +
            '<h1 class="txa-title">Welcome to ' + escapeHtml(appName) + '</h1>' +
            '<p class="txa-subtitle">' +
              (tagline ? escapeHtml(tagline) + "<br>" : "") +
              'Sign in with your Tech-X-Ventures account. ' +
              'We will email you a 6-digit code &mdash; no password needed.</p>' +
            '<form class="txa-email-form" novalidate>' +
              '<div class="txa-field">' +
                '<input type="text" class="txa-name" placeholder=" " ' +
                'autocomplete="name" autocapitalize="words" ' +
                'spellcheck="false" aria-label="Your name" aria-required="true">' +
                '<label>Your name</label>' +
              '</div>' +
              '<div class="txa-field">' +
                '<input type="tel" class="txa-phone" placeholder=" " ' +
                'autocomplete="tel" inputmode="tel" ' +
                'spellcheck="false" aria-label="Phone number (optional)">' +
                '<label>Phone number (optional)</label>' +
              '</div>' +
              '<div class="txa-field">' +
                '<input type="email" class="txa-email" placeholder=" " ' +
                'autocomplete="email" inputmode="email" autocapitalize="none" ' +
                'spellcheck="false" aria-label="Email address" aria-required="true">' +
                '<label>Email address</label>' +
              '</div>' +
              '<button type="submit" class="txa-btn txa-continue">Continue</button>' +
              '<p class="txa-form-error" role="alert"></p>' +
            '</form>' +
            (allowGuest
              ? '<button type="button" class="txa-link-btn txa-guest">Continue as guest</button>'
              : "") +
            '<p class="txa-account-note">One Tech-X-Ventures account works in ' +
            'PrepPilot, Pocket, Family Health and CodeVault.</p>' +
          '</section>' +
          // Code view (code / checking / error / success share the stage)
          '<section class="txa-view txa-view-code" hidden>' +
            '<button type="button" class="txa-back">&larr; Back</button>' +
            '<div style="clear:both"></div>' +
            '<div class="txa-envelope">' + ENVELOPE_SVG + '</div>' +
            '<div class="txa-seal" hidden>' + SEAL_SVG + '</div>' +
            '<h1 class="txa-title txa-code-title">Check your email</h1>' +
            '<p class="txa-subtitle txa-code-subtitle"></p>' +
            '<div class="txa-boxes"><div class="txa-ring"></div></div>' +
            '<div class="txa-spinner" aria-hidden="true"></div>' +
            '<div class="txa-resend"></div>' +
            '<button type="button" class="txa-btn txa-done" hidden>Continue to ' +
              escapeHtml(appName) + '</button>' +
          '</section>' +
          '<p class="txa-visually-hidden txa-live" aria-live="polite"></p>' +
        '</div>' +
      '</div>'
    );

    var welcomeView = root.querySelector(".txa-view-welcome");
    var codeView = root.querySelector(".txa-view-code");
    var emailForm = root.querySelector(".txa-email-form");
    var nameInput = root.querySelector(".txa-name");
    var phoneInput = root.querySelector(".txa-phone");
    var emailInput = root.querySelector(".txa-email");
    var continueBtn = root.querySelector(".txa-continue");
    var formError = root.querySelector(".txa-form-error");
    var guestBtn = root.querySelector(".txa-guest");
    var backBtn = root.querySelector(".txa-back");
    var envelope = root.querySelector(".txa-envelope");
    var seal = root.querySelector(".txa-seal");
    var codeTitle = root.querySelector(".txa-code-title");
    var codeSubtitle = root.querySelector(".txa-code-subtitle");
    var ring = root.querySelector(".txa-ring");
    var resendBox = root.querySelector(".txa-resend");
    var doneBtn = root.querySelector(".txa-done");
    var live = root.querySelector(".txa-live");

    var boxes = [];
    for (var i = 0; i < 6; i++) {
      var box = el(
        '<div class="txa-box" style="--i:' + i + '">' +
          '<span class="txa-box-digit" aria-hidden="true"></span>' +
          '<input type="text" inputmode="numeric" pattern="[0-9]*" ' +
          'autocomplete="' + (i === 0 ? "one-time-code" : "off") + '" ' +
          'maxlength="1" aria-label="Digit ' + (i + 1) + ' of 6">' +
        '</div>'
      );
      ring.appendChild(box);
      boxes.push({
        root: box,
        input: box.querySelector("input"),
        digit: box.querySelector(".txa-box-digit")
      });
    }

    // Name is required at sign-in, phone is optional (Prateek,
    // 21 Dec 2026): email stays the verified login, name/phone are
    // saved locally and written to the profiles row by syncProfile
    // so the user can be reached later. Returning users get the
    // fields prefilled from this device.
    var NAME_KEY = "techx.profile.name";
    var PHONE_KEY = "techx.profile.phone";
    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    function profileStore(key, value) {
      try {
        if (!global.localStorage) return null;
        if (value === undefined) return global.localStorage.getItem(key);
        if (value) global.localStorage.setItem(key, value);
        else global.localStorage.removeItem(key);
      } catch (e) { /* storage blocked: fields still work this session */ }
      return null;
    }

    function prefillProfile() {
      var savedName = profileStore(NAME_KEY);
      var savedPhone = profileStore(PHONE_KEY);
      if (savedName && !nameInput.value) nameInput.value = savedName;
      if (savedPhone && !phoneInput.value) phoneInput.value = savedPhone;
    }

    function validPhone(phone) {
      if (!phone) return true; // optional
      var digits = phone.replace(/\D/g, "");
      return /^\+?[\d\s\-()]+$/.test(phone) &&
        digits.length >= 7 && digits.length <= 15;
    }

    function announce(msg) { live.textContent = msg; }

    function setState(next) {
      state = next;
      root.setAttribute("data-state", next);
    }

    function showWelcome() {
      stopResend();
      clearCode();
      setState("welcome");
      codeView.hidden = true;
      welcomeView.hidden = false;
      continueBtn.disabled = false;
      continueBtn.textContent = "Continue";
    }

    function showCode(animateEnvelope) {
      welcomeView.hidden = true;
      codeView.hidden = false;
      seal.hidden = true;
      envelope.hidden = false;
      doneBtn.hidden = true;
      backBtn.hidden = false;
      codeTitle.textContent = "Check your email";
      codeSubtitle.className = "txa-subtitle txa-code-subtitle";
      codeSubtitle.innerHTML =
        "Enter the code sent to <strong>" + escapeHtml(email) + "</strong>";
      setState("code");
      if (animateEnvelope && !reducedMotion) {
        envelope.classList.remove("txa-envelope-in");
        void envelope.offsetWidth; // restart animation
        envelope.classList.add("txa-envelope-in");
      }
      startResendCountdown();
      focusBox(0);
    }

    function focusBox(index) {
      boxes.forEach(function (b, j) {
        b.root.classList.toggle("txa-box-active", j === index);
      });
      if (boxes[index]) {
        try { boxes[index].input.focus({ preventScroll: true }); }
        catch (e) { boxes[index].input.focus(); }
      }
    }

    function setDigit(index, digit) {
      var b = boxes[index];
      b.input.value = digit;
      b.digit.textContent = digit;
      if (digit && !reducedMotion) {
        b.digit.classList.remove("txa-roll");
        void b.digit.offsetWidth;
        b.digit.classList.add("txa-roll");
      }
    }

    function clearCode() {
      boxes.forEach(function (b, j) { setDigit(j, ""); });
    }

    function currentCode() {
      return boxes.map(function (b) { return b.input.value; }).join("");
    }

    function startResendCountdown() {
      stopResend();
      resendLeft = 30;
      renderResend();
      resendTimer = setInterval(function () {
        resendLeft -= 1;
        if (resendLeft <= 0) stopResend();
        renderResend();
      }, 1000);
    }

    function stopResend() {
      if (resendTimer) { clearInterval(resendTimer); resendTimer = null; }
    }

    function renderResend() {
      if (state !== "code" && state !== "error") { resendBox.innerHTML = ""; return; }
      if (resendLeft > 0) {
        resendBox.textContent = "Resend code in " + resendLeft + "s";
      } else {
        resendBox.innerHTML = 'Didn\'t get it? <button type="button" ' +
          'class="txa-resend-btn">Resend code</button>';
        resendBox.querySelector(".txa-resend-btn")
          .addEventListener("click", resend);
      }
    }

    function resend() {
      resendBox.textContent = "Sending a new code...";
      auth.sendOtp(email).then(function () {
        announce("A new code was sent to " + email + ".");
        clearCode();
        startResendCountdown();
        focusBox(0);
      }, function (err) {
        announce(err.message || "Could not resend the code.");
        resendLeft = 0;
        renderResend();
      });
    }

    function submitCode() {
      var code = currentCode();
      if (code.length !== 6 || state === "checking") return;
      setState("checking");
      codeTitle.textContent = "Checking your code";
      codeSubtitle.className = "txa-subtitle txa-code-subtitle";
      codeSubtitle.textContent = "";
      resendBox.innerHTML = "";
      backBtn.hidden = true;
      announce("Checking your code.");
      boxes.forEach(function (b) { b.input.blur(); });

      auth.verifyOtp(email, code).then(function (result) {
        session = result;
        showSuccess();
      }, function (err) {
        showError(err);
      });
    }

    function showError(err) {
      setState("error");
      backBtn.hidden = false;
      codeTitle.textContent = "Let's try again";
      codeSubtitle.className = "txa-subtitle txa-code-subtitle txa-is-error";
      var msg = (err && err.code === "expired_code")
        ? "That code has expired."
        : (err && err.code === "rate_limited")
          ? "Too many attempts. Please wait a little."
          : (err && err.code === "network")
            ? "Could not reach the server. Check your connection."
            : "That code isn't right.";
      codeSubtitle.textContent = msg;
      announce(msg);
      renderResend();
      // Hold the red boxes briefly (digits visible), then clear + refocus.
      if (errorTimer) clearTimeout(errorTimer);
      errorTimer = setTimeout(function () {
        if (destroyed || state !== "error") return;
        clearCode();
        setState("code");
        codeTitle.textContent = "Check your email";
        codeSubtitle.className = "txa-subtitle txa-code-subtitle";
        codeSubtitle.innerHTML =
          "Enter the code sent to <strong>" + escapeHtml(email) + "</strong>";
        renderResend();
        focusBox(0);
      }, reducedMotion ? 400 : 1100);
    }

    function showSuccess() {
      stopResend();
      setState("success");
      envelope.hidden = true;
      seal.hidden = false;
      if (!reducedMotion) {
        seal.classList.remove("txa-seal-in");
        void seal.offsetWidth;
        seal.classList.add("txa-seal-in");
      }
      codeTitle.textContent = "You're verified";
      codeSubtitle.className = "txa-subtitle txa-code-subtitle";
      codeSubtitle.textContent = "Your email is confirmed.";
      resendBox.innerHTML = "";
      doneBtn.hidden = false;
      announce("You're verified. Your email is confirmed.");
      doneBtn.focus();
    }

    // ---- events ----
    emailForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (state === "sending") return;
      var name = nameInput.value.trim().replace(/\s+/g, " ");
      var phone = phoneInput.value.trim();
      email = emailInput.value.trim().toLowerCase();
      formError.textContent = "";
      nameInput.removeAttribute("aria-invalid");
      phoneInput.removeAttribute("aria-invalid");
      emailInput.removeAttribute("aria-invalid");
      if (!name) {
        formError.textContent = "Please enter your name.";
        nameInput.setAttribute("aria-invalid", "true");
        announce(formError.textContent);
        nameInput.focus();
        return;
      }
      if (!validPhone(phone)) {
        formError.textContent =
          "That phone number doesn't look valid. You can also leave it blank.";
        phoneInput.setAttribute("aria-invalid", "true");
        announce(formError.textContent);
        phoneInput.focus();
        return;
      }
      if (!EMAIL_RE.test(email)) {
        formError.textContent = "That email address doesn't look valid.";
        emailInput.setAttribute("aria-invalid", "true");
        announce(formError.textContent);
        emailInput.focus();
        return;
      }
      profileStore(NAME_KEY, name);
      profileStore(PHONE_KEY, phone);
      setState("sending");
      continueBtn.disabled = true;
      continueBtn.textContent = "Sending code...";
      auth.sendOtp(email).then(function () {
        clearCode();
        showCode(true);
        announce("Code sent to " + email + ".");
      }, function (err) {
        setState("welcome");
        continueBtn.disabled = false;
        continueBtn.textContent = "Continue";
        formError.textContent = (err && err.message) ||
          "Could not send the code. Please try again.";
        announce(formError.textContent);
      });
    });

    if (guestBtn) {
      guestBtn.addEventListener("click", function () {
        close();
        onGuest();
      });
    }

    backBtn.addEventListener("click", showWelcome);

    doneBtn.addEventListener("click", function () {
      close();
      onSuccess(session);
    });

    boxes.forEach(function (b, index) {
      b.input.addEventListener("focus", function () {
        boxes.forEach(function (other, j) {
          other.root.classList.toggle("txa-box-active", j === index);
        });
        b.input.select();
      });
      b.input.addEventListener("input", function () {
        if (state !== "code") return;
        var digit = b.input.value.replace(/\D/g, "").slice(-1);
        setDigit(index, digit);
        if (digit && index < 5) focusBox(index + 1);
        if (currentCode().length === 6) submitCode();
      });
      b.input.addEventListener("keydown", function (e) {
        if (e.key === "Backspace") {
          e.preventDefault();
          if (b.input.value) {
            setDigit(index, "");
            focusBox(index);
          } else if (index > 0) {
            setDigit(index - 1, "");
            focusBox(index - 1);
          }
        } else if (e.key === "ArrowLeft" && index > 0) {
          focusBox(index - 1);
        } else if (e.key === "ArrowRight" && index < 5) {
          focusBox(index + 1);
        }
      });
      b.input.addEventListener("paste", function (e) {
        e.preventDefault();
        if (state !== "code") return;
        var text = "";
        if (e.clipboardData) text = e.clipboardData.getData("text") || "";
        var digits = text.replace(/\D/g, "").slice(0, 6);
        if (!digits) return;
        clearCode();
        digits.split("").forEach(function (d, j) { setDigit(j, d); });
        if (digits.length === 6) submitCode();
        else focusBox(digits.length);
      });
    });

    applyMode();
    var modeObserver = null;
    if (typeof MutationObserver !== "undefined" && document.body) {
      modeObserver = new MutationObserver(applyMode);
      modeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
      modeObserver.observe(document.documentElement,
        { attributes: true, attributeFilter: ["class", "data-theme", "data-mode"] });
    }
    var schemeQuery = null;
    if (typeof global.matchMedia === "function") {
      schemeQuery = global.matchMedia("(prefers-color-scheme: dark)");
      if (schemeQuery.addEventListener) schemeQuery.addEventListener("change", applyMode);
    }

    function setMode(mode) {
      modeOption = mode || "auto";
      applyMode();
    }

    function open() {
      applyMode();
      if (root.parentNode !== document.body) document.body.appendChild(root);
      root.hidden = false;
      prefillProfile();
      showWelcome();
      setTimeout(function () {
        (nameInput.value ? emailInput : nameInput).focus();
      }, 50);
    }

    function close() {
      stopResend();
      if (errorTimer) clearTimeout(errorTimer);
      root.hidden = true;
    }

    function destroy() {
      destroyed = true;
      if (modeObserver) modeObserver.disconnect();
      if (schemeQuery && schemeQuery.removeEventListener) {
        schemeQuery.removeEventListener("change", applyMode);
      }
      close();
      if (root.parentNode) root.parentNode.removeChild(root);
    }

    return {
      open: open, close: close, destroy: destroy, element: root,
      setMode: setMode,
      getMode: function () { return root.getAttribute("data-mode"); }
    };
  }

  global.TechXAuthUI = { create: create };
})(typeof window !== "undefined" ? window : this);
