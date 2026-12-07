# PrepPilot — Localhost par chalao

Tech-X-Ventures ka pehla product, **PrepPilot** — AI study copilot jo syllabus/notes
se daily revision plan aur practice questions banata hai. Ye folder tumhare apne
computer par chalane ke liye hai.

## Kya-kya kar sakta hai (current version)

- **Subjects + exam dates** — 5 Semester 1 subjects pehle se seed hote hain
- **Syllabus se topics** — paste karo ya file upload karo (PDF, Word .docx, .txt, .md)
- **Daily revision plan + customised learning timetable** — apna start time,
  roz ke minutes, focus block (25/45/60/90 min), break aur style
  (Balanced / Exam first / Weak topics first / Rotation) set karo; har topic
  ko date ke saath start–end time milta hai
- **Practice questions** — apne topics se, khud bhi add kar sakte ho
- **Mock test mode** — timer ke saath test, end mein score + history
- **Flashcards** — flip cards, Know it / Still learning tracking
- **Weak topics** — jahan galat hua, wo topics alag se dikhte hain
- **UT tracker** — unit tests ki dates aur marks
- **Formula sheet** — har subject ki formulas ek jagah
- **Sources (NotebookLM-style)** — apne notes save karo, summary + key points +
  FAQs banao, aur **Ask your notes** se sawal poochho — jawab sirf tumhare
  notes se aata hai
- **Notes upload** — notes paste ya file upload karo, usi se topics, questions
  aur formulas banenge
- **Pomodoro timer** — 25 min focus + 5 min break, auto study log mein jata hai
- **Daily quiz** — roz 5 questions, weak topics pehle
- **Weekly report** — pichle 7 din ka hisaab: minutes chart, comparison, kya reh gaya
- **Syllabus tracker** — har subject ka completion %
- **Exam countdown + PYQ** — har exam ka live countdown, apne PYQ save karne ki jagah
- **Learn Hub** — naya tab: har topic ke liye **PrepPilot pick** (ek verified
  YouTube video, app ke andar player + ek tap mein save), **handwritten notes**
  ki photo upload, **PYQ & most repeated questions** (repeat counts + apne PYQ
  papers se repeat analysis), **Ask Preppo** (doubt ka step-by-step jawab),
  aur **last-minute prep** crash sheet — sab tumhare apne material se
- **Install as app** — manifest + icons, phone par app ki tarah install hota hai
- **Promotional mails** — dashboard par email signup (Product updates, New features,
  Study tips & offers); mail bhejne wala box alag **'Send promotional mail'**
  card mein hai jo sirf tumhe (owner ko) dikhta hai, mail tumhare apne mail app
  se BCC mein jati hai (koi mail server connected nahi hai)
- **Study log + progress/streaks** — sab kuch tumhare private workspace mein

## Kya-kya hai is folder mein

- `server.mjs` — Local server (Bun), frontend serve karta hai + `./actions` API chalata hai
- `server-node.mjs` — Wahi server, **Node.js ke liye — Bun bilkul nahi chahiye**
- `public/` — Bana hua (built) PrepPilot frontend, wahi jo Muse mein dikhta hai
- `server/actions.js` — Asli server actions (bundled): subjects, plan, questions, log,
  timetable, mock tests, flashcards, sources, PYQ, promo mails, Learn Hub
  (video picks, handwritten notes, Ask Preppo, last-minute prep) — sab kuch
- `source/` — Poora original source code (React client + TypeScript server)
- `drizzle/` — Database migrations (SQLite tables)
- `data/` — Local database yahan banta hai (`data/preppilot.db`, first run par);
  handwritten notes ki photos `data/blobs/` mein save hoti hain
- `package.json` — Sirf `drizzle-orm` dependency

## Chalane ke steps (Windows / Mac / Linux — same)

**Option A — Node se (Bun nahi chahiye, recommended):**
Node 22.5+ chahiye, Node 24 LTS best hai. `node --version` se check karo.
```
cd preppilot-localhost
npm install
npm run start:node
```
Node 22 par `node:sqlite` ka error aaye to ye chalao:
`node --experimental-sqlite server-node.mjs`

