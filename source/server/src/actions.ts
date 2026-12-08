// PrepPilot actions: subjects & exam dates, syllabus topics (typed in or
// extracted by the model from text the user pastes), a generated daily
// revision plan, AI practice questions from the user's own topics, and a
// study-session log for progress tracking.
//
// PRIVACY MODEL — every row belongs to exactly one person's private
// workspace, keyed by workspaceKey(ctx) from the verified viewer identity:
// the owner sees only the owner's rows, and every other visitor gets their
// own isolated workspace that starts completely empty. No action ever
// reads or writes another workspace's rows, and nothing is seeded for a
// new workspace — each person adds their own subjects, exam dates, topics
// and unit tests. There is no login: the app opens straight into the
// caller's own workspace.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { extractText, getDocumentProxy } from "unpdf";
import { extractRawText } from "mammoth";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

// The private workspace key for the person calling the action, derived
// from the verified viewer identity. The owner (Prateek, on his own copy)
// maps to "owner", which is also the key his existing rows were migrated
// to. Anyone else is keyed by their own verified identity, so their data
// can never mix with the owner's or with another visitor's. A caller with
// NO verified identity gets an isolated "unverified" workspace — never
// the shared "owner" fallback, so an unverified caller can never land in
// the owner's workspace.
function workspaceKey(ctx: Ctx): string {
  const v = ctx.viewer;
  if (!v) return "unverified";
  if (v.isOwner) return "owner";
  if (v.source === "peer") return `peer:${v.museId}`;
  if (v.source === "local") return `local:${v.userId}`;
  return `cf:${v.tokenId}`;
}

// Settings are stored per workspace. The owner's existing daily-minutes
// row keeps its original key so his saved target survives the migration.
function scopedSettingKey(key: string, base: string): string {
  return key === "owner" ? base : `${base}:${key}`;
}

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date");

const subjectOut = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  examDate: z.string(),
  examTime: z.string(),
});
const topicOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  unit: z.string(),
  title: z.string(),
  status: z.enum(["todo", "learning", "done"]),
});
const taskOut = z.object({
  id: z.number(),
  date: z.string(),
  subjectId: z.number(),
  topicId: z.number().nullable(),
  title: z.string(),
  kind: z.enum(["learn", "revise"]),
  minutes: z.number(),
  startTime: z.string(),
  endTime: z.string(),
  done: z.boolean(),
});
const timetablePrefsOut = z.object({
  startTime: z.string(),
  focusMinutes: z.number(),
  breakMinutes: z.number(),
  strategy: z.enum(["balanced", "exam_first", "weak_first", "rotation"]),
});
const questionOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  topicId: z.number().nullable(),
  question: z.string(),
  answer: z.string(),
  mastered: z.boolean(),
  wrongCount: z.number(),
  timesAsked: z.number(),
});
const videoLessonOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  topicId: z.number().nullable(),
  title: z.string(),
  url: z.string(),
  note: z.string(),
  watched: z.boolean(),
});
const handwrittenNoteOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  topicId: z.number().nullable(),
  title: z.string(),
  imageUrl: z.string(),
  mimeType: z.string(),
});
const unitTestOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  title: z.string(),
  date: z.string(),
  maxMarks: z.number(),
  marks: z.number().nullable(),
});
const formulaOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  topicId: z.number().nullable(),
  title: z.string(),
  formula: z.string(),
  note: z.string(),
});
const flashcardOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  topicId: z.number().nullable(),
  front: z.string(),
  back: z.string(),
  known: z.boolean(),
  misses: z.number(),
});
const mockAttemptOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  total: z.number(),
  correct: z.number(),
  durationSeconds: z.number(),
  takenAt: z.string(),
});
const dailyQuizOut = z.object({
  id: z.number(),
  date: z.string(),
  total: z.number(),
  correct: z.number(),
  takenAt: z.string(),
});
const pyqOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  title: z.string(),
  year: z.string(),
  kind: z.enum(["link", "note"]),
  link: z.string(),
  note: z.string(),
});
const sourceOut = z.object({
  id: z.number(),
  subjectId: z.number(),
  topicId: z.number().nullable(),
  title: z.string(),
  content: z.string(),
});
const sessionOut = z.object({
  id: z.number(),
  date: z.string(),
  subjectId: z.number().nullable(),
  minutes: z.number(),
  note: z.string(),
});
const promoOut = z.object({
  email: z.string(),
  updates: z.boolean(),
  features: z.boolean(),
  tips: z.boolean(),
  subscribed: z.boolean(),
});
const promoSubscriberOut = z.object({
  email: z.string(),
  updates: z.boolean(),
  features: z.boolean(),
  tips: z.boolean(),
  subscribed: z.boolean(),
  subscribedAt: z.string(),
});

const okResponse = z.object({ ok: z.literal(true) });

// ---------- Curated best-video picks (Learn Hub) ----------
// One specific, verified YouTube video per topic family, from the
// student's own known revision channels: CodeWithHarry (Python),
// Apna College (Web Dev), Neso Academy (Electronics / Digital Logic),
// NPTEL (Probability & Statistics) and 3Blue1Brown (Linear Algebra).
// EVERY video id below was verified against a real page on 2026-12-07
// (channel pages, lecture-notes indexes and course listings — see
// DATA-PLAN.md). No id is ever guessed: a topic with no verified match
// returns found:false and the client falls back to the YouTube search
// flow, where the student picks the video themselves.
type CuratedPick = { videoId: string; title: string; channel: string; startSeconds: number };
type PickRule = { keywords: string[]; pick: CuratedPick };

const CWH_COURSE: Omit<CuratedPick, "startSeconds"> = {
  videoId: "gfDE2a7MKjA",
  title: "Python Tutorial For Beginners In Hindi (With Notes) — CodeWithHarry",
  channel: "CodeWithHarry",
};
const PYTHON_RULES: PickRule[] = [
  { keywords: ["inheritance", "polymorphism", "encapsulation", "abstraction"], pick: { ...CWH_COURSE, startSeconds: 35310 } },
  { keywords: ["oop", "oops", "object oriented", "object-oriented", "class and object", "classes and objects"], pick: { ...CWH_COURSE, startSeconds: 29318 } },
  { keywords: ["file"], pick: { ...CWH_COURSE, startSeconds: 25615 } },
  { keywords: ["function", "recursion", "lambda"], pick: { ...CWH_COURSE, startSeconds: 22055 } },
  { keywords: ["loop", "iteration", "while", "for loop"], pick: { ...CWH_COURSE, startSeconds: 18874 } },
  { keywords: ["conditional", "if else", "if-else", "decision making"], pick: { ...CWH_COURSE, startSeconds: 15561 } },
  { keywords: ["dictionary", "dict", "set", "sets"], pick: { ...CWH_COURSE, startSeconds: 12012 } },
  { keywords: ["list", "tuple"], pick: { ...CWH_COURSE, startSeconds: 9304 } },
  { keywords: ["string"], pick: { ...CWH_COURSE, startSeconds: 5950 } },
  { keywords: ["variable", "data type", "datatype", "operator", "type casting"], pick: { ...CWH_COURSE, startSeconds: 2675 } },
  { keywords: ["module", "pip", "comment", "library", "libraries"], pick: { ...CWH_COURSE, startSeconds: 857 } },
  { keywords: ["introduction", "intro", "basics", "getting started", "setup", "installation", "overview"], pick: { ...CWH_COURSE, startSeconds: 538 } },
];
// Topics the verified CodeWithHarry course does NOT cover — no pick is
// invented for them; the client shows the search flow instead.
const PYTHON_UNCOVERED = ["numpy", "pandas", "matplotlib", "dataframe", "data analysis", "seaborn", "scipy"];

const WEB_RULES: PickRule[] = [
  { keywords: ["javascript", "dom", "event handling"], pick: { videoId: "ajdRvxDWH4w", title: "JavaScript Full Course — Lecture 1: Variables & Data Types — Apna College", channel: "Apna College", startSeconds: 0 } },
  { keywords: ["css", "flexbox", "grid", "styling", "stylesheet"], pick: { videoId: "ESnrn1kAD4E", title: "CSS One Shot — Apna College", channel: "Apna College", startSeconds: 0 } },
  { keywords: ["roadmap", "web development", "overview"], pick: { videoId: "z0n1aQ3IxWI", title: "What is Web Development? Complete Roadmap — Apna College", channel: "Apna College", startSeconds: 0 } },
  { keywords: ["html", "web page", "markup"], pick: { videoId: "HcOc7P5BMi4", title: "HTML One Shot — Apna College", channel: "Apna College", startSeconds: 0 } },
];
const WEB_DEFAULT: CuratedPick = { videoId: "HcOc7P5BMi4", title: "HTML One Shot — Apna College", channel: "Apna College", startSeconds: 0 };

function neso(videoId: string, title: string): CuratedPick {
  return { videoId, title: `${title} — Neso Academy`, channel: "Neso Academy", startSeconds: 0 };
}
const NESO_RULES: PickRule[] = [
  { keywords: ["don't care", "dont care"], pick: neso("_F9nAb6m4U4", "Don't Care in Karnaugh Map (K' Map)") },
  { keywords: ["quine", "mccluskey", "tabular method"], pick: neso("l1jgq0R5EwQ", "Quine-McCluskey Minimization Technique (Tabular Method)") },
  { keywords: ["karnaugh", "k-map", "kmap", "k' map"], pick: neso("FPrcIhqNPVo", "Karnaugh Map (K' Map) — Part 1") },
  { keywords: ["master slave", "master-slave"], pick: neso("t2LZtaNck_g", "Master Slave JK Flip Flop") },
  { keywords: ["race around", "racing"], pick: neso("trPGhO7MPnw", "Race Around Condition in JK Flip Flop") },
  { keywords: ["sr flip", "sr latch", "s-r flip"], pick: neso("HZg7fNu-l24", "Introduction to SR Flip Flop") },
  { keywords: ["jk flip"], pick: neso("j6krFp511HA", "Introduction to JK Flip Flop") },
  { keywords: ["d flip"], pick: neso("dnfXXpW7tIw", "Introduction to D Flip Flop") },
  { keywords: ["t flip"], pick: neso("wcfnEla_Y78", "Introduction to T Flip Flop") },
  { keywords: ["flip flop conversion", "flip-flop conversion", "flip flop conversions"], pick: neso("ApJ972OYyXQ", "Flip Flop Conversions — 5 Steps") },
  { keywords: ["latch"], pick: neso("kt8d3CYWGH4", "SR Latch — NOR and NAND SR Latch") },
  { keywords: ["preset", "clear input"], pick: neso("mXoQ4WAQ0qk", "Preset and Clear Inputs in Flip Flop") },
  { keywords: ["triggering", "edge trigger"], pick: neso("Pi_MHyMoenA", "Triggering Methods in Flip Flops") },
  { keywords: ["flip flop", "flip-flop"], pick: neso("HZg7fNu-l24", "Introduction to SR Flip Flop") },
  { keywords: ["mealy", "moore", "state machine", "fsm"], pick: neso("0_OZKWdCixw", "Mealy and Moore State Machines — Part 1") },
  { keywords: ["state reduction"], pick: neso("IXORIs1dHs0", "State Reduction and Assignment") },
  { keywords: ["state diagram", "state table", "state equation"], pick: neso("NNOSWnTHakY", "Introduction to State Table, State Diagram & State Equation") },
  { keywords: ["sequence detector", "pattern detector"], pick: neso("XNAK-L7NlOM", "Sequence or Pattern Detector") },
  { keywords: ["asm chart"], pick: neso("HjD5mVbbBK4", "ASM Chart") },
  { keywords: ["sequential circuit"], pick: neso("AaN72s5WfOM", "Introduction to Sequential Circuits") },
  { keywords: ["johnson"], pick: neso("X4mx7J1ckyU", "Johnson's Counter (Twisted Ring Counter)") },
  { keywords: ["ring counter"], pick: neso("yOW-JsJL1Ks", "Ring Counter") },
  { keywords: ["decade counter", "bcd ripple", "bcd counter"], pick: neso("fKVZpupyP_o", "Decade (BCD) Ripple Counter") },
  { keywords: ["counter"], pick: neso("iaIu5SYmWVM", "Introduction to Counters") },
  { keywords: ["universal shift"], pick: neso("AEGzpMlOsvc", "Universal Shift Register") },
  { keywords: ["shift register"], pick: neso("unorn9n-UpE", "Shift Register (SISO Mode)") },
  { keywords: ["register"], pick: neso("-paFaxtTCkI", "Introduction to Registers") },
  { keywords: ["seven segment"], pick: neso("smeUN1Bxj3M", "Seven Segment Display Decoder") },
  { keywords: ["programmable logic array", "pla"], pick: neso("jrQ1YYgiOTo", "Programmable Logic Array (PLA)") },
  { keywords: ["programmable array logic", "pal"], pick: neso("qlq4NHk5Y_w", "Programmable Array Logic (PAL)") },
  { keywords: ["priority encoder"], pick: neso("kEj-m3YuGa4", "Priority Encoder") },
  { keywords: ["multiplexer", "mux"], pick: neso("FKvnmxte98A", "Introduction to Multiplexers") },
  { keywords: ["demultiplexer", "demux"], pick: neso("t3Ed13z9uz8", "Introduction to Demultiplexer") },
  { keywords: ["encoder", "decoder"], pick: neso("feBvhLFQEDk", "Introduction to Encoders and Decoders") },
  { keywords: ["comparator"], pick: neso("BhUUmbz76P0", "2-Bit Comparator") },
  { keywords: ["carry lookahead", "cla adder"], pick: neso("6Z1WikEWxH0", "Carry Lookahead Adder — Part 1") },
  { keywords: ["bcd adder"], pick: neso("9O7OJi7RCLQ", "BCD Adder") },
  { keywords: ["full subtractor"], pick: neso("dBXGGWbtt6U", "Full Subtractor") },
  { keywords: ["half subtractor"], pick: neso("SV4VTYWxKV4", "Half Subtractor") },
  { keywords: ["subtractor"], pick: neso("dBXGGWbtt6U", "Full Subtractor") },
  { keywords: ["full adder"], pick: neso("RK3P9L2ZXk4", "Full Adder") },
  { keywords: ["half adder"], pick: neso("aLUY-s7LSns", "Half Adder") },
  { keywords: ["adder"], pick: neso("RK3P9L2ZXk4", "Full Adder") },
  { keywords: ["parity"], pick: neso("RfTGvpY2Z5Y", "4-Bit Even Parity Generator") },
  { keywords: ["universal gate"], pick: neso("ChtmE09BSy0", "NAND Gate as Universal Gate — Part 1") },
  { keywords: ["multiplier"], pick: neso("7Bz9IgFNhDo", "2-Bit Multiplier Using Half Adders") },
  { keywords: ["logic gate", "gates"], pick: neso("iogRGu7nbJw", "Logic Gates — Part 2") },
  { keywords: ["sop", "sum of product"], pick: neso("xnLBbOYYnHM", "Sum of Products (SOP Form) — Part 1") },
  { keywords: ["pos", "product of sum"], pick: neso("nXsiLPJfDZ4", "Product of Sums (POS Form) — Part 1") },
  { keywords: ["canonical", "minimal form"], pick: neso("Km5pTz67uGc", "Minimal to Canonical Form Conversion — Part 1") },
  { keywords: ["redundancy"], pick: neso("3pbH9IhxwOg", "Redundancy Theorem (Boolean Algebra Trick)") },
  { keywords: ["venn"], pick: neso("xsG3J7cxloM", "Venn Diagram") },
  { keywords: ["self dual", "dual form"], pick: neso("37XqJqt0Jl4", "Self Dual") },
  { keywords: ["boolean"], pick: neso("WW-NPtIzHwk", "Introduction to Boolean Algebra — Part 1") },
  { keywords: ["2's complement", "2s complement", "two's complement", "1's complement", "1s complement"], pick: neso("S_fPMrrIA30", "1's and 2's Complement") },
  { keywords: ["complement"], pick: neso("ldFofOqKcPs", "r's Complement") },
  { keywords: ["signed magnitude", "data representation"], pick: neso("1k71RxUtgUY", "Data Representation using Signed Magnitude") },
  { keywords: ["binary addition"], pick: neso("Ri0VhKhw7dY", "Binary Addition") },
  { keywords: ["binary subtraction"], pick: neso("31N9tjaWZbs", "Binary Subtraction") },
  { keywords: ["binary multiplication"], pick: neso("_kwXcIV7dyo", "Binary Multiplication") },
  { keywords: ["binary"], pick: neso("w7ZLvYAi6pY", "Binary Number System") },
  { keywords: ["number system"], pick: neso("crSGS1uBSNQ", "Introduction to Number Systems") },
  { keywords: ["analog signal"], pick: neso("F5h3z8p9dPg", "What is an Analog Signal?") },
  { keywords: ["digital signal"], pick: neso("jRL9ag3riJY", "What is Digital Signal?") },
  { keywords: ["signal"], pick: neso("M0mx8S05v60", "What is Signal?") },
  { keywords: ["combinational"], pick: neso("SzV4l0_1MCQ", "Combinational vs Sequential Circuits") },
];
const NESO_DEFAULT: CuratedPick = neso("2xXErGeeb_Q", "Introduction to Digital Electronics");

