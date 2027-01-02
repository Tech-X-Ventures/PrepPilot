# PrepPilot — Run it on localhost
**Live link** - https://tech-x-ventures.github.io/PrepPilot/

Tech-X-Ventures' first product, **PrepPilot** — an AI study copilot that builds
a daily revision plan and practice questions from your syllabus and notes.
This folder is for running it on your own computer.

## What it can do (current version, v1.3.17)

- **Subjects + exam dates** — your 5 Semester 1 subjects are seeded automatically
- **Topics from your syllabus** — paste text or upload a file (PDF, Word .docx, .txt, .md)
- **Daily revision plan + customised learning timetable** — set your start time,
  daily minutes, focus block (25/45/60/90 min), break and style
  (Balanced / Exam first / Weak topics first / Rotation); every topic gets
  a start–end time with a date
- **Practice questions** — generated from your topics; you can also add your own
- **Mock test mode** — timed tests with a score and history at the end
- **Flashcards** — flip cards with Know it / Still learning tracking
- **Weak topics** — topics you got wrong are shown separately
- **UT tracker** — unit test dates and marks
- **Formula sheet** — all formulas for each subject in one place
- **Sources (NotebookLM-style)** — save your notes, generate a summary + key points +
  FAQs, and ask questions with **Ask your notes** — answers come only from your notes
- **Notes upload** — paste notes or upload a file; topics, questions and
  formulas are built from them
- **Pomodoro timer** — 25 min focus + 5 min break, logged automatically to your study log
- **Daily quiz** — 5 questions a day, weak topics first
- **Weekly report** — the last 7 days at a glance: minutes chart, comparison, what is left
- **Syllabus tracker** — completion % for each subject
- **Exam countdown + PYQ** — a live countdown for every exam, plus a place to save your PYQs
- **Learn Hub** — a new tab: a **PrepPilot pick** for every topic (one verified
  YouTube video, with an in-app player + one-tap save), photo upload for
  **handwritten notes**, **PYQ & most repeated questions** (repeat counts +
  repeat analysis across your saved PYQ papers), **Ask Preppo** (step-by-step
  answers to your doubts), and a **last-minute prep** crash sheet — all built
  from your own material. New: a **Topic Guide** for any topic — the video pick
  plus study notes (summary, key points, formulas, worked example) drawn only
  from your own saved sources, questions and formula sheet
- **Install as app** — manifest + icons, so it installs on your phone like an app
- **Promotional mails** — an email signup on the dashboard (Product updates, New features,
  Study tips & offers); the box for sending mail is a separate
  **'Send promotional mail'** card that only you can see — mail goes
  from your own mail app via BCC (no mail server is connected)
- **Study log + progress/streaks** — everything in your private workspace
- **Sign in (live site)** — continue with Google, or sign in with the 6-digit
  code we email you; one Tech-X-Ventures account works across PrepPilot,
  Pocket, Family Health, CodeVault and DevDeck, and your study space syncs
  to your account. A phone number is required for your account: the email
  form asks for it before sending the code, and Google sign-in asks for it
  after sign-in if your account has none saved yet. GitHub sign-in is
  coming soon. Continuing as a guest needs no phone number and keeps
  every feature, with your study space private to you

## What's in this folder

- `server.mjs` — local server (Bun): serves the frontend and runs the `./actions` API
- `server-node.mjs` — the same server, **for Node.js — no Bun needed at all**
- `public/` — the built PrepPilot frontend, the same one you see in Muse
- `server/actions.js` — the real server actions (bundled): subjects, plan, questions, log,
  timetable, mock tests, flashcards, sources, PYQ, promo mails, Learn Hub
  (video picks, Topic Guide, handwritten notes, Ask Preppo, last-minute prep) — everything
- `source/` — the full original source code (React client + TypeScript server)
- `drizzle/` — database migrations (SQLite tables)
- `data/` — the local database is created here (`data/preppilot.db`, on first run);
  handwritten-notes photos are saved in `data/blobs/`
- `package.json` — only the `drizzle-orm` dependency

## How to run it (Windows / Mac / Linux — same)

