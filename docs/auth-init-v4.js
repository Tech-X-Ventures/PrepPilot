/* Tech-X-Ventures account sign-in for PrepPilot.
   One account works in PrepPilot, Pocket, Family Health, CodeVault
   and DevDeck: continue with Google, or sign in with the 6-digit
   code we email you. A phone
   number is required for an account: the email form asks for it
   before sending the code, and a Google sign-in with no phone
   saved on the account asks for it before the workspace opens.
   Signing in itself is optional: guest mode needs no phone and
   keeps every feature and all existing data exactly as before. */
(function () {
  "use strict";
  // Session-only guest: sign-in shows first on every fresh open; guest choice lasts only this session.
  var GUEST_KEY = "techx.guest.preppilot.session";
  // Phone privacy: delete any account phone number an older
  // version saved on this device; it is never stored or shown.
  try {
    localStorage.removeItem("techx.profile.phone");
    localStorage.removeItem("techx.profile.pendingPhone");
    localStorage.removeItem("techx.profile.name");
    localStorage.removeItem("techx.profile.email");
    localStorage.removeItem("techx.profile.pendingName");
    localStorage.removeItem("techx.profile.pendingEmail");
  } catch (e) {}
  try { localStorage.removeItem("techx.guest.preppilot.v2"); localStorage.removeItem("techx.guest.preppilot"); } catch (e) {}
  // Google returns to this exact address after sign-in.
  var PREPPILOT_URL = "https://tech-x-ventures.github.io/PrepPilot/";
  var auth = TechXAuth.create({
    projectUrl: "https://bsszivjcccknkutkeoau.supabase.co",
    publishableKey: "sb_publishable_nai9TbGZrLz_az-K4Xc2bA_h_FGR1Oh",
storageKey: "techx.auth.session.preppilot.v1",
  });

  var statusEl = document.getElementById("techxAccountStatus");
  var buttonEl = document.getElementById("techxAccountBtn");
  var currentSession = null;
  var phoneSaved = false; // account status shows words, never digits

  function render(session) {
    currentSession = session || null;
    if (!currentSession) phoneSaved = false;
    var email = currentSession && currentSession.user &&
      currentSession.user.email;
    var name = currentSession && currentSession.user &&
      currentSession.user.name;
    if (statusEl) {
      statusEl.textContent = statusEl.getAttribute("data-account-short")
        ? (email || "Not signed in")
        : email
        ? "Signed in as " + (name ? name + " (" + email + ")" : email) +
          (phoneSaved ? " · Phone saved" : "")
        : "Sign in to continue. Your data stays private to your account.";
    }
    if (buttonEl) {
      buttonEl.textContent = email ? "Sign out" : "Sign in";
      buttonEl.title = email
        ? "Signed in as " + email
        : "Sign in with your Tech-X-Ventures account";
    }
  }

  var login = TechXAuthUI.create({
    auth: auth,
    theme: "preppilot",
    mode: "auto",
    appName: "PrepPilot",
    logoText: "P",
    tagline: "Your AI Study Copilot",
    allowGuest: false,
    googleRedirectUrl: PREPPILOT_URL,
    onSuccess: function (session) {
      phoneSaved = true; // phone was typed in the sign-in form
      try { sessionStorage.removeItem(GUEST_KEY); } catch (e) {}
      rememberProfileOwner(session);
      render(session);
      auth.syncProfile("preppilot"); // user database row, fire-and-forget
      auth.startDataSync("preppilot"); // app data sync
    },
    onGuest: function () {
      try { sessionStorage.setItem(GUEST_KEY, "1"); } catch (e) {}
      render(null);
    }
  });

  if (buttonEl) {
    buttonEl.addEventListener("click", function () {
      if (currentSession) {
        auth.signOut().then(function () {
          // Sign-in page shows again after sign out.
          try { sessionStorage.removeItem(GUEST_KEY); } catch (e) {}
          render(null);
          login.open(); // sign-in page shows again after sign out
        });
      } else {
        login.open();
      }
    });
  }

  auth.onAuthChange(function (session) { render(session); });

  // The name/phone saved on this device belong to one account.
  // Record which account that is, so a different account signing
  // in here never inherits or uploads them (see syncProfile).
  function rememberProfileOwner(session) {
    try {
      if (session && session.user && session.user.id) {
        localStorage.setItem("techx.profile.owner", session.user.id);
      }
    } catch (e) {}
  }

  // Google return gate: the workspace and sync start only once the
  // account has a valid phone number. A saved phone passes with no
  // extra step; otherwise the phone step (same login design) must
  // be completed and saved to the account first. Signing out from
  // that step continues as a guest, with no phone asked.
  function startAfterPhoneCheck(session, prefillPhone) {
    auth.getProfile("preppilot").then(function (profile) {
      var decision = TechXAuthUI.phoneGateDecision(
        profile && profile.phone);
      if (!decision.needsPhone) {
        if (auth.setPendingPhone) auth.setPendingPhone(decision.phone);
        startSignedIn(session);
        return;
      }
      login.requirePhone({
        prefill: prefillPhone || "",
        onSubmit: function (phone) {
          if (auth.setPendingPhone) auth.setPendingPhone(phone);
          try {
            if (session.user && session.user.id) {
              localStorage.setItem("techx.profile.owner", session.user.id);
            }
          } catch (e) {}
          return auth.syncProfile("preppilot", { requirePhone: true })
            .then(function (saved) {
              if (saved) startSignedIn(session);
              return saved;
            });
        },
        onCancel: function () {
          auth.signOut().then(function () {
            try { sessionStorage.removeItem(GUEST_KEY); } catch (e) {}
            render(null);
            login.open(); // sign-in page shows again after sign out
          });
        }
      });
    });
  }

  function startSignedIn(session) {
    phoneSaved = true;
    rememberProfileOwner(session);
    render(session);
    auth.syncProfile("preppilot"); // profile row, fire-and-forget
    auth.startDataSync("preppilot"); // app data sync (isolation-guarded)
  }

  function clearReturnHash() {
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch (e) {}
  }

  // Never lock anyone out: a stored session (even one due for refresh)
  // or a previous guest choice goes straight into the app. A Google
  // return is consumed first, so the login screen never flashes for
  // a sign-in that is already complete.
  var stored = null;
  try { stored = auth.getSession(); } catch (e) {}
  try { sessionStorage.removeItem(GUEST_KEY); } catch (e) {}
  render(stored);
  var returningFromGoogle = /[#&](access_token|error)=/.test(location.hash || "");
  if (!stored && !returningFromGoogle) login.open();
  document.body.classList.remove('techx-booting'); var _b=document.getElementById('techx-boot'); if(_b)_b.remove(); // techxBootDone

  var googleReturnHandled = false;
  auth.consumeOAuthReturn().then(function (result) {
    if (result && result.error) {
      clearReturnHash();
      render(stored);
      login.open("Google sign-in did not complete. Please try again, " +
        "or sign in with the 6-digit code we email you.");
      return null;
    }
    if (result && result.session) {
      clearReturnHash();
      var session = result.session;
      var user = session.user || {};
      // Google profile name follows the account. If a different
      // account used this device before, its saved phone is dropped
      // so it can never attach to this account; the data-sync
      // isolation guard likewise starts this user from their own
      // account data (fresh if they are new), never the previous
      // user's study space.
      var prefillPhone = ""; // phone privacy: gate never prefilled
      try {
        localStorage.removeItem("techx.profile.phone");
        // Name privacy: the Google name stays on the account
        // session only; it is never saved on this device.
        localStorage.removeItem("techx.profile.name");
        localStorage.removeItem("techx.profile.email");
        sessionStorage.removeItem(GUEST_KEY);
      } catch (e) {}
      googleReturnHandled = true;
      startAfterPhoneCheck(session, prefillPhone);
      return session;
    }
    return auth.getValidSession();
  }).then(function (session) {
    // Plain app-start restore (the Google return was started above).
    if (session && !googleReturnHandled) startSignedIn(session);
  });
})();