function b1b(videoId: string, title: string): CuratedPick {
  return { videoId, title: `${title} — 3Blue1Brown (Essence of Linear Algebra)`, channel: "3Blue1Brown", startSeconds: 0 };
}
const LA_RULES: PickRule[] = [
  { keywords: ["eigenvalue", "eigenvalues", "eigenvector", "eigenvectors", "eigen decomposition"], pick: b1b("PFDu9oVAE-g", "Eigenvectors and eigenvalues — Chapter 14") },
  { keywords: ["change of basis"], pick: b1b("P2LTAUO1TdA", "Change of basis — Chapter 13") },
  { keywords: ["inverse", "column space", "null space"], pick: b1b("uQhTuRlWMxw", "Inverse matrices, column space and null space — Chapter 7") },
  { keywords: ["determinant"], pick: b1b("Ip3X9LOh2dk", "The determinant — Chapter 6") },
  { keywords: ["abstract vector"], pick: b1b("TgKwz5Ikpc8", "Abstract vector spaces") },
  { keywords: ["transformation"], pick: b1b("kYB8IZa5AuE", "Linear transformations and matrices — Chapter 3") },
  { keywords: ["span", "basis", "linear combination"], pick: b1b("k7RM-ot2NWY", "Linear combinations, span, and basis vectors — Chapter 2") },
  { keywords: ["vector", "matrix", "matrices", "linear", "rank", "subspace", "orthogonal"], pick: b1b("fNk_zzaMoSs", "Vectors — Chapter 1") },
];
const LA_DEFAULT: CuratedPick = b1b("fNk_zzaMoSs", "Vectors — Chapter 1");
const NPTEL_DEFAULT: CuratedPick = {
  videoId: "EYRPpw2BI1s",
  title: "Probability & Random Variables — Lecture 1: Introduction to the Theory of Probability — NPTEL",
  channel: "NPTEL",
  startSeconds: 0,
};
const LINEAR_ALGEBRA_WORDS_SERVER = ["linear", "matrix", "matrices", "vector", "eigenvalue", "eigenvalues", "eigenvector", "eigenvectors", "determinant", "rank", "subspace", "transformation", "span", "basis", "orthogonal"];

