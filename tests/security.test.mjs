// PrepPilot security regression tests (17 Dec 2026, audit H4/H6/M1/M2/M3/M5).
// Run: node --test tests/*.mjs
// The validation helpers live inside docs/index.html (single-file app), so
// these tests extract that exact code and run it — no copy that can drift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'docs', 'index.html'), 'utf8');
const bunServer = readFileSync(join(root, 'server.mjs'), 'utf8');
const nodeServer = readFileSync(join(root, 'server-node.mjs'), 'utf8');

// Extract STRATEGIES/COLORS/emptyState + security helpers + sanitizer.
const start = app.indexOf('var STRATEGIES=');
const end = app.indexOf('var state=emptyState();');
assert.ok(start >= 0 && end > start, 'helper block not found in docs/index.html');
const pickMatch = app.match(/function pickEmbedSrc\(pick\)\{[\s\S]*?\n\}/);
assert.ok(pickMatch, 'pickEmbedSrc not found');
const helpers = new Function(
  app.slice(start, end) + '\n' + pickMatch[0] +
  '\nreturn { safeHttpUrl, validVideoId, validPlaylistId, safeImageSrc, sanitizeImportedState, pickEmbedSrc };'
)();
const { safeHttpUrl, validVideoId, validPlaylistId, sanitizeImportedState, pickEmbedSrc } = helpers;

test('H4: only http/https links are accepted', () => {
  assert.equal(safeHttpUrl('https://example.com/paper.pdf'), 'https://example.com/paper.pdf');
  assert.equal(safeHttpUrl('http://www.youtube.com/playlist?list=PLx'), 'http://www.youtube.com/playlist?list=PLx');
  for (const bad of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)',
    '  javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//evil.example/x',
    '/relative/path',
    '',
    null, undefined, 42, {},
  ]) {
    assert.equal(safeHttpUrl(bad), '', `should reject ${JSON.stringify(bad)}`);
  }
});

test('H4: YouTube ids must match the strict format', () => {
  assert.ok(validVideoId('gfDE2a7MKjA'));
  assert.ok(validPlaylistId('PLfqMhTWNBTe3H6c9OGXb5_6wcc1Mca52n'));
  for (const bad of ['x"><svg onload=alert(1)>', 'a/b', 'a b', '', 'short', 'a'.repeat(21), null, 123]) {
    assert.equal(validVideoId(bad), false, `videoId ${JSON.stringify(bad)}`);
  }
  assert.equal(validPlaylistId('PLshort'), false);
  assert.equal(validPlaylistId('PL"><script>'), false);
});

test('H4: pickEmbedSrc never concatenates unvalidated ids', () => {
  assert.equal(
    pickEmbedSrc({ videoId: 'gfDE2a7MKjA', playlistId: '', start: 60 }),
    'https://www.youtube-nocookie.com/embed/gfDE2a7MKjA?rel=0&start=60'
  );
  assert.equal(
    pickEmbedSrc({ videoId: '', playlistId: 'PLfqMhTWNBTe3H6c9OGXb5_6wcc1Mca52n' }),
    'https://www.youtube-nocookie.com/embed/videoseries?list=PLfqMhTWNBTe3H6c9OGXb5_6wcc1Mca52n&rel=0'
  );
  assert.equal(pickEmbedSrc({ videoId: 'x"><iframe src=evil', playlistId: '' }), '');
  assert.equal(pickEmbedSrc({ videoId: '', playlistId: 'PL" onload="alert(1)' }), '');
  assert.equal(pickEmbedSrc(null), '');
  // A crafted start value cannot break out of the query string.
  assert.equal(
    pickEmbedSrc({ videoId: 'gfDE2a7MKjA', start: '5&autoplay=1' }),
    'https://www.youtube-nocookie.com/embed/gfDE2a7MKjA?rel=0'
  );
});

test('H4: a legit old backup still imports (missing newer sections)', () => {
  const old = {
    subjects: [{ id: 'id1_abc', code: 'CSE101', name: 'Python', examDate: '2026-12-14', color: '#0071e3' }],
    topics: [{ id: 'id2_abc', subjectId: 'id1_abc', title: 'Loops', unit: 'Unit 2', status: 'learning' }],
    settings: { dailyMinutes: 90 },
  };
  const state = sanitizeImportedState(old);
  assert.equal(state.subjects.length, 1);
  assert.equal(state.subjects[0].code, 'CSE101');
  assert.equal(state.topics[0].status, 'learning');
  assert.deepEqual(state.videoLessons, []);
  assert.deepEqual(state.pyqs, []);
  assert.equal(state.settings.dailyMinutes, 90);
  assert.equal(state.settings.ttStrategy, 'balanced');
});

