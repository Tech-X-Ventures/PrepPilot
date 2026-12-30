/*
 * Tech-X-Ventures shared sign-in client (email code + Google).
 * Vanilla JS, no dependencies, no build step. Plain <script> tag;
 * works on github.io and from file:// inside the Android WebView wrapper.
 *
 * Talks to the account service Auth REST API directly with fetch.
 * Only the publishable key is used here (public by design).
 * There is no fake/demo OTP path in this file: a code only verifies
 * if the account service server accepts it. Tokens are never logged.
 *
 * Usage:
 *   var auth = TechXAuth.create({
 *     projectUrl: "https://<ref>.supabase.co",
 *     publishableKey: "sb_publishable_..."
 *   });
 *   auth.sendOtp("user@example.com");
 *   auth.verifyOtp("user@example.com", "123456").then(function (session) {});
 */
(function (global) {
  "use strict";

  var DEFAULT_STORAGE_KEY = "techx.auth.session.v1";
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function TechXAuthError(code, message, status) {
    var err = new Error(message);
    err.name = "TechXAuthError";
    err.code = code; // invalid_email | invalid_code | expired_code |
                     // rate_limited | network | server | no_session
    err.status = status || null;
    return err;
  }

  function nowSeconds() {
    return Math.floor(Date.now() / 1000);
  }

  function create(config) {
    if (!config || !config.projectUrl || !config.publishableKey) {
      throw new Error("TechXAuth.create needs { projectUrl, publishableKey }");
    }
    var baseUrl = String(config.projectUrl).replace(/\/+$/, "");
    var publishableKey = String(config.publishableKey);
    var storageKey = config.storageKey || DEFAULT_STORAGE_KEY;
    var fetchImpl = config.fetch || (typeof fetch !== "undefined" ? fetch : null);
    var storage = config.storage || defaultStorage();
    var listeners = [];
    var dataSyncs = {}; // appName -> sync controller, one per app

    function defaultStorage() {
      try {
        return global.localStorage || null;
      } catch (e) {
        return null; // storage blocked; session lives in memory only
      }
    }

    var memorySession = null;

    // Phone privacy (30 Dec 2026): the account phone number is
    // never stored on this device and never shown. It lives only
    // in memory between the sign-in form / phone step and the
    // profile sync that saves it to the account. Any number an
    // older version saved on this device is deleted on load.
    var pendingPhone = "";
    var pendingName = "";
    try {
      if (storage) {
        storage.removeItem("techx.profile.phone");
        storage.removeItem("techx.profile.pendingPhone");
        storage.removeItem("techx.profile.name");
        storage.removeItem("techx.profile.email");
        storage.removeItem("techx.profile.pendingName");
        storage.removeItem("techx.profile.pendingEmail");
      }
    } catch (e) {}
    function setPendingPhone(phone) {
      pendingPhone = phone ? String(phone).trim() : "";
    }
    // Name privacy (30 Dec 2026): like the phone, the typed name
    // lives only in memory until profile sync; it is never saved
    // on this device or prefilled before sign-in.
    function setPendingName(name) {
      pendingName = name ? String(name).trim() : "";
    }

    function readStoredSession() {
      if (memorySession) return memorySession;
      if (!storage) return null;
      try {
        var raw = storage.getItem(storageKey);
        if (!raw) return null;
        var parsed = JSON.parse(raw);
        if (!parsed || !parsed.accessToken || !parsed.refreshToken) return null;
        memorySession = parsed;
        return parsed;
      } catch (e) {
        return null;
      }
    }

    function storeSession(session) {
      memorySession = session;
      if (storage) {
        try {
          if (session) storage.setItem(storageKey, JSON.stringify(session));
          else storage.removeItem(storageKey);
        } catch (e) { /* quota/blocked: keep in-memory copy */ }
      }
      listeners.slice().forEach(function (fn) {
        try { fn(session); } catch (e) { /* listener errors stay local */ }
      });
    }

    function sessionFromResponse(data) {
      var expiresAt = data.expires_at ||
        (data.expires_in ? nowSeconds() + data.expires_in : null);
      var meta = (data.user && data.user.user_metadata) || {};
      return {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: expiresAt, // epoch seconds, may be null
        tokenType: data.token_type || "bearer",
        user: data.user
          ? { id: data.user.id || null, email: data.user.email || null,
              name: meta.full_name || meta.name || meta.user_name || null,
              userName: meta.user_name || null }
          : null
      };
    }

    function isExpired(session, skewSeconds) {
      if (!session || !session.expiresAt) return false;
      return session.expiresAt - (skewSeconds || 0) <= nowSeconds();
    }

    function mapError(status, data, context) {
      var serverMsg = (data && (data.msg || data.message || data.error_description)) || "";
      var errorCode = (data && (data.error_code || data.code)) || "";
      var haystack = (errorCode + " " + serverMsg).toLowerCase();

      if (status === 429 || haystack.indexOf("rate_limit") !== -1 ||
          haystack.indexOf("rate limit") !== -1 ||
          haystack.indexOf("too many") !== -1) {
        return TechXAuthError("rate_limited",
          "Too many attempts. Please wait a little and try again.", status);
      }
      if (context === "verify") {
        // The account service's message for a wrong code is "Token has expired or is
        // invalid", so trust error_code first and only treat a bare
        // "expired" message (without "invalid") as expiry.
        if (errorCode.indexOf("expired") !== -1 ||
            (serverMsg.toLowerCase().indexOf("expired") !== -1 &&
             serverMsg.toLowerCase().indexOf("invalid") === -1)) {
          return TechXAuthError("expired_code",
            "That code has expired. Request a new code and try again.", status);
        }
        if (status === 400 || status === 401 || status === 403 ||
            haystack.indexOf("invalid") !== -1 ||
            haystack.indexOf("otp") !== -1 ||
            haystack.indexOf("token") !== -1) {
          return TechXAuthError("invalid_code",
            "That code isn't right.", status);
        }
      }
      if (context === "send" &&
          (haystack.indexOf("invalid") !== -1 && haystack.indexOf("email") !== -1 ||
           errorCode === "email_address_invalid" ||
           errorCode === "validation_failed")) {
        return TechXAuthError("invalid_email",
          "That email address doesn't look valid.", status);
      }
      return TechXAuthError("server",
        serverMsg || "Something went wrong. Please try again.", status);
    }

    function request(path, options, context) {
      if (!fetchImpl) {
        return Promise.reject(TechXAuthError("network",
          "This device cannot make network requests."));
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return Promise.reject(TechXAuthError("network",
          "You appear to be offline. Check your connection and try again."));
      }
      var headers = {
        "apikey": publishableKey,
        "Authorization": "Bearer " + (options.bearer || publishableKey),
        "Content-Type": "application/json"
      };
      return fetchImpl(baseUrl + path, {
        method: options.method || "POST",
        headers: headers,
        body: options.body ? JSON.stringify(options.body) : undefined
      }).then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          if (text) {
            try { data = JSON.parse(text); } catch (e) { data = null; }
          }
          if (!res.ok) throw mapError(res.status, data, context);
          return data || {};
        });
      }, function () {
        // fetch rejected: offline, DNS, CORS or connection failure.
        throw TechXAuthError("network",
          "Could not reach the sign-in server. Check your connection and try again.");
      });
    }

    function normalizeEmail(email) {
      return String(email || "").trim().toLowerCase();
    }

    function sendOtp(email) {
      var clean = normalizeEmail(email);
      if (!EMAIL_RE.test(clean)) {
        return Promise.reject(TechXAuthError("invalid_email",
          "That email address doesn't look valid."));
      }
      return request("/auth/v1/otp", {
        body: { email: clean, create_user: true }
      }, "send").then(function () {
        return { email: clean };
      });
    }

    function verifyOtp(email, code) {
      var clean = normalizeEmail(email);
      var token = String(code || "").replace(/\D/g, "");
      if (!EMAIL_RE.test(clean)) {
        return Promise.reject(TechXAuthError("invalid_email",
          "That email address doesn't look valid."));
      }
      if (token.length !== 6) {
        return Promise.reject(TechXAuthError("invalid_code",
          "Enter the 6-digit code from your email."));
      }
      return request("/auth/v1/verify", {
        body: { type: "email", email: clean, token: token }
      }, "verify").then(function (data) {
        if (!data.access_token || !data.refresh_token) {
          throw TechXAuthError("server",
            "Sign-in did not complete. Please try again.");
        }
        var session = sessionFromResponse(data);
        storeSession(session);
        return session;
      });
    }

    /* ---- Google sign-in (OAuth redirect) ----
       The return hash carries the session; consumeOAuthReturn turns
       it into the same stored session the email code creates. No
       provider token is kept: PrepPilot only needs the account. */
    var OAUTH_INTENT_KEY = "techx.oauth.intent.v1";

    function googleOAuthUrl(redirectTo) {
      return baseUrl + "/auth/v1/authorize?provider=google" +
        "&redirect_to=" + encodeURIComponent(redirectTo);
    }

    // Starts the Google sign-in redirect. The intent is recorded so
    // the return handler knows which provider came back.
    function signInWithGoogle(redirectTo, navigate) {
      try {
        if (storage) storage.setItem(OAUTH_INTENT_KEY, "google-login");
      } catch (e) {}
      var url = googleOAuthUrl(redirectTo);
      if (navigate) { navigate(url); return url; }
      if (typeof global.location !== "undefined") global.location.href = url;
      return url;
    }

    function parseHashParams(hash) {
      var out = {};
      String(hash || "").replace(/^#/, "").split("&").forEach(function (pair) {
        if (!pair) return;
        var i = pair.indexOf("=");
        var k = decodeURIComponent(i === -1 ? pair : pair.slice(0, i));
        out[k] = i === -1 ? "" : decodeURIComponent(pair.slice(i + 1).replace(/\+/g, " "));
      });
      return out;
    }

    // On return from Google, the account service redirects back with
    // the session in the URL hash. Consume it exactly like an email
    // code session and report the intent. Resolves null when the
    // hash carries no OAuth result, { error, intent } when Google
    // sign-in did not complete.
    function consumeOAuthReturn(hash) {
      var params = parseHashParams(
        hash !== undefined ? hash :
        (typeof global.location !== "undefined" ? global.location.hash : ""));
      var intent = null;
      try {
        if (storage) {
          intent = storage.getItem(OAUTH_INTENT_KEY);
          storage.removeItem(OAUTH_INTENT_KEY);
        }
      } catch (e) {}
      if (params.error || params.error_description) {
        return Promise.resolve({ error: params.error_description || params.error,
                                 intent: intent });
      }
      if (!params.access_token || !params.refresh_token) {
        return Promise.resolve(null);
      }
      var session = sessionFromResponse({
        access_token: params.access_token,
        refresh_token: params.refresh_token,
        expires_in: params.expires_in ? Number(params.expires_in) : null,
        expires_at: params.expires_at ? Number(params.expires_at) : null,
        token_type: params.token_type || "bearer",
        user: null
      });
      storeSession(session);
      // Fill in the user (id, email, Google profile name).
      return request("/auth/v1/user", {
        method: "GET", bearer: session.accessToken
      }, "user").then(function (user) {
        var meta = (user && user.user_metadata) || {};
        session.user = {
          id: user.id || null, email: user.email || null,
          name: meta.full_name || meta.name || meta.user_name || null,
          userName: meta.user_name || null
        };
        storeSession(session);
        return { session: session, intent: intent };
      }, function () {
        return { session: session, intent: intent };
      });
    }

    function getSession() {
      return readStoredSession();
    }

    function refreshSession() {
      var session = readStoredSession();
      if (!session || !session.refreshToken) {
        return Promise.reject(TechXAuthError("no_session",
          "You are not signed in."));
      }
      return request("/auth/v1/token?grant_type=refresh_token", {
        body: { refresh_token: session.refreshToken }
      }, "refresh").then(function (data) {
        if (!data.access_token || !data.refresh_token) {
          throw TechXAuthError("server",
            "Your session could not be refreshed. Please sign in again.");
        }
        var next = sessionFromResponse(data);
        if (!next.user && session.user) next.user = session.user;
        storeSession(next);
        return next;
      }, function (err) {
        // A rejected refresh token means the session is gone for good.
        if (err && (err.status === 400 || err.status === 401)) {
          storeSession(null);
        }
        throw err;
      });
    }

    // Session that is safe to use right now: refreshes first if the
    // access token is expired or about to expire (60s skew).
    function getValidSession() {
      var session = readStoredSession();
      if (!session) return Promise.resolve(null);
      if (!isExpired(session, 60)) return Promise.resolve(session);
      return refreshSession().catch(function () { return null; });
    }

    function signOut() {
      var session = readStoredSession();
      // Stop every data-sync watcher BEFORE clearing the session, so
      // no interval/pagehide push can fire for the signed-out user.
      // Local app data stays for guest use; the techx.sync.<app>.owner
      // marker stays too, so a different user signing in next cannot
      // inherit (or upload) this user's local data. See startDataSync.
      Object.keys(dataSyncs).forEach(function (app) {
        try { dataSyncs[app].stop(); } catch (e) {}
      });
      pendingPhone = "";
      pendingName = "";
      storeSession(null); // local sign-out always succeeds
      if (!session || !session.accessToken) {
        return Promise.resolve({ remoteOk: false });
      }
      return request("/auth/v1/logout", {
        bearer: session.accessToken
      }, "logout").then(function () {
        return { remoteOk: true };
      }, function () {
        return { remoteOk: false };
      });
    }

    function onAuthChange(fn) {
      listeners.push(fn);
      return function unsubscribe() {
        listeners = listeners.filter(function (f) { return f !== fn; });
      };
    }

    // Phase 1 user database: upsert this user's profile row
    // so the account shows up in the database on login and the profile
    // follows the user across apps/devices. Fire-and-forget: never
    // throws, resolves true/false. first_app/login_count/created_at
    // are deliberately not sent, so table defaults apply on first
    // insert and later logins only update the fields sent here.
    // Per-app profile row (public.app_profiles, one row per
    // user+app): login in this app updates only this app's
    // name/phone/last_login, never another app's row. The legacy
    // shared profiles row is still written for backward
    // compatibility and phone prefill; per-app truth is here.
    // login_count is left at its default (no safe increment
    // without a server function; a client read-modify-write
    // would race across devices).
    function upsertAppProfile(session, appName, fields) {
      if (!appName || !session || !session.accessToken ||
          !session.user || !session.user.id || !fetchImpl) {
        return Promise.resolve(false);
      }
      var payload = {
        user_id: session.user.id,
        app: appName,
        email: fields.email || session.user.email || "",
        last_login_at: fields.last_login_at ||
          new Date().toISOString()
      };
      if (fields.name) payload.name = fields.name;
      if (fields.phone) payload.phone = fields.phone;
      return fetchImpl(
        baseUrl + "/rest/v1/app_profiles?on_conflict=user_id,app", {
          method: "POST",
          headers: {
            "apikey": publishableKey,
            "Authorization": "Bearer " + session.accessToken,
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation"
          },
          body: JSON.stringify(payload)
        }).then(function (res) { return !!(res && res.ok); },
          function () { return false; });
    }
    function fetchProfileRow(session, path) {
      return fetchImpl(baseUrl + path, {
        method: "GET",
        headers: {
          "apikey": publishableKey,
          "Authorization": "Bearer " + session.accessToken
        }
      }).then(function (res) {
        if (!res || !res.ok) return null;
        return res.text().then(function (text) {
          try {
            var rows = text ? JSON.parse(text) : null;
            return (rows && rows.length) ? rows[0] : null;
          } catch (e) { return null; }
        }, function () { return null; });
      }, function () { return null; });
    }

    function syncProfile(appName, options) {
      var requirePhone = !!(options && options.requirePhone);
      var session = readStoredSession();
      if (!session || !session.accessToken || !session.user ||
          !session.user.id || !fetchImpl) {
        return Promise.resolve(false);
      }
      var email = session.user.email || "";
      // Name/phone come from the sign-in form (auth-ui.js saves them
      // to techx.profile.* on this device). Name is required there;
      // the email prefix is only a fallback for sessions created
      // before the name field existed. A phone number is required
      // for the account (26 Dec 2026): the email form validates it
      // before the code is sent and the Google flow collects it
      // after the return when the account has none saved.
      function storedProfile(key) {
        try {
          var v = storage && storage.getItem(key);
          return v ? String(v).trim() : "";
        } catch (e) { return ""; }
      }
      var body = {
        id: session.user.id,
        email: email,
        last_app: appName || null,
        last_login_at: new Date().toISOString()
      };
      // Only send name/phone when this device actually has them:
      // a blank value must never erase what another device saved.
      // Isolation guard: name/phone saved on this device belong to
      // the account recorded in techx.profile.owner. A different
      // account signing in here (for example with Google) must
      // never inherit or upload the previous account's name/phone;
      // its own Google profile name is used instead. No recorded
      // owner means the values were just typed in the sign-in form
      // for this sign-in, so they belong to this account.
      var profileOwner = storedProfile("techx.profile.owner");
      var profileIsOwn = !profileOwner || profileOwner === session.user.id;
      var storedName = pendingName; // memory only, never device storage
      var googleName = (session.user.name || "").trim();
      if (googleName) body.name = googleName;
      else if (storedName) body.name = storedName;
      // Phone comes only from memory (just typed / just
      // confirmed on the account), never from device storage.
      if (pendingPhone) body.phone = pendingPhone;
      function post(payload) {
        return fetchImpl(baseUrl + "/rest/v1/profiles", {
          method: "POST",
          headers: {
            "apikey": publishableKey,
            "Authorization": "Bearer " + session.accessToken,
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation"
          },
          body: JSON.stringify(payload)
        });
      }
      return Promise.all([post(body).then(function (res) {
        if (res && res.ok) {
          if (!requirePhone) return true;
          // The phone gate may only open once the phone is really
          // saved on the account, so confirm the returned row.
          if (!body.phone) return false;
          return res.text().then(function (text) {
            try {
              var rows = text ? JSON.parse(text) : null;
              return !!(rows && rows[0] && rows[0].phone);
            } catch (e) { return false; }
          }, function () { return false; });
        }
        if (requirePhone) return false; // never drop the phone
        // Until the profiles phone update has been run, the phone
        // column does not exist and the server rejects the whole
        // upsert. Retry once without phone so the profile row still
        // lands; phone starts saving once the column exists.
        var retry = {};
        Object.keys(body).forEach(function (k) {
          if (k !== "phone") retry[k] = body[k];
        });
        return post(retry).then(function (res2) {
          return !!(res2 && res2.ok);
        }, function () { return false; });
      }, function () {
        return false;
      }), upsertAppProfile(session, appName, body)]).then(function (results) { return results[0] || results[1]; });
    }

    // Read this user's profile row (own row only, enforced by RLS).
    // Resolves the row object or null; never throws.
    // Read this user's profile for THIS app first
    // (app_profiles row for appName); fall back to the legacy
    // shared profiles row only to prefill name/phone, then save
    // those into this app's own row so the phone step is not
    // asked again. Resolves row or null; never throws.
    function getProfile(appName) {
      var session = readStoredSession();
      if (!session || !session.accessToken || !session.user ||
          !session.user.id || !fetchImpl) {
        return Promise.resolve(null);
      }
      var uid = encodeURIComponent(session.user.id);
      var legacy = function () {
        return fetchProfileRow(session,
          "/rest/v1/profiles?id=eq." + uid + "&select=*");
      };
      if (!appName) return legacy();
      return fetchProfileRow(session,
        "/rest/v1/app_profiles?user_id=eq." + uid +
          "&app=eq." + encodeURIComponent(appName) + "&select=*"
      ).then(function (row) {
        if (row && row.phone) { row.id = row.user_id; return row; }
        return legacy().then(function (old) {
          if (!old) { if (row) row.id = row.user_id; return row; }
          var merged = row || {};
          merged.id = session.user.id;
          merged.user_id = session.user.id;
          merged.app = appName;
          merged.email = merged.email || old.email;
          merged.name = merged.name || old.name;
          merged.phone = merged.phone || old.phone;
          if (merged.name || merged.phone) {
            upsertAppProfile(session, appName, merged);
          }
          return merged;
        });
      });
    }

    // Phase 2 app data sync: one app-data row per (user, app)
    // holding a snapshot of this app's localStorage data as jsonb.
    // On start (signed in): if the cloud row is newer than what this
    // device last pulled, cloud values are written into localStorage
    // and the page reloads once so the app re-reads its data. If
    // there is no cloud row yet, existing local (guest) data is
    // uploaded, so first login keeps everything. After that, local
    // changes are pushed when they differ from the last synced
    // snapshot: checked every 10s, when the page is hidden, and on
    // pagehide. Conflict rule is last-write-wins (whole snapshot).
    // Fire-and-forget throughout: never throws, never logs tokens.
    // Returns a stop() function; stop.ready resolves when the
    // initial pull/push has finished (used by tests).
    // Shared-device guard: techx.sync.<app>.owner records whose local
    // data this is. A different user signing in never uploads the
    // previous user's snapshot: cloud is pulled first, local snapshot
    // keys are cleared, and the new user starts from their cloud row
    // (or clean). Same user re-login keeps everything.

    function isSyncExcludedKey(key) {
      return key === storageKey ||
        key.indexOf("techx.auth.") === 0 ||
        key.indexOf("techx.guest.") === 0 ||
        key.indexOf("techx.oauth.") === 0 ||
        key.indexOf("techx.profile.") === 0 ||
        key.indexOf("techx.sync.") === 0;
    }

    // PrepPilot copy only: snapshot ONLY this app's own keys
    // ("preppilot*"; the app state key is "preppilot-standalone-v2").
    // All Tech-X-Ventures websites share one origin, so an unscoped
    // snapshot would pull other products' data into this app's
    // account row — and the new-owner clear would delete other
    // products' local data on a shared device. Scoping keeps every
    // product's data separate and a new user starts fresh.
    function isAppDataKey(key) {
      return key.indexOf("preppilot") === 0;
    }

    function snapshotLocalData() {
      var out = {};
      if (!storage || typeof storage.key !== "function") return out;
      try {
        for (var i = 0; i < storage.length; i++) {
          var key = storage.key(i);
          if (!key || isSyncExcludedKey(key) || !isAppDataKey(key)) continue;
          var value = storage.getItem(key);
          if (value !== null && value !== undefined) out[key] = String(value);
        }
      } catch (e) { /* storage blocked mid-read: return what we have */ }
      return out;
    }

    function canonicalData(data) {
      // Stable string form (sorted keys) for change comparison.
      var keys = Object.keys(data || {}).sort();
      var parts = [];
      keys.forEach(function (k) { parts.push(k + "\u0000" + data[k]); });
      return parts.join("\u0001");
    }

    function startDataSync(appName) {
      var app = String(appName || "");
      var noop = function () {};
      noop.ready = Promise.resolve(false);
      if (!app || !fetchImpl || !storage) return noop;
      if (dataSyncs[app] && !dataSyncs[app].stopped) {
        return dataSyncs[app].stop; // already running for this app
      }

      var doc = config.document ||
        (typeof document !== "undefined" ? document : null);
      var sessionStore = config.sessionStorage || null;
      if (!sessionStore) {
        try { sessionStore = global.sessionStorage || null; } catch (e) {}
      }
      var setIntervalImpl = config.setInterval ||
        (typeof setInterval !== "undefined" ? setInterval : null);
      var clearIntervalImpl = config.clearInterval ||
        (typeof clearInterval !== "undefined" ? clearInterval : null);
      var reloadImpl = config.reload || function () {
        try { if (global.location) global.location.reload(); } catch (e) {}
      };

      var ctrl = {
        stopped: false,
        ownerId: null,
        lastSynced: null, // canonical string of last pushed/pulled data
        pushing: false,
        pushQueued: false,
        pullApplied: false, // cloud pulled this page life: never push before reload
        timer: null,
        stop: null
      };

      function markerKey(userId, field) {
        // Per-user markers: a shared device must not let one user's
        // pull state block or fake another user's sync.
        return "techx.sync." + app + "." + userId + "." + field;
      }
      function getMarker(userId, field) {
        try { return storage.getItem(markerKey(userId, field)); }
        catch (e) { return null; }
      }
      function setMarker(userId, field, value) {
        try { storage.setItem(markerKey(userId, field), String(value)); }
        catch (e) {}
      }
      function ownerKey() { return "techx.sync." + app + ".owner"; }
      function getOwner() {
        try { return storage.getItem(ownerKey()); } catch (e) { return null; }
      }
      function setOwner(userId) {
        try { storage.setItem(ownerKey(), String(userId)); } catch (e) {}
      }
      // Remove this app's snapshot keys and sync markers (techx.*
      // account/guest/profile keys are never snapshot keys, so they
      // survive), then record the new owner.
      function clearSnapshotForNewOwner(userId) {
        Object.keys(snapshotLocalData()).forEach(function (k) {
          try { storage.removeItem(k); } catch (e) {}
        });
        var prefix = "techx.sync." + app + ".";
        var stale = [];
        try {
          for (var i = 0; i < storage.length; i++) {
            var key = storage.key(i);
            if (key && key.indexOf(prefix) === 0) stale.push(key);
          }
        } catch (e) {}
        stale.forEach(function (k) {
          try { storage.removeItem(k); } catch (e) {}
        });
        setOwner(userId);
      }
      function reloadOnce(guardKey, guardValue) {
        var already = null;
        try {
          already = sessionStore && sessionStore.getItem(guardKey);
        } catch (e) {}
        if (already === String(guardValue)) return;
        try {
          if (sessionStore) sessionStore.setItem(guardKey, String(guardValue));
        } catch (e) {}
        reloadImpl();
      }

      function restHeaders(session, prefer) {
        var headers = {
          "apikey": publishableKey,
          "Authorization": "Bearer " + session.accessToken,
          "Content-Type": "application/json"
        };
        if (prefer) headers["Prefer"] = prefer;
        return headers;
      }

      function pushSnapshot(snapshot) {
        if (ctrl.stopped || ctrl.pushing) {
          if (ctrl.pushing) ctrl.pushQueued = true;
          return Promise.resolve(false);
        }
        ctrl.pushing = true;
        return getValidSession().then(function (session) {
          if (ctrl.stopped) return false; // signed out mid-push
          if (!session || !session.user || !session.user.id) return false;
          if (ctrl.ownerId && session.user.id !== ctrl.ownerId) return false;
          var body = {
            user_id: session.user.id,
            app: app,
            data: snapshot,
            updated_at: new Date().toISOString()
          };
          return fetchImpl(baseUrl + "/rest/v1/app_data", {
            method: "POST",
            headers: restHeaders(session,
              "resolution=merge-duplicates,return=representation"),
            body: JSON.stringify(body),
            keepalive: true // let pagehide pushes finish
          }).then(function (res) {
            if (!res || !res.ok) return false;
            return res.text().then(function (text) {
              var updatedAt = body.updated_at;
              try {
                var rows = text ? JSON.parse(text) : null;
                if (rows && rows[0] && rows[0].updated_at) {
                  updatedAt = rows[0].updated_at;
                }
              } catch (e) {}
              ctrl.ownerId = session.user.id;
              ctrl.lastSynced = canonicalData(snapshot);
              setOwner(session.user.id);
              setMarker(session.user.id, "pulledAt", updatedAt);
              setMarker(session.user.id, "syncedHash", canonicalData(snapshot));
              return true;
            }, function () { return false; });
          }, function () { return false; });
        }).catch(function () { return false; }).then(function (ok) {
          ctrl.pushing = false;
          if (ctrl.pushQueued && !ctrl.stopped) {
            ctrl.pushQueued = false;
            checkAndPush();
          }
          return ok;
        });
      }

      function checkAndPush() {
        if (ctrl.stopped || ctrl.pullApplied) return Promise.resolve(false);
        var snapshot = snapshotLocalData();
        if (canonicalData(snapshot) === ctrl.lastSynced) {
          return Promise.resolve(false);
        }
        return pushSnapshot(snapshot);
      }

      function onVisibility() {
        if (doc && doc.hidden) checkAndPush();
      }
      function onPageHide() { checkAndPush(); }

      function startWatching() {
        if (ctrl.stopped || ctrl.timer !== null) return;
        if (setIntervalImpl) {
          ctrl.timer = setIntervalImpl(checkAndPush, 10000);
        }
        if (doc && doc.addEventListener) {
          doc.addEventListener("visibilitychange", onVisibility);
        }
        if (global.addEventListener) {
          global.addEventListener("pagehide", onPageHide);
        }
      }

      ctrl.stop = function () {
        ctrl.stopped = true;
        if (ctrl.timer !== null && clearIntervalImpl) {
          clearIntervalImpl(ctrl.timer);
        }
        ctrl.timer = null;
        if (doc && doc.removeEventListener) {
          doc.removeEventListener("visibilitychange", onVisibility);
        }
        if (global.removeEventListener) {
          global.removeEventListener("pagehide", onPageHide);
        }
        if (dataSyncs[app] === ctrl) delete dataSyncs[app];
      };

      ctrl.stop.ready = getValidSession().then(function (session) {
        if (!session || !session.user || !session.user.id) return false;
        ctrl.ownerId = session.user.id;
        var previousOwner = getOwner();
        var ownerDiffers = !!previousOwner &&
          previousOwner !== session.user.id;
        if (!ownerDiffers) setOwner(session.user.id);
        var url = baseUrl + "/rest/v1/app_data?user_id=eq." +
          encodeURIComponent(session.user.id) +
          "&app=eq." + encodeURIComponent(app) +
          "&select=data,updated_at";
        return fetchImpl(url, {
          method: "GET",
          headers: restHeaders(session)
        }).then(function (res) {
          // A failed read is NOT "no cloud row": pushing local data
          // over an unread newer cloud row would lose data, so the
          // caller aborts the initial sync on { error: true }.
          if (!res || !res.ok) return { error: true };
          return res.text().then(function (text) {
            try {
              var rows = text ? JSON.parse(text) : null;
              return (rows && rows.length) ? rows[0] : null;
            } catch (e) { return { error: true }; }
          }, function () { return { error: true }; });
        }, function () { return { error: true }; }).then(function (row) {
          if (ctrl.stopped) return false;
          var local = snapshotLocalData();
          if (row && row.error) {
            if (ownerDiffers) {
              // Cloud unreadable and local data is another user's:
              // clear it rather than risk uploading it to this
              // account on the next watcher tick.
              clearSnapshotForNewOwner(session.user.id);
              ctrl.lastSynced = canonicalData({});
              reloadOnce("techx.sync." + app + ".ownerClearedFor",
                session.user.id);
              return false;
            }
            ctrl.lastSynced = canonicalData(local);
            return false;
          }
          if (!row) {
            if (ownerDiffers) {
              // New user, no cloud data: previous user's local data
              // must NOT upload to this account. Start clean.
              clearSnapshotForNewOwner(session.user.id);
              ctrl.lastSynced = canonicalData({});
              reloadOnce("techx.sync." + app + ".ownerClearedFor",
                session.user.id);
              return true;
            }
            // No cloud row yet: first login uploads existing local
            // (guest) data so nothing is lost. Empty local data
            // uploads nothing; the watcher pushes once data appears.
            ctrl.lastSynced = canonicalData({});
            if (Object.keys(local).length) return pushSnapshot(local);
            return true;
          }
          var cloud = {};
          if (row.data && typeof row.data === "object") {
            Object.keys(row.data).forEach(function (k) {
              if (isSyncExcludedKey(k) || !isAppDataKey(k)) return;
              var v = row.data[k];
              cloud[k] = (typeof v === "string") ? v : JSON.stringify(v);
            });
          }
          var pulledAt = getMarker(session.user.id, "pulledAt");
          var cloudTime = Date.parse(row.updated_at || "") || 0;
          var pulledTime = pulledAt ? (Date.parse(pulledAt) || 0) : 0;
          // Pull whenever cloud differs and local has no unsynced
          // edits. syncedHash records the last synced snapshot; if
          // local still matches it, cloud is the truth regardless
          // of timestamps (a stale marker must never strand a
          // device on empty local data). Legacy devices without a
          // hash also pull: the watcher pushes local edits every
          // 10s, so an unsynced-edit window is tiny.
          var syncedHash = getMarker(session.user.id, "syncedHash");
          var localUnchanged = !syncedHash ||
            canonicalData(local) === syncedHash;
          var cloudIsNewer = ownerDiffers || !pulledAt ||
            cloudTime > pulledTime || localUnchanged;
          if (cloudIsNewer && canonicalData(cloud) !== canonicalData(local)) {
            if (ownerDiffers) {
              // Drop the previous user's local keys first so none of
              // them merge into this user's cloud row.
              clearSnapshotForNewOwner(session.user.id);
            }
            // Apply cloud values. Keys that exist only locally are
            // kept (never deleted) and merge up on the next push.
            Object.keys(cloud).forEach(function (k) {
              try { storage.setItem(k, cloud[k]); } catch (e) {}
            });
            setOwner(session.user.id);
            setMarker(session.user.id, "pulledAt", row.updated_at || "");
            setMarker(session.user.id, "syncedHash", canonicalData(cloud));
            // lastSynced = cloud, so any extra local keys still
            // count as a change and get pushed after the reload.
            ctrl.lastSynced = canonicalData(cloud);
            ctrl.pullApplied = true;
            startWatching();
            // Reload once so the app re-reads restored data; the
            // sessionStorage guard stops any reload loop.
            reloadOnce("techx.sync." + app + ".reloaded", row.updated_at);
            return true;
          }
          if (ownerDiffers) {
            // Cloud equals local by coincidence, but local keys are
            // still the previous user's: clear, keep cloud truth.
            clearSnapshotForNewOwner(session.user.id);
            Object.keys(cloud).forEach(function (k) {
              try { storage.setItem(k, cloud[k]); } catch (e) {}
            });
            setOwner(session.user.id);
            setMarker(session.user.id, "pulledAt", row.updated_at || "");
            setMarker(session.user.id, "syncedHash", canonicalData(cloud));
            ctrl.lastSynced = canonicalData(cloud);
            reloadOnce("techx.sync." + app + ".ownerClearedFor",
              session.user.id);
            return true;
          }
          // Cloud is not newer: local state is the truth. Remember
          // the cloud snapshot so only real local changes push.
          ctrl.lastSynced = canonicalData(cloud);
          if (row.updated_at &&
              canonicalData(local) === canonicalData(cloud)) {
            setMarker(session.user.id, "pulledAt", row.updated_at);
          }
          if (canonicalData(local) !== ctrl.lastSynced) {
            return pushSnapshot(local);
          }
          return true;
        });
      }).catch(function () { return false; }).then(function (ok) {
        startWatching();
        return ok;
      });

      dataSyncs[app] = ctrl;
      return ctrl.stop;
    }

    return {
      sendOtp: sendOtp,
      verifyOtp: verifyOtp,
      signInWithGoogle: signInWithGoogle,
      googleOAuthUrl: googleOAuthUrl,
      consumeOAuthReturn: consumeOAuthReturn,
      getSession: getSession,
      getValidSession: getValidSession,
      refreshSession: refreshSession,
      signOut: signOut,
      onAuthChange: onAuthChange,
      syncProfile: syncProfile,
      setPendingPhone: setPendingPhone,
      setPendingName: setPendingName,
      getProfile: getProfile,
      startDataSync: startDataSync,
      isExpired: function (session) { return isExpired(session || readStoredSession(), 0); }
    };
  }

  var api = { create: create, TechXAuthError: TechXAuthError };

  global.TechXAuth = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api; // allows the local Node test harness
  }
})(typeof window !== "undefined" ? window : this);