// Keyword matching uses word boundaries, so short keywords can't fire
// inside longer words ("oop" must not match "loops", "set" must not
// match "setup", "pla" must not match "display"). An optional plural
// suffix is allowed, so "loop" still matches "loops" and "variable"
// matches "variables".
function topicMatches(topic: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}(?:e?s)?([^a-z0-9]|$)`).test(topic);
}
function matchRules(rules: PickRule[], topic: string): CuratedPick | null {
  for (const rule of rules) {
    if (rule.keywords.some((k) => topicMatches(topic, k))) return rule.pick;
  }
  return null;
}

// Returns the curated pick for a subject + topic title, or null when no
// verified video exists for it. Subject families mirror the client's
// knownSourceFor detection.
function curatedPickFor(subjectCode: string, subjectName: string, topicTitle: string): CuratedPick | null {
  const code = subjectCode.toUpperCase();
  const name = subjectName.toLowerCase();
  const topic = topicTitle.toLowerCase();
  if (code.includes("CSE101") || name.includes("python")) {
    if (PYTHON_UNCOVERED.some((w) => topicMatches(topic, w))) return null;
    return matchRules(PYTHON_RULES, topic) ?? { ...CWH_COURSE, startSeconds: 0 };
  }
  if (code.includes("CSE102") || name.includes("web")) {
    return matchRules(WEB_RULES, topic) ?? WEB_DEFAULT;
  }
  if (code.includes("ECE") || name.includes("electronic") || name.includes("digital logic")) {
    return matchRules(NESO_RULES, topic) ?? NESO_DEFAULT;
  }
  if (code.includes("MAT") || name.includes("math") || name.includes("probability") || name.includes("statistics") || name.includes("algebra")) {
    if (LINEAR_ALGEBRA_WORDS_SERVER.some((w) => topicMatches(topic, w))) {
      return matchRules(LA_RULES, topic) ?? LA_DEFAULT;
    }
    return NPTEL_DEFAULT;
  }
  return null;
}

const bestVideoPickResponse = z.object({
  found: z.boolean(),
  videoId: z.string(),
  title: z.string(),
  channel: z.string(),
  url: z.string(),
  embedUrl: z.string(),
  startSeconds: z.number().int().nonnegative(),
});

// One Topic Guide (Learn Hub): the curated video pick for a topic plus
// study notes grounded only in the caller's own saved material. When
// hasMaterial is false the caller has saved nothing for the topic; when
// covered is false their material doesn't cover it — in both cases the
// note sections are empty and the UI labels them "not in your material"
// instead of showing invented notes.
const topicGuideResponse = z.object({
  topicId: z.number(),
  topicTitle: z.string(),
  subjectId: z.number(),
  pick: bestVideoPickResponse,
  hasMaterial: z.boolean(),
  covered: z.boolean(),
  summary: z.string(),
  keyPoints: z.array(z.string()),
  example: z.string(),
  formulas: z.array(z.object({ title: z.string(), formula: z.string(), note: z.string() })),
  sourceTitles: z.array(z.string()),
  questionCount: z.number(),
  formulaCount: z.number(),
});

function parseDate(value: string): Date {
  const [y = 1970, m = 1, d = 1] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function toISODate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}
function timeToMinutes(value: string): number {
  const [h = 9, m = 0] = value.split(":").map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
}
function minutesToTime(total: number): string {
  const capped = Math.max(0, Math.min(23 * 60 + 59, total));
  const hh = String(Math.floor(capped / 60)).padStart(2, "0");
  const mm = String(capped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}
function todayKolkata(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
const EXAM_TIME_RE =
  /^\d{1,2}:\d{2}\s*(AM|PM)(\s*[–-]\s*\d{1,2}:\d{2}\s*(AM|PM))?$/i;
function assertExamTime(value: string) {
  const v = value.trim();
  if (v && !EXAM_TIME_RE.test(v)) {
    throw new Error("Use an exam time like 10:00 AM – 12:30 PM.");
  }
}
function assertFutureExamDate(value: string) {
  if (value < todayKolkata()) {
    throw new Error("Exam date can't be in the past — pick a future date.");
  }
}

export const Actions = {
  getState: defineAction({
    description:
      "Returns the calling person's own PrepPilot state only: subjects with exam dates, topics, plan tasks in a date range, practice questions, recent study sessions, and daily study-minutes target. A new workspace returns empty lists.",
    request: z.object({ fromDate: dateString, toDate: dateString }),
    response: z.object({
      subjects: z.array(subjectOut),
      topics: z.array(topicOut),
      tasks: z.array(taskOut),
      questions: z.array(questionOut),
      sessions: z.array(sessionOut),
      unitTests: z.array(unitTestOut),
      formulas: z.array(formulaOut),
      flashcards: z.array(flashcardOut),
      mockAttempts: z.array(mockAttemptOut),
      dailyQuizAttempts: z.array(dailyQuizOut),
      pyqs: z.array(pyqOut),
      videoLessons: z.array(videoLessonOut),
      handwrittenNotes: z.array(handwrittenNoteOut),
      sources: z.array(sourceOut),
      dailyMinutes: z.number(),
      timetable: timetablePrefsOut,
      isOwner: z.boolean(),
      promo: promoOut.nullable(),
    }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const [subjectRows, topicRows, taskRows, questionRows, sessionRows, settingRows, unitTestRows, formulaRows, flashcardRows, mockAttemptRows, sourceRows, promoRows, dailyQuizRows, pyqRows, videoRows, handwrittenRows] =
        await Promise.all([
          db
            .select()
            .from(schema.subjects)
            .where(eq(schema.subjects.workspaceKey, key))
            .orderBy(asc(schema.subjects.examDate)),
          db
            .select()
            .from(schema.topics)
            .where(eq(schema.topics.workspaceKey, key))
            .orderBy(asc(schema.topics.id)),
          db
            .select()
            .from(schema.tasks)
            .where(
              and(
                eq(schema.tasks.workspaceKey, key),
                gte(schema.tasks.date, args.fromDate),
                lte(schema.tasks.date, args.toDate),
              ),
            )
            .orderBy(asc(schema.tasks.date), asc(schema.tasks.id)),
          db
            .select()
            .from(schema.questions)
            .where(eq(schema.questions.workspaceKey, key))
            .orderBy(desc(schema.questions.id))
            .limit(300),
          db
            .select()
            .from(schema.sessions)
            .where(eq(schema.sessions.workspaceKey, key))
            .orderBy(desc(schema.sessions.id))
            .limit(60),
          db.select().from(schema.settings),
          db
            .select()
            .from(schema.unitTests)
            .where(eq(schema.unitTests.workspaceKey, key))
            .orderBy(asc(schema.unitTests.date)),
          db
            .select()
            .from(schema.formulas)
            .where(eq(schema.formulas.workspaceKey, key))
            .orderBy(asc(schema.formulas.id)),
          db
            .select()
            .from(schema.flashcards)
            .where(eq(schema.flashcards.workspaceKey, key))
            .orderBy(asc(schema.flashcards.id)),
          db
            .select()
            .from(schema.mockAttempts)
            .where(eq(schema.mockAttempts.workspaceKey, key))
            .orderBy(desc(schema.mockAttempts.id))
            .limit(30),
          db
            .select()
            .from(schema.sources)
            .where(eq(schema.sources.workspaceKey, key))
            .orderBy(asc(schema.sources.id)),
          db
            .select()
            .from(schema.promoSubscribers)
            .where(eq(schema.promoSubscribers.workspaceKey, key))
            .limit(1),
          db
            .select()
            .from(schema.dailyQuizAttempts)
            .where(eq(schema.dailyQuizAttempts.workspaceKey, key))
            .orderBy(desc(schema.dailyQuizAttempts.id))
            .limit(30),
          db
            .select()
            .from(schema.pyqPapers)
            .where(eq(schema.pyqPapers.workspaceKey, key))
            .orderBy(asc(schema.pyqPapers.id)),
          db
            .select()
            .from(schema.videoLessons)
            .where(eq(schema.videoLessons.workspaceKey, key))
            .orderBy(asc(schema.videoLessons.id)),
          db
            .select()
            .from(schema.handwrittenNotes)
            .where(eq(schema.handwrittenNotes.workspaceKey, key))
            .orderBy(desc(schema.handwrittenNotes.id)),
        ]);
      const handwrittenNotes = await Promise.all(
        handwrittenRows.map(async (n) => ({
          id: n.id,
          subjectId: n.subjectId,
          topicId: n.topicId,
          title: n.title,
          imageUrl: await ctx.blobs.getUrl(n.blobKey),
          mimeType: n.mimeType,
        })),
      );
      const getSetting = (base: string) =>
        settingRows.find((r) => r.key === scopedSettingKey(key, base))?.value;
      const daily = getSetting("daily_minutes");
      const ttStart = getSetting("tt_start_time") || "09:00";
      const ttFocus = Number(getSetting("tt_focus_minutes")) || 45;
      const ttBreak = Number(getSetting("tt_break_minutes")) || 10;
      const ttStrategyRaw = getSetting("tt_strategy") || "balanced";
      const ttStrategy = (["balanced", "exam_first", "weak_first", "rotation"] as const).includes(ttStrategyRaw as never)
        ? (ttStrategyRaw as "balanced" | "exam_first" | "weak_first" | "rotation")
        : "balanced";
      return {
        subjects: subjectRows.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          examDate: s.examDate,
          examTime: s.examTime,
        })),
        topics: topicRows.map((t) => ({
          id: t.id,
          subjectId: t.subjectId,
          unit: t.unit,
          title: t.title,
          status: t.status,
        })),
        tasks: taskRows.map((t) => ({
          id: t.id,
          date: t.date,
          subjectId: t.subjectId,
          topicId: t.topicId,
          title: t.title,
          kind: t.kind,
          minutes: t.minutes,
          startTime: t.startTime ?? "",
          endTime: t.endTime ?? "",
          done: t.done === 1,
        })),
        questions: questionRows.map((q) => ({
          id: q.id,
          subjectId: q.subjectId,
          topicId: q.topicId,
          question: q.question,
          answer: q.answer,
          mastered: q.mastered === 1,
          wrongCount: q.wrongCount,
          timesAsked: q.timesAsked ?? 0,
        })),
        sessions: sessionRows.map((s) => ({
          id: s.id,
          date: s.date,
          subjectId: s.subjectId,
          minutes: s.minutes,
          note: s.note,
        })),
        dailyMinutes: daily ? Number(daily) || 360 : 360,
        timetable: {
          startTime: ttStart,
          focusMinutes: ttFocus,
          breakMinutes: ttBreak,
          strategy: ttStrategy,
        },
        unitTests: unitTestRows.map((u) => ({
          id: u.id,
          subjectId: u.subjectId,
          title: u.title,
          date: u.date,
          maxMarks: u.maxMarks,
          marks: u.marks,
        })),
        formulas: formulaRows.map((f) => ({
          id: f.id,
          subjectId: f.subjectId,
          topicId: f.topicId,
          title: f.title,
          formula: f.formula,
          note: f.note,
        })),
        flashcards: flashcardRows.map((c) => ({
          id: c.id,
          subjectId: c.subjectId,
          topicId: c.topicId,
          front: c.front,
          back: c.back,
          known: c.known === 1,
          misses: c.misses,
        })),
        mockAttempts: mockAttemptRows.map((m) => ({
          id: m.id,
          subjectId: m.subjectId,
          total: m.total,
          correct: m.correct,
          durationSeconds: m.durationSeconds,
          takenAt: m.createdAt.toISOString(),
        })),
        dailyQuizAttempts: dailyQuizRows.map((a) => ({
          id: a.id,
          date: a.date,
          total: a.total,
          correct: a.correct,
          takenAt: a.createdAt.toISOString(),
        })),
        pyqs: pyqRows.map((p) => ({
          id: p.id,
          subjectId: p.subjectId,
          title: p.title,
          year: p.year,
          kind: p.kind,
          link: p.link,
          note: p.note,
        })),
        videoLessons: videoRows.map((v) => ({
          id: v.id,
          subjectId: v.subjectId,
          topicId: v.topicId,
          title: v.title,
          url: v.url,
          note: v.note,
          watched: v.watched === 1,
        })),
        handwrittenNotes,
        sources: sourceRows.map((s) => ({
          id: s.id,
          subjectId: s.subjectId,
          topicId: s.topicId,
          title: s.title,
          content: s.content,
        })),
        isOwner: key === "owner",
        promo: promoRows[0]
          ? {
              email: promoRows[0].email,
              updates: promoRows[0].updates === 1,
              features: promoRows[0].features === 1,
              tips: promoRows[0].tips === 1,
              subscribed: promoRows[0].status === "subscribed",
            }
          : null,
      };
    },
  }),

  resetWorkspace: defineAction({
    description:
      "Deletes everything in the calling person's own workspace — subjects, topics, plan tasks, questions, study sessions and their daily-minutes setting — so they can start completely fresh. Other people's workspaces are untouched.",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const statements: BatchItem<"sqlite">[] = [
        db.delete(schema.tasks).where(eq(schema.tasks.workspaceKey, key)),
        db.delete(schema.questions).where(eq(schema.questions.workspaceKey, key)),
        db.delete(schema.sessions).where(eq(schema.sessions.workspaceKey, key)),
        db.delete(schema.unitTests).where(eq(schema.unitTests.workspaceKey, key)),
        db.delete(schema.formulas).where(eq(schema.formulas.workspaceKey, key)),
        db.delete(schema.flashcards).where(eq(schema.flashcards.workspaceKey, key)),
        db.delete(schema.mockAttempts).where(eq(schema.mockAttempts.workspaceKey, key)),
        db.delete(schema.dailyQuizAttempts).where(eq(schema.dailyQuizAttempts.workspaceKey, key)),
        db.delete(schema.pyqPapers).where(eq(schema.pyqPapers.workspaceKey, key)),
        db.delete(schema.videoLessons).where(eq(schema.videoLessons.workspaceKey, key)),
        db.delete(schema.handwrittenNotes).where(eq(schema.handwrittenNotes.workspaceKey, key)),
        db.delete(schema.sources).where(eq(schema.sources.workspaceKey, key)),
        db.delete(schema.promoSubscribers).where(eq(schema.promoSubscribers.workspaceKey, key)),
        db.delete(schema.topics).where(eq(schema.topics.workspaceKey, key)),
        db.delete(schema.subjects).where(eq(schema.subjects.workspaceKey, key)),
        db
          .delete(schema.settings)
          .where(eq(schema.settings.key, scopedSettingKey(key, "daily_minutes"))),
        db
          .delete(schema.settings)
          .where(eq(schema.settings.key, scopedSettingKey(key, "tt_start_time"))),
        db
          .delete(schema.settings)
          .where(eq(schema.settings.key, scopedSettingKey(key, "tt_focus_minutes"))),
        db
          .delete(schema.settings)
          .where(eq(schema.settings.key, scopedSettingKey(key, "tt_break_minutes"))),
        db
          .delete(schema.settings)
          .where(eq(schema.settings.key, scopedSettingKey(key, "tt_strategy"))),
      ];
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addSubject: defineAction({
    description: "Adds a subject with its code, name, and exam date to the calling person's own workspace.",
    request: z.object({
      code: z.string().trim().min(1).max(12),
      name: z.string().trim().min(1).max(120),
      examDate: dateString,
      examTime: z.string().trim().max(40).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      assertFutureExamDate(args.examDate);
      assertExamTime(args.examTime);
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const existingCodes = await db
        .select({ code: schema.subjects.code })
        .from(schema.subjects)
        .where(eq(schema.subjects.workspaceKey, key));
      if (
        existingCodes.some(
          (s) => s.code.trim().toLowerCase() === args.code.trim().toLowerCase(),
        )
      ) {
        throw new Error(
          `A subject with code ${args.code.trim()} already exists.`,
        );
      }
      const result = await db
        .insert(schema.subjects)
        .values({
          workspaceKey: key,
          code: args.code,
          name: args.name,
          examDate: args.examDate,
          examTime: args.examTime,
        })
        .returning({ id: schema.subjects.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addSubject: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateSubject: defineAction({
    description: "Updates a subject's exam date and/or exam time in the calling person's own workspace.",
    request: z.object({
      id: z.number().int().positive(),
      examDate: dateString.optional(),
      examTime: z.string().trim().max(40).optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      if (args.examDate !== undefined) assertFutureExamDate(args.examDate);
      if (args.examTime !== undefined) assertExamTime(args.examTime);
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const patch: { examDate?: string; examTime?: string } = {};
      if (args.examDate !== undefined) patch.examDate = args.examDate;
      if (args.examTime !== undefined) patch.examTime = args.examTime;
      if (Object.keys(patch).length > 0) {
        await db
          .update(schema.subjects)
          .set(patch)
          .where(
            and(
              eq(schema.subjects.id, args.id),
              eq(schema.subjects.workspaceKey, key),
            ),
          );
        ctx.invalidateQueries();
      }
      return { ok: true };
    },
  }),

  deleteSubject: defineAction({
    description: "Deletes a subject and all of its topics, tasks, questions, and sessions from the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.id),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const statements: BatchItem<"sqlite">[] = [
        db.delete(schema.tasks).where(eq(schema.tasks.subjectId, args.id)),
        db.delete(schema.questions).where(eq(schema.questions.subjectId, args.id)),
        db.delete(schema.sessions).where(eq(schema.sessions.subjectId, args.id)),
        db.delete(schema.unitTests).where(eq(schema.unitTests.subjectId, args.id)),
        db.delete(schema.formulas).where(eq(schema.formulas.subjectId, args.id)),
        db.delete(schema.flashcards).where(eq(schema.flashcards.subjectId, args.id)),
        db.delete(schema.mockAttempts).where(eq(schema.mockAttempts.subjectId, args.id)),
        db.delete(schema.pyqPapers).where(eq(schema.pyqPapers.subjectId, args.id)),
        db.delete(schema.videoLessons).where(eq(schema.videoLessons.subjectId, args.id)),
        db.delete(schema.handwrittenNotes).where(eq(schema.handwrittenNotes.subjectId, args.id)),
        db.delete(schema.sources).where(eq(schema.sources.subjectId, args.id)),
        db.delete(schema.topics).where(eq(schema.topics.subjectId, args.id)),
        db.delete(schema.subjects).where(eq(schema.subjects.id, args.id)),
      ];
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  extractTopics: defineAction({
    description:
      "Uses the model to extract a structured topic list (unit + title) from syllabus or notes text the user pasted. Returns the topics for review; nothing is saved until saveTopics is called.",
    request: z.object({ text: z.string().trim().min(10).max(20000) }),
    response: z.object({
      topics: z.array(z.object({ unit: z.string(), title: z.string() })),
    }),
    async handler(ctx, args) {
      const result = await ctx.inference.complete(
        `Extract every distinct study topic from the syllabus or notes text below. Group each topic under the unit or section it appears in; if the text has no units, use an empty unit. Keep topic titles short and specific, the way they would appear in a revision checklist.\n\n---\n${args.text}`,
        {
          schema: z.object({
            topics: z
              .array(
                z.object({
                  unit: z.string().max(80),
                  title: z.string().min(1).max(200),
                }),
              )
              .max(200),
          }),
          timeout_secs: 120,
        },
      );
      return { topics: result.topics };
    },
  }),

  saveTopics: defineAction({
    description: "Saves reviewed topics to a subject in the calling person's own workspace, skipping titles the subject already has.",
    request: z.object({
      subjectId: z.number().int().positive(),
      topics: z
        .array(
          z.object({
            unit: z.string().trim().max(80),
            title: z.string().trim().min(1).max(200),
          }),
        )
        .min(1)
        .max(200),
    }),
    response: z.object({ added: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const existing = await db
        .select({ title: schema.topics.title })
        .from(schema.topics)
        .where(eq(schema.topics.subjectId, args.subjectId));
      const seen = new Set(existing.map((t) => t.title.trim().toLowerCase()));
      let added = 0;
      for (const topic of args.topics) {
        const topicKey = topic.title.trim().toLowerCase();
        if (seen.has(topicKey)) continue;
        seen.add(topicKey);
        await db.insert(schema.topics).values({
          workspaceKey: key,
          subjectId: args.subjectId,
          unit: topic.unit,
          title: topic.title,
        });
        added += 1;
      }
      if (added > 0) ctx.invalidateQueries();
      return { added };
    },
  }),

  addTopic: defineAction({
    description: "Adds one topic to a subject by hand in the calling person's own workspace.",
    request: z.object({
      subjectId: z.number().int().positive(),
      unit: z.string().trim().max(80).default(""),
      title: z.string().trim().min(1).max(200),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const existing = await db
        .select({ title: schema.topics.title })
        .from(schema.topics)
        .where(eq(schema.topics.subjectId, args.subjectId));
      if (
        existing.some(
          (t) => t.title.trim().toLowerCase() === args.title.trim().toLowerCase(),
        )
      ) {
        throw new Error("That topic is already in this subject's list.");
      }
      const result = await db
        .insert(schema.topics)
        .values({
          workspaceKey: key,
          subjectId: args.subjectId,
          unit: args.unit,
          title: args.title,
        })
        .returning({ id: schema.topics.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addTopic: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  setTopicStatus: defineAction({
    description: "Sets a topic's status: todo, learning, or done, in the calling person's own workspace.",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(["todo", "learning", "done"]),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.topics)
        .set({ status: args.status })
        .where(
          and(
            eq(schema.topics.id, args.id),
            eq(schema.topics.workspaceKey, key),
          ),
        );
      // Keep plan tasks in sync with the topic: marking a topic done ticks
      // its learn blocks; moving it back un-ticks them.
      await db
        .update(schema.tasks)
        .set({ done: args.status === "done" ? 1 : 0 })
        .where(
          and(
            eq(schema.tasks.topicId, args.id),
            eq(schema.tasks.kind, "learn"),
            eq(schema.tasks.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteTopic: defineAction({
    description: "Deletes a topic from the calling person's own workspace; plan tasks and questions keep their text but lose the topic link.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const statements: BatchItem<"sqlite">[] = [
        db
          .update(schema.tasks)
          .set({ topicId: null })
          .where(
            and(
              eq(schema.tasks.topicId, args.id),
              eq(schema.tasks.workspaceKey, key),
            ),
          ),
        db
          .update(schema.questions)
          .set({ topicId: null })
          .where(
            and(
              eq(schema.questions.topicId, args.id),
              eq(schema.questions.workspaceKey, key),
            ),
          ),
        db
          .update(schema.formulas)
          .set({ topicId: null })
          .where(
            and(
              eq(schema.formulas.topicId, args.id),
              eq(schema.formulas.workspaceKey, key),
            ),
          ),
        db
          .update(schema.flashcards)
          .set({ topicId: null })
          .where(
            and(
              eq(schema.flashcards.topicId, args.id),
              eq(schema.flashcards.workspaceKey, key),
            ),
          ),
        db
          .update(schema.sources)
          .set({ topicId: null })
          .where(
            and(
              eq(schema.sources.topicId, args.id),
              eq(schema.sources.workspaceKey, key),
            ),
          ),
        db
          .update(schema.videoLessons)
          .set({ topicId: null })
          .where(
            and(
              eq(schema.videoLessons.topicId, args.id),
              eq(schema.videoLessons.workspaceKey, key),
            ),
          ),
        db
          .update(schema.handwrittenNotes)
          .set({ topicId: null })
          .where(
            and(
              eq(schema.handwrittenNotes.topicId, args.id),
              eq(schema.handwrittenNotes.workspaceKey, key),
            ),
          ),
        db
          .delete(schema.topics)
          .where(
            and(
              eq(schema.topics.id, args.id),
              eq(schema.topics.workspaceKey, key),
            ),
          ),
      ];
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  buildPlan: defineAction({
    description:
      "Builds (or rebuilds) the daily revision plan in the calling person's own workspace: spreads each subject's unfinished topics across the days from the start date until the day before its exam, adds a full-revision block on the last day, and splits the daily study minutes across each day's tasks. Completed tasks are kept; pending ones are replaced.",
    request: z.object({
      startDate: dateString,
      dailyMinutes: z.number().int().min(30).max(720),
    }),
    response: z.object({ taskCount: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const subjectRows = await db
        .select()
        .from(schema.subjects)
        .where(eq(schema.subjects.workspaceKey, key))
        .orderBy(asc(schema.subjects.examDate));
      const topicRows = await db
        .select()
        .from(schema.topics)
        .where(eq(schema.topics.workspaceKey, key))
        .orderBy(asc(schema.topics.id));

      // Guard first, before touching any stored data: with no unfinished
      // topics there is nothing to plan, and revision-only blocks must not
      // be created or reported as a successful plan.
      const unfinished = topicRows.filter((t) => t.status !== "done");
      if (unfinished.length === 0) {
        throw new Error(
          "Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your plan.",
        );
      }

      await db
        .insert(schema.settings)
        .values({
          key: scopedSettingKey(key, "daily_minutes"),
          value: String(args.dailyMinutes),
        })
        .onConflictDoUpdate({
          target: schema.settings.key,
          set: { value: String(args.dailyMinutes) },
        });

      // Existing finished revision blocks: never duplicate one for the
      // same subject on the same date when rebuilding.
      const doneRevisions = await db
        .select()
        .from(schema.tasks)
        .where(
          and(
            eq(schema.tasks.workspaceKey, key),
            eq(schema.tasks.kind, "revise"),
            eq(schema.tasks.done, 1),
          ),
        );
      const doneRevisionKeys = new Set(
        doneRevisions.map((t) => `${t.subjectId}|${t.date}`),
      );

      const start = parseDate(args.startDate);
      // Only subjects that will actually be replanned (unfinished topics
      // and at least one day before the exam) get their pending blocks
      // replaced. Pending blocks of every other subject — including the
      // existing revision blocks of subjects with no topics yet — are
      // left untouched.
      const plannableIds = subjectRows
        .filter(
          (s) =>
            addDays(parseDate(s.examDate), -1) >= start &&
            topicRows.some((t) => t.subjectId === s.id && t.status !== "done"),
        )
        .map((s) => s.id);
      if (plannableIds.length > 0) {
        await db
          .delete(schema.tasks)
          .where(
            and(
              eq(schema.tasks.workspaceKey, key),
              gte(schema.tasks.date, args.startDate),
              eq(schema.tasks.done, 0),
              inArray(schema.tasks.subjectId, plannableIds),
            ),
          );
      }
      type Draft = {
        date: string;
        subjectId: number;
        topicId: number | null;
        title: string;
        kind: "learn" | "revise";
      };
      const drafts: Draft[] = [];
      for (const subject of subjectRows) {
        const lastDay = addDays(parseDate(subject.examDate), -1);
        if (lastDay < start) continue;
        const days: string[] = [];
        for (let d = new Date(start); d <= lastDay; d = addDays(d, 1)) {
          days.push(toISODate(d));
        }
        if (days.length === 0) continue;
        const pending = topicRows.filter(
          (t) => t.subjectId === subject.id && t.status !== "done",
        );
        // No unfinished topics for this subject: no revision-only block.
        if (pending.length === 0) continue;
        pending.forEach((topic, i) => {
          const dayIdx = Math.min(
            days.length - 1,
            Math.floor((i * days.length) / Math.max(1, pending.length)),
          );
          const date = days[dayIdx] ?? toISODate(lastDay);
          drafts.push({
            date,
            subjectId: subject.id,
            topicId: topic.id,
            title: topic.title,
            kind: "learn",
          });
        });
        const revisionDate = toISODate(lastDay);
        if (!doneRevisionKeys.has(`${subject.id}|${revisionDate}`)) {
          drafts.push({
            date: revisionDate,
            subjectId: subject.id,
            topicId: null,
            title: `Full revision — ${subject.name}`,
            kind: "revise",
          });
        }
      }

      if (drafts.length === 0) {
        throw new Error(
          "Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your plan.",
        );
      }

      // Split minutes per topic/block, not per day: the total budget
      // (distinct plan days × the daily target) is divided equally across
      // every block, so a topic on a crowded day gets the same time as a
      // topic on a quiet day instead of being squeezed.
      const distinctDays = new Set(drafts.map((d) => d.date)).size;
      const totalBudget = distinctDays * args.dailyMinutes;
      const base = Math.floor(totalBudget / drafts.length);
      let remainder = totalBudget - base * drafts.length;
      const statements: BatchItem<"sqlite">[] = [];
      for (const draft of drafts) {
        const extra = remainder > 0 ? 1 : 0;
        remainder -= extra;
        statements.push(
          db
            .insert(schema.tasks)
            .values({ ...draft, workspaceKey: key, minutes: Math.max(1, base + extra) }),
        );
      }
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { taskCount: drafts.length };
    },
  }),

  buildCustomTimetable: defineAction({
    description:
      "Builds a customised learning timetable with clock times using ONLY rule-based logic — no external API and no model call. It uses the person's own exam dates (urgency), weak-topic scores from their real mistakes, their chosen start time, focus-block length, break length and strategy to assign every unfinished topic a date and a start/end time. Completed blocks are kept; pending blocks for plannable subjects are replaced. Also saves the timetable preferences and daily minutes.",
    request: z.object({
      startDate: dateString,
      dailyMinutes: z.number().int().min(30).max(720),
      startTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM"),
      focusMinutes: z.number().int().min(20).max(120),
      breakMinutes: z.number().int().min(0).max(30),
      strategy: z.enum(["balanced", "exam_first", "weak_first", "rotation"]),
      includeRevision: z.boolean().default(true),
    }),
    response: z.object({ taskCount: z.number(), daysCount: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const [subjectRows, topicRows, questionRows, flashcardRows] = await Promise.all([
        db.select().from(schema.subjects).where(eq(schema.subjects.workspaceKey, key)).orderBy(asc(schema.subjects.examDate)),
        db.select().from(schema.topics).where(eq(schema.topics.workspaceKey, key)).orderBy(asc(schema.topics.id)),
        db.select().from(schema.questions).where(eq(schema.questions.workspaceKey, key)),
        db.select().from(schema.flashcards).where(eq(schema.flashcards.workspaceKey, key)),
      ]);
      const unfinished = topicRows.filter((t) => t.status !== "done");
      if (unfinished.length === 0) {
        throw new Error("Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your timetable.");
      }
      // Persist preferences (no API — just the person's own settings)
      const prefEntries: [string, string][] = [
        ["daily_minutes", String(args.dailyMinutes)],
        ["tt_start_time", args.startTime],
        ["tt_focus_minutes", String(args.focusMinutes)],
        ["tt_break_minutes", String(args.breakMinutes)],
        ["tt_strategy", args.strategy],
      ];
      for (const [base, value] of prefEntries) {
        await db.insert(schema.settings).values({ key: scopedSettingKey(key, base), value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
      }
      // Weak score per topic: 2 x wrong answers + flashcard misses (real attempts only)
      const weakByTopic = new Map<number, number>();
      for (const t of topicRows) {
        const wrongs = questionRows.filter((q) => q.topicId === t.id).reduce((s, q) => s + q.wrongCount, 0);
        const misses = flashcardRows.filter((c) => c.topicId === t.id).reduce((s, c) => s + c.misses, 0);
        weakByTopic.set(t.id, wrongs * 2 + misses);
      }
      const subjectById = new Map(subjectRows.map((s) => [s.id, s]));
      const start = parseDate(args.startDate);
      // Plannable subjects: at least one day before exam + has unfinished topics
      const plannableIds = subjectRows.filter((s) => addDays(parseDate(s.examDate), -1) >= start && unfinished.some((t) => t.subjectId === s.id)).map((s) => s.id);
      if (plannableIds.length === 0) {
        throw new Error("No upcoming exams with unfinished topics — add topics or check your exam dates.");
      }
      // Keep finished revision blocks to avoid duplicates
      const doneRevisions = await db.select().from(schema.tasks).where(and(eq(schema.tasks.workspaceKey, key), eq(schema.tasks.kind, "revise"), eq(schema.tasks.done, 1)));
      const doneRevisionKeys = new Set(doneRevisions.map((t) => `${t.subjectId}|${t.date}`));
      await db.delete(schema.tasks).where(and(eq(schema.tasks.workspaceKey, key), gte(schema.tasks.date, args.startDate), eq(schema.tasks.done, 0), inArray(schema.tasks.subjectId, plannableIds)));

      // Build ordered topic queue by strategy
      type Enriched = { topic: typeof unfinished[number]; examDate: string; lastDay: string; weak: number };
      const enriched: Enriched[] = unfinished.filter((t) => plannableIds.includes(t.subjectId)).map((t) => {
        const subj = subjectById.get(t.subjectId)!;
        return { topic: t, examDate: subj.examDate, lastDay: toISODate(addDays(parseDate(subj.examDate), -1)), weak: weakByTopic.get(t.id) ?? 0 };
      });
      let queue: Enriched[] = [];
      if (args.strategy === "weak_first") {
        queue = [...enriched].sort((a, b) => b.weak - a.weak || a.examDate.localeCompare(b.examDate) || a.topic.id - b.topic.id);
      } else if (args.strategy === "exam_first") {
        queue = [...enriched].sort((a, b) => a.examDate.localeCompare(b.examDate) || b.weak - a.weak || a.topic.id - b.topic.id);
      } else if (args.strategy === "rotation") {
        // Round-robin interleave subjects (earliest exam first)
        const bySubject = new Map<number, Enriched[]>();
        for (const e of enriched) { const list = bySubject.get(e.topic.subjectId) ?? []; list.push(e); bySubject.set(e.topic.subjectId, list); }
        const subjectOrder = [...bySubject.keys()].sort((a, b) => (subjectById.get(a)?.examDate ?? "").localeCompare(subjectById.get(b)?.examDate ?? ""));
        let progressed = true;
        while (progressed) { progressed = false; for (const sid of subjectOrder) { const list = bySubject.get(sid)!; const next = list.shift(); if (next) { queue.push(next); progressed = true; } } }
      } else {
        // balanced: exam date, then original topic order
        queue = [...enriched].sort((a, b) => a.examDate.localeCompare(b.examDate) || a.topic.id - b.topic.id);
      }

      const blocksPerDay = Math.max(1, Math.floor(args.dailyMinutes / args.focusMinutes));
      const maxLastDay = enriched.reduce((max, e) => (e.lastDay > max ? e.lastDay : max), args.startDate);
      const calendar: string[] = [];
      for (let d = new Date(start); toISODate(d) <= maxLastDay; d = addDays(d, 1)) calendar.push(toISODate(d));

      type Draft = { date: string; subjectId: number; topicId: number | null; title: string; kind: "learn" | "revise"; minutes: number; startTime: string; endTime: string };
      const draftsByDate = new Map<string, Draft[]>();
      const addDraft = (draft: Draft) => { const list = draftsByDate.get(draft.date) ?? []; list.push(draft); draftsByDate.set(draft.date, list); };

      // Revision reservations: one slot on each subject's last day
      const revisionSlots = new Map<string, number>(); // date -> reserved slots
      if (args.includeRevision) {
        for (const sid of plannableIds) {
          const subj = subjectById.get(sid)!;
          const revDate = toISODate(addDays(parseDate(subj.examDate), -1));
          if (!doneRevisionKeys.has(`${sid}|${revDate}`)) revisionSlots.set(revDate, (revisionSlots.get(revDate) ?? 0) + 1);
        }
      }

      let remaining = [...queue];
      for (const date of calendar) {
        if (remaining.length === 0) break;
        const reserved = revisionSlots.get(date) ?? 0;
        const capacity = Math.max(0, blocksPerDay - reserved);
        // Eligible: deadline >= date, and if this is the subject's revision day, learn blocks still allowed in remaining capacity
        const todays: Enriched[] = [];
        const nextRemaining: Enriched[] = [];
        // For rotation/balanced, avoid picking same subject twice in a row when alternatives exist
        const pickedSubjects = new Set<number>();
        const deferred: Enriched[] = [];
        for (const e of remaining) {
          if (e.lastDay < date) { /* overdue for its exam — still schedule it today as catch-up */ }
          if (todays.length >= capacity) { nextRemaining.push(e); continue; }
          if ((args.strategy === "rotation" || args.strategy === "balanced") && pickedSubjects.has(e.topic.subjectId) && remaining.some((r) => r !== e && !pickedSubjects.has(r.topic.subjectId) && !todays.includes(r))) {
            deferred.push(e); continue;
          }
          todays.push(e); pickedSubjects.add(e.topic.subjectId);
        }
        // Fill any leftover capacity from deferred
        for (const e of deferred) { if (todays.length < capacity) todays.push(e); else nextRemaining.push(e); }
        // Anything not examined? deferred already handled; ensure no loss: topics in remaining not in todays/deferred/nextRemaining
        const accounted = new Set([...todays, ...nextRemaining].map((e) => e.topic.id));
        for (const e of remaining) if (!accounted.has(e.topic.id) && !deferred.includes(e)) nextRemaining.push(e);
        // Deduplicate nextRemaining by id (deferred fill may have added)
        const seenIds = new Set<number>();
        remaining = nextRemaining.filter((e) => { if (todays.some((t) => t.topic.id === e.topic.id)) return false; if (seenIds.has(e.topic.id)) return false; seenIds.add(e.topic.id); return true; });
        // Also include deferred topics not picked and not in remaining
        for (const e of deferred) if (!todays.some((t) => t.topic.id === e.topic.id) && !remaining.some((r) => r.topic.id === e.topic.id)) remaining.push(e);

        for (const e of todays) addDraft({ date, subjectId: e.topic.subjectId, topicId: e.topic.id, title: e.topic.title, kind: "learn", minutes: args.focusMinutes, startTime: "", endTime: "" });
      }
      // Overflow: topics that didn't fit in calendar capacity go on their last day
      for (const e of remaining) {
        addDraft({ date: e.lastDay, subjectId: e.topic.subjectId, topicId: e.topic.id, title: e.topic.title, kind: "learn", minutes: args.focusMinutes, startTime: "", endTime: "" });
      }
      // Revision drafts
      if (args.includeRevision) {
        for (const sid of plannableIds) {
          const subj = subjectById.get(sid)!;
          const revDate = toISODate(addDays(parseDate(subj.examDate), -1));
          if (!doneRevisionKeys.has(`${sid}|${revDate}`)) addDraft({ date: revDate, subjectId: sid, topicId: null, title: `Full revision — ${subj.name}`, kind: "revise", minutes: args.focusMinutes, startTime: "", endTime: "" });
        }
      }

      // Assign clock times + exact minutes per day (sum = dailyMinutes when day has blocks, overflow days split evenly)
      const allDrafts: Draft[] = [];
      const sortedDates = [...draftsByDate.keys()].sort();
      for (const date of sortedDates) {
        const dayDrafts = draftsByDate.get(date)!;
        // Within a day, revision goes last; learn order stays as queued
        dayDrafts.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "revise" ? 1 : -1));
        const isOverflowDay = dayDrafts.length > blocksPerDay + (revisionSlots.get(date) ?? 0);
        let cursor = timeToMinutes(args.startTime);
        dayDrafts.forEach((draft, idx) => {
          let mins: number;
          if (isOverflowDay) {
            // Too many topics for the day: shrink blocks evenly so the
            // day still totals the daily target.
            mins = Math.max(15, Math.floor(args.dailyMinutes / dayDrafts.length));
            if (idx === dayDrafts.length - 1) mins = Math.max(15, args.dailyMinutes - mins * (dayDrafts.length - 1));
          } else {
            // Normal day: every block is exactly the chosen focus length.
            // A day with fewer topics than capacity simply finishes
            // earlier — a block is never stretched past the focus length.
            mins = Math.min(args.focusMinutes, args.dailyMinutes);
          }
          draft.minutes = mins;
          draft.startTime = minutesToTime(cursor);
          draft.endTime = minutesToTime(cursor + mins);
          cursor += mins + args.breakMinutes;
          allDrafts.push(draft);
        });
      }
      if (allDrafts.length === 0) throw new Error("Add syllabus topics first — there are no unfinished topics to plan yet.");
      const statements: BatchItem<"sqlite">[] = allDrafts.map((d) => db.insert(schema.tasks).values({ workspaceKey: key, date: d.date, subjectId: d.subjectId, topicId: d.topicId, title: d.title, kind: d.kind, minutes: d.minutes, startTime: d.startTime, endTime: d.endTime }));
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { taskCount: allDrafts.length, daysCount: sortedDates.length };
    },
  }),

  toggleTask: defineAction({
    description:
      "Marks a plan task done or not done in the calling person's own workspace. Completing a learn task also marks its topic done; un-completing moves the topic back to learning.",
    request: z.object({ id: z.number().int().positive(), done: z.boolean() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tasks)
        .where(
          and(
            eq(schema.tasks.id, args.id),
            eq(schema.tasks.workspaceKey, key),
          ),
        )
        .limit(1);
      const task = rows[0];
      if (!task) throw new Error("Task not found");
      await db
        .update(schema.tasks)
        .set({ done: args.done ? 1 : 0 })
        .where(eq(schema.tasks.id, args.id));
      if (task.topicId !== null && task.kind === "learn") {
        await db
          .update(schema.topics)
          .set({ status: args.done ? "done" : "learning" })
          .where(eq(schema.topics.id, task.topicId));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  generateQuestions: defineAction({
    description:
      "Generates practice questions with model answers for one of the calling person's own topics (or a whole subject) using the model, and saves them to their practice set.",
    request: z.object({
      subjectId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().default(null),
      count: z.number().int().min(1).max(10).default(5),
    }),
    response: z.object({ added: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const subjectRows = await db
        .select()
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      const subject = subjectRows[0];
      if (!subject) throw new Error("Subject not found");
      let focus = subject.name;
      if (args.topicId !== null) {
        const topicRows = await db
          .select()
          .from(schema.topics)
          .where(eq(schema.topics.id, args.topicId))
          .limit(1);
        const topic = topicRows[0];
        if (!topic || topic.subjectId !== subject.id) {
          throw new Error(
            "That topic no longer exists — pick the topic again, or choose Whole subject.",
          );
        }
        focus = `${topic.title} (${subject.name})`;
      }
      // Reuse what's already there: if this focus already has at least as
      // many saved questions as requested, don't generate duplicates.
      const existingForFocus = await db
        .select()
        .from(schema.questions)
        .where(eq(schema.questions.subjectId, args.subjectId));
      const focusExisting =
        args.topicId === null
          ? existingForFocus
          : existingForFocus.filter((q) => q.topicId === args.topicId);
      if (focusExisting.length >= args.count) {
        return { added: 0 };
      }
      const result = await ctx.inference.complete(
        `Write ${args.count} exam-style practice questions for a first-year BTech student revising "${focus}". Mix short conceptual questions with, where the subject suits it, small problem-solving or code questions. Give a concise model answer for each — enough to self-check, including code or working where relevant.`,
        {
          schema: z.object({
            questions: z
              .array(
                z.object({
                  question: z.string().min(1).max(1000),
                  answer: z.string().min(1).max(4000),
                }),
              )
              .min(1)
              .max(10),
          }),
          timeout_secs: 120,
        },
      );
      const seenQuestions = new Set(
        existingForFocus.map((q) => q.question.trim().toLowerCase()),
      );
      let addedCount = 0;
      for (const q of result.questions) {
        const qKey = q.question.trim().toLowerCase();
        if (seenQuestions.has(qKey)) continue;
        seenQuestions.add(qKey);
        await db.insert(schema.questions).values({
          workspaceKey: key,
          subjectId: args.subjectId,
          topicId: args.topicId,
          question: q.question,
          answer: q.answer,
        });
        addedCount += 1;
      }
      if (addedCount > 0) ctx.invalidateQueries();
      return { added: addedCount };
    },
  }),

  addQuestion: defineAction({
    description: "Adds a practice question and answer written by the user to their own workspace.",
    request: z.object({
      subjectId: z.number().int().positive(),
      question: z.string().trim().min(1).max(1000),
      answer: z.string().trim().min(1).max(4000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const result = await db
        .insert(schema.questions)
        .values({
          workspaceKey: key,
          subjectId: args.subjectId,
          question: args.question,
          answer: args.answer,
        })
        .returning({ id: schema.questions.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addQuestion: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  setQuestionMastered: defineAction({
    description: "Marks a practice question as mastered or not mastered in the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive(), mastered: z.boolean() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.questions)
        .set({ mastered: args.mastered ? 1 : 0 })
        .where(
          and(
            eq(schema.questions.id, args.id),
            eq(schema.questions.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteQuestion: defineAction({
    description: "Deletes a practice question from the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.questions)
        .where(
          and(
            eq(schema.questions.id, args.id),
            eq(schema.questions.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  logSession: defineAction({
    description: "Logs a study session (minutes studied on a date, optionally tied to a subject) in the calling person's own workspace.",
    request: z.object({
      date: dateString,
      subjectId: z.number().int().positive().nullable().default(null),
      minutes: z.number().int().min(1).max(1440),
      note: z.string().trim().max(300).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      if (args.date > todayKolkata()) {
        throw new Error("Session date can't be in the future.");
      }
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      if (args.subjectId !== null) {
        const owned = await db
          .select({ id: schema.subjects.id })
          .from(schema.subjects)
          .where(
            and(
              eq(schema.subjects.id, args.subjectId),
              eq(schema.subjects.workspaceKey, key),
            ),
          )
          .limit(1);
        if (!owned[0]) throw new Error("Subject not found");
      }
      const result = await db
        .insert(schema.sessions)
        .values({
          workspaceKey: key,
          date: args.date,
          subjectId: args.subjectId,
          minutes: args.minutes,
          note: args.note,
        })
        .returning({ id: schema.sessions.id });
      const inserted = result[0];
      if (!inserted) throw new Error("logSession: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deleteSession: defineAction({
    description: "Deletes a logged study session from the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.sessions)
        .where(
          and(
            eq(schema.sessions.id, args.id),
            eq(schema.sessions.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  recordQuestionResult: defineAction({
    description:
      "Records a self-check result on a practice question in the calling person's own workspace: a wrong answer bumps its wrong count (feeding Weak Topics); a right answer clears the mastered flag's opposite — it marks the question mastered.",
    request: z.object({
      id: z.number().int().positive(),
      correct: z.boolean(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      if (args.correct) {
        await db
          .update(schema.questions)
          .set({ mastered: 1 })
          .where(
            and(
              eq(schema.questions.id, args.id),
              eq(schema.questions.workspaceKey, key),
            ),
          );
      } else {
        await db
          .update(schema.questions)
          .set({
            mastered: 0,
            wrongCount: sql`${schema.questions.wrongCount} + 1`,
          })
          .where(
            and(
              eq(schema.questions.id, args.id),
              eq(schema.questions.workspaceKey, key),
            ),
          );
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addUnitTest: defineAction({
    description: "Adds a unit test (title, date, max marks, optional marks obtained) for one of the calling person's own subjects.",
    request: z.object({
      subjectId: z.number().int().positive(),
      title: z.string().trim().min(1).max(80),
      date: dateString,
      maxMarks: z.number().int().min(1).max(1000),
      marks: z.number().int().min(0).max(1000).nullable().default(null),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      if (args.marks !== null && args.marks > args.maxMarks) {
        throw new Error("Marks obtained can't be more than the maximum marks.");
      }
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const result = await db
        .insert(schema.unitTests)
        .values({
          workspaceKey: key,
          subjectId: args.subjectId,
          title: args.title,
          date: args.date,
          maxMarks: args.maxMarks,
          marks: args.marks,
        })
        .returning({ id: schema.unitTests.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addUnitTest: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateUnitTest: defineAction({
    description: "Updates a unit test in the calling person's own workspace — its date, max marks, and/or the marks obtained (null clears the marks).",
    request: z.object({
      id: z.number().int().positive(),
      date: dateString.optional(),
      maxMarks: z.number().int().min(1).max(1000).optional(),
      marks: z.number().int().min(0).max(1000).nullable().optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.unitTests)
        .where(
          and(
            eq(schema.unitTests.id, args.id),
            eq(schema.unitTests.workspaceKey, key),
          ),
        )
        .limit(1);
      const ut = rows[0];
      if (!ut) throw new Error("Unit test not found");
      const maxMarks = args.maxMarks ?? ut.maxMarks;
      const marks = args.marks !== undefined ? args.marks : ut.marks;
      if (marks !== null && marks > maxMarks) {
        throw new Error("Marks obtained can't be more than the maximum marks.");
      }
      const patch: { date?: string; maxMarks?: number; marks?: number | null } = {};
      if (args.date !== undefined) patch.date = args.date;
      if (args.maxMarks !== undefined) patch.maxMarks = args.maxMarks;
      if (args.marks !== undefined) patch.marks = args.marks;
      if (Object.keys(patch).length > 0) {
        await db
          .update(schema.unitTests)
          .set(patch)
          .where(eq(schema.unitTests.id, args.id));
        ctx.invalidateQueries();
      }
      return { ok: true };
    },
  }),

  deleteUnitTest: defineAction({
    description: "Deletes a unit test from the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.unitTests)
        .where(
          and(
            eq(schema.unitTests.id, args.id),
            eq(schema.unitTests.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  extractFormulas: defineAction({
    description:
      "Uses the model to extract formulas and key results (name + formula + short note) from notes or syllabus text the user pasted. Returns them for review; nothing is saved until saveFormulas is called.",
    request: z.object({ text: z.string().trim().min(10).max(20000) }),
    response: z.object({
      formulas: z.array(
        z.object({
          title: z.string(),
          formula: z.string(),
          note: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const result = await ctx.inference.complete(
        `Extract every formula, equation, identity, or key quantitative result from the study notes below. For each one give: a short name for it, the formula itself written plainly in text (use ^ for powers, sqrt() for roots, and Greek names like pi, theta where needed), and a one-line note on what it is used for or what the symbols mean. If the text contains no formulas, return an empty list.\n\n---\n${args.text}`,
        {
          schema: z.object({
            formulas: z
              .array(
                z.object({
                  title: z.string().min(1).max(120),
                  formula: z.string().min(1).max(500),
                  note: z.string().max(300),
                }),
              )
              .max(100),
          }),
          timeout_secs: 120,
        },
      );
      return { formulas: result.formulas };
    },
  }),

  saveFormulas: defineAction({
    description: "Saves reviewed formulas to a subject's formula sheet in the calling person's own workspace, skipping identical formula text the sheet already has.",
    request: z.object({
      subjectId: z.number().int().positive(),
      formulas: z
        .array(
          z.object({
            title: z.string().trim().min(1).max(120),
            formula: z.string().trim().min(1).max(500),
            note: z.string().trim().max(300).default(""),
          }),
        )
        .min(1)
        .max(100),
    }),
    response: z.object({ added: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const existing = await db
        .select({ formula: schema.formulas.formula })
        .from(schema.formulas)
        .where(eq(schema.formulas.subjectId, args.subjectId));
      const seen = new Set(existing.map((f) => f.formula.trim().toLowerCase()));
      let added = 0;
      for (const f of args.formulas) {
        const fKey = f.formula.trim().toLowerCase();
        if (seen.has(fKey)) continue;
        seen.add(fKey);
        await db.insert(schema.formulas).values({
          workspaceKey: key,
          subjectId: args.subjectId,
          title: f.title,
          formula: f.formula,
          note: f.note,
        });
        added += 1;
      }
      if (added > 0) ctx.invalidateQueries();
      return { added };
    },
  }),

  addFormula: defineAction({
    description: "Adds one formula to a subject's formula sheet by hand in the calling person's own workspace.",
    request: z.object({
      subjectId: z.number().int().positive(),
      title: z.string().trim().min(1).max(120),
      formula: z.string().trim().min(1).max(500),
      note: z.string().trim().max(300).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const result = await db
        .insert(schema.formulas)
        .values({
          workspaceKey: key,
          subjectId: args.subjectId,
          title: args.title,
          formula: args.formula,
          note: args.note,
        })
        .returning({ id: schema.formulas.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addFormula: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deleteFormula: defineAction({
    description: "Deletes a formula from the calling person's own formula sheet.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.formulas)
        .where(
          and(
            eq(schema.formulas.id, args.id),
            eq(schema.formulas.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  generateFlashcards: defineAction({
    description:
      "Generates quick-revision flashcards (front prompt, back answer) for one of the calling person's own topics or a whole subject using the model, skipping fronts already in the deck, and saves them.",
    request: z.object({
      subjectId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().default(null),
      count: z.number().int().min(1).max(20).default(10),
    }),
    response: z.object({ added: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const subjectRows = await db
        .select()
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      const subject = subjectRows[0];
      if (!subject) throw new Error("Subject not found");
      let focus = subject.name;
      if (args.topicId !== null) {
        const topicRows = await db
          .select()
          .from(schema.topics)
          .where(eq(schema.topics.id, args.topicId))
          .limit(1);
        const topic = topicRows[0];
        if (!topic || topic.subjectId !== subject.id) {
          throw new Error(
            "That topic no longer exists — pick the topic again, or choose Whole subject.",
          );
        }
        focus = `${topic.title} (${subject.name})`;
      }
      const result = await ctx.inference.complete(
        `Create ${args.count} quick-revision flashcards for a first-year BTech student revising "${focus}". Each card's front is a short prompt — a term, a "what is…", a formula name, or a tiny problem — and the back is the crisp answer, definition, formula, or result, in at most two short lines. Make the cards varied and exam-useful.`,
        {
          schema: z.object({
            cards: z
              .array(
                z.object({
                  front: z.string().min(1).max(300),
                  back: z.string().min(1).max(600),
                }),
              )
              .min(1)
              .max(20),
          }),
          timeout_secs: 120,
        },
      );
      const existing = await db
        .select({ front: schema.flashcards.front })
        .from(schema.flashcards)
        .where(eq(schema.flashcards.subjectId, args.subjectId));
      const seen = new Set(existing.map((c) => c.front.trim().toLowerCase()));
      let added = 0;
      for (const card of result.cards) {
        const cardKey = card.front.trim().toLowerCase();
        if (seen.has(cardKey)) continue;
        seen.add(cardKey);
        await db.insert(schema.flashcards).values({
          workspaceKey: key,
          subjectId: args.subjectId,
          topicId: args.topicId,
          front: card.front,
          back: card.back,
        });
        added += 1;
      }
      if (added > 0) ctx.invalidateQueries();
      return { added };
    },
  }),

  addFlashcard: defineAction({
    description: "Adds a flashcard written by the user to their own deck.",
    request: z.object({
      subjectId: z.number().int().positive(),
      front: z.string().trim().min(1).max(300),
      back: z.string().trim().min(1).max(600),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const result = await db
        .insert(schema.flashcards)
        .values({
          workspaceKey: key,
          subjectId: args.subjectId,
          front: args.front,
          back: args.back,
        })
        .returning({ id: schema.flashcards.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addFlashcard: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  markFlashcard: defineAction({
    description:
      "Marks a flashcard known or still learning in the calling person's own workspace; still learning bumps its miss count, which feeds Weak Topics.",
    request: z.object({
      id: z.number().int().positive(),
      known: z.boolean(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      if (args.known) {
        await db
          .update(schema.flashcards)
          .set({ known: 1 })
          .where(
            and(
              eq(schema.flashcards.id, args.id),
              eq(schema.flashcards.workspaceKey, key),
            ),
          );
      } else {
        await db
          .update(schema.flashcards)
          .set({
            known: 0,
            misses: sql`${schema.flashcards.misses} + 1`,
          })
          .where(
            and(
              eq(schema.flashcards.id, args.id),
              eq(schema.flashcards.workspaceKey, key),
            ),
          );
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteFlashcard: defineAction({
    description: "Deletes a flashcard from the calling person's own deck.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.flashcards)
        .where(
          and(
            eq(schema.flashcards.id, args.id),
            eq(schema.flashcards.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  recordMockAttempt: defineAction({
    description:
      "Saves a finished mock test result for one of the calling person's own subjects and bumps the wrong count of every question they got wrong, so Weak Topics reflects the test.",
    request: z.object({
      subjectId: z.number().int().positive(),
      total: z.number().int().min(1).max(100),
      correct: z.number().int().min(0).max(100),
      durationSeconds: z.number().int().min(0).max(86400),
      wrongQuestionIds: z.array(z.number().int().positive()).max(100).default([]),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      if (args.correct > args.total) {
        throw new Error("Correct answers can't exceed the number of questions.");
      }
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const result = await db
        .insert(schema.mockAttempts)
        .values({
          workspaceKey: key,
          subjectId: args.subjectId,
          total: args.total,
          correct: args.correct,
          durationSeconds: args.durationSeconds,
        })
        .returning({ id: schema.mockAttempts.id });
      const inserted = result[0];
      if (!inserted) throw new Error("recordMockAttempt: insert returned no rows");
      const wrongIds = [...new Set(args.wrongQuestionIds)];
      if (wrongIds.length > 0) {
        await db
          .update(schema.questions)
          .set({
            mastered: 0,
            wrongCount: sql`${schema.questions.wrongCount} + 1`,
          })
          .where(
            and(
              eq(schema.questions.workspaceKey, key),
              inArray(schema.questions.id, wrongIds),
            ),
          );
      }
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  recordDailyQuiz: defineAction({
    description:
      "Saves a finished daily-quiz result (the small quiz served for one calendar day, drawn from the calling person's own saved questions) and bumps the wrong count of every question they got wrong, so Weak Topics reflects the quiz. One row per day — retaking the quiz on the same day replaces that day's row.",
    request: z.object({
      date: dateString,
      total: z.number().int().min(1).max(20),
      correct: z.number().int().min(0).max(20),
      wrongQuestionIds: z.array(z.number().int().positive()).max(20).default([]),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      if (args.correct > args.total) {
        throw new Error("Correct answers can't exceed the number of questions.");
      }
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.dailyQuizAttempts)
        .where(
          and(
            eq(schema.dailyQuizAttempts.workspaceKey, key),
            eq(schema.dailyQuizAttempts.date, args.date),
          ),
        );
      const result = await db
        .insert(schema.dailyQuizAttempts)
        .values({
          workspaceKey: key,
          date: args.date,
          total: args.total,
          correct: args.correct,
        })
        .returning({ id: schema.dailyQuizAttempts.id });
      const inserted = result[0];
      if (!inserted) throw new Error("recordDailyQuiz: insert returned no rows");
      const wrongIds = [...new Set(args.wrongQuestionIds)];
      if (wrongIds.length > 0) {
        await db
          .update(schema.questions)
          .set({
            mastered: 0,
            wrongCount: sql`${schema.questions.wrongCount} + 1`,
          })
          .where(
            and(
              eq(schema.questions.workspaceKey, key),
              inArray(schema.questions.id, wrongIds),
            ),
          );
      }
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  addPyq: defineAction({
    description:
      "Saves a previous-year question paper (PYQ) entry for one of the calling person's own subjects: either a link to the paper or pasted question text/notes. The app keeps the user's own PYQs — there is no external paper bank.",
    request: z.object({
      subjectId: z.number().int().positive(),
      title: z.string().trim().min(1).max(160),
      year: z.string().trim().max(20).default(""),
      kind: z.enum(["link", "note"]),
      link: z.string().trim().max(1000).default(""),
      note: z.string().trim().max(20000).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      if (args.kind === "link") {
        if (!/^https?:\/\/\S+$/i.test(args.link)) {
          throw new Error("Paste a valid paper link starting with http:// or https:// — or switch to “Paste questions” and paste the paper's text instead.");
        }
      } else if (args.note.trim().length < 10) {
        throw new Error("Paste at least a few lines of the paper — its questions or what it covered.");
      }
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const result = await db
        .insert(schema.pyqPapers)
        .values({
          workspaceKey: key,
          subjectId: args.subjectId,
          title: args.title,
          year: args.year,
          kind: args.kind,
          link: args.kind === "link" ? args.link : "",
          note: args.kind === "note" ? args.note : "",
        })
        .returning({ id: schema.pyqPapers.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addPyq: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deletePyq: defineAction({
    description: "Deletes a saved PYQ entry from the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.pyqPapers)
        .where(
          and(
            eq(schema.pyqPapers.id, args.id),
            eq(schema.pyqPapers.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  extractFileText: defineAction({
    description:
      "Extracts plain text from a notes file the user picked (PDF, Word .docx, .txt or .md), sent as base64. The file bytes are used only for this extraction and are never stored; the returned text drops into the same review boxes pasted text uses. Long files are trimmed to the 20,000 characters the other actions accept, flagged via `truncated`.",
    request: z.object({
      fileName: z.string().min(1).max(200),
      // 10 MB file -> ~13.7 MB of base64.
      dataBase64: z.string().min(1).max(14_000_000),
    }),
    response: z.object({ text: z.string(), truncated: z.boolean() }),
    async handler(_ctx, args) {
      const bytes = Buffer.from(args.dataBase64, "base64");
      if (bytes.length > 10 * 1024 * 1024) {
        throw new Error("That file is too big — pick one under 10 MB.");
      }
      const name = args.fileName.toLowerCase();
      let raw: string;
      if (name.endsWith(".pdf")) {
        // Extract page by page via pdf.js text items so line breaks
        // (item.hasEOL) and page breaks survive. unpdf's merged
        // extractText flattens a whole document into one space-joined
        // run-on block, which made uploaded notes land in the review
        // box as a single unreadable paragraph and stripped the
        // structure the topic/question extraction relies on. The
        // merged extractor stays as a fallback for PDFs whose pages
        // fail the item-level pass.
        let structured = "";
        let itemError: unknown = null;
        try {
          const pdf = await getDocumentProxy(new Uint8Array(bytes));
          const pageCount = Math.min(pdf.numPages, 500);
          const pageTexts: string[] = [];
          for (let p = 1; p <= pageCount; p++) {
            try {
              const page = await pdf.getPage(p);
              const content = await page.getTextContent();
              let pageText = "";
              for (const item of content.items) {
                if (!("str" in item)) continue;
                pageText += item.str;
                if (item.hasEOL) pageText += "\n";
                else if (item.str && !item.str.endsWith(" ")) pageText += " ";
              }
              pageTexts.push(pageText.trim());
            } catch (e) {
              if (itemError === null) itemError = e;
            }
          }
          structured = pageTexts.filter((t) => t.length > 0).join("\n\n");
        } catch (e) {
          itemError = e;
        }
        if (structured.trim()) {
          raw = structured;
        } else {
          try {
            const result = await extractText(new Uint8Array(bytes), {
              mergePages: true,
            });
            raw = result.text;
          } catch (e) {
            const detail = (itemError ?? e) instanceof Error
              ? ((itemError ?? e) as Error).message.slice(0, 160)
              : "";
            throw new Error(
              "That PDF couldn't be read — it may be corrupted or password-protected. Try another file, or paste the text instead." +
                (detail ? ` (Reader said: ${detail})` : ""),
            );
          }
        }
      } else if (name.endsWith(".docx")) {
        try {
          const result = await extractRawText({ buffer: bytes });
          raw = result.value;
        } catch {
          throw new Error(
            "That Word file couldn't be read — it may be corrupted, or an older .doc file. Save it as .docx and try again, or paste the text instead.",
          );
        }
      } else if (/\.(txt|md|markdown)$/.test(name)) {
        raw = bytes.toString("utf-8");
      } else {
        throw new Error(
          "That file type isn't supported — upload a PDF, a Word .docx, a .txt or a .md file.",
        );
      }
      const text = raw
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (!text) {
        throw new Error(
          "No readable text was found in that file. A scanned PDF (photos of pages) has no text layer — try a text-based PDF or a .docx instead, or paste the notes.",
        );
      }
      const MAX_TEXT = 20000;
      return { text: text.slice(0, MAX_TEXT), truncated: text.length > MAX_TEXT };
    },
  }),

  processNotes: defineAction({
    description:
      "Turns pasted study notes into a full study set in one pass: topics, practice questions with model answers, and formulas — all extracted by the model from the user's own notes. Returns everything for review; nothing is saved until the matching save actions are called.",
    request: z.object({ text: z.string().trim().min(10).max(20000) }),
    response: z.object({
      topics: z.array(z.object({ unit: z.string(), title: z.string() })),
      questions: z.array(
        z.object({ question: z.string(), answer: z.string() }),
      ),
      formulas: z.array(
        z.object({
          title: z.string(),
          formula: z.string(),
          note: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const result = await ctx.inference.complete(
        `Turn the study notes below into a study set. Extract: (1) topics — every distinct concept, grouped under the unit or section it appears in (empty unit if none), titles short and specific; (2) questions — exam-style practice questions the notes support, each with a concise model answer for self-checking; (3) formulas — every formula, equation or key result in the notes, with a short name, the formula written plainly in text (use ^ for powers, sqrt() for roots), and a one-line note on its use. Base everything only on what the notes actually contain.\n\n---\n${args.text}`,
        {
          schema: z.object({
            topics: z
              .array(
                z.object({
                  unit: z.string().max(80),
                  title: z.string().min(1).max(200),
                }),
              )
              .max(100),
            questions: z
              .array(
                z.object({
                  question: z.string().min(1).max(1000),
                  answer: z.string().min(1).max(4000),
                }),
              )
              .max(30),
            formulas: z
              .array(
                z.object({
                  title: z.string().min(1).max(120),
                  formula: z.string().min(1).max(500),
                  note: z.string().max(300),
                }),
              )
              .max(50),
          }),
          timeout_secs: 120,
        },
      );
      return result;
    },
  }),

  saveQuestions: defineAction({
    description: "Saves reviewed practice questions (from notes processing) to a subject in the calling person's own workspace, skipping question text the subject already has.",
    request: z.object({
      subjectId: z.number().int().positive(),
      questions: z
        .array(
          z.object({
            question: z.string().trim().min(1).max(1000),
            answer: z.string().trim().min(1).max(4000),
          }),
        )
        .min(1)
        .max(50),
    }),
    response: z.object({ added: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      const existing = await db
        .select({ question: schema.questions.question })
        .from(schema.questions)
        .where(eq(schema.questions.subjectId, args.subjectId));
      const seen = new Set(existing.map((q) => q.question.trim().toLowerCase()));
      let added = 0;
      for (const q of args.questions) {
        const qKey = q.question.trim().toLowerCase();
        if (seen.has(qKey)) continue;
        seen.add(qKey);
        await db.insert(schema.questions).values({
          workspaceKey: key,
          subjectId: args.subjectId,
          question: q.question,
          answer: q.answer,
        });
        added += 1;
      }
      if (added > 0) ctx.invalidateQueries();
      return { added };
    },
  }),

  addSource: defineAction({
    description:
      "Saves a source (the user's own notes — pasted text, or text the browser extracted from an uploaded PDF, Word, .txt or .md file) under one of their subjects, optionally tied to a topic, in the calling person's own workspace. Sources ground the study guide and Ask-your-notes answers.",
    request: z.object({
      subjectId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().default(null),
      title: z.string().trim().min(1).max(120),
      content: z.string().trim().min(10).max(20000),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(
          and(
            eq(schema.subjects.id, args.subjectId),
            eq(schema.subjects.workspaceKey, key),
          ),
        )
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      if (args.topicId !== null) {
        const topicRows = await db
          .select({ subjectId: schema.topics.subjectId })
          .from(schema.topics)
          .where(eq(schema.topics.id, args.topicId))
          .limit(1);
        const topic = topicRows[0];
        if (!topic || topic.subjectId !== args.subjectId) {
          throw new Error("That topic doesn't belong to this subject — pick it again.");
        }
      }
      const result = await db
        .insert(schema.sources)
        .values({
          workspaceKey: key,
          subjectId: args.subjectId,
          topicId: args.topicId,
          title: args.title,
          content: args.content,
        })
        .returning({ id: schema.sources.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addSource: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deleteSource: defineAction({
    description: "Deletes a saved source from the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.sources)
        .where(
          and(
            eq(schema.sources.id, args.id),
            eq(schema.sources.workspaceKey, key),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  generateStudyGuide: defineAction({
    description:
      "Builds a study guide — short summary, key points, and FAQs — from the calling person's selected saved sources only, using the model. Nothing outside the selected sources is used.",
    request: z.object({
      sourceIds: z.array(z.number().int().positive()).min(1).max(20),
    }),
    response: z.object({
      summary: z.string(),
      keyPoints: z.array(z.string()),
      faqs: z.array(z.object({ question: z.string(), answer: z.string() })),
    }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.sources)
        .where(
          and(
            eq(schema.sources.workspaceKey, key),
            inArray(schema.sources.id, args.sourceIds),
          ),
        )
        .orderBy(asc(schema.sources.id));
      if (rows.length === 0) {
        throw new Error("Select at least one source first.");
      }
      const combined = rows
        .map((s) => `### Source: ${s.title}\n${s.content}`)
        .join("\n\n")
        .slice(0, 40000);
      const result = await ctx.inference.complete(
        `You are building a study guide strictly from the student's own saved sources below. Use ONLY information that appears in these sources — do not add outside knowledge, examples, or facts. Write: (1) a short summary paragraph of what the sources cover; (2) the key points a student must remember, as a list; (3) FAQs — the questions a student would most likely ask about this material, each answered only from the sources.\n\n---\n${combined}`,
        {
          schema: z.object({
            summary: z.string().min(1).max(2000),
            keyPoints: z.array(z.string().min(1).max(500)).min(1).max(15),
            faqs: z
              .array(
                z.object({
                  question: z.string().min(1).max(300),
                  answer: z.string().min(1).max(1500),
                }),
              )
              .max(10),
          }),
          timeout_secs: 120,
        },
      );
      return result;
    },
  }),

  askNotes: defineAction({
    description:
      "Answers a question using ONLY the calling person's selected saved sources. If the answer is not in the sources, it says so plainly instead of guessing.",
    request: z.object({
      sourceIds: z.array(z.number().int().positive()).min(1).max(20),
      question: z.string().trim().min(1).max(500),
    }),
    response: z.object({
      answer: z.string(),
      inSources: z.boolean(),
    }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.sources)
        .where(
          and(
            eq(schema.sources.workspaceKey, key),
            inArray(schema.sources.id, args.sourceIds),
          ),
        )
        .orderBy(asc(schema.sources.id));
      if (rows.length === 0) {
        throw new Error("Select at least one source first.");
      }
      const combined = rows
        .map((s) => `### Source: ${s.title}\n${s.content}`)
        .join("\n\n")
        .slice(0, 40000);
      const result = await ctx.inference.complete(
        `Answer the student's question using ONLY the saved sources below. Rules: if the sources contain the answer, answer it directly and set inSources to true. If the sources do NOT contain the answer — or only partly — set inSources to false and say clearly that this isn't covered in the selected sources (you may briefly say what the sources do cover instead). Never invent facts, formulas, or examples that are not in the sources.\n\nQuestion: ${args.question}\n\n---\n${combined}`,
        {
          schema: z.object({
            answer: z.string().min(1).max(3000),
            inSources: z.boolean(),
          }),
          timeout_secs: 120,
        },
      );
      return result;
    },
  }),

  savePromoSubscription: defineAction({
    description:
      "Saves (or updates) the calling person's promotional-mail subscription: their email address and which kinds of PrepPilot mails they opted into — product updates, new features, study tips & offers. One subscription per workspace.",
    request: z.object({
      email: z
        .string()
        .trim()
        .min(3)
        .max(120)
        .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address"),
      updates: z.boolean(),
      features: z.boolean(),
      tips: z.boolean(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      if (!args.updates && !args.features && !args.tips) {
        throw new Error("Pick at least one kind of mail — or unsubscribe instead.");
      }
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const values = {
        email: args.email,
        updates: args.updates ? 1 : 0,
        features: args.features ? 1 : 0,
        tips: args.tips ? 1 : 0,
        status: "subscribed" as const,
      };
      const existing = await db
        .select({ id: schema.promoSubscribers.id })
        .from(schema.promoSubscribers)
        .where(eq(schema.promoSubscribers.workspaceKey, key))
        .limit(1);
      if (existing[0]) {
        await db
          .update(schema.promoSubscribers)
          .set(values)
          .where(eq(schema.promoSubscribers.id, existing[0].id));
      } else {
        await db
          .insert(schema.promoSubscribers)
          .values({ workspaceKey: key, ...values });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  unsubscribePromo: defineAction({
    description:
      "Unsubscribes the calling person from all promotional mails. The row is kept with status unsubscribed so the opt-out is honoured by every later send.",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.promoSubscribers)
        .set({ status: "unsubscribed" })
        .where(eq(schema.promoSubscribers.workspaceKey, key));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addVideoLesson: defineAction({
    description:
      "Saves a video lesson link the user found (YouTube, NPTEL, a class recording, …) under one of their own subjects and optionally a topic, in their private workspace.",
    request: z.object({
      subjectId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().default(null),
      title: z.string().trim().min(1).max(200),
      url: z.string().trim().min(8).max(1000),
      note: z.string().trim().max(300).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      if (!/^https?:\/\/\S+$/i.test(args.url)) {
        throw new Error("Paste a valid video link starting with http:// or https://.");
      }
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(and(eq(schema.subjects.id, args.subjectId), eq(schema.subjects.workspaceKey, key)))
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      if (args.topicId !== null) {
        const t = await db.select({ id: schema.topics.id, subjectId: schema.topics.subjectId }).from(schema.topics).where(eq(schema.topics.id, args.topicId)).limit(1);
        if (!t[0] || t[0].subjectId !== args.subjectId) throw new Error("That topic doesn't belong to this subject.");
      }
      const result = await db
        .insert(schema.videoLessons)
        .values({ workspaceKey: key, subjectId: args.subjectId, topicId: args.topicId, title: args.title, url: args.url, note: args.note })
        .returning({ id: schema.videoLessons.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addVideoLesson: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deleteVideoLesson: defineAction({
    description: "Deletes a saved video lesson from the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.videoLessons).where(and(eq(schema.videoLessons.id, args.id), eq(schema.videoLessons.workspaceKey, key)));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setVideoWatched: defineAction({
    description: "Marks a saved video lesson watched or unwatched in the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive(), watched: z.boolean() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db.update(schema.videoLessons).set({ watched: args.watched ? 1 : 0 }).where(and(eq(schema.videoLessons.id, args.id), eq(schema.videoLessons.workspaceKey, key)));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getBestVideoPick: defineAction({
    description:
      "Returns PrepPilot's curated best-video pick for one of the caller's own topics: one specific verified YouTube video (watch URL + embed URL) from their known revision channels (CodeWithHarry, Apna College, Neso Academy, NPTEL, 3Blue1Brown), matched by topic keywords. Returns found:false when no verified video exists for that topic — the client then falls back to the YouTube search flow.",
    request: z.object({
      subjectId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().default(null),
    }),
    response: bestVideoPickResponse,
    async handler(ctx, args): Promise<z.infer<typeof bestVideoPickResponse>> {
      const empty: z.infer<typeof bestVideoPickResponse> = { found: false, videoId: "", title: "", channel: "", url: "", embedUrl: "", startSeconds: 0 };
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id, code: schema.subjects.code, name: schema.subjects.name })
        .from(schema.subjects)
        .where(and(eq(schema.subjects.id, args.subjectId), eq(schema.subjects.workspaceKey, key)))
        .limit(1);
      const subject = owned[0];
      if (!subject) throw new Error("Subject not found");
      let topicTitle = "";
      if (args.topicId !== null) {
        const t = await db.select({ id: schema.topics.id, subjectId: schema.topics.subjectId, title: schema.topics.title }).from(schema.topics).where(eq(schema.topics.id, args.topicId)).limit(1);
        if (!t[0] || t[0].subjectId !== args.subjectId) throw new Error("That topic doesn't belong to this subject.");
        topicTitle = t[0].title;
      }
      const pick = curatedPickFor(subject.code, subject.name, topicTitle);
      if (!pick) return empty;
      const url = `https://www.youtube.com/watch?v=${pick.videoId}${pick.startSeconds > 0 ? `&t=${pick.startSeconds}s` : ""}`;
      const embedUrl = `https://www.youtube-nocookie.com/embed/${pick.videoId}${pick.startSeconds > 0 ? `?start=${pick.startSeconds}` : ""}`;
      return { found: true, videoId: pick.videoId, title: pick.title, channel: pick.channel, url, embedUrl, startSeconds: pick.startSeconds };
    },
  }),

  getTopicGuide: defineAction({
    description:
      "Builds one Topic Guide for one of the caller's own topics: the curated PrepPilot video pick for that topic (same verified catalog as getBestVideoPick, found:false when none exists) plus study notes — summary, key points and a worked example — generated ONLY from the caller's own saved material for that topic (sources and practice questions saved for the topic or the whole subject, and formulas from their formula sheet). Formulas are copied verbatim from the sheet, never written by the model. When the material doesn't cover the topic, covered is false and the note sections come back empty so the UI can label them honestly as not in the user's material.",
    request: z.object({
      subjectId: z.number().int().positive(),
      topicId: z.number().int().positive(),
    }),
    response: topicGuideResponse,
    async handler(ctx, args): Promise<z.infer<typeof topicGuideResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id, code: schema.subjects.code, name: schema.subjects.name })
        .from(schema.subjects)
        .where(and(eq(schema.subjects.id, args.subjectId), eq(schema.subjects.workspaceKey, key)))
        .limit(1);
      const subject = owned[0];
      if (!subject) throw new Error("Subject not found");
      const t = await db
        .select({ id: schema.topics.id, subjectId: schema.topics.subjectId, title: schema.topics.title })
        .from(schema.topics)
        .where(eq(schema.topics.id, args.topicId))
        .limit(1);
      if (!t[0] || t[0].subjectId !== args.subjectId) throw new Error("That topic doesn't belong to this subject.");
      const topic = t[0];

      // Video part: the same verified curated catalog as getBestVideoPick.
      const noPick: z.infer<typeof bestVideoPickResponse> = { found: false, videoId: "", title: "", channel: "", url: "", embedUrl: "", startSeconds: 0 };
      const curated = curatedPickFor(subject.code, subject.name, topic.title);
      const pick: z.infer<typeof bestVideoPickResponse> = curated
        ? {
            found: true,
            videoId: curated.videoId,
            title: curated.title,
            channel: curated.channel,
            url: `https://www.youtube.com/watch?v=${curated.videoId}${curated.startSeconds > 0 ? `&t=${curated.startSeconds}s` : ""}`,
            embedUrl: `https://www.youtube-nocookie.com/embed/${curated.videoId}${curated.startSeconds > 0 ? `?start=${curated.startSeconds}` : ""}`,
            startSeconds: curated.startSeconds,
          }
        : noPick;

      // The caller's own material for this topic: sources and practice
      // questions filed under the topic itself or under the whole subject,
      // and formulas from their sheet (topic-linked first, then
      // subject-level ones whose title shares a real word with the topic).
      const [sourceRows, questionRowsAll, formulaRows] = await Promise.all([
        db
          .select()
          .from(schema.sources)
          .where(and(eq(schema.sources.workspaceKey, key), eq(schema.sources.subjectId, args.subjectId)))
          .orderBy(asc(schema.sources.id)),
        db
          .select()
          .from(schema.questions)
          .where(and(eq(schema.questions.workspaceKey, key), eq(schema.questions.subjectId, args.subjectId)))
          .orderBy(asc(schema.questions.id)),
        db
          .select()
          .from(schema.formulas)
          .where(and(eq(schema.formulas.workspaceKey, key), eq(schema.formulas.subjectId, args.subjectId)))
          .orderBy(asc(schema.formulas.id)),
      ]);
      const topicSources = sourceRows.filter((s) => s.topicId === topic.id || s.topicId === null);
      const questionRows = [
        ...questionRowsAll.filter((q) => q.topicId === topic.id),
        ...questionRowsAll.filter((q) => q.topicId === null),
      ].slice(0, 25);
      const topicWords = topic.title
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4);
      const linkedFormulas = formulaRows.filter((f) => f.topicId === topic.id);
      const matchedFormulas = formulaRows.filter(
        (f) => f.topicId === null && topicWords.some((w) => f.title.toLowerCase().includes(w)),
      );
      const selectedFormulas = [...linkedFormulas, ...matchedFormulas].slice(0, 10);
      const formulaOut = (rows: typeof selectedFormulas) =>
        rows.map((f) => ({ title: f.title, formula: f.formula, note: f.note }));

      const base = {
        topicId: topic.id,
        topicTitle: topic.title,
        subjectId: subject.id,
        pick,
        sourceTitles: topicSources.map((s) => s.title),
        questionCount: questionRows.length,
        formulaCount: selectedFormulas.length,
      };
      const hasMaterial = topicSources.length > 0 || questionRows.length > 0 || selectedFormulas.length > 0;
      if (!hasMaterial) {
        return { ...base, hasMaterial: false, covered: false, summary: "", keyPoints: [], example: "", formulas: [] };
      }

      const materialParts: string[] = [];
      if (topicSources.length > 0) {
        materialParts.push(
          topicSources
            .map((s) => `### Source: ${s.title}\n${s.content}`)
            .join("\n\n")
            .slice(0, 30000),
        );
      }
      if (questionRows.length > 0) {
        materialParts.push(
          `### Practice questions saved for this topic\n${questionRows.map((q) => `Q: ${q.question}\nA: ${q.answer}`).join("\n\n")}`,
        );
      }
      if (selectedFormulas.length > 0) {
        materialParts.push(
          `### Formulas from the student's formula sheet\n${selectedFormulas.map((f) => `${f.title}: ${f.formula}${f.note ? ` (${f.note})` : ""}`).join("\n")}`,
        );
      }
      const result = await ctx.inference.complete(
        `You are writing short study notes for ONE topic: "${topic.title}" (subject: ${subject.name}). Use ONLY the student's own saved material below — do not add outside knowledge, facts, formulas, or examples.\n\nRules:\n- First decide honestly: does this material actually cover the topic "${topic.title}"? If it does not — or only mentions it in passing — set covered to false and leave summary, keyPoints and example empty.\n- If covered is true: write a short summary paragraph of what the material says about this topic, the key points the student must remember, and ONE worked example — only if a worked example actually appears in the material; otherwise leave example empty. Never invent an example.\n\n---\n${materialParts.join("\n\n")}`,
        {
          schema: z.object({
            covered: z.boolean(),
            summary: z.string().max(2000),
            keyPoints: z.array(z.string().min(1).max(500)).max(12),
            example: z.string().max(1500),
          }),
          timeout_secs: 120,
        },
      );
      if (!result.covered) {
        // The material doesn't cover this topic: only formulas the student
        // filed directly under this topic are shown; keyword-matched ones
        // could be spurious, so they are dropped.
        return { ...base, hasMaterial: true, covered: false, summary: "", keyPoints: [], example: "", formulas: formulaOut(linkedFormulas) };
      }
      return {
        ...base,
        hasMaterial: true,
        covered: true,
        summary: result.summary,
        keyPoints: result.keyPoints,
        example: result.example,
        formulas: formulaOut(selectedFormulas),
      };
    },
  }),

  addHandwrittenNote: defineAction({
    description:
      "Uploads a photo/scan of the user's own handwritten notes (JPEG/PNG/WebP/GIF, sent as base64) and stores it as an owned blob filed under one of their subjects and optionally a topic. Only the blob key is kept in the database.",
    request: z.object({
      subjectId: z.number().int().positive(),
      topicId: z.number().int().positive().nullable().default(null),
      title: z.string().trim().min(1).max(160),
      dataBase64: z.string().min(1).max(14_000_000),
      mimeType: z.string().min(1).max(60),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (!allowed.includes(args.mimeType)) {
        throw new Error("Upload a photo of your notes — a JPEG, PNG, WebP or GIF image.");
      }
      const bytes = Buffer.from(args.dataBase64, "base64");
      if (bytes.length > 10 * 1024 * 1024) throw new Error("That photo is too big — pick one under 10 MB.");
      if (bytes.length === 0) throw new Error("That photo couldn't be read — try again.");
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const owned = await db
        .select({ id: schema.subjects.id })
        .from(schema.subjects)
        .where(and(eq(schema.subjects.id, args.subjectId), eq(schema.subjects.workspaceKey, key)))
        .limit(1);
      if (!owned[0]) throw new Error("Subject not found");
      if (args.topicId !== null) {
        const t = await db.select({ id: schema.topics.id, subjectId: schema.topics.subjectId }).from(schema.topics).where(eq(schema.topics.id, args.topicId)).limit(1);
        if (!t[0] || t[0].subjectId !== args.subjectId) throw new Error("That topic doesn't belong to this subject.");
      }
      const blobKey = `handwritten/${key}/${Date.now()}-${args.subjectId}`;
      await ctx.blobs.put(blobKey, bytes, { contentType: args.mimeType });
      const result = await db
        .insert(schema.handwrittenNotes)
        .values({ workspaceKey: key, subjectId: args.subjectId, topicId: args.topicId, title: args.title, blobKey, mimeType: args.mimeType })
        .returning({ id: schema.handwrittenNotes.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addHandwrittenNote: insert returned no rows");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deleteHandwrittenNote: defineAction({
    description: "Deletes one handwritten-notes photo from the calling person's own workspace.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.handwrittenNotes).where(and(eq(schema.handwrittenNotes.id, args.id), eq(schema.handwrittenNotes.workspaceKey, key)));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setQuestionTimesAsked: defineAction({
    description:
      "Sets how many times a practice question has appeared in the previous-year papers the user saved (0–50). This is the user's own count from their PYQs and powers the Most Repeated Questions ranking — the app never invents it.",
    request: z.object({ id: z.number().int().positive(), timesAsked: z.number().int().min(0).max(50) }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      await db.update(schema.questions).set({ timesAsked: args.timesAsked }).where(and(eq(schema.questions.id, args.id), eq(schema.questions.workspaceKey, key)));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  analyzeRepeatedQuestions: defineAction({
    description:
      "Reads the calling person's own saved PYQ papers (pasted question text) for one subject and uses the model to find which questions or question themes repeat across those papers, with how many of the saved papers each appears in. Grounded only in the user's saved PYQs.",
    request: z.object({ subjectId: z.number().int().positive() }),
    response: z.object({
      repeated: z.array(z.object({ question: z.string(), appearances: z.number(), note: z.string() })),
      papersUsed: z.number(),
    }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const subjectRows = await db.select().from(schema.subjects).where(and(eq(schema.subjects.id, args.subjectId), eq(schema.subjects.workspaceKey, key))).limit(1);
      const subject = subjectRows[0];
      if (!subject) throw new Error("Subject not found");
      const papers = await db.select().from(schema.pyqPapers).where(and(eq(schema.pyqPapers.workspaceKey, key), eq(schema.pyqPapers.subjectId, args.subjectId), eq(schema.pyqPapers.kind, "note")));
      const withText = papers.filter((p) => p.note.trim().length >= 10);
      if (withText.length === 0) {
        throw new Error("No pasted PYQ papers for this subject yet — save a PYQ with “Paste questions” (not just a link) in the Exam countdown & PYQ section, then run this.");
      }
      const combined = withText.map((p) => `### Paper: ${p.title}${p.year ? ` (${p.year})` : ""}\n${p.note}`).join("\n\n").slice(0, 40000);
      const result = await ctx.inference.complete(
        `You are analysing a student's own previous-year question papers for ${subject.name}. Below are the papers they saved. Find the questions — or clearly repeated question themes asking the same thing in different words — that appear in MORE THAN ONE of these papers. For each, write the question/theme in one line, how many of the saved papers it appears in, and a short note (e.g. which years, or how the wording changed). If nothing repeats, return an empty list. Use ONLY these papers — never add questions from outside knowledge.\n\n---\n${combined}`,
        {
          schema: z.object({
            repeated: z.array(z.object({ question: z.string().min(1).max(300), appearances: z.number().int().min(2).max(50), note: z.string().max(300) })).max(20),
          }),
          timeout_secs: 120,
        },
      );
      return { repeated: result.repeated, papersUsed: withText.length };
    },
  }),

  askPreppo: defineAction({
    description:
      "Ask Preppo: answers any study doubt for the calling person with a clear step-by-step explanation, a worked example and an exam tip. When the person has saved sources for the chosen subject, those notes are passed as context so the answer matches their course material; the answer itself is a general explanation, not limited to the notes.",
    request: z.object({
      question: z.string().trim().min(1).max(600),
      subjectId: z.number().int().positive().nullable().default(null),
    }),
    response: z.object({
      answer: z.string(),
      steps: z.array(z.string()),
      example: z.string(),
      examTip: z.string(),
    }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      let context = "";
      if (args.subjectId !== null) {
        const subjectRows = await db.select().from(schema.subjects).where(and(eq(schema.subjects.id, args.subjectId), eq(schema.subjects.workspaceKey, key))).limit(1);
        const subject = subjectRows[0];
        if (subject) {
          const [topicRows, sourceRows] = await Promise.all([
            db.select().from(schema.topics).where(and(eq(schema.topics.workspaceKey, key), eq(schema.topics.subjectId, subject.id))).orderBy(asc(schema.topics.id)),
            db.select().from(schema.sources).where(and(eq(schema.sources.workspaceKey, key), eq(schema.sources.subjectId, subject.id))).orderBy(asc(schema.sources.id)),
          ]);
          const topicList = topicRows.map((t) => `${t.unit ? `${t.unit}: ` : ""}${t.title}`).join("; ");
          const notes = sourceRows.map((s) => `### ${s.title}\n${s.content}`).join("\n\n").slice(0, 20000);
          context = `\n\nThe student is studying ${subject.name} (${subject.code}). Their syllabus topics: ${topicList || "not added yet"}.${notes ? `\n\nTheir own saved notes for this subject (prefer these definitions and notation where they cover the doubt):\n${notes}` : ""}`;
        }
      }
      const result = await ctx.inference.complete(
        `You are Preppo, a friendly study buddy for a BTech student preparing for semester exams. Answer their doubt clearly, the way a good teacher would before an exam: first a direct answer in simple words, then the step-by-step logic or method, then one short worked example, then one practical exam tip (how this is asked, what mistake to avoid, or how to present it in the paper). Keep it focused and exam-useful; use plain formatting, no markdown tables.${context}\n\nDoubt: ${args.question}`,
        {
          schema: z.object({
            answer: z.string().min(1).max(2500),
            steps: z.array(z.string().min(1).max(600)).max(8),
            example: z.string().max(2000),
            examTip: z.string().max(600),
          }),
          timeout_secs: 120,
        },
      );
      return result;
    },
  }),

  generateLastMinutePrep: defineAction({
    description:
      "Builds a last-minute prep sheet for one of the calling person's subjects from their OWN material only: unfinished and weak topics first, their saved formulas, flashcards and practice questions, plus a timed crash plan. Nothing is invented from outside their workspace.",
    request: z.object({ subjectId: z.number().int().positive() }),
    response: z.object({
      overview: z.string(),
      mustRevise: z.array(z.object({ title: z.string(), why: z.string(), minutes: z.number() })),
      keyFormulas: z.array(z.string()),
      rapidFire: z.array(z.object({ question: z.string(), answer: z.string() })),
      checklist: z.array(z.string()),
      timePlan: z.string(),
    }),
    async handler(ctx, args) {
      const key = workspaceKey(ctx);
      const db = ctx.db<typeof schema>();
      const subjectRows = await db.select().from(schema.subjects).where(and(eq(schema.subjects.id, args.subjectId), eq(schema.subjects.workspaceKey, key))).limit(1);
      const subject = subjectRows[0];
      if (!subject) throw new Error("Subject not found");
      const [topicRows, formulaRows, flashcardRows, questionRows] = await Promise.all([
        db.select().from(schema.topics).where(and(eq(schema.topics.workspaceKey, key), eq(schema.topics.subjectId, subject.id))).orderBy(asc(schema.topics.id)),
        db.select().from(schema.formulas).where(and(eq(schema.formulas.workspaceKey, key), eq(schema.formulas.subjectId, subject.id))),
        db.select().from(schema.flashcards).where(and(eq(schema.flashcards.workspaceKey, key), eq(schema.flashcards.subjectId, subject.id))),
        db.select().from(schema.questions).where(and(eq(schema.questions.workspaceKey, key), eq(schema.questions.subjectId, subject.id))),
      ]);
      if (topicRows.length === 0 && formulaRows.length === 0 && questionRows.length === 0 && flashcardRows.length === 0) {
        throw new Error("Nothing saved for this subject yet — add topics, formulas or questions first, then generate the last-minute sheet.");
      }
      const weakByTopic = new Map<number, number>();
      for (const t of topicRows) {
        const wrongs = questionRows.filter((q) => q.topicId === t.id).reduce((s, q) => s + q.wrongCount, 0);
        const misses = flashcardRows.filter((c) => c.topicId === t.id).reduce((s, c) => s + c.misses, 0);
        const repeats = questionRows.filter((q) => q.topicId === t.id).reduce((s, q) => s + (q.timesAsked ?? 0), 0);
        weakByTopic.set(t.id, wrongs * 2 + misses + repeats);
      }
      const material = [
        `Subject: ${subject.name} (${subject.code}), exam on ${subject.examDate}.`,
        `\nTopics (status, weak/repeat score):\n${topicRows.map((t) => `- [${t.status}] ${t.unit ? `${t.unit}: ` : ""}${t.title} (score ${weakByTopic.get(t.id) ?? 0})`).join("\n") || "none"}`,
        `\nFormulas saved:\n${formulaRows.map((f) => `- ${f.title}: ${f.formula}${f.note ? ` (${f.note})` : ""}`).join("\n") || "none"}`,
        `\nFlashcards:\n${flashcardRows.map((c) => `- Q: ${c.front} → A: ${c.back}`).join("\n") || "none"}`,
        `\nPractice questions:\n${questionRows.map((q) => `- Q: ${q.question} → A: ${q.answer}${(q.timesAsked ?? 0) > 0 ? ` [asked ${q.timesAsked}× in PYQs]` : ""}${q.wrongCount > 0 ? ` [got wrong ${q.wrongCount}×]` : ""}`).join("\n") || "none"}`,
      ].join("\n").slice(0, 40000);
      const result = await ctx.inference.complete(
        `Build a LAST-MINUTE prep sheet for a student whose exam is very close, using ONLY the material below from their own PrepPilot workspace. Rules: mustRevise = the topics that matter most right now — unfinished topics first, then highest weak/repeat score, most PYQ-repeated next — each with a one-line why and a realistic minutes estimate (10–45). keyFormulas = copy from their saved formulas only (title — formula); if none are saved, return an empty list, never invent one. rapidFire = up to 8 quick question-answer pairs taken from their practice questions/flashcards, most repeated and most-got-wrong first. checklist = short do-this-now actions for the final hours. timePlan = one short paragraph: how to split the remaining time across the mustRevise list. overview = 2–3 sentences on where they stand from this material.\n\n---\n${material}`,
        {
          schema: z.object({
            overview: z.string().min(1).max(1200),
            mustRevise: z.array(z.object({ title: z.string().min(1).max(200), why: z.string().min(1).max(300), minutes: z.number().int().min(5).max(120) })).max(12),
            keyFormulas: z.array(z.string().min(1).max(400)).max(20),
            rapidFire: z.array(z.object({ question: z.string().min(1).max(400), answer: z.string().min(1).max(800) })).max(8),
            checklist: z.array(z.string().min(1).max(300)).max(10),
            timePlan: z.string().min(1).max(1200),
          }),
          timeout_secs: 120,
        },
      );
      return result;
    },
  }),

  listPromoSubscribers: defineAction({
    description:
      "Owner only: lists every promotional-mail subscriber across all workspaces (email, chosen mail kinds, subscribed/unsubscribed status) so the owner can send an update mail from their own mail app. Refused for anyone else — subscribers' emails are never shown to other visitors.",
    request: z.object({}),
    response: z.object({ subscribers: z.array(promoSubscriberOut) }),
    async handler(ctx) {
      const key = workspaceKey(ctx);
      if (key !== "owner") {
        throw new Error("Only the PrepPilot owner can see the subscriber list.");
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.promoSubscribers)
        .orderBy(asc(schema.promoSubscribers.id));
      return {
        subscribers: rows.map((r) => ({
          email: r.email,
          updates: r.updates === 1,
          features: r.features === 1,
          tips: r.tips === 1,
          subscribed: r.status === "subscribed",
          subscribedAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),
} satisfies ActionsModule;