test('H4: a crafted backup is neutralised, not trusted', () => {
  const evil = {
    subjects: [{ id: 'id1_abc', code: 'CSE101', name: 'Python', examDate: 'x"><svg>', color: 'red;}</style><script>alert(1)</script>' }],
    topics: [{ id: 'id2_abc', subjectId: 'id1_abc', title: 'Loops', status: 'done"><script>' }],
    pyqs: [{ id: 'id3_abc', subjectId: 'id1_abc', title: 'Paper', kind: 'link', link: 'javascript:alert(1)' }],
    videoLessons: [
      { id: 'id4_abc', subjectId: 'id1_abc', title: 'V', url: 'javascript:alert(1)', videoId: 'x"><svg>', playlistId: '', start: '1;evil' },
      { id: '"><img src=x onerror=alert(1)>', subjectId: 'id1_abc', title: 'breakout id' },
    ],
    handwrittenNotes: [
      { id: 'id5_abc', subjectId: 'id1_abc', title: 'svg', image: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
      { id: 'id6_abc', subjectId: 'id1_abc', title: 'photo', image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' },
    ],
    settings: { dailyMinutes: '120"><script>', ttStrategy: 'evil', ttStartTime: '09:00' },
  };
  const state = sanitizeImportedState(evil);
  assert.equal(state.subjects[0].color, '#0071e3');
  assert.equal(state.subjects[0].examDate, '');
  assert.equal(state.topics[0].status, 'todo');
  assert.equal(state.pyqs[0].link, '');
  assert.equal(state.videoLessons.length, 1, 'entry with breakout id is dropped');
  assert.equal(state.videoLessons[0].videoId, '');
  assert.equal(state.videoLessons[0].url, '');
  assert.equal(state.videoLessons[0].start, 0);
  assert.equal(state.handwrittenNotes.length, 1, 'SVG note image dropped, JPEG kept');
  assert.equal(state.handwrittenNotes[0].title, 'photo');
  assert.equal(state.settings.dailyMinutes, 120);
  assert.equal(state.settings.ttStrategy, 'balanced');
  assert.equal(state.settings.ttStartTime, '09:00');
});

test('H4: import rejects non-backups and cannot pollute prototypes', () => {
  assert.throws(() => sanitizeImportedState(null));
  assert.throws(() => sanitizeImportedState({}));
  assert.throws(() => sanitizeImportedState({ subjects: 'nope' }));
  assert.throws(() => sanitizeImportedState({ subjects: [], topics: {} }));
  const state = sanitizeImportedState(JSON.parse(
    '{"subjects":[{"id":"id1_abc","__proto__":{"polluted":true}}]}'
  ));
  assert.equal(state.subjects.length, 1);
  assert.equal({}.polluted, undefined);
});

test('H6: pdf.js/mammoth are self-hosted in docs/vendor, past the CVE fix', () => {
  // No CDN anywhere in the app any more.
  assert.ok(!app.includes('cdnjs'), 'cdnjs reference still in docs/index.html');
  assert.ok(app.includes('import("vendor/pdf.min.mjs")'), 'pdf.js not loaded from vendor/');
  assert.ok(app.includes('"vendor/pdf.worker.min.mjs"'), 'pdf.js worker not loaded from vendor/');
  assert.ok(app.includes('"vendor/mammoth.browser.min.js"'), 'mammoth not loaded from vendor/');
  // The vendored files themselves carry their versions; library and worker
  // must be the exact same pdf.js version, at or past the 4.2.67 CVE fix.
  const pdfLib = readFileSync(join(root, 'docs', 'vendor', 'pdf.min.mjs'), 'utf8');
  const pdfWorker = readFileSync(join(root, 'docs', 'vendor', 'pdf.worker.min.mjs'), 'utf8');
  const mammoth = readFileSync(join(root, 'docs', 'vendor', 'mammoth.browser.min.js'), 'utf8');
  const libVer = pdfLib.match(/pdfjsVersion = (\d+)\.(\d+)\.(\d+)/);
  const workerVer = pdfWorker.match(/pdfjsVersion = (\d+)\.(\d+)\.(\d+)/);
  assert.ok(libVer && workerVer, 'pdfjsVersion string missing from vendored files');
  assert.deepEqual(workerVer.slice(1), libVer.slice(1), 'worker version must match library version');
  const [maj, min, pat] = libVer.slice(1).map(Number);
  assert.ok(maj > 4 || (maj === 4 && (min > 2 || (min === 2 && pat >= 67))),
    `pdf.js ${maj}.${min}.${pat} is before the 4.2.67 CVE-2024-4367 fix`);
  const mammothVer = mammoth.match(/VERSION="(\d+)\.(\d+)\.(\d+)"/);
  assert.ok(mammothVer, 'mammoth VERSION string missing from vendored file');
  assert.ok(Number(mammothVer[1]) === 1 && Number(mammothVer[2]) >= 11,
    'mammoth should be a current 1.x');
});

test('H6: vendored files match the SHA-256 hashes recorded in vendor/README', () => {
  // Pinned on purpose: replacing a vendor file must be a deliberate act that
  // also updates docs/vendor/README.md and these hashes (see that README).
  const pinned = {
    'pdf.min.mjs': '57456c8e0c81e46be31174b499ef77f2b9f5ee46d04412ba627320a36755d4c2',
    'pdf.worker.min.mjs': '9536359f1b8367850d485731ca1d5e45c159a7b7a0912325e539937aa21ceb18',
    'mammoth.browser.min.js': '766d130ab1feed41391ca340ac880f04452688d435d696859b9e2f5c8bbbc10e',
  };
  const readme = readFileSync(join(root, 'docs', 'vendor', 'README.md'), 'utf8');
  for (const [file, hash] of Object.entries(pinned)) {
    const actual = createHash('sha256')
      .update(readFileSync(join(root, 'docs', 'vendor', file)))
      .digest('hex');
    assert.equal(actual, hash, `${file} changed — update vendor/README.md + this pin deliberately`);
    assert.ok(readme.includes(hash), `vendor/README.md does not record the hash of ${file}`);
  }
  assert.ok(existsSync(join(root, 'docs', 'vendor', 'LICENSE-pdfjs.txt')));
  assert.ok(existsSync(join(root, 'docs', 'vendor', 'LICENSE-mammoth.txt')));
});

test('M3: CSP and referrer meta are present and scoped', () => {
  const csp = app.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  assert.ok(csp, 'no CSP meta');
  for (const directive of [
    "object-src 'none'",
    "base-uri 'self'",
    'frame-src https://www.youtube-nocookie.com',
    "script-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
  ]) {
    assert.ok(csp[1].includes(directive), `CSP missing ${directive}`);
  }
  assert.ok(!csp[1].includes('cdnjs'), 'CSP still allows the cdnjs origin');
  assert.ok(app.includes('name="referrer" content="strict-origin-when-cross-origin"'));
});

test('M2: encrypted backup is offered and plain export still warns', () => {
  assert.ok(app.includes('Export backup (encrypted)'));
  assert.ok(app.includes('plain backup file is not encrypted'));
  assert.ok(app.includes('AES-GCM') && app.includes('PBKDF2'));
});

test('M1: both localhost servers cap bodies and harden blob serving', () => {
  for (const [name, src] of [['server.mjs', bunServer], ['server-node.mjs', nodeServer]]) {
    assert.ok(src.includes('MAX_BODY_BYTES = 15 * 1024 * 1024'), `${name}: no 15 MB body cap`);
    assert.ok(src.includes('413'), `${name}: no 413 for oversized bodies`);
    assert.ok(src.includes('"x-content-type-options": "nosniff"'), `${name}: no nosniff`);
    assert.ok(src.includes('"content-security-policy": "sandbox"'), `${name}: no CSP sandbox on blobs`);
    assert.ok(src.includes('SAFE_BLOB_TYPES'), `${name}: blob content-type allowlist missing`);
    assert.ok(!src.includes('error: err?.message'), `${name}: still leaks err.message`);
    assert.ok(!src.includes('Unknown action: ${'), `${name}: still echoes unknown action`);
    assert.ok(src.includes('127.0.0.1'), `${name}: H1 localhost binding must stay`);
  }
});

test('M1: Node readBody enforces the cap at runtime', async () => {
  const { EventEmitter } = await import('node:events');
  const code = nodeServer.match(/const MAX_BODY_BYTES[\s\S]*?\n\}\n/)[0];
  const readBody = new Function(code + '\nreturn readBody;')();
  const small = new EventEmitter(); small.headers = {};
  const smallPromise = readBody(small);
  small.emit('data', Buffer.from('{"ok":true}'));
  small.emit('end');
  assert.equal(await smallPromise, '{"ok":true}');
  const big = new EventEmitter(); big.headers = {};
  const bigPromise = readBody(big);
  big.emit('data', Buffer.alloc(15 * 1024 * 1024 + 1));
  big.emit('end');
  assert.equal(await bigPromise, null, 'oversized body must resolve null (413)');
});

test('M1: Bun readBodyText enforces the cap at runtime', async () => {
  const code = bunServer.match(/const MAX_BODY_BYTES[\s\S]*?\n\}\n/)[0];
  const readBodyText = new Function(code + '\nreturn readBodyText;')();
  const makeReq = (bytes) => ({
    headers: { get: () => null },
    body: new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(bytes)); controller.close(); },
    }),
  });
  assert.equal(await readBodyText(makeReq([123, 125])), '{}');
  assert.equal(await readBodyText(makeReq(new Array(15 * 1024 * 1024 + 1).fill(97))), null);
});

test('M5: Dependabot and SECURITY.md exist; .gitignore covers data/.env', () => {
  assert.ok(existsSync(join(root, '.github', 'dependabot.yml')));
  const dependabot = readFileSync(join(root, '.github', 'dependabot.yml'), 'utf8');
  // /source depends on a file:/opt/... SDK that Dependabot cannot resolve;
  // an npm entry for it fails the whole job, so it must stay out (the file
  // documents why and how to re-enable it).
  assert.ok(!dependabot.includes('directory: "/source"'),
    'Dependabot /source entry would fail on the file: SDK dependency');
  assert.ok(dependabot.includes('@hatch/space-sdk'), 'Dependabot file must document the /source exclusion');
  const security = readFileSync(join(root, 'SECURITY.md'), 'utf8');
  assert.ok(security.includes('TechXventures@outlook.com'));
  const gitignore = readFileSync(join(root, '.gitignore'), 'utf8');
  assert.ok(gitignore.includes('data/') && gitignore.includes('.env'));
});
