// PrepPilot security regression tests (17 Dec 2026, audit H4/H6/M1/M2/M3/M5).
// Run: node --test tests/*.mjs
// The validation helpers live inside docs/index.html (single-file app), so
// these tests extract that exact code and run it — no copy that can drift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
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

test('H6: pdf.js is past the CVE-2024-4367 fix and mammoth is current', () => {
  assert.ok(!app.includes('pdf.js/3.11.174'), 'vulnerable pdf.js still referenced');
  const pdfVer = app.match(/pdf\.js\/(\d+)\.(\d+)\.(\d+)\/pdf\.min\.mjs/);
  assert.ok(pdfVer, 'pinned pdf.min.mjs URL not found');
  const [maj, min, pat] = pdfVer.slice(1).map(Number);
  assert.ok(maj > 4 || (maj === 4 && (min > 2 || (min === 2 && pat >= 67))),
    `pdf.js ${maj}.${min}.${pat} is before the 4.2.67 CVE fix`);
  assert.ok(app.includes(`pdf.js/${maj}.${min}.${pat}/pdf.worker.min.mjs`),
    'worker version must match the library version exactly');
  const mammothVer = app.match(/mammoth\/(\d+)\.(\d+)\.(\d+)\/mammoth\.browser\.min\.js/);
  assert.ok(mammothVer, 'pinned mammoth URL not found');
  assert.ok(Number(mammothVer[1]) === 1 && Number(mammothVer[2]) >= 11,
    'mammoth should be a current 1.x');
});

test('M3: CSP and referrer meta are present and scoped', () => {
  const csp = app.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  assert.ok(csp, 'no CSP meta');
  for (const directive of [
    "object-src 'none'",
    "base-uri 'self'",
    'frame-src https://www.youtube-nocookie.com',
    'script-src',
    'https://cdnjs.cloudflare.com',
    'worker-src',
    'blob:',
  ]) {
    assert.ok(csp[1].includes(directive), `CSP missing ${directive}`);
  }
  assert.ok(app.includes('name="referrer" content="strict-origin-when-cross-origin"'));
});

test('M2: backup export warns that the file is not encrypted', () => {
  assert.ok(app.includes('backup file is not encrypted'));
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
  const security = readFileSync(join(root, 'SECURITY.md'), 'utf8');
  assert.ok(security.includes('TechXventures@outlook.com'));
  const gitignore = readFileSync(join(root, '.gitignore'), 'utf8');
  assert.ok(gitignore.includes('data/') && gitignore.includes('.env'));
});
