/* Tech-X-Ventures "Download for Android" button.
   The button starts as a link to the newest release page, then this
   script points it straight at the newest Android package and shows
   its version, so the button never goes stale when a new version is
   published. If the check cannot complete, the release-page link
   stays in place. Inside the Android app itself the button is hidden,
   because the visitor is already using the app. */
(function () {
  "use strict";

  var buttons = document.querySelectorAll("[data-techx-download]");
  if (!buttons.length) return;

  var inApp =
    window.location.protocol === "file:" ||
    typeof window.AndroidDownload !== "undefined" ||
    typeof window.AndroidTheme !== "undefined" ||
    /;\s*wv\)/.test(navigator.userAgent || "");
  if (inApp) {
    buttons.forEach(function (button) { button.remove(); });
    return;
  }

  var style = document.createElement("style");
  style.textContent =
    ".techx-download-latest{display:inline-flex;align-items:center;gap:6px;" +
    "padding:6px 11px;border-radius:999px;border:1px solid transparent;" +
    "background:var(--techx-download-bg,#0d4dc8);color:var(--techx-download-fg,#fff);" +
    "font:600 12.5px/1.2 Inter,system-ui,-apple-system,'Segoe UI',sans-serif;" +
    "text-decoration:none;white-space:nowrap;cursor:pointer}" +
    ".techx-download-latest[hidden]{display:none!important}" +
    ".txa-view-welcome .techx-download-latest{display:flex;width:fit-content;margin:16px auto 4px}" +
    ".techx-download-latest:hover{filter:brightness(1.12)}" +
    ".techx-download-latest:focus-visible{outline:2px solid currentColor;outline-offset:2px}" +
    ".techx-download-latest svg{flex:none}" +
    ".techx-download-version{font-weight:500;opacity:.85}" +
    "@media(max-width:760px){.techx-download-version{display:none}}" +
    "@media(max-width:480px){.techx-download-latest{padding:6px 9px;font-size:12px}}";
  document.head.appendChild(style);

  // Login page only: the button starts hidden in the app header and
  // moves into the sign-in dialog's welcome view when that dialog
  // first appears. Signed-in, guest and restored-session visits never
  // open the dialog (or close it), so the button never shows inside
  // the app; opening Sign in again brings it back on the login page.
  function placeOnLoginPage() {
    var welcome = document.querySelector(".txa-view-welcome");
    if (!welcome) return false;
    buttons.forEach(function (button) {
      welcome.appendChild(button);
      button.removeAttribute("hidden");
    });
    return true;
  }
  if (!placeOnLoginPage() && typeof MutationObserver !== "undefined") {
    var loginObserver = new MutationObserver(function () {
      if (placeOnLoginPage()) loginObserver.disconnect();
    });
    loginObserver.observe(document.body, { childList: true, subtree: true });
  }

  var byRepo = {};
  buttons.forEach(function (button) {
    var repo = button.getAttribute("data-techx-download");
    if (!repo) return;
    (byRepo[repo] = byRepo[repo] || []).push(button);
  });

  Object.keys(byRepo).forEach(function (repo) {
    fetch("https://api.github.com/repos/Tech-X-Ventures/" + repo + "/releases/latest", {
      headers: { Accept: "application/vnd.github+json" }
    })
      .then(function (response) {
        if (!response.ok) throw new Error("release check failed");
        return response.json();
      })
      .then(function (release) {
        var assets = release.assets || [];
        var apk = null;
        for (var i = 0; i < assets.length; i++) {
          if (/\.apk$/i.test(assets[i].name || "")) { apk = assets[i]; break; }
        }
        if (!apk || !apk.browser_download_url) return;
        var version = release.tag_name || "";
        byRepo[repo].forEach(function (button) {
          button.href = apk.browser_download_url;
          var label = button.querySelector(".techx-download-version");
          if (label && version) label.textContent = version;
          if (version) {
            button.setAttribute(
              "aria-label",
              "Download for Android, latest version " + version
            );
          }
        });
        if (version) {
          document
            .querySelectorAll('[data-techx-version-for="' + repo + '"]')
            .forEach(function (el) {
              el.textContent = "Status: Live • " + version;
            });
        }
      })
      .catch(function () {
        /* Keep the release-page link already on the button. */
      });
  });
})();
