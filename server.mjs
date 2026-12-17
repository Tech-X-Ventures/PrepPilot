// PrepPilot — localhost server (Bun).
//
// Serves the built PrepPilot frontend from ./public and implements the
// ./actions endpoint the frontend calls, using the REAL bundled server
// actions from ./server/actions.js (the same code that runs in Muse).
//
// The Muse runtime normally provides `ctx` (database, viewer identity,
// AI inference). Locally we shim it:
//   - ctx.db()        -> a local SQLite file (./data/preppilot.db) via drizzle
//   - ctx.viewer      -> the local owner, so this copy is YOUR private workspace
//   - ctx.inference   -> a LOCAL template fallback (see localInference below).
//     It extracts topics/formulas from pasted text, generates template
//     practice questions and flashcards, builds a study guide from your
//     saved sources by quoting them, answers questions by searching
//     your sources for matching sentences, answers Ask Preppo doubts with
//     a structured template built from your own notes, builds the
//     last-minute prep sheet by ranking your own topics/formulas/
//     questions, builds a Topic Guide (summary + key points quoted from
//     your own material for that topic; the worked example is left empty
//     locally rather than invented), and finds repeated questions by
//     matching exact lines across your saved PYQ papers. It is NOT real
//     AI — the real AI extract/generate only runs inside Muse. File text
//     extraction (PDF / .docx / .txt / .md) is real: it runs locally inside
//     the bundled server actions. Everything else (subjects, plan builder,
//     timetable, questions you add, study log, progress) works exactly
//     as in the Muse version.
//   - ctx.blobs       -> local files under ./data/blobs, served at /blobs/…,
//     so handwritten-notes photos you upload are stored on your computer
//     and shown back in the app.
//   - There is no login in PrepPilot any more: the app opens straight
//     into your workspace. No sign-in, no account, no Clerk.
//
// Run:  bun install && bun run start
// Then: http://localhost:3000

import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { Actions } from "./server/actions.js";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";

const ROOT = import.meta.dir;
const PORT = Number(process.env.PORT || 3000);
const DB_PATH = join(ROOT, "data", "preppilot.db");

// ---------- Local SQLite database ----------
const sqlite = new Database(DB_PATH);
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    exam_date TEXT NOT NULL,
    exam_time TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS topics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    unit TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    date TEXT NOT NULL,
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    topic_id INTEGER REFERENCES topics(id),
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    minutes INTEGER NOT NULL,
    start_time TEXT NOT NULL DEFAULT '',
    end_time TEXT NOT NULL DEFAULT '',
    done INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    topic_id INTEGER REFERENCES topics(id),
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    mastered INTEGER NOT NULL DEFAULT 0,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    times_asked INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    date TEXT NOT NULL,
    subject_id INTEGER REFERENCES subjects(id),
    minutes INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS unit_tests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    title TEXT NOT NULL,
    date TEXT NOT NULL,
    max_marks INTEGER NOT NULL DEFAULT 20,
    marks INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS formulas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    topic_id INTEGER REFERENCES topics(id),
    title TEXT NOT NULL,
    formula TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS flashcards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    topic_id INTEGER REFERENCES topics(id),
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    known INTEGER NOT NULL DEFAULT 0,
    misses INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS mock_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    total INTEGER NOT NULL,
    correct INTEGER NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    topic_id INTEGER REFERENCES topics(id),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS promo_subscribers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    email TEXT NOT NULL,
    updates INTEGER NOT NULL DEFAULT 1,
    features INTEGER NOT NULL DEFAULT 1,
    tips INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'subscribed',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS daily_quiz_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    date TEXT NOT NULL,
    total INTEGER NOT NULL,
    correct INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pyq_papers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    title TEXT NOT NULL,
    year TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'link',
    link TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS video_lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    topic_id INTEGER REFERENCES topics(id),
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    watched INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS handwritten_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_key TEXT NOT NULL DEFAULT 'owner',
    subject_id INTEGER NOT NULL REFERENCES subjects(id),
    topic_id INTEGER REFERENCES topics(id),
    title TEXT NOT NULL,
    blob_key TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    created_at INTEGER NOT NULL
  );
