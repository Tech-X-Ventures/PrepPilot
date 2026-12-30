/*
 * Tech-X-Ventures shared login UI (Google + email code).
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
 *     googleRedirectUrl: "https://tech-x-ventures.github.io/PrepPilot/",
 *                         // set to show "Continue with Google"
 *                         // (GitHub sign-in is coming soon)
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

  var GOOGLE_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/><path fill="#FF3D00" d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/><path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.3-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/><path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/></svg>';

  var GITHUB_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>';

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
    var googleRedirectUrl = config.googleRedirectUrl || "";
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
            '<div class="txa-wordmark"><span class="txa-logo" aria-hidden="true"><img src="icon-192.png?v=logo2" alt=""></span><span>' + escapeHtml(appName) + '</span></div>' +
            (tagline ? '<p class="txa-promise">' + escapeHtml(tagline) + '</p>' : '') +
            '<h1 class="txa-title">Log in</h1>' +
            '<p class="txa-subtitle">' +
              
              'Sign in with your Tech-X-Ventures account. ' +
              (googleRedirectUrl
                ? 'Continue with Google, or we will email you a 6-digit ' +
                  'code &mdash; no password needed.</p>'
                : 'We will email you a 6-digit code &mdash; no password ' +
                  'needed.</p>') +
            '<form class="txa-email-form" novalidate>' +
              '<div class="txa-field">' +
                '<input type="text" class="txa-name" placeholder=" " ' +
                'autocomplete="off" autocapitalize="words" ' +
                'spellcheck="false" aria-label="Your name" aria-required="true">' +
                '<label>Your name</label>' +
              '</div>' +
              '<div class="txa-field">' +
                '<input type="tel" class="txa-phone" placeholder=" " ' +
                'autocomplete="off" inputmode="tel" ' +
                'spellcheck="false" aria-label="Phone number" aria-required="true">' +
                '<label>Phone number</label>' +
              '</div>' +
              '<div class="txa-field">' +
                '<input type="email" class="txa-email" placeholder=" " ' +
                'autocomplete="off" inputmode="email" autocapitalize="none" ' +
                'spellcheck="false" aria-label="Email address" aria-required="true">' +
                '<label>Email address</label>' +
              '</div>' +
              '<button type="submit" class="txa-btn txa-continue">Continue</button>' +
              '<p class="txa-form-error" role="alert"></p>' +
            '</form>' +
            (googleRedirectUrl
              ? '<div class="txa-divider" aria-hidden="true"><span>or</span></div>' +
                '<button type="button" class="txa-btn txa-google">' +
                  GOOGLE_SVG + '<span>Continue with Google</span></button>'
              : "") +
            (allowGuest
              ? '<button type="button" class="txa-link-btn txa-guest">Continue as guest</button>'
              : "") +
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
          // Phone view: shown after Google sign-in when the account
          // has no phone number yet. A phone number is required for
          // the account, so this step must be completed (or the user
          // signs out and continues as a guest) before entering.
          '<section class="txa-view txa-view-phone" hidden>' +
            '<div class="txa-wordmark"><span class="txa-logo" aria-hidden="true"><img src="icon-192.png?v=logo2" alt=""></span><span>' + escapeHtml(appName) + '</span></div>' +
            '<p class="txa-promise">' + (tagline ? escapeHtml(tagline) : '') + '</p>' +
            '<h1 class="txa-title">Add your phone number</h1>' +
            '<p class="txa-subtitle">A phone number is required for your ' +
              'Tech-X-Ventures account. Add yours to continue to ' +
              escapeHtml(appName) + '.</p>' +
            '<form class="txa-phone-form" novalidate>' +
              '<div class="txa-field">' +
                '<input type="tel" class="txa-gate-phone" placeholder=" " ' +
                'autocomplete="off" inputmode="tel" ' +
                'spellcheck="false" aria-label="Phone number" aria-required="true">' +
                '<label>Phone number</label>' +
              '</div>' +
              '<button type="submit" class="txa-btn txa-phone-continue">Continue</button>' +
              '<p class="txa-form-error txa-phone-error" role="alert"></p>' +
            '</form>' +
            '<button type="button" class="txa-link-btn txa-phone-cancel" hidden>' +
              'Sign out</button>' +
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
    var googleBtn = root.querySelector(".txa-google");
    var githubBtn = root.querySelector(".txa-github");
    var backBtn = root.querySelector(".txa-back");
    var envelope = root.querySelector(".txa-envelope");
    var seal = root.querySelector(".txa-seal");
    var codeTitle = root.querySelector(".txa-code-title");
    var codeSubtitle = root.querySelector(".txa-code-subtitle");
    var ring = root.querySelector(".txa-ring");
    var resendBox = root.querySelector(".txa-resend");
    var doneBtn = root.querySelector(".txa-done");
    var phoneView = root.querySelector(".txa-view-phone");
    var phoneForm = root.querySelector(".txa-phone-form");
    var gatePhoneInput = root.querySelector(".txa-gate-phone");
    var phoneContinueBtn = root.querySelector(".txa-phone-continue");
    var phoneError = root.querySelector(".txa-phone-error");
    var phoneCancelBtn = root.querySelector(".txa-phone-cancel");
    var phoneGate = null; // { onSubmit, onCancel } while the gate is open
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

    // Name and phone are both required at sign-in (phone made
    // mandatory by Prateek, 26 Dec 2026): email stays the verified
    // login, name/phone are saved locally and written to the
    // profiles row by syncProfile so the user can be reached later.
    // Google sign-in collects the phone in the phone view after the
    // return, when the account has none saved yet. Returning users
    // get the fields prefilled from this device.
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
      // Name/email/phone privacy: the sign-in fields always open
      // empty. Nothing typed at sign-in is saved on this device
      // or shown back before login; older saved values are deleted.
      try {
        profileStore("techx.profile.name", "");
        profileStore("techx.profile.email", "");
        profileStore("techx.profile.pendingName", "");
        profileStore("techx.profile.pendingEmail", "");
        profileStore("techx.profile.phone", "");
      } catch (e) {}
      nameInput.value = "";
      emailInput.value = "";
      phoneInput.value = "";
    }

    function validPhone(phone) {
      return !!normalizePhone(phone);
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
      phoneView.hidden = true;
      welcomeView.hidden = false;
      continueBtn.disabled = false;
      continueBtn.textContent = "Continue";
      if (googleBtn) {
        googleBtn.disabled = false;
        googleBtn.querySelector("span").textContent = "Continue with Google";
      }
    }

    function showCode(animateEnvelope) {
      welcomeView.hidden = true;
      phoneView.hidden = true;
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
      if (!phone) {
        formError.textContent = "Please enter your phone number.";
        phoneInput.setAttribute("aria-invalid", "true");
        announce(formError.textContent);
        phoneInput.focus();
        return;
      }
      var normalizedPhone = normalizePhone(phone);
      if (!normalizedPhone) {
        formError.textContent =
          "Please enter a valid 10-digit Indian mobile number.";
        phoneInput.setAttribute("aria-invalid", "true");
        announce(formError.textContent);
        phoneInput.focus();
        return;
      }
      phone = normalizedPhone;
      if (!EMAIL_RE.test(email)) {
        formError.textContent = "That email address doesn't look valid.";
        emailInput.setAttribute("aria-invalid", "true");
        announce(formError.textContent);
        emailInput.focus();
        return;
      }
      if (auth.setPendingName) auth.setPendingName(name);
      if (auth.setPendingPhone) auth.setPendingPhone(phone);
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

    if (googleBtn) {
      googleBtn.addEventListener("click", function () {
        if (!auth.signInWithGoogle) {
          formError.textContent =
            "Google sign-in is not available right now. " +
            "Sign in with the 6-digit code we email you.";
          announce(formError.textContent);
          return;
        }
        formError.textContent = "";
        googleBtn.disabled = true;
        googleBtn.querySelector("span").textContent = "Redirecting to Google...";
        announce("Redirecting to Google.");
        try {
          auth.signInWithGoogle(googleRedirectUrl);
        } catch (e) {
          googleBtn.disabled = false;
          googleBtn.querySelector("span").textContent = "Continue with Google";
          formError.textContent =
            "Google sign-in could not start. " +
            "Sign in with the 6-digit code we email you.";
          announce(formError.textContent);
        }
      });
    }

    if (githubBtn) {
      githubBtn.addEventListener("click", function () {
        formError.textContent =
          "GitHub sign-in is coming soon. For now, continue with " +
          "Google or the 6-digit code we email you.";
        announce(formError.textContent);
      });
    }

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

    // ---- phone gate (Google return, account has no phone yet) ----
    phoneForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!phoneGate || state === "phone-saving") return;
      var raw = gatePhoneInput.value.trim();
      phoneError.textContent = "";
      gatePhoneInput.removeAttribute("aria-invalid");
      if (!raw) {
        phoneError.textContent = "Please enter your phone number.";
        gatePhoneInput.setAttribute("aria-invalid", "true");
        announce(phoneError.textContent);
        gatePhoneInput.focus();
        return;
      }
      var normalized = normalizePhone(raw);
      if (!normalized) {
        phoneError.textContent =
          "Please enter a valid 10-digit Indian mobile number.";
        gatePhoneInput.setAttribute("aria-invalid", "true");
        announce(phoneError.textContent);
        gatePhoneInput.focus();
        return;
      }
      setState("phone-saving");
      phoneContinueBtn.disabled = true;
      phoneContinueBtn.textContent = "Saving...";
      var gate = phoneGate;
      Promise.resolve()
        .then(function () { return gate.onSubmit(normalized); })
        .then(function (ok) {
          if (ok === false) throw new Error("phone not saved");
          phoneGate = null;
          close();
        }, function () {
          setState("phone");
          phoneContinueBtn.disabled = false;
          phoneContinueBtn.textContent = "Continue";
          phoneError.textContent =
            "We could not save your phone number. " +
            "Please check your connection and try again.";
          announce(phoneError.textContent);
          gatePhoneInput.focus();
        });
    });

    phoneCancelBtn.addEventListener("click", function () {
      if (!phoneGate || state === "phone-saving") return;
      var gate = phoneGate;
      phoneGate = null;
      close();
      if (gate.onCancel) gate.onCancel();
    });

    // Show the phone-collection step. onSubmit(normalizedPhone) must
    // save the phone to the account and resolve true (or reject /
    // resolve false to keep the gate open with an error). The app
    // must not start the workspace or sync until it resolves true.
    function requirePhone(options) {
      options = options || {};
      phoneGate = {
        onSubmit: options.onSubmit || function () { return true; },
        onCancel: options.onCancel || null
      };
      applyMode();
      if (root.parentNode !== document.body) document.body.appendChild(root);
      root.hidden = false;
      welcomeView.hidden = true;
      codeView.hidden = true;
      phoneView.hidden = false;
      setState("phone");
      phoneError.textContent = "";
      gatePhoneInput.removeAttribute("aria-invalid");
      gatePhoneInput.value = ""; // never prefilled: phone privacy
      phoneContinueBtn.disabled = false;
      phoneContinueBtn.textContent = "Continue";
      phoneCancelBtn.hidden = !phoneGate.onCancel;
      announce("Add your phone number to continue.");
      setTimeout(function () { gatePhoneInput.focus(); }, 50);
    }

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

    function open(errorMessage) {
      applyMode();
      if (root.parentNode !== document.body) document.body.appendChild(root);
      root.hidden = false;
      prefillProfile();
      showWelcome();
      if (errorMessage) {
        formError.textContent = errorMessage;
        announce(errorMessage);
      }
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
      requirePhone: requirePhone,
      setMode: setMode,
      getMode: function () { return root.getAttribute("data-mode"); }
    };
  }

  // Indian mobile numbers only: a 10-digit number starting 6-9,
  // with an optional +91 / 91 / 0 prefix and spaces, dashes or
  // brackets anywhere. Returns the normalized +91 form, or null
  // when missing/invalid. A phone number is required for an
  // account, so null always blocks sign-in.
  function normalizePhone(phone) {
    var raw = String(phone == null ? "" : phone).trim();
    if (!raw || !/^\+?[\d\s\-()]+$/.test(raw)) return null;
    var digits = raw.replace(/\D/g, "");
    if (digits.length === 12 && digits.indexOf("91") === 0) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.charAt(0) === "0") {
      digits = digits.slice(1);
    }
    if (!/^[6-9]\d{9}$/.test(digits)) return null;
    return "+91" + digits;
  }

  // After a Google return: a saved, valid phone on the account
  // passes straight through; anything else needs the phone step.
  function phoneGateDecision(savedPhone) {
    var normalized = normalizePhone(savedPhone);
    return normalized
      ? { needsPhone: false, phone: normalized }
      : { needsPhone: true, phone: null };
  }

  global.TechXAuthUI = {
    create: create,
    normalizePhone: normalizePhone,
    phoneGateDecision: phoneGateDecision
  };
})(typeof window !== "undefined" ? window : this);
