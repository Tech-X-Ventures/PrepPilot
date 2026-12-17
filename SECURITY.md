# Security Policy

PrepPilot is a Tech-X-Ventures product. The standalone edition runs entirely
in your browser and stores study data in localStorage on your device. The
optional localhost edition (`server.mjs` / `server-node.mjs`) binds to
127.0.0.1 only and has no login — do not expose it to a network.

## Reporting a vulnerability

Please report security issues privately by email to
**TechXventures@outlook.com** instead of opening a public issue. Include:

- what the issue is and where it is (file, page, or action),
- steps to reproduce it,
- what data or access it could affect.

We will confirm receipt and work on a fix before any public disclosure.
Please do not test against other people's data or devices.

## Supported versions

Only the latest release is supported with security fixes. Please update to
the newest version before reporting an issue.

## Known limitations (by design, stated honestly)

- Backups can be exported password-encrypted (AES-256-GCM, key derived with
  PBKDF2-HMAC-SHA256); the password is never stored, so a forgotten password
  means the backup cannot be recovered. The plain export option is still
  available and is **not encrypted** — anyone with that file can read
  everything in it, so keep plain backups somewhere private.
- The localhost server has no authentication. It is safe only because it
  listens on 127.0.0.1 and rejects non-local Host/Origin requests. Never
  port-forward it or bind it to a LAN address.
