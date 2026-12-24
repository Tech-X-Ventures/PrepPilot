/* Tech-X-Ventures "Download latest version" button.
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
    "background:var(--techx-download-bg,#111827);color:var(--techx-download-fg,#fff);" +
    "font:600 12.5px/1.2 Inter,system-ui,-apple-system,'Segoe UI',sans-serif;" +
    "text-decoration:none;white-space:nowrap;cursor:pointer}" +
    ".techx-download-latest:hover{filter:brightness(1.12)}" +
    ".techx-download-latest:focus-visible{outline:2px solid currentColor;outline-offset:2px}" +
    ".techx-download-latest svg{flex:none}" +
    ".techx-download-version{font-weight:500;opacity:.85}" +
    "@media(max-width:760px){.techx-download-version{display:none}}" +
    "@media(max-width:480px){.techx-download-latest{padding:6px 9px;font-size:12px}}";
  document.head.appendChild(style);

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
          if (label && version) label.textContent = "Android · " + version;
          if (version) {
            button.setAttribute(
              "aria-label",
              "Download latest version " + version + " for Android"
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