`);
// In case the DB was created by an older version of this package, make sure
// the columns added later exist.
for (const [table, column] of [
  ["subjects", "workspace_key TEXT NOT NULL DEFAULT 'owner'"],
  ["topics", "workspace_key TEXT NOT NULL DEFAULT 'owner'"],
  ["tasks", "workspace_key TEXT NOT NULL DEFAULT 'owner'"],
  ["questions", "workspace_key TEXT NOT NULL DEFAULT 'owner'"],
  ["sessions", "workspace_key TEXT NOT NULL DEFAULT 'owner'"],
  ["questions", "wrong_count INTEGER NOT NULL DEFAULT 0"],
  ["questions", "times_asked INTEGER NOT NULL DEFAULT 0"],
  ["tasks", "start_time TEXT NOT NULL DEFAULT ''"],
  ["tasks", "end_time TEXT NOT NULL DEFAULT ''"],
]) {
  try {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column};`);
  } catch {
    // Column already exists — ignore.
  }
}

const db = drizzle(sqlite);

// drizzle-orm/bun-sqlite has no db.batch() (the Muse runtime's DB does),
// but several actions use it to run a list of inserts/deletes together.
// Shim it: run each statement in order. Each item is a drizzle query
// builder, so awaiting it executes it.
db.batch = async (statements) => {
  const results = [];
  for (const stmt of statements) results.push(await stmt);
  return results;
};

// Seed Prateek's own 5 Semester 1 subjects on a fresh local DB only.
// This is YOUR personal localhost copy — do not share this folder/DB
// publicly, or other people would see your exam dates.
const subjectCount = sqlite.query("SELECT COUNT(*) AS n FROM subjects").get().n;
if (subjectCount === 0) {
  const seed = [
    ["CSE101", "Programming for Problem Solving Using Python", "2026-12-14"],
    ["CSE102", "Web Dev I (HTML, CSS, JS Basics)", "2026-12-16"],
    ["CSE103", "CS Fundamentals & Career Pathways", "2026-12-18"],
    ["MAT001", "Probability, Statistics & Linear Algebra", "2026-12-22"],
    ["ECE001", "Basics of Electronics & Digital Logic Design", "2026-12-24"],
  ];
  const insert = sqlite.prepare(
    "INSERT INTO subjects (workspace_key, code, name, exam_date, exam_time, created_at) VALUES ('owner', ?, ?, ?, '10:00 AM – 12:30 PM', ?)",
  );
  const now = Date.now();
  for (const [code, name, date] of seed) insert.run(code, name, date, now);
  console.log("Seeded your 5 Semester 1 subjects (CSE101–ECE001).");
}

// ---------- Local inference fallback (NOT real AI) ----------
// The text after the "\n---\n" separator in an inference prompt is the
// user's own text (notes or saved sources).
function textAfterSep(prompt) {
  const parts = prompt.split("\n---\n");
  return parts.length > 1 ? parts.slice(1).join("\n---\n") : prompt;
}

function splitLines(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

function splitSentences(text) {
  const clean = text
    .replace(/### Source:[^\n]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const matches = clean.match(/[^.!?]+[.!?]+["')\]]*\s*/g);
  const sentences = (matches || []).map((s) => s.trim()).filter((s) => s.length > 1);
  if (sentences.length === 0 && clean) sentences.push(clean.slice(0, 500));
  return sentences;
}

function extractTopicsLocal(text) {
  const topics = [];
  const seen = new Set();
  let unit = "";
  const push = (title) => {
    const t = title.replace(/^[\s•\-–—*]+/, "").replace(/^\d+[.)]\s*/, "").trim();
    if (t.length < 2 || t.length > 200) return;
    const key = t.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    topics.push({ unit, title: t });
  };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    // "Unit 1: Topic A, Topic B" or "Unit 1 — Topic"
    const unitMatch = line.match(/^(Unit\s*\d+[^:–—-]*)\s*[:–—-]\s*(.+)$/i);
    if (unitMatch) {
      unit = unitMatch[1].trim();
      for (const part of unitMatch[2].split(/[,;]/)) push(part);
      continue;
    }
    if (/^(Unit|Section|Module|Chapter)\s*\d+\b/i.test(line) && line.length < 80) {
      unit = line.replace(/[:–—-]$/, "").trim();
      continue;
    }
    for (const part of line.split(/[,;]/)) push(part);
    if (topics.length >= 200) break;
  }
  return { topics: topics.slice(0, 200) };
}