**Option B — Bun se:**
Bun ek fast JavaScript runtime hai, Node ki tarah. Agar pehle se hai to skip karo.
Bun ki official site se apne OS ke liye install command lo, phir terminal band
karke dobara kholo, aur check karo: `bun --version`
```
cd preppilot-localhost
bun install
bun run start
```

Dono mein browser mein ye kholo:
```
http://localhost:3000
```
Band karne ke liye terminal mein `Ctrl + C` dabao.

Port badalna ho to: `PORT=4000 npm run start:node` ya `PORT=4000 bun server.mjs` — phir localhost:4000 kholo.

## Tumhara data

- Pehli baar server chalate hi tumhare 5 Semester 1 subjects seed honge:
  CSE101 (14 Dec 2026), CSE102 (16 Dec), CSE103 (18 Dec), MAT001 (22 Dec),
  ECE001 (24 Dec) — sab 10:00 AM – 12:30 PM.
- Uske baad jo bhi add karoge — subjects, topics, plan, questions, study log —
  wo sab `data/preppilot.db` mein save hota hai, tumhare computer par hi.
- **Ye sirf tumhari personal copy hai.** Is folder ya `data/preppilot.db` ko
  public mat karo / share mat karo, warna tumhare exam dates aur data dikh jayenge.

## Kya localhost par alag hoga (sach bata raha hoon)

- **AI extract / generate:** Muse wale version mein asli AI syllabus se topics
  nikalta hai aur questions banata hai. Localhost par AI nahi hai — server mein
  ek local template fallback hai jo lines/units se topics nikalta hai, template
  questions aur flashcards banata hai, aur study guide / Ask your notes ke liye
  tumhare saved sources ko quote karta hai (jawab sources mein na mile to saaf
  bol deta hai). Learn Hub mein bhi wahi fallback hai: Ask Preppo ka jawab ek
  structured template hota hai (tumhare notes se milta-julta hissa quote karke),
  last-minute sheet tumhare apne topics/formulas/questions ko rank karke banti
  hai, aur repeat analysis sirf unhi questions ko gin-ta hai jo tumhare saved
  PYQ papers mein same wording mein do ya zyada baar aaye hon. File se text
  nikalna (PDF / .docx / .txt / .md) asli hai — wo local hi chalta hai.
  Handwritten notes ki photos `data/blobs/` mein save hoti hain aur app mein
  dikhti hain (koi OCR nahi hai — photo sirf photo hai). Baaki sab — subjects,
  plan builder, timetable, questions add karna, study log, progress — bilkul
  same kaam karta hai.
- **Login:** PrepPilot mein koi login nahi hai — seedha dashboard khulta hai,
  koi sign-in ya account nahi.
- **Install as app / offline:** Install prompt aur home-screen app kaam karta hai,
  par is localhost setup mein bhi service worker nahi hai, isliye guaranteed
  offline khulna nahi hai — fresh data ke liye server chalu aur internet chahiye.
- **Doosre users:** Localhost par sirf tum ho — owner workspace. Muse wale
  version ki tarah har visitor ko alag khali workspace yahan nahi milega.

## Agar kuch na chale

- `bun: command not found` — terminal dobara kholo, ya Bun dobara install karo.
  Node use kar rahe ho to Bun ki zaroorat hi nahi hai, `npm run start:node` chalao.
- `node:sqlite` ka error aaye — Node 24 install karo, ya
  `node --experimental-sqlite server-node.mjs` se chalao.
- `Port 3000 already in use` — `PORT=4000 npm run start:node` se chalao.
- Page khule par data na dikhe — terminal mein server ka error dekho aur
  `http://localhost:3000/health` khol ke check karo, `{"ok":true}` aana chahiye.
- Database reset karni ho — server band karo, `data/preppilot.db` delete karo,
  dobara chalao (subjects phir se seed honge, baaki data delete ho jayega).

## GitHub par daalna ho to

`source/` wala code hi asli project hai. Usme `server.mjs`, `server-node.mjs` aur
`public/` mat daalo — wo sirf localhost ke liye hai. `data/` ko bhi GitHub par
mat daalo (apna personal data hai). `server/actions.js` bhi mat daalo — wo
`source/server/src/actions.ts` se build hota hai.
