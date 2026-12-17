# Self-hosted vendor libraries

These files are served from this repository (same origin as the app) instead
of a CDN, so the standalone app in `../index.html` never loads third-party
script. They are lazy-loaded only when a PDF or .docx file is opened.
Do not edit them by hand — replace them wholesale when updating, and update
the versions and hashes below in the same commit. `tests/security.test.mjs`
pins these hashes and will fail if a file changes without this record being
updated on purpose.

| File | Library | Version | Size (bytes) | SHA-256 |
| --- | --- | --- | --- | --- |
| `pdf.min.mjs` | pdf.js (Mozilla) | 6.4.299 | 458904 | `57456c8e0c81e46be31174b499ef77f2b9f5ee46d04412ba627320a36755d4c2` |
| `pdf.worker.min.mjs` | pdf.js worker (Mozilla) | 6.4.299 | 1264342 | `9536359f1b8367850d485731ca1d5e45c159a7b7a0912325e539937aa21ceb18` |
| `mammoth.browser.min.js` | mammoth (Michael Williamson) | 1.13.1 | 405200 | `766d130ab1feed41391ca340ac880f04452688d435d696859b9e2f5c8bbbc10e` |

Licences: `LICENSE-pdfjs.txt` (Apache-2.0), `LICENSE-mammoth.txt` (BSD-2-Clause).
The pdf.js files also carry their licence header and `pdfjsVersion = 6.4.299`
in the file itself; mammoth carries `VERSION="1.13.1"`.

## How these copies were verified (17 Dec 2026)

Each file was downloaded from cdnjs and then checked byte-for-byte against
the official npm tarball, whose own SHA-512 matched the npm registry
integrity value:

- pdf.js: `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.4.299/pdf.min.mjs`
  and `.../pdf.worker.min.mjs` are identical to `package/build/pdf.min.mjs`
  and `package/build/pdf.worker.min.mjs` in
  `https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.4.299.tgz`
  (registry integrity `sha512-AVl138zALtfaAPvADulE0PZThbYzCBS79nL4pOSL/6Sm/4AH5A21BD9VHt97OlCuzJuCpmeZtAtkinisF4Vb1g==`).
- mammoth: `https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.13.1/mammoth.browser.min.js`
  is identical to `package/mammoth.browser.min.js` in
  `https://registry.npmjs.org/mammoth/-/mammoth-1.13.1.tgz`
  (registry integrity `sha512-DfEUYgI3VP4nJtY8zcW+0+u1yHC2lthlfLYVPDQHQhISwGIqHZiBqIvdMBNOslADb0PHipJG7IvhFe6snZlAuw==`),
  and its SHA-512 also matches the SRI hash published by the cdnjs API.

## Updating

1. Download the new `pdf.min.mjs` + `pdf.worker.min.mjs` (always the same
   version as each other, never below 4.2.67 — CVE-2024-4367) and
   `mammoth.browser.min.js` from cdnjs or the npm tarballs above.
2. Cross-check the downloads against a second source (npm tarball integrity
   or the cdnjs API SRI) before committing — never trust a single download.
3. Replace the files, update the table above (version, size, SHA-256) and
   the pinned hashes in `tests/security.test.mjs`, then run
   `node --test tests/*.mjs`.
4. Dependabot cannot see these files (they are not npm dependencies of this
   repo), so check for pdf.js/mammoth security releases manually whenever
   Dependabot PRs arrive.