function generateQuestionsFor(focus, count) {
  const templates = [
    [
      `What is ${focus}? Explain it in your own words.`,
      `Define ${focus} clearly, then explain it in 2–3 lines in your own words. Add one small example from your notes to show you understand it.`,
    ],
    [
      `Explain the key concepts of ${focus} with a simple example.`,
      `List the 2–3 key ideas inside ${focus}, explain each in one line, and give one simple example for each from your syllabus notes.`,
    ],
    [
      `Give a small problem or code example based on ${focus} and solve it step by step.`,
      `Write one small problem on ${focus} (or a short code snippet if it is a programming topic), then solve it step by step, showing the working or the output.`,
    ],
    [
      `What are the common mistakes students make in ${focus}, and how do you avoid them?`,
      `Name 2 common mistakes in ${focus} (for example a wrong definition, a missed step, or a syntax error), explain why each happens, and write the correct approach.`,
    ],
    [
      `Compare ${focus} with a closely related concept. What is the difference?`,
      `Pick the concept closest to ${focus}, write one line on each, then list 2–3 clear differences between them.`,
    ],
    [
      `List the important points to remember about ${focus} for the exam.`,
      `Write 4–5 short revision points for ${focus}: definitions, formulas or steps, and one line on when each is used.`,
    ],
  ];
  const questions = [];
  for (let i = 0; i < count; i++) {
    const [q, a] = templates[i % templates.length];
    questions.push({ question: q, answer: a });
  }
  return { questions };
}

function generateQuestionsLocal(prompt) {
  const countMatch = prompt.match(/Write (\d+) exam-style/);
  const focusMatch = prompt.match(/revising "([^"]+)"/);
  const count = Math.min(10, Math.max(1, Number(countMatch?.[1] || 5)));
  const focus = focusMatch?.[1] || "this topic";
  return generateQuestionsFor(focus, count);
}

function extractFormulasLocal(text) {
  const formulas = [];
  const seen = new Set();
  for (const line of splitLines(text)) {
    if (formulas.length >= 100) break;
    if (!line.includes("=") || line.length < 3 || line.length > 500) continue;
    const eqAt = line.indexOf("=");
    if (eqAt <= 0) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    let title = line.slice(0, eqAt).trim().replace(/^[\s•\-–—*]+/, "");
    if (!title || title.length > 120) title = line.slice(0, 60).trim();
    formulas.push({ title, formula: line, note: "From your notes." });
  }
  return { formulas };
}

function generateFlashcardsLocal(prompt) {
  const countMatch = prompt.match(/Create (\d+) quick-revision flashcards/);
  const focusMatch = prompt.match(/revising "([^"]+)"/);
  const count = Math.min(20, Math.max(1, Number(countMatch?.[1] || 10)));
  const focus = focusMatch?.[1] || "this topic";
  const templates = [
    [
      `What is ${focus}?`,
      `Define ${focus} in your own words — check your notes for the exact definition.`,
    ],
    [
      `Name one key idea in ${focus}.`,
      `Write the idea from your notes, then one line on why it matters for the exam.`,
    ],
    [
      `Give an example of ${focus}.`,
      `Write one small example from your notes and explain what it shows.`,
    ],
    [
      `What is a common mistake in ${focus}?`,
      `Name the mistake and the correct approach, from your notes.`,
    ],
    [
      `How is ${focus} used in a problem?`,
      `Write the steps you would use, in order, from your notes.`,
    ],
    [
      `List two points to remember about ${focus}.`,
      `Write two short revision points from your notes.`,
    ],
  ];
  const cards = [];
  for (let i = 0; i < count; i++) {
    const [front, back] = templates[i % templates.length];
    cards.push({ front, back });
  }
  return { cards };
}

function processNotesLocal(text) {
  const topics = extractTopicsLocal(text).topics;
  const focus = topics[0]?.title || "your notes";
  return {
    topics: topics.slice(0, 100),
    questions: generateQuestionsFor(focus, 5).questions,
    formulas: extractFormulasLocal(text).formulas.slice(0, 50),
  };
}

