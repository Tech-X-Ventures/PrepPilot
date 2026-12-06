# PrepPilot

**PrepPilot is a free AI study copilot for BTech students.** Feed it your syllabus and notes, and it builds a daily revision plan and exam-style practice questions — with progress tracking, mock tests, flashcards, and more.

Built by [Tech-X-Ventures](https://github.com/Tech-X-Ventures).

🌐 **Website:** https://tech-x-ventures.github.io/PrepPilot/

---

## What it does

| Area | What you get |
|---|---|
| **Subjects & exams** | Add your subjects with exam dates and times. Your workspace is private — every visitor starts with their own empty workspace. |
| **Syllabus → topics** | Paste your syllabus or upload a file, and PrepPilot extracts the topics for each subject. |
| **Daily revision plan** | Build My Plan turns your topics into a day-by-day plan with minutes split per topic. |
| **Customised learning timetable** | Set your start time, daily minutes, focus-block length, breaks, and style (Balanced, Exam first, Weak topics first, or Rotation). Every topic gets a dated start–end slot, with a full revision day before each exam. |
| **Practice questions** | Exam-style questions generated from your own topics, with marks and answer outlines. |
| **Mock tests** | Timed tests from your saved questions, with a score screen and attempt history. |
| **Flashcards** | Flip cards generated from your topics, with Know it / Still learning tracking. |
| **Weak topics** | Topics where you actually slip up, counted from your wrong answers in practice, mock tests, and flashcards. |
| **UT tracker** | Keep every unit-test date and marks, with percentages and an average. |
| **Formula sheet** | One place for each subject's formulas — extract them from notes or add them by hand. |
| **Sources (NotebookLM-style)** | Save your notes as sources, generate a summary, key points, and FAQs grounded only in those sources, and Ask your notes — answers are badged "From your sources" or clearly say "Not in your sources". |
| **File upload** | Upload PDF, Word (.docx), .txt, or .md notes instead of copy-pasting. Text is extracted and used exactly like pasted notes. |
| **Pomodoro timer** | Focus timer (25 min focus + 5 min break by default, both adjustable). Finished focus blocks are saved to your study log automatically. |
| **Daily quiz** | Five questions a day from your own question bank, weak topics first. |
| **Weekly report** | The last 7 days at a glance — minutes per day, comparison with the previous week, and what is still left. |
| **Syllabus tracker** | Completion percentage for every subject, from topic statuses. |
| **Exam countdown & PYQs** | Live countdown to each exam, plus a place to save your own previous-year question papers (links or pasted questions). |
| **Promotional mails** | Visitors can subscribe for product updates, new features, and study tips. The owner composes mails from the dashboard and sends them through their own mail app. |

---

## Run it on your computer

PrepPilot runs locally with Bun or Node.js and a local SQLite database. No account, no sign-in, no cloud needed.

**Option A — Node.js (recommended, no Bun needed)**

Requires Node 22.5+ (Node 24 LTS is best). Check with `node --version`.

```bash
npm install
npm run start:node
```

On Node 22, if you see a `node:sqlite` error, run:

```bash
node --experimental-sqlite server-node.mjs
```

**Option B — Bun**

```bash
bun install
bun run start
```

Then open http://localhost:3000 in your browser. To stop the server, press `Ctrl + C` in the terminal.

To use a different port:

```bash
PORT=4000 npm run start:node
```

### First run

On the first run, five Semester 1 subjects are seeded as an example (CSE101, CSE102, CSE103, MAT001, ECE001). Everything you add afterwards — subjects, topics, plans, questions, study log — is saved in `data/preppilot.db` on your own computer. **Do not share that folder or the database file publicly** — it holds your personal study data.

To reset the database, stop the server, delete `data/preppilot.db`, and start again (the example subjects will be seeded again).

---

## Project structure

```
.
├── public/            Built frontend (served by the local server)
├── server/
│   └── actions.js     Bundled server actions (subjects, plan, questions, log, …)
├── server.mjs         Local server (Bun)
├── server-node.mjs    Local server (Node.js — no Bun needed)
├── source/            Original source code (React client + TypeScript server)
│   ├── client/        React app
│   └── server/src/    Server actions (actions.ts) and schema (schema.ts)
├── drizzle/           SQLite migrations
└── data/              Local database (created on first run, never committed)
```

---

## How it works

- **Your data stays yours.** Everything is stored in a local SQLite database. There is no account system and no data leaves your computer.
- **AI generation.** In the hosted version, topics and questions are generated with real AI. On localhost, generation uses a simple local fallback that splits your syllabus into topics and builds template questions — everything else (subjects, plan builder, questions, study log, progress) works exactly the same.
- **No external content.** PrepPilot has no built-in question bank. Mock tests, flashcards, and quizzes are built from *your* topics and questions. Previous-year papers are ones you save yourself.
- **File upload limits.** Files over 10 MB are refused. Scanned PDFs (images with no text layer) cannot be read — text extraction needs a real text layer, not OCR.

---

## Tech stack

React 19 · TypeScript · Drizzle ORM · SQLite · Tailwind CSS · Bun / Node.js

PDF text extraction uses `unpdf`; Word documents use `mammoth`.

---

## Contributing

Issues and pull requests are welcome. If you are a BTech student, the best contributions are the ones that make exam prep less painful: better question templates, more subjects, or a feature you wish existed.

---

## License

MIT — see [LICENSE](LICENSE).

---

Made with ❤️ by [Tech-X-Ventures](https://github.com/Tech-X-Ventures) — *Innovate Beyond Limits.*
