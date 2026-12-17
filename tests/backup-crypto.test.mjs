// PrepPilot encrypted-backup tests (17 Dec 2026, security round 3, M2).
// Run: node --test tests/*.mjs
// The crypto helpers live inside docs/index.html (single-file app), so these
// tests extract that exact code and run it with Node's WebCrypto — no copy
// that can drift from what ships.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'docs', 'index.html'), 'utf8');

const start = app.indexOf('var STRATEGIES=');
const end = app.indexOf('var state=emptyState();');
assert.ok(start >= 0 && end > start, 'helper block not found in docs/index.html');
const helpers = new Function(
  app.slice(start, end) +
  '\nreturn { emptyState, sanitizeImportedState, isEncryptedBackup, encryptBackupData, decryptBackupData, BACKUP_KDF_ITERATIONS, BACKUP_MIN_PASSWORD };'
)();
const { sanitizeImportedState, isEncryptedBackup, encryptBackupData, decryptBackupData } = helpers;

const sample = {
  subjects: [{ id: 'id1_abc', code: 'CSE101', name: 'Python — यूनिट 4', examDate: '2026-12-14', color: '#0071e3' }],
  topics: [{ id: 'id2_abc', subjectId: 'id1_abc', title: 'NumPy/Pandas', status: 'learning' }],
  settings: { dailyMinutes: 90 },
  marker: 'PLAINTEXT-MARKER-42',
};
const PASSWORD = 'correct horse battery staple';

test('M2: encrypt -> decrypt round-trip returns the same data', async () => {
  const env = await encryptBackupData(sample, PASSWORD);
  assert.equal(env.app, 'PrepPilot');
  assert.equal(env.encrypted, true);
  assert.equal(env.version, 1);
  assert.equal(env.kdf, 'PBKDF2-SHA256');
  assert.ok(env.iterations >= 210000, `iterations ${env.iterations} below the 210k floor`);
  assert.equal(Buffer.from(env.salt, 'base64').length, 16, 'salt must be 16 random bytes');
  assert.equal(Buffer.from(env.iv, 'base64').length, 12, 'IV must be 12 random bytes');
  assert.ok(!JSON.stringify(env).includes('PLAINTEXT-MARKER-42'), 'plaintext leaked into the envelope');
  assert.ok(isEncryptedBackup(env));
  const back = await decryptBackupData(env, PASSWORD);
  assert.deepEqual(back, sample);
  // And the decrypted payload passes the normal import sanitizer.
  const state = sanitizeImportedState(back);
  assert.equal(state.subjects[0].code, 'CSE101');
  assert.equal(state.topics[0].status, 'learning');
});

test('M2: every export uses a fresh salt and IV', async () => {
  const a = await encryptBackupData(sample, PASSWORD);
  const b = await encryptBackupData(sample, PASSWORD);
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
});

test('M2: wrong password fails cleanly', async () => {
  const env = await encryptBackupData(sample, PASSWORD);
  await assert.rejects(() => decryptBackupData(env, 'wrong password here'), /backup-wrong-password/);
  await assert.rejects(() => decryptBackupData(env, ''), /backup-wrong-password/);
});

test('M2: tampered ciphertext or metadata fails authentication', async () => {
  const env = await encryptBackupData(sample, PASSWORD);
  const flipped = { ...env, data: (env.data[0] === 'A' ? 'B' : 'A') + env.data.slice(1) };
  await assert.rejects(() => decryptBackupData(flipped, PASSWORD), /backup-wrong-password/);
  // Iterations are bound as GCM additional data: quietly weakening the KDF
  // setting in the file breaks decryption instead of being accepted.
  const weakened = { ...env, iterations: env.iterations - 1 };
  await assert.rejects(() => decryptBackupData(weakened, PASSWORD), /backup-wrong-password/);
});

test('M2: downgraded or absurd KDF settings are refused outright', async () => {
  const env = await encryptBackupData(sample, PASSWORD);
  await assert.rejects(() => decryptBackupData({ ...env, iterations: 1000 }, PASSWORD), /bad backup envelope/);
  await assert.rejects(() => decryptBackupData({ ...env, iterations: 999999999 }, PASSWORD), /bad backup envelope/);
  await assert.rejects(() => decryptBackupData({ ...env, version: 2 }, PASSWORD), /bad backup envelope/);
  await assert.rejects(() => decryptBackupData({ ...env, kdf: 'none' }, PASSWORD), /bad backup envelope/);
  await assert.rejects(() => decryptBackupData({ ...env, salt: '!!!not-base64!!!' }, PASSWORD), /bad backup envelope/);
  await assert.rejects(() => decryptBackupData(null, PASSWORD), /bad backup envelope/);
});

test('M2: short passwords cannot create an encrypted backup', async () => {
  assert.equal(helpers.BACKUP_MIN_PASSWORD, 8);
  await assert.rejects(() => encryptBackupData(sample, 'short'), /backup-password-too-short/);
  await assert.rejects(() => encryptBackupData(sample, ''), /backup-password-too-short/);
});

test('M2: plain backups from older versions still import', () => {
  assert.equal(isEncryptedBackup(sample), false);
  assert.equal(isEncryptedBackup(null), false);
  assert.equal(isEncryptedBackup({ encrypted: 'yes' }), false);
  const state = sanitizeImportedState(sample);
  assert.equal(state.subjects.length, 1);
  assert.equal(state.settings.dailyMinutes, 90);
});

test('M2: password UI is wired in the app (English, confirm, warnings)', () => {
  for (const needle of [
    'export-backup-encrypted',
    'Export backup (encrypted)',
    'Export backup (plain .json)',
    'backupPasswordConfirm',
    'at least 8 characters',
    'The two passwords do not match',
    'Wrong password, or this backup file is damaged',
    'if you forget the password it cannot be recovered',
    'isEncryptedBackup(parsed)',
  ]) {
    assert.ok(app.includes(needle), `docs/index.html missing: ${needle}`);
  }
});