**Option A — with Node (no Bun needed, recommended):**
You need Node 22.5+, Node 24 LTS is best. Check with `node --version`.
```
cd preppilot-localhost
npm install
npm run start:node
```
If you get a `node:sqlite` error on Node 22, run this instead:
`node --experimental-sqlite server-node.mjs`

**Option B — with Bun:**
Bun is a fast JavaScript runtime, like Node. Skip this if you already have it.
Get the install command for your OS from Bun's official site, then close and
reopen your terminal, and check with: `bun --version`
```
cd preppilot-localhost
bun install
bun run start
```

In both cases, open this in your browser:
```
http://localhost:3000
```
To stop it, press `Ctrl + C` in the terminal.

To change the port: `PORT=4000 npm run start:node` or `PORT=4000 bun server.mjs` — then open localhost:4000.

## Your data

- The first time you start the server, your 5 Semester 1 subjects are seeded:
  CSE101 (14 Dec 2026), CSE102 (16 Dec), CSE103 (18 Dec), MAT001 (22 Dec),
  ECE001 (24 Dec) — all 10:00 AM – 12:30 PM.
- Everything you add after that — subjects, topics, plan, questions, study log —
  is saved in `data/preppilot.db`, on your computer only.
- **This is your personal copy only.** Do not make this folder or `data/preppilot.db`
  public or share it, or your exam dates and data will be visible to others.

## What will be different on localhost (being honest)

- **AI extract / generate:** in the Muse version, real AI extracts topics from your
  syllabus and writes questions. There is no AI on localhost — the server has a
  local template fallback that extracts topics from lines/units, builds template
  questions and flashcards, and quotes your saved sources for the study guide and
  Ask your notes (and says so plainly when an answer isn't in your sources).
  Learn Hub uses the same fallback: Ask Preppo answers are structured templates
  (quoting the matching part of your notes), the last-minute sheet ranks your own
  topics/formulas/questions, and repeat analysis only counts questions that appear
  with the same wording twice or more across your saved PYQ papers. Extracting text
  from files (PDF / .docx / .txt / .md) is real — it runs locally. Handwritten-notes
  photos are saved in `data/blobs/` and shown in the app (there is no OCR — a photo
  is just a photo). Everything else — subjects, plan builder, timetable, adding
  questions, study log, progress — works exactly the same.
- **Login:** this localhost package has no login — the dashboard opens
  directly. The live site offers Google sign-in and the 6-digit email code,
  with a phone number required for an account and guest mode (no phone
  number needed) always available; GitHub sign-in is coming soon.
- **Install as app / offline:** the install prompt and home-screen app work, but
  there is no service worker in this localhost setup either, so opening offline is
  not guaranteed — you need the server running and internet for fresh data.
- **Other users:** on localhost there is only you — your own workspace. Unlike the
  live site, every visitor does not get a separate empty workspace here.

## If something doesn't work

- `bun: command not found` — reopen your terminal, or install Bun again.
  If you use Node, you don't need Bun at all — run `npm run start:node`.
- `node:sqlite` error — install Node 24, or run
  `node --experimental-sqlite server-node.mjs`.
- `Port 3000 already in use` — run `PORT=4000 npm run start:node`.
- Page opens but no data shows — check the server error in the terminal and open
  `http://localhost:3000/health` to check; it should return `{"ok":true}`.
- To reset the database — stop the server, delete `data/preppilot.db`, and start
  again (subjects will be seeded again; your other data will be deleted).

## If you want to put it on GitHub

This whole folder is the project — push it as the repository root. Only leave
out `node_modules/` and `data/` (your personal database), plus any `.env` file.
`public/`, `server.mjs`, `server-node.mjs` and `server/actions.js` are part of
the runnable package and belong in the repo; `server/actions.js` is built from
`source/server/src/actions.ts`, so rebuild it whenever you change the server
source. The live site at <a href="https://tech-x-ventures.github.io/PrepPilot/" target="_blank" rel="noopener noreferrer">https://tech-x-ventures.github.io/PrepPilot/</a> is
served from `docs/index.html` (the standalone app file), not from this package.

## License
Copyright (c) 2026-2027 Tech-X-Ventures.
The source code of PrepPilot is released under the [MIT License](LICENSE).
The Tech-X-Ventures name, logo, branding and product content are not covered by the MIT License. All rights reserved.




