/* Tech-X-Ventures account sign-in for PrepPilot.
   One email-code account works in PrepPilot, Pocket, Family Health and
   CodeVault. Signing in is optional: guest mode keeps every feature and
   all existing data on this device exactly as before. */
(function () {
  "use strict";
  var GUEST_KEY = "techx.guest.preppilot";
  var auth = TechXAuth.create({
    projectUrl: "https://bsszivjcccknkutkeoau.supabase.co",
    publishableKey: "sb_publishable_nai9TbGZrLz_az-K4Xc2bA_h_FGR1Oh"
  });

  var statusEl = document.getElementById("techxAccountStatus");
  var buttonEl = document.getElementById("techxAccountBtn");
  var currentSession = null;

  function render(session) {
    currentSession = session || null;
    var email = currentSession && currentSession.user &&
      currentSession.user.email;
    if (statusEl) {
      statusEl.textContent = statusEl.getAttribute("data-account-short")
        ? (email || "Guest")
        : email
        ? "Signed in as " + email
        : "You are using PrepPilot as a guest. Your data stays on this device.";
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
    allowGuest: true,
    onSuccess: function (session) {
      try { localStorage.removeItem(GUEST_KEY); } catch (e) {}
      render(session);
      auth.syncProfile("preppilot"); // user database row, fire-and-forget
      auth.startDataSync("preppilot"); // app data sync
    },
    onGuest: function () {
      try { localStorage.setItem(GUEST_KEY, "1"); } catch (e) {}
      render(null);
    }
  });

  if (buttonEl) {
    buttonEl.addEventListener("click", function () {
      if (currentSession) {
        auth.signOut().then(function () {
          // Stay in the app as a guest; do not reopen the login screen.
          try { localStorage.setItem(GUEST_KEY, "1"); } catch (e) {}
          render(null);
        });
      } else {
        login.open();
      }
    });
  }

  auth.onAuthChange(function (session) { render(session); });

  // Never lock anyone out: a stored session (even one due for refresh)
  // or a previous guest choice goes straight into the app.
  var stored = null;
  try { stored = auth.getSession(); } catch (e) {}
  var guest = false;
  try { guest = !!localStorage.getItem(GUEST_KEY); } catch (e) {}
  render(stored);
  if (!stored && !guest) login.open();
  auth.getValidSession().then(function (session) {
    if (session) {
      render(session);
      auth.syncProfile("preppilot"); // refresh profile on app start
      auth.startDataSync("preppilot"); // app data sync
    }
  });
})();
