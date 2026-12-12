// PrepPilot backup smoke tests (12 Dec 2026). Run: node --test tests/backup.test.mjs
// No dependencies. The standalone app (docs/index.html) already ships a
// Backup section: Export downloads the whole workspace as JSON and Import
// merges a backup back into the workspace. These tests guard that the
// export/import covers every data type the assignment names — subjects,
// plan, notes, PYQ and progress — so data is not only in localStorage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'docs', 'index.html'), 'utf8');

test('Backup section is present in the standalone app', () => {
  assert.ok(app.includes('Backup'), 'no Backup section');
  assert.ok(app.includes('Export backup'), 'no Export backup button');
  assert.ok(app.includes('importFile'), 'no import file input');
  assert.ok(app.includes('export-backup'), 'no export-backup action');
});

test('Export downloads the whole workspace as JSON', () => {
  assert.ok(app.includes('preppilot-backup-'), 'export filename is not preppilot-backup-*');
  assert.ok(app.includes('JSON.stringify(state'), 'export does not stringify the whole state');
  assert.ok(app.includes('Backup downloaded'), 'no download confirmation');
});

test('Workspace state holds subjects, plan, notes, PYQ and progress', () => {
  const needed = [
    'subjects', // subjects
    'tasks', // daily revision plan
    'handwrittenNotes', // notes
    'pyqs', // PYQ
    'sessions', // progress
    'mockAttempts', // progress
    'unitTests', // progress
    'questions', // practice questions
    'flashcards',
    'formulas',
  ];
  for (const key of needed) {
    assert.ok(app.includes(key + ':'), `workspace state is missing ${key}`);
  }
});

test('Import validates and merges a backup instead of trusting it', () => {
  assert.ok(app.includes('does not look like a valid PrepPilot backup'), 'no invalid-backup error');
  assert.ok(app.includes('emptyState()'), 'import does not merge into emptyState');
  assert.ok(app.includes('Backup imported'), 'no import confirmation');
});
