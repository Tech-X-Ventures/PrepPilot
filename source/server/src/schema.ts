import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// A subject the user is preparing for, with its exam date (YYYY-MM-DD,
// interpreted in the user's timezone, Asia/Kolkata).
export const subjects = sqliteTable("subjects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Which person's private workspace this row belongs to. Existing rows
  // (the owner's own data) default to "owner"; every other visitor gets
  // their own key derived from their verified viewer identity.
  workspaceKey: text("workspace_key").notNull().default("owner"),
  code: text("code").notNull(),
  name: text("name").notNull(),
  examDate: text("exam_date").notNull(),
  examTime: text("exam_time").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One syllabus topic, extracted from text the user pasted or added by hand.
export const topics = sqliteTable("topics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  unit: text("unit").notNull().default(""),
  title: text("title").notNull(),
  status: text("status", { enum: ["todo", "learning", "done"] })
    .notNull()
    .default("todo"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One scheduled study block on a calendar day (YYYY-MM-DD).
// startTime / endTime are clock times (HH:MM, 24h) for the customised
// timetable; empty for blocks made by the plain daily plan.
export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  date: text("date").notNull(),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  topicId: integer("topic_id").references(() => topics.id),
  title: text("title").notNull(),
  kind: text("kind", { enum: ["learn", "revise"] }).notNull(),
  minutes: integer("minutes").notNull(),
  startTime: text("start_time").notNull().default(""),
  endTime: text("end_time").notNull().default(""),
  done: integer("done").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// A practice question with its model answer, generated from the user's own
// topics or added by hand.
export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  topicId: integer("topic_id").references(() => topics.id),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  mastered: integer("mastered").notNull().default(0),
  // How many times the user got this question wrong (practice self-mark,
  // flashcards, mock tests). Powers the Weak Topics view.
  wrongCount: integer("wrong_count").notNull().default(0),
  // How many times this question (or its topic) has appeared in the
  // previous-year papers the user saved — set by the user when they spot
  // it in a PYQ, or bumped from the Most Repeated Questions view. Powers
  // the "most repeated" ranking; never invented by the app.
  timesAsked: integer("times_asked").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// A logged study session.
export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  date: text("date").notNull(),
  subjectId: integer("subject_id").references(() => subjects.id),
  minutes: integer("minutes").notNull(),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// A unit test (UT) for a subject: its date, and the marks once taken.
export const unitTests = sqliteTable("unit_tests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  title: text("title").notNull(),
  date: text("date").notNull(),
  maxMarks: integer("max_marks").notNull().default(20),
  marks: integer("marks"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One formula / key result on a subject's formula sheet.
export const formulas = sqliteTable("formulas", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  topicId: integer("topic_id").references(() => topics.id),
  title: text("title").notNull(),
  formula: text("formula").notNull(),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// A quick-revision flashcard. `misses` counts "still learning" taps and
// feeds the Weak Topics view alongside question wrong counts.
export const flashcards = sqliteTable("flashcards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  topicId: integer("topic_id").references(() => topics.id),
  front: text("front").notNull(),
  back: text("back").notNull(),
  known: integer("known").notNull().default(0),
  misses: integer("misses").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One finished mock test: how many questions, how many right, how long.
export const mockAttempts = sqliteTable("mock_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  total: integer("total").notNull(),
  correct: integer("correct").notNull(),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// A saved pasted-text source (the user's own notes for a subject/topic).
// Study guides and "Ask your notes" answers are grounded only in these.
export const sources = sqliteTable("sources", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  topicId: integer("topic_id").references(() => topics.id),
  title: text("title").notNull(),
  content: text("content").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One promotional-mail subscription: the email a person gave for
// PrepPilot update mails, and which kinds they opted into. One row per
// workspace; status flips to "unsubscribed" instead of deleting, so an
// unsubscribe is always honoured by later sends.
export const promoSubscribers = sqliteTable("promo_subscribers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  email: text("email").notNull(),
  updates: integer("updates").notNull().default(1),
  features: integer("features").notNull().default(1),
  tips: integer("tips").notNull().default(0),
  status: text("status", { enum: ["subscribed", "unsubscribed"] })
    .notNull()
    .default("subscribed"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One finished daily quiz: the small quiz served on a calendar day
// (YYYY-MM-DD), how many questions it had and how many were right.
export const dailyQuizAttempts = sqliteTable("daily_quiz_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  date: text("date").notNull(),
  total: integer("total").notNull(),
  correct: integer("correct").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One previous-year question paper (PYQ) entry the user keeps for a
// subject: either a link to the paper (kind "link") or pasted question
// text / notes about it (kind "note"). The app has no external PYQ bank —
// these are the user's own saved papers.
export const pyqPapers = sqliteTable("pyq_papers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  title: text("title").notNull(),
  year: text("year").notNull().default(""),
  kind: text("kind", { enum: ["link", "note"] }).notNull().default("link"),
  link: text("link").notNull().default(""),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One video lesson the user saved for a subject/topic: a link to a lecture
// they found (YouTube, NPTEL, a class recording, …). The app keeps the
// user's own lesson library — there is no built-in video catalogue.
export const videoLessons = sqliteTable("video_lessons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  topicId: integer("topic_id").references(() => topics.id),
  title: text("title").notNull(),
  url: text("url").notNull(),
  note: text("note").notNull().default(""),
  watched: integer("watched").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One handwritten-notes entry: a photo/scan of the user's own handwritten
// pages, stored as an owned blob. `blobKey` points at ctx.blobs storage;
// only the key lives in the database. A note can hold several pages —
// each page is its own row sharing the same title via `noteGroup`, or
// simpler: one row per uploaded image with its own title.
export const handwrittenNotes = sqliteTable("handwritten_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceKey: text("workspace_key").notNull().default("owner"),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id),
  topicId: integer("topic_id").references(() => topics.id),
  title: text("title").notNull(),
  blobKey: text("blob_key").notNull(),
  mimeType: text("mime_type").notNull().default("image/jpeg"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Tiny key/value store for user settings (e.g. daily study minutes).
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