function generateStudyGuideLocal(combined) {
  const titles = [...combined.matchAll(/### Source:\s*([^\n]+)/g)].map((m) => m[1].trim());
  const body = combined.replace(/### Source:[^\n]*/g, " ");
  const sentences = splitSentences(body);
  const summary =
    sentences.slice(0, 3).join(" ") ||
    (titles.length ? `Your sources cover: ${titles.join(", ")}.` : "Your saved sources.");
  const keyPoints = [];
  for (const line of splitLines(combined)) {
    if (keyPoints.length >= 15) break;
    if (line.startsWith("### Source:")) continue;
    const clean = line.replace(/^[\s•\-–—*#]+/, "").trim();
    if (clean.length < 4 || clean.length > 500) continue;
    if (keyPoints.includes(clean)) continue;
    keyPoints.push(clean);
  }
  if (keyPoints.length === 0 && sentences[0]) keyPoints.push(sentences[0]);
  const topics = extractTopicsLocal(body).topics.slice(0, 5);
  const faqs = topics.map((t) => {
    const words = t.title.toLowerCase().split(/\s+/).filter((w) => w.length > 4);
    const hit =
      sentences.find((s) => s.toLowerCase().includes(t.title.toLowerCase())) ||
      sentences.find((s) => words.some((w) => s.toLowerCase().includes(w)));
    return {
      question: `What is ${t.title}?`,
      answer: (hit ||
        `Your sources cover ${t.title} — see the key points above for what they say about it.`).slice(0, 1500),
    };
  });
  return { summary: summary.slice(0, 2000), keyPoints, faqs: faqs.slice(0, 10) };
}

const STOPWORDS = new Set(
  "what,when,where,which,there,their,about,would,should,could,explain,define,describe,meaning,notes,source,question,answer,these,those,with,from,that,this,does,mean,means,used,using,into,under,over,each,other,than,then,also,have,been,were,will,there,here,please,tell,know,doing".split(","),
);

function askNotesLocal(prompt) {
  const qMatch = prompt.match(/Question:\s*([\s\S]+?)\n\n---\n/);
  const question = (qMatch?.[1] || "").trim();
  const combined = textAfterSep(prompt);
  const titles = [...combined.matchAll(/### Source:\s*([^\n]+)/g)].map((m) => m[1].trim());
  const keywords = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !STOPWORDS.has(w));
  const sentences = splitSentences(combined.replace(/### Source:[^\n]*/g, " "));
  let best = null;
  let bestScore = 0;
  for (const s of sentences) {
    const low = s.toLowerCase();
    let score = 0;
    for (const kw of keywords) if (low.includes(kw)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  if (best && bestScore > 0) {
    const idx = sentences.indexOf(best);
    const extra = bestScore >= 2 && sentences[idx + 1] ? ` ${sentences[idx + 1]}` : "";
    return { answer: (best + extra).slice(0, 3000), inSources: true };
  }
  return {
    answer:
      `This isn't covered in the selected sources.` +
      (titles.length ? ` Your sources cover: ${titles.join(", ")}.` : ``) +
      ` Try asking about something in your saved notes, or add the missing notes as a source first.`,
    inSources: false,
  };
}

function analyzeRepeatedQuestionsLocal(combined) {
  // Papers are "### Paper: <title> (<year>)\n<note text>" blocks joined by
  // blank lines. A question counts as repeated only if the same normalised
  // line appears in more than one saved paper — exact line matching, no
  // invented themes. Returns { repeated, papersUsed } like the real action.
  const paperBlocks = [...combined.matchAll(/### Paper: ([^\n]+)\n([\s\S]*?)(?=\n### Paper: |$)/g)];
  const papersUsed = paperBlocks.length;
  const byNorm = new Map(); // norm line -> { text, papers: Set(idx), firstIdx }
  const normLine = (line) =>
    line
      .replace(/^[\s•\-–—*#\d.)\]]+/, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  paperBlocks.forEach(([ , , note], idx) => {
    const seenInPaper = new Set();
    for (const raw of note.split(/\r?\n/)) {
      const text = raw.trim();
      if (text.length < 10 || text.length > 300) continue;
      const norm = normLine(text);
      if (norm.length < 10 || seenInPaper.has(norm)) continue;
      seenInPaper.add(norm);
      if (!byNorm.has(norm)) byNorm.set(norm, { text, papers: new Set() });
      byNorm.get(norm).papers.add(idx);
    }
  });
  const repeated = [];
  for (const { text, papers } of byNorm.values()) {
    if (papers.size < 2) continue;
    repeated.push({
      question: text.slice(0, 300),
      appearances: papers.size,
      note: `Appears in ${papers.size} of your ${papersUsed} saved papers (same wording).`,
    });
  }
  repeated.sort((a, b) => b.appearances - a.appearances);
  return { repeated: repeated.slice(0, 20), papersUsed };
}

function askPreppoLocal(prompt) {
  // Honest template answer (local mode, no AI): a structured revision
  // plan for the doubt, grounded in the student's own notes where they
  // cover it. Never invents a definition the notes do not contain.
  const doubtMatch = prompt.match(/Doubt:\s*([\s\S]*?)\s*$/);
  const doubt = (doubtMatch?.[1] || "your doubt").trim().slice(0, 600);
  const subjectMatch = prompt.match(/The student is studying ([^(]+)\(/);
  const subject = subjectMatch?.[1]?.trim() || "this subject";
  const topicsMatch = prompt.match(/Their syllabus topics: ([^.]*)\./);
  const topicList = (topicsMatch?.[1] || "").trim();
  const notesIdx = prompt.indexOf("Their own saved notes for this subject");
  const notesText = notesIdx >= 0 ? prompt.slice(notesIdx) : "";
  const keywords = doubt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !STOPWORDS.has(w));
  const sentences = splitSentences(notesText.replace(/### [^\n]*/g, " "));
  let hit = null;
  let hitScore = 0;
  for (const s of sentences) {
    const low = s.toLowerCase();
    let score = 0;
    for (const kw of keywords) if (low.includes(kw)) score += 1;
    if (score > hitScore) {
      hitScore = score;
      hit = s;
    }
  }
  const answer =
    `Local mode (no AI here) — this is a structured revision answer for: ${doubt}. ` +
    (hit && hitScore > 0
      ? `From your own notes on ${subject}: ${hit} `
      : `Your saved notes on ${subject} do not cover this directly, so work from the steps below and your textbook. `) +
    `Start with the definition in your own words, then the method, then one example.`;
  const steps = [
    `Write the definition of ${doubt} in one line, in your own words, from your ${subject} notes.`,
    `List the 2–3 key ideas or steps involved, in order.`,
    `Work one small example on ${doubt} and check each step against your notes.`,
    `Note the one mistake students usually make here, and write the correct version next to it.`,
    `Say the answer aloud once without looking — if you get stuck, that is the part to revise.`,
  ];
  const example =
    hit && hitScore > 0
      ? `From your notes: ${hit.slice(0, 800)} Now rework it once on paper, changing one number or one step, and check the result.`
      : `Take one example of ${doubt} from your ${subject} notes or textbook, solve it on paper step by step, then cover the solution and redo it from memory.`;
  const examTip = `In the paper this is usually asked as a short definition or a small problem — write the definition first, then the working or example, then a one-line conclusion. Do not leave it blank: even a partial method earns marks.`;
  return {
    answer: answer.slice(0, 2500),
    steps: steps.map((s) => s.slice(0, 600)),
    example: example.slice(0, 2000),
    examTip: examTip.slice(0, 600),
  };
}

function generateLastMinutePrepLocal(material) {
  // Builds the crash sheet deterministically from the material the action
  // already assembled (topics with status + weak/repeat score, formulas,
  // flashcards, practice questions). Nothing is invented.
  const subjectLine = material.match(/Subject: ([^\n]+)/)?.[1] || "your subject";
  const topicRows = [...material.matchAll(/^-\s*\[([^\]]+)\]\s*(.+?)\s*\(score (\d+)\)\s*$/gm)].map((m) => ({
    status: m[1].trim(),
    title: m[2].trim(),
    score: Number(m[3]),
  }));
  const formulaSection = material.split("Formulas saved:")[1]?.split("\nFlashcards:")[0] || "";
  const keyFormulas = [...formulaSection.matchAll(/^-\s*(.+)$/gm)]
    .map((m) => m[1].trim())
    .filter((f) => f && f !== "none")
    .slice(0, 20);
  const questionSection = material.split("Practice questions:")[1] || "";
  const qRows = [...questionSection.matchAll(/^-\s*Q:\s*(.+?)\s*→\s*A:\s*(.+?)(?:\s*\[asked (\d+)× in PYQs\])?(?:\s*\[got wrong (\d+)×\])?\s*$/gm)].map((m) => ({
    question: m[1].trim(),
    answer: m[2].trim(),
    asked: Number(m[3] || 0),
    wrong: Number(m[4] || 0),
  }));
  const flashSection = material.split("Flashcards:")[1]?.split("\nPractice questions:")[0] || "";
  const flashRows = [...flashSection.matchAll(/^-\s*Q:\s*(.+?)\s*→\s*A:\s*(.+?)\s*$/gm)].map((m) => ({
    question: m[1].trim(),
    answer: m[2].trim(),
  }));
  const sortedTopics = [...topicRows].sort((a, b) => {
    const aDone = a.status === "done" ? 1 : 0;
    const bDone = b.status === "done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return b.score - a.score;
  });
  const mustRevise = sortedTopics.slice(0, 12).map((t) => ({
    title: t.title.slice(0, 200),
    why:
      t.status === "done"
        ? `Finished, but weak/repeat score ${t.score} — keep it fresh.`
        : `Not finished yet (weak/repeat score ${t.score}) — this is where marks are lost.`,
    minutes: Math.min(45, Math.max(10, 15 + t.score * 5)),
  }));
  const rapidFire = [
    ...[...qRows].sort((a, b) => b.asked * 2 + b.wrong - (a.asked * 2 + a.wrong)),
    ...flashRows.map((f) => ({ ...f, asked: 0, wrong: 0 })),
  ]
    .slice(0, 8)
    .map((r) => ({ question: r.question.slice(0, 400), answer: r.answer.slice(0, 800) }));
  const totalMinutes = mustRevise.reduce((s, t) => s + t.minutes, 0);
  const unfinished = topicRows.filter((t) => t.status !== "done").length;
  const overview =
    `${subjectLine}: you have ${topicRows.length} topics (${unfinished} unfinished), ` +
    `${keyFormulas.length} saved formulas, ${qRows.length} practice questions and ${flashRows.length} flashcards. ` +
    `Focus on the unfinished topics first, then the most repeated and most-got-wrong ones.`;
  const checklist = [
    "Revise the must-revise topics in order — definition first, then one example each.",
    "Read every key formula aloud once, then write it from memory.",
    "Do the rapid-fire questions without looking at the answers.",
    "Re-check the questions you got wrong before — those are the likeliest to repeat.",
    "Check your exam time and admit card, then stop learning new topics.",
    "Sleep on time — a fresh mind beats one more late-night chapter.",
  ].slice(0, 10);
  const timePlan =
    mustRevise.length === 0
      ? "Everything is marked done — spend the remaining time on rapid-fire questions and formulas, then rest."
      : `You have about ${totalMinutes} minutes of must-revise topics. Start with "${mustRevise[0].title}" (${mustRevise[0].minutes} min), then work down the list in order, taking a 5-minute break after every two topics. Keep the last 30 minutes for rapid-fire questions and one final read of the formulas.`;
  return {
    overview: overview.slice(0, 1200),
    mustRevise,
    keyFormulas,
    rapidFire,
    checklist,
    timePlan: timePlan.slice(0, 1200),
  };
}

function generateTopicGuideLocal(prompt) {
  // Topic Guide: short notes for ONE topic, drawn ONLY from the student's
  // own saved material after the "\n---\n" separator (their sources,
  // practice questions and formulas for that topic). Nothing is invented:
  // the topic counts as covered only if its own words actually appear in
  // that material, and the worked example is always empty locally — the
  // local fallback cannot write a real example from the notes, so it
  // leaves it out rather than inventing one.
  const topicMatch = prompt.match(/for ONE topic: "([^"]+)"/);
  const topic = (topicMatch?.[1] || "").trim();
  const material = textAfterSep(prompt);
  const words = topic
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
  const low = material.toLowerCase();
  const covered = words.length > 0 && words.some((w) => low.includes(w));
  if (!covered) return { covered: false, summary: "", keyPoints: [], example: "" };
  const sentences = splitSentences(material.replace(/### [^\n]*/g, " "));
  const summary = sentences.slice(0, 3).join(" ").slice(0, 2000);
  const keyPoints = [];
  for (const line of splitLines(material)) {
    if (keyPoints.length >= 12) break;
    if (line.startsWith("###")) continue;
    const clean = line.replace(/^[\s•\-–—*#]+/, "").trim();
    if (clean.length < 4 || clean.length > 500) continue;
    if (keyPoints.includes(clean)) continue;
    keyPoints.push(clean);
  }
  if (keyPoints.length === 0 && sentences[0]) keyPoints.push(sentences[0]);
  return { covered: true, summary, keyPoints, example: "" };
}

const localInference = {
  async complete(prompt, opts) {
    let out;
    if (prompt.startsWith("Extract every distinct study topic")) {
      out = extractTopicsLocal(textAfterSep(prompt));
    } else if (prompt.startsWith("Extract every formula")) {
      out = extractFormulasLocal(textAfterSep(prompt));
    } else if (prompt.startsWith("Write ") && prompt.includes("exam-style practice questions")) {
      out = generateQuestionsLocal(prompt);
    } else if (prompt.startsWith("Create ") && prompt.includes("quick-revision flashcards")) {
      out = generateFlashcardsLocal(prompt);
    } else if (prompt.startsWith("Turn the study notes below into a study set")) {
      out = processNotesLocal(textAfterSep(prompt));
    } else if (prompt.startsWith("You are building a study guide strictly")) {
      out = generateStudyGuideLocal(textAfterSep(prompt));
    } else if (prompt.startsWith("Answer the student's question using ONLY")) {
      out = askNotesLocal(prompt);
    } else if (prompt.startsWith("You are analysing a student's own previous-year question papers")) {
      out = analyzeRepeatedQuestionsLocal(textAfterSep(prompt));
    } else if (prompt.startsWith("You are Preppo, a friendly study buddy")) {
      out = askPreppoLocal(prompt);
    } else if (prompt.startsWith("Build a LAST-MINUTE prep sheet")) {
      out = generateLastMinutePrepLocal(textAfterSep(prompt));
    } else if (prompt.startsWith("You are writing short study notes for ONE topic:")) {
      out = generateTopicGuideLocal(prompt);
    } else {
      out = generateQuestionsLocal(prompt);
    }
    // Validate against the same Zod schema the real inference uses.
    return opts?.schema ? opts.schema.parse(out) : out;
  },
};

// ---------- Local blob storage (handwritten-notes photos) ----------
// ctx.blobs in Muse stores owned blobs; locally they are plain files
// under ./data/blobs, served back at /blobs/<key>. Keys are generated by
// the server actions (handwritten/<workspace>/<timestamp>-<subjectId>),
// never by the client, and are sanitised here so they can never escape
// the blobs directory.
const BLOBS_DIR = join(ROOT, "data", "blobs");
function safeBlobKey(key) {
  return String(key)
    .split("/")
    .filter((p) => p && p !== "." && p !== "..")
    .join("/");
}
const localBlobs = {
  async put(key, bytes, opts) {
    const safe = safeBlobKey(key);
    const dir = join(BLOBS_DIR, safe.split("/").slice(0, -1).join("/"));
    await mkdir(dir, { recursive: true });
    const path = join(BLOBS_DIR, safe);
    await Bun.write(path, bytes);
    await Bun.write(
      path + ".meta",
      JSON.stringify({ contentType: opts?.contentType || "application/octet-stream" }),
    );
  },
  async getUrl(key) {
    return `/blobs/${safeBlobKey(key)}`;
  },
};

// ---------- ctx shim (what the Muse runtime normally provides) ----------
const ctx = {
  viewer: { isOwner: true, source: "local", userId: "local" },
  db: () => db,
  inference: localInference,
  blobs: localBlobs,
  invalidateQueries: () => {},
};

// ---------- HTTP server ----------
const PUBLIC = join(ROOT, "public");

// Security (M1, 17 Dec 2026): cap the request body so a huge payload cannot
// fill memory. 15 MB leaves room for the largest legit request (a photo
// upload of about 14M base64 characters plus JSON overhead).
const MAX_BODY_BYTES = 15 * 1024 * 1024;
async function readBodyText(req) {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      try { await reader.cancel(); } catch { /* already closed */ }
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
  return new TextDecoder().decode(buf);
}

async function handleActions(req) {
  const contentType = String(req.headers.get("content-type") || "").toLowerCase();
  if (!contentType.startsWith("application/json")) {
    return Response.json({ error: "Expected application/json" }, { status: 415 });
  }
  const text = await readBodyText(req);
  if (text === null) {
    return Response.json({ error: "Request body too large" }, { status: 413 });
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const def = Actions[body?.action];
  if (!def) {
    return Response.json({ error: "Unknown action" }, { status: 404 });
  }
  try {
    const args = def.request.parse(body.args ?? {});
    const result = await def.handler(ctx, args);
    const data = def.response.parse(result);
    return Response.json({ data });
  } catch (err) {
    // Validation messages are safe to show; internal errors are logged on
    // the server only and answered generically so details never leak.
    if (err?.issues?.length) {
      const message = err.issues.map((i) => `${i.path?.join(".")}: ${i.message}`).join("; ");
      return Response.json({ error: message }, { status: 400 });
    }
    console.error(err);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 400 });
  }
}


// Security (H1, 17 Dec 2026): this server has no login and full access to
// the user's data, so it must only ever answer this computer itself.
// Binding to 127.0.0.1 (below) stops the LAN; these checks stop other
// websites in the user's browser (CSRF / DNS rebinding) from calling it.
function isLocalHostHeader(host) {
  if (!host) return false;
  const name = String(host).toLowerCase().replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  return name === "localhost" || name === "127.0.0.1" || name === "::1";
}
function localRequestError(req) {
  if (!isLocalHostHeader(req.headers.get("host"))) return "Forbidden host";
  const origin = req.headers.get("origin");
  if (origin) {
    let ok = false;
    try { ok = isLocalHostHeader(new URL(origin).host); } catch { ok = false; }
    if (!ok) return "Forbidden origin";
  }
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return "Forbidden site";
  return null;
}

Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  async fetch(req) {
    const localError = localRequestError(req);
    if (localError) return Response.json({ error: localError }, { status: 403 });
    const url = new URL(req.url);
    if (url.pathname === "/actions" && req.method === "POST") {
      return handleActions(req);
    }
    if (url.pathname === "/health") {
      return Response.json({ ok: true, app: "PrepPilot localhost" });
    }
    if (url.pathname.startsWith("/blobs/")) {
      const safe = url.pathname
        .slice("/blobs/".length)
        .split("/")
        .filter((p) => p && p !== "." && p !== "..")
        .join("/");
      const filePath = join(BLOBS_DIR, safe);
      if (!filePath.startsWith(BLOBS_DIR) || safe.endsWith(".meta")) return new Response("Forbidden", { status: 403 });
      const file = Bun.file(filePath);
      if (!(await file.exists())) return new Response("Not found", { status: 404 });
      // Only ever serve known-safe types inline; anything else (including a
      // stored SVG/HTML type) becomes a generic download type. nosniff stops
      // browsers second-guessing the type, and the CSP sandbox means even a
      // directly opened blob cannot run script on this origin.
      const SAFE_BLOB_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];
      let type = "application/octet-stream";
      try {
        const meta = JSON.parse(await Bun.file(filePath + ".meta").text());
        if (SAFE_BLOB_TYPES.includes(meta.contentType)) type = meta.contentType;
      } catch {
        // No meta file — serve with a generic type.
      }
      return new Response(file, {
        headers: {
          "content-type": type,
          "x-content-type-options": "nosniff",
          "content-security-policy": "sandbox",
          "content-disposition": "inline",
        },
      });
    }
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = Bun.file(join(PUBLIC, path));
    if (await file.exists()) return new Response(file, { headers: { "x-content-type-options": "nosniff" } });
    return new Response("Not found", { status: 404 });
  },
});

console.log(`PrepPilot running at http://localhost:${PORT}`);
console.log(`Data file: ${DB_PATH}`);
