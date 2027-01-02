import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
AlertTriangle,
ArrowRight,
BarChart3,
BookOpen,
CalendarClock,
CalendarDays,
Check,
ChevronDown,
ClipboardList,
Copy,
Download,
FileText,
Flame,
History,
Layers,
LayoutDashboard,
Link2,
ListChecks,
Lock,
Mail,
Pause,
Send,
NotebookPen,
Play,
Plus,
RotateCcw,
ShieldCheck,
Sigma,
Smartphone,
Sparkles,
Target, Timer, TrendingUp,
Trash2,
Upload,
X,
MonitorPlay,
Search,
ExternalLink,
Zap,
ImagePlus,
Eye,
Repeat
} from "lucide-react";
import { fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { extractTextFromNotesFile, NOTES_FILE_ACCEPT } from "./fileText";
// Install-as-app assets: bundled by the build (hashed file names), wired
// into the document at runtime by setupInstallableApp() below.
import appIcon180 from "./assets/icon-180.png";
import appIcon192 from "./assets/icon-192.png";
import appIcon512 from "./assets/icon-512.png";
import appManifestUrl from "./assets/manifest.webmanifest" with { type: "file" };

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Subject = State["subjects"][number];
type Topic = State["topics"][number];
type Task = State["tasks"][number];
type Question = State["questions"][number];
type Session = State["sessions"][number];
type UnitTest = State["unitTests"][number];
type Tab = "today" | "subjects" | "practice" | "revise" | "sources" | "tests" | "log" | "learn";

// ---------- Install as app (PWA wiring) ----------
// The manifest and icons are bundled assets, so their URLs are only known
// at runtime: inject the manifest link + apple touch icon, and point the
// manifest's icon entries at the real bundled icon URLs (via a blob copy).
// Note: this platform ships the client as a single JS bundle, so a
// separate service-worker file can't be registered from here — install
// works through the manifest + the browser's own install/Add-to-Home-
// Screen flow, and the install card is honest about that.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let installAppSetupDone = false;

function setupInstallableApp(onPromptReady: () => void) {
  if (installAppSetupDone || typeof window === "undefined") return;
  installAppSetupDone = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    onPromptReady();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    onPromptReady();
  });
  try {
    const manifestLink = document.createElement("link");
    manifestLink.rel = "manifest";
    manifestLink.href = appManifestUrl;
    document.head.appendChild(manifestLink);
    const touchIcon = document.createElement("link");
    touchIcon.rel = "apple-touch-icon";
    touchIcon.href = appIcon180;
    document.head.appendChild(touchIcon);
    const favicon = document.createElement("link");
    favicon.rel = "icon";
    favicon.type = "image/png";
    favicon.href = appIcon192;
    document.head.appendChild(favicon);
    // Rewrite the manifest with absolute icon URLs (the static file's
    // relative icon names don't resolve next to its hashed asset URL).
    fetch(appManifestUrl)
      .then((r) => r.json())
      .then((manifest: { icons?: { src: string }[] }) => {
        const abs = (rel: string) => new URL(rel, document.baseURI).href;
        if (Array.isArray(manifest.icons)) {
          manifest.icons = manifest.icons.map((icon) => ({
            ...icon,
            src: icon.src.includes("512") ? abs(appIcon512) : abs(appIcon192),
          }));
        }
        const blob = new Blob([JSON.stringify(manifest)], {
          type: "application/manifest+json",
        });
        manifestLink.href = URL.createObjectURL(blob);
      })
      .catch(() => {
        /* keep the plain manifest link */
      });
  } catch {
    /* install stays available via the browser menu */
  }
}

// ---------- date helpers (calendar dates, viewer-local) ----------
function toISODate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
function parseDate(value: string): Date {
  const [y = 1970, m = 1, d = 1] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function todayISO(): string {
  return toISODate(new Date());
}
function addDaysISO(value: string, n: number): string {
  const d = parseDate(value);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}
function daysBetween(from: string, to: string): number {
  return Math.round(
    (parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000,
  );
}
function fmtDate(value: string): string {
  return parseDate(value).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
function fmtDayShort(value: string): string {
  return parseDate(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}
function fmtClockTime(value: string): string {
  if (!value) return "";
  const [h = 9, m = 0] = value.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}
type TimetableStrategy = "balanced" | "exam_first" | "weak_first" | "rotation";
const STRATEGIES: { id: TimetableStrategy; label: string; desc: string }[] = [
  { id: "balanced", label: "Balanced", desc: "All subjects equally, in exam-date order" },
  { id: "exam_first", label: "Exam first", desc: "The nearest exam first, the rest after" },
  { id: "weak_first", label: "Weak topics first", desc: "Topics where you make the most mistakes come first" },
  { id: "rotation", label: "Rotation", desc: "A bit of every subject every day, round-robin" },
];

function Bar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-[var(--accent)]"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function subjectCode(data: State, id: number | null): string {
  if (id === null) return "GENERAL";
  return data.subjects.find((s) => s.id === id)?.code ?? "—";
}

export function App() {
  const today = todayISO();
  const state = useQuery({
    queryKey: ["state", today],
    queryFn: () =>
      api.getState({ fromDate: addDaysISO(today, -60), toDate: addDaysISO(today, 45) }),
  });
  const [tab, setTab] = useState<Tab>("today");
  const [, setInstallTick] = useState(0);
  useEffect(() => {
    setupInstallableApp(() => setInstallTick((n) => n + 1));
  }, []);

  const tabs: { id: Tab; label: string; desc: string; icon: typeof ListChecks }[] = [
    { id: "today", label: "Dashboard", desc: "Today's plan & countdown", icon: LayoutDashboard },
    { id: "subjects", label: "Subjects", desc: "Syllabus & topics", icon: BookOpen },
    { id: "practice", label: "Practice", desc: "Questions, weak topics & answers", icon: Target },
    { id: "revise", label: "Revise", desc: "Flashcards & formula sheet", icon: Layers },
    { id: "sources", label: "Sources", desc: "Your notes, study guide & ask", icon: FileText },
    { id: "learn", label: "Learn Hub", desc: "Topic guides, videos, handwritten notes, Preppo & last-minute prep", icon: MonitorPlay },
    { id: "tests", label: "Tests", desc: "Mock tests & unit tests", icon: ClipboardList },
    { id: "log", label: "Progress", desc: "Study log & streak", icon: TrendingUp },
  ];

  const data = state.data;
  const nextExam = data?.subjects.find((s) => s.examDate >= today);

  return (
    <div className="app-shell min-h-screen text-[var(--text)]">
      {/* ===== SLIM FROSTED NAV — centred, small type ===== */}
      <header className="frosted sticky top-0 z-40 pt-safe">
        <div className="mx-auto flex h-12 w-full max-w-[1024px] items-center justify-between gap-4 px-5">
          <button type="button" onClick={() => setTab("today")} className="text-[15px] font-semibold tracking-tight" aria-label="PrepPilot home">
            PrepPilot
          </button>
          <nav aria-label="PrepPilot sections" className="hidden items-center gap-7 sm:flex">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button key={t.id} type="button" aria-pressed={active} onClick={() => setTab(t.id)} className={`text-xs transition-colors duration-200 ${active ? "font-medium text-[var(--text)]" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
                  {t.label}
                </button>
              );
            })}
          </nav>
          {nextExam ? (
            <button type="button" onClick={() => setTab("today")} className="text-xs font-medium text-[var(--accent)]">
              {daysBetween(today, nextExam.examDate)} days to {nextExam.code}
            </button>
          ) : (
            <span className="text-xs text-[var(--dim)]">Private workspace</span>
          )}
        </div>
        <nav aria-label="Mobile sections" className="mx-auto grid w-full max-w-[1024px] grid-cols-4 px-3 pb-2 sm:hidden">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button key={t.id} type="button" aria-pressed={active} onClick={() => setTab(t.id)} className={`rounded-full px-2 py-1.5 text-xs transition-colors duration-200 ${active ? "font-medium text-[var(--text)]" : "text-[var(--dim)]"}`}>
                {t.label}
              </button>
            );
          })}
        </nav>
      </header>

      <div className="mx-auto w-full max-w-[980px] px-5 sm:px-6">
        {data && (
          <div className="mt-5 flex items-start gap-2.5 rounded-[18px] bg-[var(--surface)] px-4 py-3 ring-1 ring-[var(--border)]">
            <Lock size={15} aria-hidden className="mt-0.5 shrink-0 text-[var(--accent)]" />
            <p className="text-[13px] leading-relaxed text-[var(--dim)]">
              <span className="font-semibold text-[var(--text)]">Your private study space.</span>{" "}
              Everything here — your subjects, exam dates, topics and progress — belongs only to you. Nobody else can see it, and it never mixes with anyone else's workspace.
            </p>
          </div>
        )}
        {state.isPending ? (
          <div className="py-24 text-center"><div className="mx-auto h-10 w-10 animate-spin rounded-full border-[3px] border-[var(--border)] border-t-[var(--accent)]" /><p className="mt-4 text-sm text-[var(--dim)]">Loading your dashboard…</p></div>
        ) : state.error ? (
          <div className="py-24 text-center"><p className="font-semibold">Couldn't load your PrepPilot data.</p><button type="button" onClick={() => state.refetch()} className="mt-4 rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-bold text-white">Try again</button></div>
        ) : data ? (
          <main className="min-w-0 pb-4">
            {tab === "today" && <TodayView data={data} today={today} onGoSubjects={() => setTab("subjects")} onGoTests={() => setTab("tests")} />}
            {tab === "subjects" && <SubjectsView data={data} today={today} />}
            {tab === "practice" && <PracticeView data={data} onGoTests={() => setTab("tests")} />}
            {tab === "revise" && <ReviseView data={data} onGoSubjects={() => setTab("subjects")} />}
            {tab === "sources" && <SourcesView data={data} onGoSubjects={() => setTab("subjects")} />}
            {tab === "learn" && <LearnHubView data={data} today={today} onGoSubjects={() => setTab("subjects")} />}
            {tab === "tests" && <TestsView data={data} today={today} onGoPractice={() => setTab("practice")} />}
            {tab === "log" && <LogView data={data} today={today} />}
          </main>
        ) : null}
        {data && <InstallAppCard />}
        {data && <PromoMailCard data={data} />}
        {data && data.isOwner && <PromoSendCard />}
        {data && <WorkspaceCard data={data} />}
      </div>

      <footer>
        <div className="mx-auto w-full max-w-[980px] px-5 py-12 text-center sm:px-6">
          <p className="text-xs leading-relaxed text-[var(--dim)]">PrepPilot — AI study copilot for BTech students. A Tech-X-Ventures product.</p>
          <p className="mt-1.5 text-xs text-[var(--dim)]">Your subjects, your exam dates, your plan — private to your workspace.</p>
        </div>
      <p className="-mt-10 pb-12 text-center text-xs text-[var(--dim)]">© 2026–2027 Tech-X-Ventures. All rights reserved.</p>      </footer>
    </div>
  );
}

// ---------- Install as app ----------
function InstallAppCard() {
  const [standalone] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return (
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true
      );
    } catch {
      return false;
    }
  });
  const [installing, setInstalling] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const canPrompt = deferredInstallPrompt !== null;

  const install = async () => {
    setError("");
    setNote("");
    const promptEvent = deferredInstallPrompt;
    if (!promptEvent) {
      setError("This browser hasn't offered an install prompt yet — use the steps below to add it to your home screen; it will open just like an app.");
      return;
    }
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      deferredInstallPrompt = null;
      if (choice.outcome === "accepted") {
        setNote("Installing — PrepPilot will appear on your home screen / app list.");
      } else {
        setNote("Install cancelled — you can try again anytime, from here or from the browser menu.");
      }
    } catch {
      setError("The install prompt couldn't open — try the manual steps below.");
    } finally {
      setInstalling(false);
    }
  };

  return (
    <section aria-label="Install PrepPilot as an app" className="card mt-4 p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <Smartphone size={18} aria-hidden className="text-[var(--accent)]" />
        <h2 className="text-xl font-semibold tracking-tight">Install as app</h2>
      </div>
      {standalone ? (
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-[var(--dim)]">
          <span className="font-semibold text-[var(--go)]">You're already in app mode</span> — PrepPilot was opened from your home screen, without the browser UI. Study data syncs online, so you'll need internet for fresh data.
        </p>
      ) : (
        <>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-[var(--dim)]">
            Install PrepPilot on your phone like an app — you'll get a home-screen icon and it opens full-screen, without the browser UI. When you open PrepPilot in your phone's browser (Chrome/Safari), the install happens from there; study data syncs online, so you'll need internet for fresh data.
          </p>
          <button
            type="button"
            disabled={installing}
            onClick={install}
            className="btn-glow mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-60"
          >
            <Download size={15} aria-hidden />
            {installing ? "Opening install…" : canPrompt ? "Install PrepPilot" : "Show install options"}
          </button>
          {note && <p className="mt-3 text-sm text-[var(--go)]">{note}</p>}
          {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[16px] bg-[var(--bg)] px-4 py-3.5">
              <p className="text-sm font-semibold">Android (Chrome)</p>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">Open the browser's ⋮ menu → tap <span className="font-medium text-[var(--text)]">“Install app”</span> or <span className="font-medium text-[var(--text)]">“Add to Home screen”</span> → then confirm Install.</p>
            </div>
            <div className="rounded-[16px] bg-[var(--bg)] px-4 py-3.5">
              <p className="text-sm font-semibold">iPhone (Safari)</p>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">Tap the <span className="font-medium text-[var(--text)]">Share</span> button below → choose <span className="font-medium text-[var(--text)]">“Add to Home Screen”</span> → Add. PrepPilot will appear on your home screen with an app icon.</p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

// ---------- Promotional mails (subscribe / opt-in — visible to everyone) ----------
const PROMO_KINDS = [
  { id: "updates", label: "Product updates", desc: "Website changes, fixes and improvements" },
  { id: "features", label: "New features", desc: "New tools and features as they launch" },
  { id: "tips", label: "Study tips & offers", desc: "Exam tips, offers and announcements" },
] as const;
type PromoKind = (typeof PROMO_KINDS)[number]["id"];

function PromoMailCard({ data }: { data: State }) {
  const queryClient = useQueryClient();
  const promo = data.promo;
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [kinds, setKinds] = useState<Record<PromoKind, boolean>>({ updates: true, features: true, tips: false });
  const [formError, setFormError] = useState("");
  const [savedNote, setSavedNote] = useState("");

  const save = useMutation({
    mutationFn: async () =>
      await api.savePromoSubscription({ email: email.trim(), updates: kinds.updates, features: kinds.features, tips: kinds.tips }),
    onSuccess: () => {
      setEditing(false);
      setSavedNote("Saved — you're on the list.");
      queryClient.invalidateQueries({ queryKey: ["state"] });
      queryClient.invalidateQueries({ queryKey: ["promoSubscribers"] });
    },
    onError: (e) => setFormError(e.message),
  });
  const unsub = useMutation({
    mutationFn: () => api.unsubscribePromo({}),
    onSuccess: () => {
      setSavedNote("Unsubscribed — you won't get promotional mails anymore.");
      queryClient.invalidateQueries({ queryKey: ["state"] });
      queryClient.invalidateQueries({ queryKey: ["promoSubscribers"] });
    },
    onError: (e) => setFormError(e.message),
  });

  const startEdit = () => {
    setFormError("");
    setSavedNote("");
    setEmail(promo?.email ?? "");
    setKinds({
      updates: promo?.updates ?? true,
      features: promo?.features ?? true,
      tips: promo?.tips ?? false,
    });
    setEditing(true);
  };
  const submit = () => {
    setFormError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError("Enter a valid email address.");
      return;
    }
    if (!kinds.updates && !kinds.features && !kinds.tips) {
      setFormError("Pick at least one kind of mail — or unsubscribe instead.");
      return;
    }
    save.mutate();
  };

  const subscribedKinds = promo
    ? PROMO_KINDS.filter((k) => promo[k.id]).map((k) => k.label)
    : [];

  return (
    <section aria-label="Promotional mails" className="card mt-4 p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <Mail size={18} aria-hidden className="text-[var(--accent)]" />
        <h2 className="text-xl font-semibold tracking-tight">Promotional mails</h2>
      </div>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-[var(--dim)]">
        Get PrepPilot mails about website changes, new features and study offers on your email. Only the kinds you tick — unsubscribe anytime.
      </p>

      {promo?.subscribed && !editing ? (
        <div className="mt-4">
          <p className="text-sm leading-relaxed">
            <span className="font-semibold text-[var(--go)]">You're subscribed</span> as{" "}
            <span className="font-medium">{promo.email}</span>
            {subscribedKinds.length > 0 && <> — {subscribedKinds.join(" · ")}</>}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={startEdit} className="min-h-11 rounded-full bg-[var(--bg)] px-5 text-sm font-semibold ring-1 ring-[var(--border)] transition-colors duration-200 hover:text-[var(--accent)]">
              Change email or choices
            </button>
            <button type="button" disabled={unsub.isPending} onClick={() => { setFormError(""); unsub.mutate(); }} className="min-h-11 rounded-full px-5 text-sm font-semibold text-red-600 ring-1 ring-[var(--border)] transition-colors duration-200 hover:ring-red-400 disabled:opacity-60 dark:text-red-400">
              {unsub.isPending ? "Unsubscribing…" : "Unsubscribe"}
            </button>
          </div>
        </div>
      ) : promo && !promo.subscribed && !editing ? (
        <div className="mt-4">
          <p className="text-sm leading-relaxed text-[var(--dim)]">
            <span className="font-medium text-[var(--text)]">{promo.email}</span> is unsubscribed — you're not getting any promotional mails.
          </p>
          <button type="button" onClick={startEdit} className="mt-3 min-h-11 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white btn-glow">
            Subscribe again
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <label htmlFor="promo-email" className="text-sm font-medium">Email address</label>
          <input
            {...FIELDS.savePromoSubscription.email}
            id="promo-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 min-h-11 w-full max-w-md rounded-[14px] bg-[var(--bg)] px-4 text-[15px] ring-1 ring-transparent focus:ring-[var(--accent)]"
          />
          <div className="mt-4 space-y-3">
            {PROMO_KINDS.map((k) => (
              <label key={k.id} className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={kinds[k.id]}
                  onChange={(e) => setKinds((prev) => ({ ...prev, [k.id]: e.target.checked }))}
                  aria-label={k.label}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]"
                />
                <span>
                  <span className="block text-sm font-medium">{k.label}</span>
                  <span className="block text-[13px] text-[var(--dim)]">{k.desc}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={save.isPending} onClick={submit} className="min-h-11 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white btn-glow disabled:opacity-60">
              {save.isPending ? "Saving…" : promo ? "Save my choices" : "Subscribe"}
            </button>
            {editing && promo && (
              <button type="button" onClick={() => setEditing(false)} className="min-h-11 rounded-full bg-[var(--bg)] px-5 text-sm font-semibold ring-1 ring-[var(--border)]">
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
      {formError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{formError}</p>}
      {savedNote && !formError && <p className="mt-3 text-sm text-[var(--go)]">{savedNote}</p>}
      <p className="mt-4 border-t border-[var(--border)] pt-4 text-[13px] leading-relaxed text-[var(--dim)]">
        No mail server is connected to PrepPilot yet, so subscribing only saves your email and choices here — nothing is sent automatically. Update mails are sent by the PrepPilot team from their own mailbox, only to people who opted in.
      </p>
    </section>
  );
}

// Owner-only, separate box: subscriber list + compose a promotional mail.
// This whole card is rendered only when data.isOwner is true, so visitors
// never see the sending controls. Sending opens the owner's own mail app
// with the matching subscribers in BCC — there is no mail server in the
// app, and the UI says so. The server action listPromoSubscribers is also
// owner-only, so the data stays protected even if the UI is bypassed.
function PromoSendCard() {
  const subs = useQuery({
    queryKey: ["promoSubscribers"],
    queryFn: () => api.listPromoSubscribers({}),
  });
  const [audience, setAudience] = useState<"all" | PromoKind>("all");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  const list = subs.data?.subscribers ?? [];
  const active = list.filter((s) => s.subscribed);
  const recipients = active.filter((s) => audience === "all" || s[audience]);
  const recipientEmails = recipients.map((s) => s.email);
  const mailtoHref =
    recipientEmails.length > 0
      ? `mailto:?bcc=${encodeURIComponent(recipientEmails.join(","))}&subject=${encodeURIComponent(subject.trim() || "PrepPilot update")}&body=${encodeURIComponent(message)}`
      : undefined;

  const copyList = async () => {
    setCopyError("");
    try {
      await navigator.clipboard.writeText(recipientEmails.join(", "));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyError("Copy didn't work in this browser — the addresses are listed below instead.");
    }
  };

  return (
    <section aria-label="Send promotional mail" className="card mt-4 p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <Send size={18} aria-hidden className="text-[var(--accent)]" />
        <h2 className="text-xl font-semibold tracking-tight">Send promotional mail</h2>
        <span className="rounded-full bg-[var(--bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]">Owner only</span>
      </div>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-[var(--dim)]">
        Only you can see this box. View the subscriber list, compose an update mail and send it from your own mail app.
      </p>
      {subs.isPending ? (
        <p className="mt-2 text-sm text-[var(--dim)]">Loading subscribers…</p>
      ) : subs.error ? (
        <p className="mt-2 text-sm text-red-600 dark:text-red-400">{subs.error.message}</p>
      ) : list.length === 0 ? (
        <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
          No subscribers yet. When someone subscribes from their own workspace, their email shows up here and you can mail them an update.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-[var(--dim)]">
            {active.length} subscribed · {list.length - active.length} unsubscribed · {list.length} total
          </p>
          <ul className="mt-3 space-y-1.5">
            {list.map((s) => (
              <li key={s.email} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-medium">{s.email}</span>
                <span className="text-[13px] text-[var(--dim)]">
                  {[
                    s.updates ? "Product updates" : null,
                    s.features ? "New features" : null,
                    s.tips ? "Study tips & offers" : null,
                  ].filter(Boolean).join(" · ") || "No kinds picked"}
                </span>
                {!s.subscribed && <span className="text-[13px] font-medium text-red-600 dark:text-red-400">unsubscribed</span>}
              </li>
            ))}
          </ul>

          <div className="mt-5">
            <label htmlFor="promo-audience" className="text-sm font-medium">Send to</label>
            <select
              id="promo-audience"
              value={audience}
              onChange={(e) => setAudience(e.target.value as "all" | PromoKind)}
              className="mt-1.5 min-h-11 w-full max-w-md rounded-[14px] bg-[var(--bg)] px-4 text-[15px]"
            >
              <option value="all">All subscribers</option>
              <option value="updates">Product updates subscribers</option>
              <option value="features">New features subscribers</option>
              <option value="tips">Study tips &amp; offers subscribers</option>
            </select>
            <label htmlFor="promo-subject" className="mt-4 block text-sm font-medium">Subject</label>
            <input
              id="promo-subject"
              type="text"
              maxLength={120}
              placeholder="What's new in PrepPilot"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1.5 min-h-11 w-full max-w-md rounded-[14px] bg-[var(--bg)] px-4 text-[15px] ring-1 ring-transparent focus:ring-[var(--accent)]"
            />
            <label htmlFor="promo-message" className="mt-4 block text-sm font-medium">Message</label>
            <textarea
              id="promo-message"
              rows={5}
              maxLength={4000}
              placeholder="Write the update mail…"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="mt-1.5 w-full max-w-xl rounded-[14px] bg-[var(--bg)] px-4 py-3 text-[15px] ring-1 ring-transparent focus:ring-[var(--accent)]"
            />
            <p className="mt-2 text-[13px] text-[var(--dim)]">
              {recipientEmails.length} recipient{recipientEmails.length === 1 ? "" : "s"} in this audience. Sending opens your own mail app with them in BCC — PrepPilot itself doesn't send mail yet.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {mailtoHref ? (
                <a href={mailtoHref} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white btn-glow">
                  <Send size={15} aria-hidden /> Open in my mail app
                </a>
              ) : (
                <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--bg)] px-5 text-sm font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]">
                  <Send size={15} aria-hidden /> No recipients in this audience
                </span>
              )}
              <button type="button" disabled={recipientEmails.length === 0} onClick={copyList} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--bg)] px-5 text-sm font-semibold ring-1 ring-[var(--border)] transition-colors duration-200 hover:text-[var(--accent)] disabled:opacity-60">
                {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
                {copied ? "Copied" : "Copy email list"}
              </button>
            </div>
            {copyError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{copyError}</p>}
          </div>
        </>
      )}
    </section>
  );
}

// ---------- Your workspace (counts + start fresh) ----------
function WorkspaceCard({ data }: { data: State }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const reset = useMutation({
    mutationFn: () => api.resetWorkspace({}),
    onSuccess: () => {
      setConfirming(false);
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setError(e.message),
  });
  return (
    <section aria-label="Your workspace" className="card mt-4 p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <ShieldCheck size={18} aria-hidden className="text-[var(--accent)]" />
        <h2 className="text-xl font-semibold tracking-tight">Your private workspace</h2>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
        {data.subjects.length} subject{data.subjects.length === 1 ? "" : "s"} · {data.topics.length} topics · {data.questions.length} questions · {data.flashcards.length} flashcards · {data.formulas.length} formulas · {data.sources.length} sources · {data.pyqs.length} PYQs · {data.dailyQuizAttempts.length} daily quizzes · {data.unitTests.length} unit tests · {data.sessions.length} logged sessions — all stored only in your workspace, visible only to you.
      </p>
      <div className="mt-5 border-t border-[var(--border)] pt-5">
        <h3 className="text-[15px] font-semibold tracking-tight">Start fresh</h3>
        <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">
          Want a clean slate? Resetting erases your subjects, topics, plan, questions and study log from this workspace. Other people's workspaces are not touched.
        </p>
        {!confirming ? (
          <button
            type="button"
            onClick={() => { setError(""); setConfirming(true); }}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--bg)] px-5 text-sm font-semibold text-red-600 ring-1 ring-[var(--border)] transition-colors duration-200 hover:ring-red-400 dark:text-red-400"
          >
            <RotateCcw size={15} aria-hidden /> Start fresh — reset my workspace
          </button>
        ) : (
          <div className="mt-4 rounded-[18px] bg-red-50 p-4 ring-1 ring-red-200 dark:bg-red-950/40 dark:ring-red-900">
            <p className="text-sm leading-relaxed">Erase everything in your workspace and start over? This can't be undone.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={reset.isPending}
                onClick={() => reset.mutate()}
                className="min-h-11 rounded-full bg-red-600 px-5 text-sm font-bold text-white disabled:opacity-60"
              >
                {reset.isPending ? "Erasing…" : "Yes, reset everything"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="min-h-11 rounded-full bg-[var(--surface)] px-5 text-sm font-semibold ring-1 ring-[var(--border)]"
              >
                Keep my data
              </button>
            </div>
          </div>
        )}
        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </section>
  );
}

// ---------- Today ----------
function TodayView({ data, today, onGoSubjects, onGoTests }: { data: State; today: string; onGoSubjects?: () => void; onGoTests?: () => void }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [toggleError, setToggleError] = useState("");
  const toggle = useMutation({ mutationFn: (v: { id: number; done: boolean }) => api.toggleTask(v), onSuccess: () => { setToggleError(""); invalidate(); }, onError: (e) => setToggleError(e.message) });
  const [daily, setDaily] = useState<string | null>(null);
  const [buildError, setBuildError] = useState("");
  const [builtNote, setBuiltNote] = useState("");
  const dailyRaw = daily ?? String(data.dailyMinutes);
  const dailyMinutes = Number(dailyRaw);
  const build = useMutation({
    mutationFn: () => api.buildPlan({ startDate: today, dailyMinutes }),
    onSuccess: (r) => { setBuiltNote(`Plan built — ${r.taskCount} study blocks scheduled between now and your exams.`); invalidate(); },
    onError: (e) => setBuildError(e.message),
  });
  // --- Customised timetable (no API, rule-based) ---
  const [ttStart, setTtStart] = useState<string | null>(null);
  const [ttFocus, setTtFocus] = useState<number | null>(null);
  const [ttBreak, setTtBreak] = useState<number | null>(null);
  const [ttStrategy, setTtStrategy] = useState<TimetableStrategy | null>(null);
  const [ttRevision, setTtRevision] = useState(true);
  const ttStartVal = ttStart ?? data.timetable.startTime;
  const ttFocusVal = ttFocus ?? data.timetable.focusMinutes;
  const ttBreakVal = ttBreak ?? data.timetable.breakMinutes;
  const ttStrategyVal = ttStrategy ?? data.timetable.strategy;
  const buildCustom = useMutation({
    mutationFn: () =>
      api.buildCustomTimetable({
        startDate: today,
        dailyMinutes,
        startTime: ttStartVal,
        focusMinutes: ttFocusVal,
        breakMinutes: ttBreakVal,
        strategy: ttStrategyVal,
        includeRevision: ttRevision,
      }),
    onSuccess: (r) => { setBuiltNote(`Custom timetable ready — ${r.taskCount} time blocks across ${r.daysCount} day${r.daysCount === 1 ? "" : "s"}, each block with its time. It's built from your exam dates and weak topics.`); invalidate(); },
    onError: (e) => setBuildError(e.message),
  });
  const handleBuildCustom = () => {
    setBuildError("");
    setBuiltNote("");
    if (unfinishedTopics === 0) {
      setBuildError("Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your timetable.");
      return;
    }
    if (!Number.isInteger(dailyMinutes) || dailyMinutes < 30 || dailyMinutes > 720) {
      setBuildError("Study minutes per day must be a whole number between 30 and 720.");
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(ttStartVal)) {
      setBuildError("Pick a start time for your study day.");
      return;
    }
    buildCustom.mutate();
  };
  const [openDay, setOpenDay] = useState<string | null>(null);
  const nextExam = data.subjects.find((s) => s.examDate >= today);
  const todaysTasks = data.tasks.filter((t) => t.date === today);
  const doneToday = todaysTasks.filter((t) => t.done);
  const plannedMinutes = todaysTasks.reduce((sum, t) => sum + t.minutes, 0);
  const totalTopics = data.topics.length;
  const unfinishedTopics = data.topics.filter((t) => t.status !== "done").length;
  const doneTopics = data.topics.filter((t) => t.status === "done").length;
  const mastered = data.questions.filter((q) => q.mastered).length;
  const todayPct = todaysTasks.length ? doneToday.length / todaysTasks.length : 0;
  const overdueTasks = useMemo(
    () => data.tasks.filter((t) => t.date < today && !t.done).sort((a, b) => a.date.localeCompare(b.date)),
    [data.tasks, today],
  );
  const upcomingDays = useMemo(() => {
    const days: { date: string; tasks: Task[] }[] = [];
    for (let i = 1; i <= 10; i++) {
      const date = addDaysISO(today, i);
      days.push({ date, tasks: data.tasks.filter((t) => t.date === date) });
    }
    return days;
  }, [data.tasks, today]);
  const handleBuild = () => {
    setBuildError("");
    setBuiltNote("");
    if (unfinishedTopics === 0) {
      setBuildError("Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your plan.");
      return;
    }
    if (!Number.isInteger(dailyMinutes) || dailyMinutes < 30 || dailyMinutes > 720) {
      setBuildError("Study minutes per day must be a whole number between 30 and 720.");
      return;
    }
    build.mutate();
  };

  return (
    <div>
      {/* HERO — one focus: the next exam */}
      <section aria-label="Next exam countdown" className="px-2 pb-4 pt-8 text-center sm:pt-14">
        {nextExam ? (
          <>
            <p className="text-sm font-medium text-[var(--dim)]">
              {fmtDate(today)} · {nextExam.code}
              {nextExam.examTime ? ` · ${nextExam.examTime}` : ""}
            </p>
            <h1 className="mx-auto mt-4 max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">
              {daysBetween(today, nextExam.examDate)}{" "}
              {daysBetween(today, nextExam.examDate) === 1 ? "day" : "days"} to your {nextExam.code} exam.
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">
              {nextExam.name} — {fmtDate(nextExam.examDate)}. A plan for every day between now and then.
            </p>
            <div className="mt-5 flex justify-center">
              <LiveCountdown examDate={nextExam.examDate} examTime={nextExam.examTime} />
            </div>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button type="button" onClick={onGoSubjects} className="btn-glow inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--accent-ink)]">
                Add syllabus topics <ArrowRight size={15} aria-hidden />
              </button>
              <a href="#build-plan" className="inline-flex min-h-11 items-center rounded-full bg-[var(--surface-alt)] px-6 text-sm font-medium text-[var(--text)] transition-colors duration-200 hover:bg-[var(--border)]">
                Build my plan
              </a>
            </div>
          </>
        ) : data.subjects.length === 0 ? (
          <>
            <p className="text-sm font-medium text-[var(--dim)]">{fmtDate(today)} · Your workspace starts empty</p>
            <h1 className="mx-auto mt-4 max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">
              Your exams. Your dates. Your plan.
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">
              This private workspace starts empty on purpose — everyone has different exams and different unit tests. Add your own subjects with their exam dates and times, add your syllabus (upload the file or paste it), and PrepPilot builds your daily plan from that.
            </p>
            <ol className="mx-auto mt-7 max-w-md space-y-2.5 text-left">
              {[
                "Add your subjects with their exam dates & times",
                "Paste each syllabus — topics are extracted for you",
                "Build your daily plan and practise with questions",
              ].map((stepText, i) => (
                <li key={stepText} className="flex items-center gap-3 rounded-[16px] bg-[var(--surface)] px-4 py-3 ring-1 ring-[var(--border)]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[13px] font-bold text-white">{i + 1}</span>
                  <span className="text-sm font-medium">{stepText}</span>
                </li>
              ))}
            </ol>
            <div className="mt-7">
              <button type="button" onClick={onGoSubjects} className="btn-glow inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--accent-ink)]">
                Add my first subject <ArrowRight size={15} aria-hidden />
              </button>
            </div>
          </>
        ) : (
          <h1 className="mx-auto max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">
            All your exams are behind you — nice work.
          </h1>
        )}
      </section>

      {/* OVERVIEW + EXAM SCHEDULE — flat cards, two columns */}
      <section aria-label="Your overview" className="mt-10 grid gap-4 sm:grid-cols-2">
        <div className="card p-6 sm:p-7">
          <h2 className="text-[15px] font-semibold tracking-tight">Your overview</h2>
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6">
            {[
              { label: "Tasks done today", value: `${doneToday.length}/${todaysTasks.length}` },
              { label: "Minutes planned today", value: `${plannedMinutes}` },
              { label: "Topics done", value: `${doneTopics}/${totalTopics}` },
              { label: "Questions mastered", value: `${mastered}` },
            ].map((s) => (
              <div key={s.label}>
                <p className="text-[28px] font-semibold leading-none tracking-tight">{s.value}</p>
                <p className="mt-1.5 text-[13px] text-[var(--dim)]">{s.label}</p>
              </div>
            ))}
          </div>
          <div className="mt-6">
            <div className="flex justify-between text-[13px]"><span className="text-[var(--dim)]">Today's progress</span><span className="font-medium">{Math.round(todayPct * 100)}%</span></div>
            <div className="mt-2"><Bar value={todayPct} /></div>
            <div className="mt-4 flex justify-between text-[13px]"><span className="text-[var(--dim)]">Syllabus progress</span><span className="font-medium">{totalTopics ? Math.round((doneTopics / totalTopics) * 100) : 0}%</span></div>
            <div className="mt-2"><Bar value={totalTopics ? doneTopics / totalTopics : 0} /></div>
          </div>
        </div>
        <div className="card p-6 sm:p-7">
          <h2 className="text-[15px] font-semibold tracking-tight">Exam schedule</h2>
          {data.subjects.length > 0 ? (
            <ul className="mt-4 space-y-3.5">
              {data.subjects.map((s) => {
                const left = daysBetween(today, s.examDate);
                return (
                  <li key={s.id} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="text-sm font-medium">{s.code}</span>{" "}
                      <span className="truncate text-sm text-[var(--dim)]">{fmtDayShort(s.examDate)}</span>
                    </span>
                    <span className={`shrink-0 text-sm ${left <= 3 && left >= 0 ? "font-medium text-[var(--accent)]" : "text-[var(--dim)]"}`}>
                      {left < 0 ? "Done" : left === 0 ? "Today" : `${left} days`}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-[var(--dim)]">No subjects yet.</p>
          )}
          <p className="mt-6 text-[13px] text-[var(--dim)]">
            {data.sessions.filter((s) => s.date === today).reduce((a, s) => a + s.minutes, 0)}m studied today · {data.sessions.length} sessions logged · {data.dailyMinutes}m daily goal
          </p>
        </div>
      </section>

      {/* TODAY'S PLAN — TIMETABLE */}
      <section aria-label="Today's plan" className="card mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-6 sm:px-7">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Today's timetable</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {todaysTasks.some((t) => t.startTime)
                ? "Your day by time — every block shows its start and end time. Tick them off as you finish."
                : "Tick blocks off as you finish — your topic progress updates automatically. Build the custom timetable below and every block will also get a time."}
            </p>
          </div>
          {todaysTasks.length > 0 && (
            <span className="rounded-full bg-[var(--bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--dim)]">
              {doneToday.length} of {todaysTasks.length} done · {plannedMinutes} min
            </span>
          )}
        </div>
        <div className="px-6 py-6 sm:px-7">
          {todaysTasks.length > 0 && <div className="mb-5"><Bar value={todayPct} /></div>}
          {todaysTasks.length === 0 ? (
            <div className="rounded-[18px] bg-[var(--bg)] px-5 py-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--accent)]">
                <ListChecks size={22} aria-hidden />
              </div>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--dim)]">
                {totalTopics === 0
                  ? "Nothing scheduled yet. Paste your syllabus in Subjects, PrepPilot will extract the topics, then build your plan below."
                  : "Nothing scheduled for today. Build or rebuild your plan below and today's blocks will appear here."}
              </p>
              {onGoSubjects && totalTopics === 0 && (
                <button type="button" onClick={onGoSubjects} className="btn-glow mt-5 rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-[var(--accent-ink)]">
                  Go to Subjects
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-2">
              {[...todaysTasks].sort((a, b) => (a.startTime || "99:99").localeCompare(b.startTime || "99:99") || a.id - b.id).map((task, idx, arr) => (
                <li key={task.id}>
                  <div className={`flex items-center gap-3.5 rounded-[18px] p-4 bg-[var(--bg)] ${task.done ? "opacity-75" : ""}`}>
                    {task.startTime ? (
                      <div className="w-[86px] shrink-0 text-right">
                        <p className="text-[13px] font-bold leading-tight">{fmtClockTime(task.startTime)}</p>
                        <p className="text-[11px] leading-tight text-[var(--dim)]">to {fmtClockTime(task.endTime)}</p>
                      </div>
                    ) : (
                      <div className="w-[86px] shrink-0 text-right"><p className="text-[11px] font-medium text-[var(--dim)]">—</p></div>
                    )}
                    <div aria-hidden className={`h-10 w-1 shrink-0 rounded-full ${task.done ? "bg-[var(--go)]" : task.kind === "revise" ? "bg-amber-400" : "bg-[var(--accent)]"}`} />
                    <button
                      type="button"
                      disabled={toggle.isPending}
                      aria-label={task.done ? `Mark "${task.title}" not done` : `Mark "${task.title}" done`}
                      aria-pressed={task.done}
                      onClick={() => toggle.mutate({ id: task.id, done: !task.done })}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors duration-200 disabled:opacity-50 ${task.done ? "bg-[var(--go)] text-white" : "bg-[var(--surface)] text-transparent ring-1 ring-[var(--border)] hover:ring-[var(--go)]"}`}
                    >
                      <Check size={16} aria-hidden />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={`text-[15px] font-medium leading-snug ${task.done ? "text-[var(--dim)] line-through" : ""}`}>{task.title}</p>
                      <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[var(--dim)]">
                        <span className="font-semibold text-[var(--text)]">{subjectCode(data, task.subjectId)}</span>
                        <span aria-hidden>·</span>
                        <span>{task.kind === "revise" ? "Revision" : "Learn"}</span>
                        <span aria-hidden>·</span>
                        <span>{task.minutes} min</span>
                      </p>
                    </div>
                  </div>
                  {task.startTime && idx < arr.length - 1 && data.timetable.breakMinutes > 0 && (
                    <p className="py-1.5 pl-[102px] text-[11px] font-medium text-[var(--dim)]">☕ {data.timetable.breakMinutes} min break</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {toggleError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{toggleError}</p>}

      {overdueTasks.length > 0 && (
        <section aria-label="Overdue tasks" className="card mt-4 p-6 sm:p-7">
          <h2 className="text-xl font-semibold tracking-tight">Overdue — catch up</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">{overdueTasks.length} block{overdueTasks.length === 1 ? "" : "s"} from earlier days still not done. Tick them off here, or rebuild the plan to reschedule what's left.</p>
          <ul className="mt-4 space-y-2">
            {overdueTasks.map((task) => (
              <li key={task.id} className="flex items-center gap-3.5 rounded-[18px] bg-[var(--bg)] p-4">
                <button
                  type="button"
                  disabled={toggle.isPending}
                  aria-label={`Mark overdue "${task.title}" done`}
                  onClick={() => toggle.mutate({ id: task.id, done: true })}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-transparent ring-1 ring-[var(--border)] transition-colors duration-200 hover:ring-[var(--go)] disabled:opacity-50"
                >
                  <Check size={16} aria-hidden />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium leading-snug">{task.title}</p>
                  <p className="mt-1 text-xs text-[var(--dim)]">{subjectCode(data, task.subjectId)} · {fmtDate(task.date)} · {task.kind === "revise" ? "Revision" : "Learn"}</p>
                </div>
                <span className="shrink-0 text-sm text-[var(--dim)]">{task.minutes} min</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* POMODORO + DAILY QUIZ */}
      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <PomodoroTimer data={data} today={today} />
        <DailyQuiz data={data} today={today} onGoSubjects={onGoSubjects} />
      </div>

      {/* SYLLABUS TRACKER */}
      <SyllabusTracker data={data} today={today} />

      {/* EXAM COUNTDOWN + PYQ */}
      <ExamCountdownPyq data={data} today={today} onGoTests={onGoTests} />

      {/* CUSTOMISED TIMETABLE — no API, rule-based */}
      <section id="build-plan" aria-label="Customised learning timetable" className="card mt-4 p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Customised learning timetable</h2>
            <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">
              This timetable is built only from your exam dates, weak topics (where you make mistakes), and your own timings. Every topic also gets a <span className="font-medium text-[var(--text)]">start–end time</span> along with its date.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-[var(--dim)]">When do you start studying? (Start time)</span>
            <input {...FIELDS.buildCustomTimetable.startTime} type="time" aria-label="Timetable start time" value={ttStartVal} onChange={(e) => setTtStart(e.target.value)} className="min-h-11 w-full rounded-full bg-[var(--bg)] px-4 text-[15px] font-medium" />
            <span className="mt-1.5 block text-xs text-[var(--dim)]">For example, if you start studying at 9 in the morning, set 09:00 — all blocks will start from here.</span>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium text-[var(--dim)]">Study minutes per day</span>
            <div className="flex items-center gap-2">
              <input {...FIELDS.buildCustomTimetable.dailyMinutes} type="number" aria-label="Study minutes per day" value={dailyRaw} onChange={(e) => setDaily(e.target.value)} className="min-h-11 w-28 rounded-full bg-[var(--bg)] px-4 text-[15px] font-medium" />
              <div className="flex gap-1.5">
                {[180, 360, 480].map((m) => (
                  <button key={m} type="button" onClick={() => setDaily(String(m))} className={`rounded-full px-3 py-2 text-[13px] font-medium transition-colors duration-200 ${dailyMinutes === m ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{m}m</button>
                ))}
              </div>
            </div>
            <span className="mt-1.5 block text-xs text-[var(--dim)]">Between 30 and 720 minutes.</span>
          </label>
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-[var(--dim)]">How long is one focus block?</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Focus block length">
              {[25, 45, 60, 90].map((m) => (
                <button key={m} type="button" aria-pressed={ttFocusVal === m} onClick={() => setTtFocus(m)} className={`rounded-full px-4 py-2.5 text-[13px] font-medium transition-colors duration-200 ${ttFocusVal === m ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{m} min</button>
              ))}
            </div>
            <span className="mt-1.5 block text-xs text-[var(--dim)]">25 = Pomodoro style · 45–60 = best for normal study</span>
          </div>
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-[var(--dim)]">Break between blocks</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Break length">
              {[0, 5, 10, 15].map((m) => (
                <button key={m} type="button" aria-pressed={ttBreakVal === m} onClick={() => setTtBreak(m)} className={`rounded-full px-4 py-2.5 text-[13px] font-medium transition-colors duration-200 ${ttBreakVal === m ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{m === 0 ? "No break" : `${m} min`}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <span className="mb-2 block text-[13px] font-medium text-[var(--dim)]">Which style should the timetable use?</span>
          <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Timetable strategy">
            {STRATEGIES.map((s) => (
              <button key={s.id} type="button" aria-pressed={ttStrategyVal === s.id} onClick={() => setTtStrategy(s.id)} className={`rounded-[16px] px-4 py-3.5 text-left ring-1 transition-colors duration-200 ${ttStrategyVal === s.id ? "bg-[var(--text)] text-[var(--surface)] ring-[var(--text)]" : "bg-[var(--bg)] ring-[var(--border)] hover:ring-[var(--dim)]"}`}>
                <span className="block text-sm font-bold">{s.label}</span>
                <span className={`mt-0.5 block text-xs leading-relaxed ${ttStrategyVal === s.id ? "opacity-80" : "text-[var(--dim)]"}`}>{s.desc}</span>
              </button>
            ))}
          </div>
        </div>

        <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-[16px] bg-[var(--bg)] px-4 py-3.5">
          <input type="checkbox" checked={ttRevision} onChange={(e) => setTtRevision(e.target.checked)} aria-label="Include full revision day before each exam" className="h-5 w-5 shrink-0 accent-[var(--accent)]" />
          <span>
            <span className="block text-sm font-semibold">Keep a full revision day before every exam</span>
            <span className="block text-xs text-[var(--dim)]">The last day is only for revision — no new topic.</span>
          </span>
        </label>

        <div className="mt-3 rounded-[16px] bg-[var(--bg)] px-4 py-3 text-[13px] leading-relaxed text-[var(--dim)]">
          <span className="font-semibold text-[var(--text)]">How this works:</span> The closer the exam, the earlier the subject · Weak topics get more weight · Each day gets only as many focus blocks as fit in your daily minutes, with your break between blocks · On days with fewer topics, the day ends early — no block is stretched just to fill time. Rebuilding never wipes what's already ticked.
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" disabled={buildCustom.isPending || unfinishedTopics === 0} onClick={handleBuildCustom} className="btn-glow min-h-12 flex-1 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60 sm:flex-none sm:px-8">
            {buildCustom.isPending ? "Building timetable…" : "✦ Build my custom timetable"}
          </button>
          <button type="button" disabled={build.isPending || unfinishedTopics === 0} onClick={handleBuild} className="min-h-11 rounded-full px-5 text-sm font-semibold text-[var(--dim)] ring-1 ring-[var(--border)] transition-colors duration-200 hover:text-[var(--text)] disabled:opacity-50">
            {build.isPending ? "Building…" : "Simple plan (no times)"}
          </button>
        </div>
        {unfinishedTopics === 0 && (
          <p className="mt-4 text-sm text-[var(--dim)]">Add syllabus topics first — there are no unfinished topics to plan yet. Paste a syllabus in Subjects, then build your timetable.</p>
        )}
        {builtNote && <p className="mt-4 rounded-[18px] bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-900">{builtNote}</p>}
        {buildError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{buildError}</p>}
      </section>

      <section aria-label="Coming days" className="mt-12">
          <h2 className="text-xl font-semibold tracking-tight">Coming days — full timetable</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">Your next 10 days, with times. Tap any day to see all its blocks and their times.</p>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2">
            {upcomingDays.map(({ date, tasks }) => {
              const open = openDay === date;
              const minutes = tasks.reduce((s, t) => s + t.minutes, 0);
              const doneCount = tasks.filter((t) => t.done).length;
              return (
                <li key={date} className="card overflow-hidden">
                  <button type="button" aria-expanded={open} aria-label={`${fmtDate(date)}: ${tasks.length} study blocks, ${minutes} minutes`} onClick={() => setOpenDay(open ? null : date)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left">
                    <span>
                      <span className="block text-[15px] font-medium">{fmtDate(date)}</span>
                      <span className="text-[13px] text-[var(--dim)]">{tasks.length === 0 ? "Nothing scheduled" : `${tasks.length} blocks · ${minutes} min`}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="rounded-full bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--dim)]">{doneCount}/{tasks.length}</span>
                      <ChevronDown size={16} aria-hidden className={`text-[var(--dim)] transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                    </span>
                  </button>
                  {open && (
                    tasks.length === 0 ? (
                      <p className="bg-[var(--bg)] px-5 py-4 text-[13px] text-[var(--dim)]">No study blocks scheduled for this day yet.</p>
                    ) : (
                    <ul className="space-y-1.5 bg-[var(--bg)] px-5 py-4">
                      {[...tasks].sort((a, b) => (a.startTime || "99:99").localeCompare(b.startTime || "99:99") || a.id - b.id).map((t) => (
                        <li key={t.id} className={`flex gap-2 text-[13px] leading-snug ${t.done ? "text-[var(--dim)] line-through" : ""}`}>
                          {t.startTime ? <span className="w-[118px] shrink-0 font-semibold">{fmtClockTime(t.startTime)}–{fmtClockTime(t.endTime)}</span> : <span className="shrink-0 font-medium text-[var(--accent)]">{subjectCode(data, t.subjectId)}</span>}
                          {t.startTime && <span className="shrink-0 font-medium text-[var(--accent)]">{subjectCode(data, t.subjectId)}</span>}
                          <span className="min-w-0 flex-1">{t.title}</span>
                          <span className="shrink-0 text-[var(--dim)]">{t.minutes}m</span>
                        </li>
                      ))}
                    </ul>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        </section>
    </div>
  );
}

// ---------- Exam countdown helpers ----------
// The moment an exam starts: its calendar date plus the start of its
// exam-time text ("10:00 AM – 12:30 PM" -> 10:00 AM). If the time text
// can't be parsed, fall back to 9:00 AM on the exam day.
function examStartDateTime(examDate: string, examTime: string): Date {
  const base = parseDate(examDate);
  const m = examTime.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  let hours = 9;
  let minutes = 0;
  if (m) {
    hours = Number(m[1]) % 12;
    if ((m[3] ?? "").toUpperCase() === "PM") hours += 12;
    minutes = Number(m[2]);
  }
  base.setHours(hours, minutes, 0, 0);
  return base;
}

function LiveCountdown({ examDate, examTime }: { examDate: string; examTime: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const target = examStartDateTime(examDate, examTime).getTime();
  const diff = Math.max(0, target - now);
  const parts = [
    { value: Math.floor(diff / 86_400_000), label: "days" },
    { value: Math.floor(diff / 3_600_000) % 24, label: "hrs" },
    { value: Math.floor(diff / 60_000) % 60, label: "min" },
    { value: Math.floor(diff / 1000) % 60, label: "sec" },
  ];
  return (
    <div className="inline-flex items-stretch gap-1.5" role="timer" aria-label={`Exam starts in ${parts[0]?.value ?? 0} days, ${parts[1]?.value ?? 0} hours, ${parts[2]?.value ?? 0} minutes`}>
      {parts.map((p) => (
        <span key={p.label} className="min-w-[62px] rounded-[14px] bg-[var(--surface)] px-3 py-2 ring-1 ring-[var(--border)]">
          <span className="block text-xl font-bold leading-none tabular-nums">{String(p.value).padStart(2, "0")}</span>
          <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--dim)]">{p.label}</span>
        </span>
      ))}
    </div>
  );
}

// ---------- Pomodoro focus timer ----------
// 25 min focus + 5 min break by default (both adjustable). A finished
// focus block is auto-logged as a study session via logSession, so it
// shows up in the study log, streak and weekly report like any session.
function PomodoroTimer({ data, today }: { data: State; today: string }) {
  const queryClient = useQueryClient();
  const [focusLen, setFocusLen] = useState(25);
  const [breakLen, setBreakLen] = useState(5);
  const [phase, setPhase] = useState<"idle" | "focus" | "break">("idle");
  const [running, setRunning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [cycles, setCycles] = useState(0);
  const [subjectSel, setSubjectSel] = useState<string>("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const focusLenRef = useRef(focusLen);
  focusLenRef.current = focusLen;
  const breakLenRef = useRef(breakLen);
  breakLenRef.current = breakLen;
  const subjectRef = useRef(subjectSel);
  subjectRef.current = subjectSel;

  const log = useMutation({
    mutationFn: (v: { minutes: number; subjectId: number | null }) =>
      api.logSession({ date: today, subjectId: v.subjectId, minutes: v.minutes, note: "Pomodoro focus session" }),
    onSuccess: () => {
      setNote("Focus block done — auto-saved to your study log.");
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setError(e.message),
  });
  const logRef = useRef(log.mutate);
  logRef.current = log.mutate;

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => {
    if (secondsLeft > 0 || phase === "idle") return;
    if (phase === "focus") {
      logRef.current({
        minutes: focusLenRef.current,
        subjectId: subjectRef.current === "" ? null : Number(subjectRef.current),
      });
      setCycles((c) => c + 1);
      setPhase("break");
      setSecondsLeft(breakLenRef.current * 60);
    } else {
      setNote("Break over — start the next focus block whenever you're ready.");
      setPhase("idle");
      setRunning(false);
      setSecondsLeft(focusLenRef.current * 60);
    }
  }, [secondsLeft, phase]);

  const totalSeconds = phase === "break" ? breakLen * 60 : focusLen * 60;
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  const pomodorosToday = data.sessions.filter((s) => s.date === today && s.note.toLowerCase().includes("pomodoro")).length;

  const startPause = () => {
    setError("");
    if (phase === "idle") {
      setPhase("focus");
      setSecondsLeft(focusLen * 60);
      setRunning(true);
      setNote("");
    } else {
      setRunning((r) => !r);
    }
  };
  const reset = () => {
    setPhase("idle");
    setRunning(false);
    setSecondsLeft(focusLen * 60);
    setNote("");
    setError("");
  };
  const skipBreak = () => {
    setPhase("idle");
    setRunning(false);
    setSecondsLeft(focusLen * 60);
  };

  return (
    <section aria-label="Pomodoro focus timer" className="card p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <Timer size={18} aria-hidden className="text-[var(--accent)]" />
        <h2 className="text-xl font-semibold tracking-tight">Pomodoro timer</h2>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        As soon as a focus block ends, it <span className="font-medium text-[var(--text)]">saves itself</span> to the study log — and it counts in your streak and weekly report too.
      </p>

      <div className="mt-5 rounded-[18px] bg-[var(--bg)] px-5 py-6 text-center">
        <p className={`text-[13px] font-semibold uppercase tracking-wider ${phase === "break" ? "text-[var(--go)]" : "text-[var(--dim)]"}`}>
          {phase === "break" ? "☕ Break time" : phase === "focus" ? "🎯 Focus time" : "Ready when you are"}
        </p>
        <p className="mt-2 text-[56px] font-bold leading-none tabular-nums tracking-tight" role="timer" aria-label={`${mm} minutes ${ss} seconds left`}>
          {mm}:{ss}
        </p>
        <div className="mx-auto mt-4 max-w-xs">
          <Bar value={totalSeconds ? 1 - secondsLeft / totalSeconds : 0} />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <button type="button" onClick={startPause} className="btn-glow inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white">
            {running ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
            {phase === "idle" ? "Start focus" : running ? "Pause" : "Resume"}
          </button>
          {phase === "break" ? (
            <button type="button" onClick={skipBreak} className="inline-flex min-h-12 items-center rounded-full bg-[var(--surface)] px-5 text-sm font-semibold ring-1 ring-[var(--border)]">
              Skip break
            </button>
          ) : (
            <button type="button" onClick={reset} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--surface)] px-5 text-sm font-semibold ring-1 ring-[var(--border)]">
              <RotateCcw size={15} aria-hidden /> Reset
            </button>
          )}
        </div>
        <p className="mt-4 text-[13px] text-[var(--dim)]">
          Today's pomodoros: <span className="font-semibold text-[var(--text)]">{pomodorosToday}</span>
          {cycles > 0 && <> · this sitting: <span className="font-semibold text-[var(--text)]">{cycles}</span></>}
        </p>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-[var(--dim)]">Focus length</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pomodoro focus length">
            {[15, 25, 45, 50].map((m) => (
              <button key={m} type="button" aria-pressed={focusLen === m} disabled={phase !== "idle"} onClick={() => { setFocusLen(m); setSecondsLeft(m * 60); }} className={`rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors duration-200 disabled:opacity-50 ${focusLen === m ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{m} min</button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-[var(--dim)]">Break length</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pomodoro break length">
            {[5, 10, 15].map((m) => (
              <button key={m} type="button" aria-pressed={breakLen === m} disabled={phase === "break"} onClick={() => setBreakLen(m)} className={`rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors duration-200 disabled:opacity-50 ${breakLen === m ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{m} min</button>
            ))}
          </div>
        </div>
      </div>
      <label className="mt-4 block">
        <span className="mb-1.5 block text-[13px] font-medium text-[var(--dim)]">Which subject should the session auto-log under?</span>
        <select aria-label="Subject for the auto-logged Pomodoro session" value={subjectSel} onChange={(e) => setSubjectSel(e.target.value)} className="min-h-11 w-full rounded-[14px] bg-[var(--bg)] px-4 text-[15px]">
          <option value="">General revision</option>
          {data.subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
          ))}
        </select>
      </label>
      {note && <p className="mt-3 text-sm text-[var(--go)]">{note}</p>}
      {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}

// ---------- Daily quiz ----------
// One small quiz per day, drawn from the person's own saved practice
// questions. The day's set is picked deterministically (seeded by the
// date) from topics that still need work first, so the same quiz shows
// all day and weak areas get extra reps.
function dailyQuizPick(questions: Question[], topics: Topic[], date: string, count: number): Question[] {
  let seed = 0;
  for (const ch of date) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return seed / 4294967296;
  };
  const shuffle = (arr: Question[]): Question[] => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = a[i];
      a[i] = a[j] as Question;
      a[j] = tmp as Question;
    }
    return a;
  };
  const weakTopicIds = new Set(
    topics
      .filter((t) => questions.some((q) => q.topicId === t.id && q.wrongCount > 0))
      .map((t) => t.id),
  );
  const priority = shuffle(questions.filter((q) => !q.mastered && q.topicId !== null && weakTopicIds.has(q.topicId)));
  const rest = shuffle(questions.filter((q) => !priority.includes(q)));
  return [...priority, ...rest].slice(0, count);
}

function DailyQuiz({ data, today, onGoSubjects }: { data: State; today: string; onGoSubjects?: () => void }) {
  const queryClient = useQueryClient();
  const todaysAttempt = data.dailyQuizAttempts.find((a) => a.date === today);
  const quizQs = useMemo(
    () => dailyQuizPick(data.questions, data.topics, today, 5),
    [data.questions, data.topics, today],
  );
  const [started, setStarted] = useState(false);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [answers, setAnswers] = useState<Record<number, boolean>>({});
  const [finished, setFinished] = useState(false);
  const [saveError, setSaveError] = useState("");
  const record = useMutation({
    mutationFn: (v: { total: number; correct: number; wrongQuestionIds: number[] }) =>
      api.recordDailyQuiz({ date: today, ...v }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
    onError: (e) => setSaveError(e.message),
  });
  const current = quizQs[idx];
  const correctCount = Object.values(answers).filter(Boolean).length;
  const streakDays = useMemo(() => {
    const days = new Set(data.dailyQuizAttempts.map((a) => a.date));
    let cursor = days.has(today) ? today : addDaysISO(today, -1);
    let count = 0;
    while (days.has(cursor)) {
      count += 1;
      cursor = addDaysISO(cursor, -1);
    }
    return count;
  }, [data.dailyQuizAttempts, today]);

  const mark = (correct: boolean) => {
    if (!current) return;
    const next = { ...answers, [current.id]: correct };
    setAnswers(next);
    if (idx + 1 < quizQs.length) {
      setIdx(idx + 1);
      setRevealed(false);
    } else {
      setFinished(true);
      const wrongIds = quizQs.filter((q) => next[q.id] !== true).map((q) => q.id);
      record.mutate({
        total: quizQs.length,
        correct: Object.values(next).filter(Boolean).length,
        wrongQuestionIds: wrongIds,
      });
    }
  };
  const restart = () => {
    setStarted(true);
    setIdx(0);
    setRevealed(false);
    setAnswers({});
    setFinished(false);
    setSaveError("");
  };

  return (
    <section aria-label="Daily quiz" className="card p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <Sparkles size={18} aria-hidden className="text-[var(--accent)]" />
        <h2 className="text-xl font-semibold tracking-tight">Daily quiz</h2>
        {streakDays > 0 && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold">
            <Flame size={13} aria-hidden className="text-orange-500" /> {streakDays} day{streakDays === 1 ? "" : "s"}
          </span>
        )}
      </div>
      <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
        One small quiz every day — from your own topics and saved questions. Questions from weak topics come first.
      </p>

      {quizQs.length === 0 ? (
        <div className="mt-4 rounded-[18px] bg-[var(--bg)] px-5 py-6 text-center">
          <p className="text-sm leading-relaxed text-[var(--dim)]">
            The quiz needs practice questions first. Create topics from your syllabus in Subjects, then generate questions in Practice — your daily quiz will appear here from tomorrow.
          </p>
          {onGoSubjects && (
            <button type="button" onClick={onGoSubjects} className="btn-glow mt-4 rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white">
              Go to Subjects
            </button>
          )}
        </div>
      ) : finished ? (
        <div className="mt-4 rounded-[18px] bg-[var(--bg)] px-5 py-6 text-center">
          <p className="text-sm font-medium text-[var(--dim)]">Today's score</p>
          <p className="mt-1 text-[44px] font-bold leading-none tracking-tight">{correctCount}<span className="text-[var(--dim)]">/{quizQs.length}</span></p>
          <p className="mt-2 text-sm text-[var(--dim)]">{quizQs.length ? Math.round((correctCount / quizQs.length) * 100) : 0}% — the questions you got wrong have moved to Weak Topics.</p>
          {record.isPending && <p className="mt-2 text-[13px] text-[var(--dim)]">Saving score…</p>}
          {saveError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{saveError}</p>}
          <button type="button" onClick={restart} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--surface)] px-5 text-sm font-semibold ring-1 ring-[var(--border)]">
            <RotateCcw size={15} aria-hidden /> Try again
          </button>
        </div>
      ) : started && current ? (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[var(--dim)]">Question {idx + 1} of {quizQs.length}</span>
            <span className="rounded-full bg-[var(--bg)] px-3 py-1 text-xs font-semibold">{subjectCode(data, current.subjectId)}</span>
          </div>
          <div className="mt-3"><Bar value={quizQs.length ? idx / quizQs.length : 0} /></div>
          <h3 className="mt-4 text-[17px] font-bold leading-snug">{current.question}</h3>
          {revealed ? (
            <>
              <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-[var(--border)]">
                <div className="bg-[var(--bg)] px-4 py-2.5"><span className="text-[11px] font-black uppercase tracking-wider text-[var(--dim)]">Model answer</span></div>
                <div className="max-h-56 overflow-y-auto whitespace-pre-wrap bg-[var(--surface)] px-4 py-3.5 text-sm leading-relaxed">{current.answer}</div>
              </div>
              <p className="mt-4 text-sm font-medium">Be honest — did you get it right?</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => mark(true)} className="btn-glow inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[var(--go)] px-4 text-sm font-bold text-white"><Check size={16} aria-hidden /> I got it right</button>
                <button type="button" onClick={() => mark(false)} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold text-red-600 ring-1 ring-red-300 transition-colors duration-200 hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950"><X size={16} aria-hidden /> I got it wrong</button>
              </div>
            </>
          ) : (
            <button type="button" onClick={() => setRevealed(true)} className="btn-glow mt-5 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white">
              See the answer <ArrowRight size={15} aria-hidden />
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 rounded-[18px] bg-[var(--bg)] px-5 py-5">
          {todaysAttempt ? (
            <>
              <p className="text-sm leading-relaxed">
                Today's quiz is done — score: <span className="font-bold">{todaysAttempt.correct}/{todaysAttempt.total}</span> ({todaysAttempt.total ? Math.round((todaysAttempt.correct / todaysAttempt.total) * 100) : 0}%)
              </p>
              <p className="mt-1 text-[13px] text-[var(--dim)]">A new quiz arrives tomorrow. If you like, you can retry today's — your score will update.</p>
              <button type="button" onClick={restart} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--surface)] px-5 text-sm font-semibold ring-1 ring-[var(--border)]">
                <RotateCcw size={15} aria-hidden /> Retake the quiz
              </button>
            </>
          ) : (
            <>
              <p className="text-sm leading-relaxed">Today's <span className="font-bold">{quizQs.length} questions</span> are ready — {[...new Set(quizQs.map((q) => subjectCode(data, q.subjectId)))].join(", ")}.</p>
              <button type="button" onClick={restart} className="btn-glow mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white">
                <Play size={16} aria-hidden /> Start today's quiz
              </button>
            </>
          )}
          {data.dailyQuizAttempts.length > 0 && (
            <div className="mt-5 border-t border-[var(--border)] pt-3">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--dim)]"><History size={13} aria-hidden /> Past quizzes</p>
              <ul className="mt-2 space-y-1">
                {data.dailyQuizAttempts.slice(0, 5).map((a) => (
                  <li key={a.id} className="flex items-baseline justify-between text-sm">
                    <span>{fmtDayShort(a.date)}</span>
                    <span className="font-medium">{a.correct}/{a.total} · {a.total ? Math.round((a.correct / a.total) * 100) : 0}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ---------- Syllabus tracker ----------
// Per-subject syllabus completion from the person's own topic statuses —
// nothing is estimated; a topic counts only when they mark it done.
function SyllabusTracker({ data, today }: { data: State; today: string }) {
  const total = data.topics.length;
  const done = data.topics.filter((t) => t.status === "done").length;
  const learning = data.topics.filter((t) => t.status === "learning").length;
  return (
    <section aria-label="Syllabus tracker" className="card mt-4 p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><ListChecks size={19} aria-hidden className="text-[var(--accent)]" /> Syllabus tracker</h2>
          <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">How much of each subject's syllabus is complete — the % rises as soon as you mark a topic “done” in Subjects.</p>
        </div>
        {total > 0 && (
          <div className="text-right">
            <p className="text-[28px] font-semibold leading-none tracking-tight">{Math.round((done / total) * 100)}%</p>
            <p className="mt-1 text-[13px] text-[var(--dim)]">overall · {done}/{total} topics</p>
          </div>
        )}
      </div>
      {total > 0 && (
        <div className="mt-4"><Bar value={done / total} /></div>
      )}
      {data.subjects.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--dim)]">No subjects yet — add your first subject in Subjects and the syllabus tracker will appear here.</p>
      ) : (
        <ul className="mt-5 space-y-4">
          {data.subjects.map((s) => {
            const subTopics = data.topics.filter((t) => t.subjectId === s.id);
            const subDone = subTopics.filter((t) => t.status === "done").length;
            const subLearning = subTopics.filter((t) => t.status === "learning").length;
            const pct = subTopics.length ? subDone / subTopics.length : 0;
            const daysLeft = daysBetween(today, s.examDate);
            return (
              <li key={s.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm">
                    <span className="font-semibold">{s.code}</span>{" "}
                    <span className="text-[var(--dim)]">{s.name}</span>
                  </p>
                  <p className="text-[13px] text-[var(--dim)]">
                    {subTopics.length === 0
                      ? "No topics yet"
                      : `${subDone}/${subTopics.length} done${subLearning ? ` · ${subLearning} in progress` : ""} · ${Math.round(pct * 100)}%`}
                    {daysLeft >= 0 && subTopics.length > 0 && subDone < subTopics.length && (
                      <> · <span className={daysLeft <= 7 ? "font-medium text-[var(--accent)]" : ""}>exam in {daysLeft} day{daysLeft === 1 ? "" : "s"}</span></>
                    )}
                    {subTopics.length > 0 && subDone === subTopics.length && <> · <span className="font-medium text-[var(--go)]">Syllabus complete ✓</span></>}
                  </p>
                </div>
                <div className="mt-2"><Bar value={pct} /></div>
              </li>
            );
          })}
        </ul>
      )}
      {total > 0 && (
        <p className="mt-5 border-t border-[var(--border)] pt-4 text-[13px] text-[var(--dim)]">
          {done} done · {learning} in progress · {total - done - learning} still to go — whatever is left is what comes first in the timetable and weak topics.
        </p>
      )}
    </section>
  );
}

// ---------- Exam countdown + PYQ ----------
// Live countdown to every upcoming exam, plus the person's own saved
// previous-year papers per subject (link or pasted questions). PrepPilot
// has no ready-made PYQ bank — this space is for keeping your own
// papers.
function ExamCountdownPyq({ data, today, onGoTests }: { data: State; today: string; onGoTests?: () => void }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const upcoming = data.subjects.filter((s) => s.examDate >= today);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const effSubject = subjectId ?? upcoming[0]?.id ?? data.subjects[0]?.id ?? null;
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("");
  const [kind, setKind] = useState<"link" | "note">("link");
  const [link, setLink] = useState("");
  const [noteText, setNoteText] = useState("");
  const [formError, setFormError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [confirmingPyqId, setConfirmingPyqId] = useState<number | null>(null);
  const [expandedPyqId, setExpandedPyqId] = useState<number | null>(null);

  const addPyq = useMutation({
    mutationFn: () =>
      api.addPyq({
        subjectId: effSubject as number,
        title: title.trim(),
        year: year.trim(),
        kind,
        link: kind === "link" ? link.trim() : "",
        note: kind === "note" ? noteText.trim() : "",
      }),
    onSuccess: () => {
      setTitle("");
      setYear("");
      setLink("");
      setNoteText("");
      setFormError("");
      setSavedNote("PYQ saved — it's in the list below.");
      invalidate();
    },
    onError: (e) => setFormError(e.message),
  });
  const removePyq = useMutation({
    mutationFn: (id: number) => api.deletePyq({ id }),
    onSuccess: () => { setConfirmingPyqId(null); invalidate(); },
    onError: (e) => setFormError(e.message),
  });

  const submitPyq = () => {
    setFormError("");
    setSavedNote("");
    if (effSubject === null) {
      setFormError("Add a subject first — the PYQ will be saved under it.");
      return;
    }
    if (!title.trim()) {
      setFormError("Write the paper's name — like “End Term Paper” or “UT-1 Paper”.");
      return;
    }
    if (kind === "link" && !/^https?:\/\/\S+$/i.test(link.trim())) {
      setFormError("Paste a valid link (starting with http:// or https://) — or switch to “Paste questions” mode and paste the paper's text.");
      return;
    }
    if (kind === "note" && noteText.trim().length < 10) {
      setFormError("Paste some of the paper's questions or the content it covered (at least a few lines).");
      return;
    }
    addPyq.mutate();
  };

  const subjectPyqs = data.pyqs.filter((p) => p.subjectId === effSubject);

  return (
    <section aria-label="Exam countdown and previous year questions" className="card mt-4 p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><CalendarClock size={19} aria-hidden className="text-[var(--accent)]" /> Exam countdown &amp; PYQ</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">
        A live countdown for every exam, with that subject's previous-year papers in one place. The PYQ bank doesn't come from outside — only the papers you save (from college, from a senior, or from the portal) live here.
      </p>

      {upcoming.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--dim)]">{data.subjects.length === 0 ? "No subjects yet — add one and its countdown will run here." : "All exams are over — add new exam dates and the countdown will start again."}</p>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {upcoming.map((s) => {
            const pyqCount = data.pyqs.filter((p) => p.subjectId === s.id).length;
            return (
              <li key={s.id} className="rounded-[18px] bg-[var(--bg)] p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm"><span className="font-semibold">{s.code}</span> <span className="text-[var(--dim)]">{fmtDate(s.examDate)}{s.examTime ? ` · ${s.examTime}` : ""}</span></p>
                  <span className="shrink-0 rounded-full bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold ring-1 ring-[var(--border)]">{pyqCount} PYQ</span>
                </div>
                <p className="mt-2.5 text-[26px] font-bold leading-none tracking-tight">
                  {daysBetween(today, s.examDate)} <span className="text-base font-medium text-[var(--dim)]">{daysBetween(today, s.examDate) === 1 ? "day left" : "days left"}</span>
                </p>
                <div className="mt-3"><LiveCountdown examDate={s.examDate} examTime={s.examTime} /></div>
              </li>
            );
          })}
        </ul>
      )}

      {data.subjects.length > 0 && (
        <div className="mt-6 border-t border-[var(--border)] pt-5">
          <h3 className="text-[15px] font-semibold tracking-tight">Previous year questions (PYQ)</h3>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Choose a subject for PYQs">
            {data.subjects.map((s) => {
              const active = effSubject === s.id;
              const n = data.pyqs.filter((p) => p.subjectId === s.id).length;
              return (
                <button key={s.id} type="button" aria-pressed={active} onClick={() => { setSubjectId(s.id); setFormError(""); setSavedNote(""); }} className={`rounded-full px-4 py-2 text-[13px] font-medium transition-colors duration-200 ${active ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>
                  {s.code} · {n}
                </button>
              );
            })}
          </div>

          {subjectPyqs.length === 0 ? (
            <p className="mt-4 rounded-[18px] bg-[var(--bg)] px-4 py-4 text-sm leading-relaxed text-[var(--dim)]">
              No PYQ saved for this subject yet. Paste the paper's link or questions below and save — you'll find it right here before the exam.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {subjectPyqs.map((p) => (
                <li key={p.id} className="rounded-[18px] bg-[var(--bg)] p-4">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium leading-snug">{p.title}{p.year ? <span className="text-[var(--dim)]"> · {p.year}</span> : null}</p>
                      {p.kind === "link" ? (
                        <a href={p.link} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex min-h-8 items-center gap-1.5 break-all text-sm font-medium text-[var(--accent)]">
                          <Link2 size={14} aria-hidden className="shrink-0" /> Open paper
                        </a>
                      ) : (
                        <button type="button" aria-expanded={expandedPyqId === p.id} onClick={() => setExpandedPyqId(expandedPyqId === p.id ? null : p.id)} className="mt-1.5 inline-flex min-h-8 items-center gap-1.5 text-sm font-medium text-[var(--accent)]">
                          <FileText size={14} aria-hidden /> {expandedPyqId === p.id ? "Hide questions" : "View questions"}
                        </button>
                      )}
                    </div>
                    {confirmingPyqId === p.id ? (
                      <span className="flex shrink-0 items-center gap-1.5">
                        <button type="button" disabled={removePyq.isPending} onClick={() => removePyq.mutate(p.id)} aria-label={`Confirm delete PYQ: ${p.title}`} className="min-h-10 rounded-full bg-red-600 px-3.5 text-[13px] font-bold text-white disabled:opacity-60">Yes, delete</button>
                        <button type="button" onClick={() => setConfirmingPyqId(null)} aria-label={`Keep PYQ: ${p.title}`} className="min-h-10 rounded-full bg-[var(--surface)] px-3.5 text-[13px] font-semibold ring-1 ring-[var(--border)]">Keep it</button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setConfirmingPyqId(p.id)} aria-label={`Delete PYQ: ${p.title}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[var(--dim)]">
                        <Trash2 size={16} aria-hidden />
                      </button>
                    )}
                  </div>
                  {p.kind === "note" && expandedPyqId === p.id && (
                    <div className="mt-3 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-[14px] bg-[var(--surface)] px-4 py-3 text-sm leading-relaxed ring-1 ring-[var(--border)]">{p.note}</div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form
            aria-label="Add a PYQ paper"
            className="mt-5"
            onSubmit={(e) => { e.preventDefault(); submitPyq(); }}
          >
            <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">Paper name</span>
                <input {...FIELDS.addPyq.title} type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="End Term Paper" aria-label="PYQ paper title" className="min-h-11 w-full rounded-[14px] bg-[var(--bg)] px-4 text-[15px] ring-1 ring-transparent focus:ring-[var(--accent)]" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">Year (optional)</span>
                <input {...FIELDS.addPyq.year} type="text" value={year} onChange={(e) => setYear(e.target.value)} placeholder="2025" aria-label="PYQ paper year (optional)" className="min-h-11 w-full rounded-[14px] bg-[var(--bg)] px-4 text-[15px] ring-1 ring-transparent focus:ring-[var(--accent)]" />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="PYQ type">
              <button type="button" aria-pressed={kind === "link"} onClick={() => setKind("link")} className={`rounded-full px-4 py-2.5 text-[13px] font-medium transition-colors duration-200 ${kind === "link" ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>Paper link</button>
              <button type="button" aria-pressed={kind === "note"} onClick={() => setKind("note")} className={`rounded-full px-4 py-2.5 text-[13px] font-medium transition-colors duration-200 ${kind === "note" ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>Paste questions</button>
            </div>
            {kind === "link" ? (
              <input {...FIELDS.addPyq.link} type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://… (paper link from Drive / college portal)" aria-label="PYQ paper link" className="mt-3 min-h-11 w-full rounded-[14px] bg-[var(--bg)] px-4 text-[15px] ring-1 ring-transparent focus:ring-[var(--accent)]" />
            ) : (
              <textarea {...FIELDS.addPyq.note} rows={5} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Paste the paper's questions here…" aria-label="PYQ questions text" className="mt-3 w-full rounded-[14px] bg-[var(--bg)] px-4 py-3 text-[15px] ring-1 ring-transparent focus:ring-[var(--accent)]" />
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="submit" disabled={addPyq.isPending} className="btn-glow inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-60">
                <Plus size={15} aria-hidden /> {addPyq.isPending ? "Saving…" : "Save PYQ"}
              </button>
              {onGoTests && <span className="text-[13px] text-[var(--dim)]">Want to take a test after solving the paper? There's a mock test in the Tests tab.</span>}
            </div>
            {formError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{formError}</p>}
            {savedNote && !formError && <p className="mt-3 text-sm text-[var(--go)]">{savedNote}</p>}
          </form>
        </div>
      )}
    </section>
  );
}

// ---------- Subjects ----------
function SubjectsView({ data, today }: { data: State; today: string }) {
  const defaultOpen =
    data.subjects.find((s) => s.examDate >= today)?.id ??
    data.subjects[0]?.id ??
    null;
  const [openId, setOpenId] = useState<number | null | undefined>(undefined);
  const effectiveOpen = openId === undefined ? defaultOpen : openId;

  return (
    <div>
      <section className="px-2 pb-2 pt-8 text-center sm:pt-14">
        <h1 className="mx-auto max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">Subjects &amp; syllabus.</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">Paste a subject's syllabus or your notes and PrepPilot pulls out the topic list for you. Tap a topic's status to move it from To do → Learning → Done.</p>
      </section>

      {data.subjects.length === 0 && (
        <div className="card mt-10 p-6 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight">Set up your own subjects</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--dim)]">
            Your workspace starts empty because it's private to you — nobody's subjects, exam dates or unit tests are loaded in. Add your own:
          </p>
          <ol className="mx-auto mt-5 max-w-md space-y-2.5 text-left">
            {[
              "Add each subject below with its exam date and time",
              "Open the subject and add your syllabus — upload the file or paste it, topics and UTs are extracted for you",
              "Go to the Dashboard and build your daily plan",
            ].map((stepText, i) => (
              <li key={stepText} className="flex items-center gap-3 rounded-[16px] bg-[var(--bg)] px-4 py-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[13px] font-bold text-white">{i + 1}</span>
                <span className="text-sm font-medium">{stepText}</span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => document.getElementById("add-subject")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="btn-glow mt-5 min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--accent-ink)]"
          >
            Add your first subject
          </button>
        </div>
      )}

      <div className="mt-10 space-y-4">
        {data.subjects.map((subject) => (
          <SubjectCard
            key={subject.id}
            data={data}
            subject={subject}
            today={today}
            expanded={effectiveOpen === subject.id}
            onToggle={() =>
              setOpenId(effectiveOpen === subject.id ? null : subject.id)
            }
          />
        ))}
      </div>

      <AddSubjectForm existingCodes={data.subjects.map((s) => s.code)} today={today} />
    </div>
  );
}

function SubjectCard({
  data,
  subject,
  today,
  expanded,
  onToggle,
}: {
  data: State;
  subject: Subject;
  today: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const topics = data.topics.filter((t) => t.subjectId === subject.id);
  const doneCount = topics.filter((t) => t.status === "done").length;
  const left = daysBetween(today, subject.examDate);
  return (
    <section className="glass hover-lift-sm overflow-hidden rounded-[20px]">
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={`${subject.code} ${subject.name}, ${topics.length} topics, exam ${fmtDate(subject.examDate)}`}
        onClick={onToggle}
        className="w-full px-4 py-3 text-left"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xs font-bold tracking-widest text-[var(--accent)]">
              {subject.code}
            </p>
            <h2 className="mt-0.5 text-base font-bold leading-snug">
              {subject.name}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-[var(--dim)]">
              EXAM {fmtDate(subject.examDate).toUpperCase()}
              {subject.examTime ? ` · ${subject.examTime}` : ""} ·{" "}
              {left < 0 ? "DONE" : left === 0 ? "TODAY" : `${left} DAYS LEFT`}
            </p>
          </div>
          <ChevronDown
            size={18}
            aria-hidden
            className={`mt-1 shrink-0 text-[var(--dim)] ${expanded ? "rotate-180" : ""}`}
          />
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <Bar value={topics.length ? doneCount / topics.length : 0} />
          <span className="shrink-0 font-mono text-xs text-[var(--dim)]">
            {doneCount}/{topics.length}
          </span>
        </div>
      </button>
      {expanded && (
        <div className="border-t border-[var(--border)] px-4 py-4">
          <ExamEditor subject={subject} today={today} />
          <SyllabusPaste subjectId={subject.id} />
          <NotesPaste subjectId={subject.id} />
          <TopicList topics={topics} />
          <AddTopicForm subjectId={subject.id} existingTitles={topics.map((t) => t.title)} />
          <DeleteSubject subject={subject} />
        </div>
      )}
    </section>
  );
}

const EXAM_TIME_PATTERN = /^\d{1,2}:\d{2}\s*(AM|PM)(\s*[–-]\s*\d{1,2}:\d{2}\s*(AM|PM))?$/i;

function ExamEditor({ subject, today }: { subject: Subject; today: string }) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(subject.examDate);
  const [time, setTime] = useState(subject.examTime);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const update = useMutation({
    mutationFn: () =>
      api.updateSubject({ id: subject.id, examDate: date, examTime: time }),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setError(e.message),
  });
  const dirty = date !== subject.examDate || time !== subject.examTime;
  return (
    <div
      key={`${subject.examDate}|${subject.examTime}`}
      className="flex flex-wrap items-end gap-2"
    >
      <label className="block">
        <span className="mb-1 flex items-center gap-1 text-xs font-semibold text-[var(--dim)]">
          <CalendarDays size={13} aria-hidden /> Exam date
        </span>
        <input
          type="date"
          aria-label={`Exam date for ${subject.code}`}
          min={today}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setSaved(false);
          }}
          className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm"
        />
      </label>
      <label className="block grow">
        <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
          Exam time
        </span>
        <input
          {...FIELDS.updateSubject.examTime}
          type="text"
          aria-label={`Exam time for ${subject.code}`}
          value={time}
          onChange={(e) => {
            setTime(e.target.value);
            setSaved(false);
          }}
          placeholder="10:00 AM – 12:30 PM"
          className="min-h-11 w-full min-w-36 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
        />
      </label>
      <button
        type="button"
        disabled={!dirty || update.isPending}
        onClick={() => {
          if (date && date < today) {
            setError("Exam date can't be in the past — pick a future date.");
            return;
          }
          if (time.trim() && !EXAM_TIME_PATTERN.test(time.trim())) {
            setError("Use an exam time like 10:00 AM – 12:30 PM.");
            return;
          }
          setError("");
          update.mutate();
        }}
        className="min-h-11 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-50"
      >
        Save
      </button>
      {saved && !dirty && (
        <p className="w-full text-xs text-[var(--go)]">Exam details saved.</p>
      )}
      {error && (
        <p className="w-full text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

// Upload-a-file alternative to pasting: reads a PDF, Word (.docx), .txt or
// .md file in the browser and hands its text to the host form, which drops
// it into the same text box paste uses. Long files are trimmed to the
// 20,000 characters the actions accept, and the host is told via onNote.
function NotesFileUpload({
  onText,
  onError,
  onNote,
}: {
  onText: (text: string, fileName: string) => void;
  onError: (message: string) => void;
  onNote?: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      const { text, truncated } = await extractTextFromNotesFile(file);
      onText(text, file.name);
      if (truncated) {
        onNote?.(
          "That file was long, so only the first 20,000 characters were loaded — that's the most PrepPilot can work with at once.",
        );
      }
    } catch (e) {
      onError(
        e instanceof Error ? e.message : "That file couldn't be read — try another file, or paste the text instead.",
      );
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };
  return (
    <>
      <button
        type="button"
        disabled={reading}
        onClick={() => inputRef.current?.click()}
        className="flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold transition-colors duration-200 hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
      >
        <Upload size={16} aria-hidden />
        {reading ? "Reading file…" : "Upload a file"}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={NOTES_FILE_ACCEPT}
        aria-label="Upload a notes file (PDF, Word, text or Markdown)"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
      <span className="text-xs text-[var(--dim)]">PDF, Word (.docx), .txt or .md</span>
    </>
  );
}

function SyllabusPaste({ subjectId }: { subjectId: number }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<{ unit: string; title: string }[] | null>(
    null,
  );
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const extract = useMutation({
    mutationFn: () => api.extractTopics({ text }),
    onSuccess: (r) => {
      setDraft(r.topics);
      setNote(
        r.topics.length === 0
          ? "No topics found in that text — try pasting more of the syllabus."
          : "",
      );
    },
    onError: (e) => setError(e.message),
  });
  const save = useMutation({
    mutationFn: () =>
      api.saveTopics({ subjectId, topics: draft ?? [] }),
    onSuccess: (r) => {
      setDraft(null);
      setText("");
      setNote(
        r.added > 0
          ? `${r.added} topic${r.added === 1 ? "" : "s"} added. Rebuild your plan from the Today tab to schedule them.`
          : "Those topics are already in the list — nothing new to add.",
      );
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setError(e.message),
  });
  return (
    <div className="mt-5">
      <h3 className="text-sm font-bold">Add topics from your syllabus</h3>
      <label className="mt-2 block">
        <span className="sr-only">Syllabus or notes text</span>
        <textarea
          {...FIELDS.extractTopics.text}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder="Paste the syllabus units or your notes for this subject here — or upload the file below…"
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm leading-relaxed"
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={extract.isPending || text.trim().length < 10}
          onClick={() => {
            setError("");
            setNote("");
            extract.mutate();
          }}
          className="btn-glow flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-50"
        >
          <Sparkles size={16} aria-hidden />
          {extract.isPending ? "Reading…" : "Extract topics"}
        </button>
        <NotesFileUpload
          onText={(t) => { setText(t); setDraft(null); setError(""); setNote(""); }}
          onError={(m) => { setError(m); setNote(""); }}
          onNote={setNote}
        />
        {text.trim().length > 0 && text.trim().length < 10 && (
          <p className="text-xs text-[var(--dim)]">
            Add a little more text so there's something to extract.
          </p>
        )}
      </div>
      {draft !== null && draft.length > 0 && (
        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
          <p className="text-xs font-semibold text-[var(--dim)]">
            Review {draft.length} extracted topic
            {draft.length === 1 ? "" : "s"} — edit any title or unit, remove
            any you don't need, then save.
          </p>
          <ul className="mt-2 space-y-1.5">
            {draft.map((t, i) => (
              <li
                key={i}
                className="flex items-center gap-2 text-sm"
              >
                <label className="block w-24 shrink-0">
                  <span className="sr-only">Unit for extracted topic {i + 1}</span>
                  <input
                    type="text"
                    value={t.unit}
                    aria-label={`Unit for extracted topic ${i + 1}`}
                    placeholder="Unit"
                    onChange={(e) =>
                      setDraft(draft.map((d, j) => (j === i ? { ...d, unit: e.target.value } : d)))
                    }
                    className="min-h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs"
                  />
                </label>
                <label className="block min-w-0 grow">
                  <span className="sr-only">Title for extracted topic {i + 1}</span>
                  <input
                    type="text"
                    value={t.title}
                    aria-label={`Title for extracted topic ${i + 1}`}
                    onChange={(e) =>
                      setDraft(draft.map((d, j) => (j === i ? { ...d, title: e.target.value } : d)))
                    }
                    className="min-h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
                  />
                </label>
                <button
                  type="button"
                  aria-label={`Remove extracted topic "${t.title}"`}
                  onClick={() =>
                    setDraft(draft.filter((_, j) => j !== i))
                  }
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--dim)]"
                >
                  <X size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => {
              if (draft.some((t) => !t.title.trim())) {
                setError("Every extracted topic needs a title — fill it in or remove that row.");
                return;
              }
              setError("");
              save.mutate();
            }}
            className="btn-glow mt-3 min-h-11 rounded-full bg-[var(--go)] px-4 text-sm font-bold text-white disabled:opacity-60"
          >
            {save.isPending
              ? "Saving…"
              : `Save ${draft.length} topic${draft.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}
      {note && <p className="mt-2 text-sm text-[var(--go)]">{note}</p>}
      {error && (
        <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
      )}
    </div>
  );
}

type NotesDraft = {
  topics: { unit: string; title: string }[];
  questions: { question: string; answer: string }[];
  formulas: { title: string; formula: string; note: string }[];
};

function NotesPaste({ subjectId }: { subjectId: number }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<NotesDraft | null>(null);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const process = useMutation({
    mutationFn: () => api.processNotes({ text }),
    onSuccess: (r) => {
      setDraft(r);
      if (r.topics.length === 0 && r.questions.length === 0 && r.formulas.length === 0) {
        setNotes(["Nothing extractable found in those notes — try pasting a longer section."]);
      }
    },
    onError: (e) => setError(e.message),
  });
  const saveTopicsM = useMutation({
    mutationFn: () => api.saveTopics({ subjectId, topics: draft?.topics ?? [] }),
    onSuccess: (r) => {
      setNotes((n) => [...n, r.added > 0 ? `${r.added} topic${r.added === 1 ? "" : "s"} added from your notes.` : "Those topics are already in the list."]);
      setDraft((d) => (d ? { ...d, topics: [] } : d));
      invalidate();
    },
    onError: (e) => setError(e.message),
  });
  const saveQuestionsM = useMutation({
    mutationFn: () => api.saveQuestions({ subjectId, questions: draft?.questions ?? [] }),
    onSuccess: (r) => {
      setNotes((n) => [...n, r.added > 0 ? `${r.added} question${r.added === 1 ? "" : "s"} added to Practice.` : "Those questions are already saved."]);
      setDraft((d) => (d ? { ...d, questions: [] } : d));
      invalidate();
    },
    onError: (e) => setError(e.message),
  });
  const saveFormulasM = useMutation({
    mutationFn: () => api.saveFormulas({ subjectId, formulas: draft?.formulas ?? [] }),
    onSuccess: (r) => {
      setNotes((n) => [...n, r.added > 0 ? `${r.added} formula${r.added === 1 ? "" : "s"} added to the formula sheet.` : "Those formulas are already on the sheet."]);
      setDraft((d) => (d ? { ...d, formulas: [] } : d));
      invalidate();
    },
    onError: (e) => setError(e.message),
  });

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-[14px] border border-dashed border-[var(--border)] px-4 text-sm font-semibold text-[var(--dim)] transition-colors duration-200 hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        <NotebookPen size={16} aria-hidden /> Add your notes — get topics, questions &amp; formulas
      </button>
    );
  }
  return (
    <div className="mt-5 rounded-[14px] bg-[var(--bg)] p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold">Turn your notes into a study set</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">Upload your notes file — PDF, Word, .txt or .md — or paste the text. PrepPilot pulls out the topics, writes practice questions with model answers, and collects every formula — review each set, then save what you want.</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close notes panel" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--dim)]">
          <X size={16} aria-hidden />
        </button>
      </div>
      <label className="mt-3 block">
        <span className="sr-only">Your notes text</span>
        <textarea
          {...FIELDS.processNotes.text}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          placeholder="Paste your notes for this subject here — or upload the file below…"
          aria-label="Your notes text"
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed"
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={process.isPending || text.trim().length < 10}
          onClick={() => { setError(""); setNotes([]); process.mutate(); }}
          className="btn-glow flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-50"
        >
          <Sparkles size={16} aria-hidden />
          {process.isPending ? "Reading your notes…" : "Build my study set"}
        </button>
        <NotesFileUpload
          onText={(t) => { setText(t); setDraft(null); setError(""); setNotes([]); }}
          onError={(m) => { setError(m); setNotes([]); }}
          onNote={(m) => setNotes([m])}
        />
        {text.trim().length > 0 && text.trim().length < 10 && (
          <p className="text-xs text-[var(--dim)]">Add a little more text so there's something to work with.</p>
        )}
      </div>

      {draft !== null && draft.topics.length > 0 && (
        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
          <p className="text-xs font-semibold text-[var(--dim)]">{draft.topics.length} topic{draft.topics.length === 1 ? "" : "s"} found — remove any you don't need, then save.</p>
          <ul className="mt-2 space-y-1.5">
            {draft.topics.map((t, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 grow truncate">{t.unit ? <span className="text-[var(--dim)]">{t.unit} — </span> : null}{t.title}</span>
                <button type="button" aria-label={`Remove topic "${t.title}" from notes results`} onClick={() => setDraft({ ...draft, topics: draft.topics.filter((_, j) => j !== i) })} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--dim)]">
                  <X size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={saveTopicsM.isPending} onClick={() => { setError(""); saveTopicsM.mutate(); }} className="btn-glow mt-3 min-h-11 rounded-full bg-[var(--go)] px-4 text-sm font-bold text-white disabled:opacity-60">
            {saveTopicsM.isPending ? "Saving…" : `Save ${draft.topics.length} topic${draft.topics.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}

      {draft !== null && draft.questions.length > 0 && (
        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
          <p className="text-xs font-semibold text-[var(--dim)]">{draft.questions.length} practice question{draft.questions.length === 1 ? "" : "s"} written from your notes, each with a model answer.</p>
          <ul className="mt-2 space-y-1.5">
            {draft.questions.map((q, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span className="min-w-0 grow leading-snug">{q.question}</span>
                <button type="button" aria-label={`Remove question "${q.question}" from notes results`} onClick={() => setDraft({ ...draft, questions: draft.questions.filter((_, j) => j !== i) })} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--dim)]">
                  <X size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={saveQuestionsM.isPending} onClick={() => { setError(""); saveQuestionsM.mutate(); }} className="btn-glow mt-3 min-h-11 rounded-full bg-[var(--go)] px-4 text-sm font-bold text-white disabled:opacity-60">
            {saveQuestionsM.isPending ? "Saving…" : `Save ${draft.questions.length} question${draft.questions.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}

      {draft !== null && draft.formulas.length > 0 && (
        <div className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
          <p className="text-xs font-semibold text-[var(--dim)]">{draft.formulas.length} formula{draft.formulas.length === 1 ? "" : "s"} collected for the formula sheet.</p>
          <ul className="mt-2 space-y-1.5">
            {draft.formulas.map((f, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span className="min-w-0 grow leading-snug"><span className="font-medium">{f.title}:</span> <span className="font-mono text-[13px]">{f.formula}</span></span>
                <button type="button" aria-label={`Remove formula "${f.title}" from notes results`} onClick={() => setDraft({ ...draft, formulas: draft.formulas.filter((_, j) => j !== i) })} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--dim)]">
                  <X size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={saveFormulasM.isPending} onClick={() => { setError(""); saveFormulasM.mutate(); }} className="btn-glow mt-3 min-h-11 rounded-full bg-[var(--go)] px-4 text-sm font-bold text-white disabled:opacity-60">
            {saveFormulasM.isPending ? "Saving…" : `Save ${draft.formulas.length} formula${draft.formulas.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}

      {notes.map((n) => (
        <p key={n} className="mt-2 text-sm text-[var(--go)]">{n}</p>
      ))}
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

const NEXT_STATUS: Record<Topic["status"], Topic["status"]> = {
  todo: "learning",
  learning: "done",
  done: "todo",
};
const STATUS_LABEL: Record<Topic["status"], string> = {
  todo: "TO DO",
  learning: "LEARNING",
  done: "DONE",
};

function TopicList({ topics }: { topics: Topic[] }) {
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["state"] });
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState("");
  const setStatus = useMutation({
    mutationFn: (v: { id: number; status: Topic["status"] }) =>
      api.setTopicStatus(v),
    onSuccess: () => { setActionError(""); invalidate(); },
    onError: (e) => setActionError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteTopic({ id }),
    onSuccess: () => { setConfirmingId(null); setActionError(""); invalidate(); },
    onError: (e) => setActionError(e.message),
  });

  const groups = useMemo(() => {
    const map = new Map<string, Topic[]>();
    for (const t of topics) {
      const key = t.unit.trim() || "Topics";
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [topics]);

  if (topics.length === 0) {
    return (
      <p className="mt-5 text-sm text-[var(--dim)]">
        No topics yet — add the syllabus above or add topics one by one
        below.
      </p>
    );
  }
  return (
    <div className="mt-5 space-y-4">
      {actionError && (
        <p className="text-xs text-red-600 dark:text-red-400">{actionError}</p>
      )}
      {groups.map(([unit, list]) => (
        <div key={unit}>
          <h3 className="font-mono text-xs font-bold tracking-widest text-[var(--dim)]">
            {unit.toUpperCase()}
          </h3>
          <ul className="mt-1.5 space-y-1">
            {list.map((topic) => (
              <li
                key={topic.id}
                className="flex items-center gap-2 rounded-[14px] bg-[var(--bg)] px-2 py-1"
              >
                <button
                  type="button"
                  disabled={setStatus.isPending}
                  aria-label={`"${topic.title}" is ${STATUS_LABEL[topic.status]}. Tap to change status.`}
                  onClick={() =>
                    setStatus.mutate({
                      id: topic.id,
                      status: NEXT_STATUS[topic.status],
                    })
                  }
                  className={`flex min-h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-bold ${
                    topic.status === "done"
                      ? "bg-[var(--go)] text-white"
                      : topic.status === "learning"
                        ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "border border-[var(--border)] text-[var(--dim)]"
                  }`}
                >
                  {topic.status === "done" && <Check size={13} aria-hidden />}
                  {STATUS_LABEL[topic.status]}
                </button>
                <span
                  className={`min-w-0 grow text-sm leading-snug ${
                    topic.status === "done"
                      ? "text-[var(--dim)] line-through"
                      : ""
                  }`}
                >
                  {topic.title}
                </span>
                {confirmingId === topic.id ? (
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={remove.isPending}
                      aria-label={`Confirm delete topic "${topic.title}"`}
                      onClick={() => remove.mutate(topic.id)}
                      className="min-h-9 rounded-full bg-red-600 px-3 text-xs font-bold text-white disabled:opacity-60"
                    >
                      Yes, delete
                    </button>
                    <button
                      type="button"
                      aria-label={`Keep topic "${topic.title}"`}
                      onClick={() => setConfirmingId(null)}
                      className="min-h-9 rounded-full border border-[var(--border)] px-3 text-xs font-semibold"
                    >
                      Keep it
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={remove.isPending}
                    aria-label={`Delete topic "${topic.title}"`}
                    onClick={() => setConfirmingId(topic.id)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--dim)] disabled:opacity-50"
                  >
                    <Trash2 size={15} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function AddTopicForm({ subjectId, existingTitles = [] }: { subjectId: number; existingTitles?: string[] }) {
  const queryClient = useQueryClient();
  const [unit, setUnit] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addTopic({ subjectId, unit, title }),
    onSuccess: () => {
      setTitle("");
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setError(e.message),
  });
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) {
          setError("Give the topic a title first.");
          return;
        }
        if (existingTitles.some((t) => t.trim().toLowerCase() === title.trim().toLowerCase())) {
          setError("That topic is already in this subject's list.");
          return;
        }
        setError("");
        add.mutate();
      }}
    >
      <div className="flex flex-wrap gap-2">
        <label className="block w-28">
          <span className="sr-only">Unit (optional)</span>
          <input
            {...FIELDS.addTopic.unit}
            type="text"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Unit 1"
            aria-label="Unit for the new topic (optional)"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
          />
        </label>
        <label className="block min-w-44 grow">
          <span className="sr-only">Topic title</span>
          <input
            {...FIELDS.addTopic.title}
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a topic…"
            aria-label="New topic title"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
          />
        </label>
        <button
          type="submit"
          disabled={add.isPending}
          className="flex min-h-11 items-center gap-1 rounded-lg border border-[var(--border)] px-4 text-sm font-bold disabled:opacity-60"
        >
          <Plus size={16} aria-hidden /> Add
        </button>
      </div>
      {error && (
        <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>
      )}
    </form>
  );
}

function DeleteSubject({ subject }: { subject: Subject }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const remove = useMutation({
    mutationFn: () => api.deleteSubject({ id: subject.id }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["state"] }),
    onError: (e) => setError(e.message),
  });
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="mt-5 min-h-10 text-sm font-medium text-red-600 dark:text-red-400"
      >
        Delete this subject
      </button>
    );
  }
  return (
    <div className="mt-5 rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950">
      <p className="text-sm">
        Delete {subject.code} with all its topics, plan blocks, questions, and
        logged sessions? This can't be undone.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={remove.isPending}
          onClick={() => { setError(""); remove.mutate(); }}
          className="min-h-11 rounded-full bg-red-600 px-4 text-sm font-bold text-white disabled:opacity-60"
        >
          Yes, delete
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold"
        >
          Keep it
        </button>
      </div>
      {error && (
        <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
      )}
    </div>
  );
}

function AddSubjectForm({ existingCodes = [], today = "" }: { existingCodes?: string[]; today?: string }) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [examDate, setExamDate] = useState("");
  const [examTime, setExamTime] = useState("");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () =>
      api.addSubject({ code, name, examDate, examTime }),
    onSuccess: () => {
      setCode("");
      setName("");
      setExamDate("");
      setExamTime("");
      queryClient.invalidateQueries({ queryKey: ["state"] });
    },
    onError: (e) => setError(e.message),
  });
  return (
    <form
      id="add-subject"
      aria-label="Add a subject"
      className="glass mt-6 rounded-xl p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!code.trim() || !name.trim()) {
          setError("Add the subject code and name first.");
          return;
        }
        if (!examDate) {
          setError("Pick the exam date — the plan is built around it.");
          return;
        }
        if (today && examDate < today) {
          setError("Exam date can't be in the past — pick a future date.");
          return;
        }
        if (existingCodes.some((c) => c.trim().toLowerCase() === code.trim().toLowerCase())) {
          setError(`A subject with code ${code.trim()} already exists.`);
          return;
        }
        if (examTime.trim() && !EXAM_TIME_PATTERN.test(examTime.trim())) {
          setError("Use an exam time like 10:00 AM – 12:30 PM.");
          return;
        }
        setError("");
        add.mutate();
      }}
    >
      <h2 className="text-base font-bold">Add a subject</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
            Code
          </span>
          <input
            {...FIELDS.addSubject.code}
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="CSE104"
            aria-label="New subject code"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
            Exam date
          </span>
          <input
            type="date"
            value={examDate}
            min={today || undefined}
            onChange={(e) => setExamDate(e.target.value)}
            aria-label="New subject exam date"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm"
          />
        </label>
        <label className="col-span-2 block">
          <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
            Subject name
          </span>
          <input
            {...FIELDS.addSubject.name}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Data Structures"
            aria-label="New subject name"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
          />
        </label>
        <label className="col-span-2 block">
          <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
            Exam time (optional)
          </span>
          <input
            {...FIELDS.addSubject.examTime}
            type="text"
            value={examTime}
            onChange={(e) => setExamTime(e.target.value)}
            placeholder="10:00 AM – 12:30 PM"
            aria-label="New subject exam time (optional)"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
          />
        </label>
      </div>
      <button
        type="submit"
        disabled={add.isPending}
        className="btn-glow mt-3 flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
      >
        <Plus size={16} aria-hidden />
        {add.isPending ? "Adding…" : "Add subject"}
      </button>
      {error && (
        <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
      )}
    </form>
  );
}

// ---------- Practice ----------
function PracticeView({ data, onGoTests }: { data: State; onGoTests?: () => void }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const effSubject = subjectId ?? data.subjects[0]?.id ?? null;
  const [topicSel, setTopicSel] = useState<string>("all");
  const [count, setCount] = useState(5);
  const [filter, setFilter] = useState<"all"|"mastered"|"learning">("all");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const subjectTopics = data.topics.filter((t) => t.subjectId === effSubject);
  const allForSubject = data.questions.filter((q) => q.subjectId === effSubject);
  const questions = data.questions.filter((q) => {
    if (q.subjectId !== effSubject) return false;
    if (topicSel !== "all" && q.topicId !== Number(topicSel)) return false;
    if (filter === "mastered" && !q.mastered) return false;
    if (filter === "learning" && q.mastered) return false;
    return true;
  });
  const masteredCount = allForSubject.filter((q) => q.mastered).length;
  const masteryPct = allForSubject.length ? masteredCount / allForSubject.length : 0;
  const currentSubject = data.subjects.find(s=>s.id===effSubject);
  const staleTopic = topicSel !== "all" && !subjectTopics.some((t) => t.id === Number(topicSel));
  const stableIndex = useMemo(() => {
    const map = new Map<number, number>();
    allForSubject.forEach((q, i) => map.set(q.id, i));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.questions, effSubject]);
  const generate = useMutation({
    mutationFn: () => api.generateQuestions({ subjectId: effSubject ?? 0, topicId: topicSel === "all" ? null : Number(topicSel), count }),
    onSuccess: (r) => { setNote(r.added > 0 ? `${r.added} new questions added — try answering before you reveal the model answer.` : "You already have questions saved for this focus — they're shown below, no duplicates added."); invalidate(); },
    onError: (e) => setError(e.message),
  });
  if (data.subjects.length === 0) {
    return (<div className="glass rounded-[24px] p-8 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]"><Target size={22}/></div><h1 className="mt-4 text-xl font-extrabold">Practice questions</h1><p className="mx-auto mt-2 max-w-sm text-sm text-[var(--dim)]">Add a subject first — questions are generated from your own syllabus topics.</p></div>);
  }
  return (
    <div>
      {/* HERO */}
      <section aria-label="Practice overview" className="px-2 pb-2 pt-8 text-center sm:pt-14">
        <h1 className="mx-auto max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">Practice like it's the real exam.</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">Questions generated from your syllabus topics — with model answers to self-check. Answer out loud first, then reveal.</p>
        <div className="mx-auto mt-10 max-w-md">
          <p className="text-sm text-[var(--dim)]">Mastery — {currentSubject?.code ?? ""}</p>
          <p className="mt-1 text-[40px] font-semibold leading-none tracking-tight">{Math.round(masteryPct * 100)}%</p>
          <div className="mt-4"><Bar value={masteryPct} /></div>
          <p className="mt-3 text-sm text-[var(--dim)]">{masteredCount} of {allForSubject.length} mastered · {allForSubject.length} questions in this subject · {subjectTopics.length} topics available</p>
          <div className="mt-6 flex justify-center gap-2" role="group" aria-label="Filter questions by mastery">
            <button type="button" onClick={() => setFilter("all")} aria-pressed={filter === "all"} className={`rounded-full px-4 py-2 text-[13px] font-medium transition-colors duration-200 ${filter === "all" ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--surface)] text-[var(--dim)] hover:text-[var(--text)]"}`}>All · {allForSubject.length}</button>
            <button type="button" onClick={() => setFilter("learning")} aria-pressed={filter === "learning"} className={`rounded-full px-4 py-2 text-[13px] font-medium transition-colors duration-200 ${filter === "learning" ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--surface)] text-[var(--dim)] hover:text-[var(--text)]"}`}>Learning · {allForSubject.length - masteredCount}</button>
            <button type="button" onClick={() => setFilter("mastered")} aria-pressed={filter === "mastered"} className={`rounded-full px-4 py-2 text-[13px] font-medium transition-colors duration-200 ${filter === "mastered" ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--surface)] text-[var(--dim)] hover:text-[var(--text)]"}`}>Mastered · {masteredCount}</button>
          </div>
        </div>
      </section>

      <WeakTopicsSection data={data} onSelect={(sid, tid) => { setSubjectId(sid); setTopicSel(String(tid)); setFilter("all"); }} onGoTests={onGoTests} />

      {/* SUBJECT SELECTOR — website card grid */}
      <div className="mt-6" role="group" aria-label="Choose a subject">
        <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold uppercase tracking-wider text-[var(--dim)]">Choose subject</h2><span className="text-xs text-[var(--dim)]">{data.subjects.length} subjects</span></div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {data.subjects.map((s)=>{
            const qs=data.questions.filter(q=>q.subjectId===s.id); const ms=qs.filter(q=>q.mastered).length; const active=effSubject===s.id;
            return (<button key={s.id} type="button" aria-pressed={active} onClick={()=>{setSubjectId(s.id);setTopicSel("all");}} className={`glass hover-lift rounded-2xl p-3.5 text-left ${active?"!border-[var(--accent)] ring-1 ring-[var(--accent)]":""}`}>
              <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-black tracking-wide ${active?"bg-[var(--accent)] text-white":"bg-[var(--bg)] text-[var(--dim)]"}`}>{s.code}</span>
              <span className="mt-2 line-clamp-2 block min-h-[32px] text-[12.5px] font-semibold leading-snug">{s.name}</span>
              <span className="mt-2 block text-[11px] font-medium text-[var(--dim)]">{qs.length} Qs • {ms} mastered</span>
            </button>)})}
        </div>
      </div>

      {/* GENERATOR — premium panel */}
      <section aria-label="Generate questions" className="glass hover-lift mt-6 rounded-[24px] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 text-base font-extrabold sm:text-lg"><Sparkles size={19} className="text-[var(--accent)]"/> Generate a practice set</h2><p className="mt-1 text-sm text-[var(--dim)]">Pick a topic, choose how many, and get exam-style questions with model answers.</p></div><span className="rounded-full bg-[var(--bg)] px-3 py-1 text-[11px] font-medium text-[var(--dim)]">From your topics</span></div>
        <div className="mt-5 grid gap-3 rounded-[18px] bg-[var(--bg)] p-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Topic focus</span>
            <select aria-label="Topic to practise" value={topicSel} onChange={(e)=>setTopicSel(e.target.value)} className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm font-medium"><option value="all">Whole subject — {currentSubject?.name ?? ""}</option>{subjectTopics.map((t)=>(<option key={t.id} value={t.id}>{t.unit?`${t.unit} — `:""}{t.title}</option>))}</select>
          </label>
          <div><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">How many</span><div className="flex gap-1.5" role="group" aria-label="Number of questions to generate">{[3,5,8,10].map(n=>(<button key={n} type="button" aria-pressed={count===n} onClick={()=>setCount(n)} className={`min-h-11 min-w-11 rounded-full px-3 text-sm font-medium transition-colors duration-200 ${count===n?"bg-[var(--text)] text-[var(--surface)]":"bg-[var(--surface)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{n}</button>))}</div></div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" disabled={generate.isPending||effSubject===null||staleTopic} onClick={()=>{setError("");setNote("");generate.mutate();}} className="btn-glow inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60"><Sparkles size={16}/>{generate.isPending?"Writing questions…":`Generate ${count} questions`}</button>
          {staleTopic && (
            <p className="text-xs leading-relaxed text-red-600 dark:text-red-400">
              That topic no longer exists — it may have been deleted.{" "}
              <button type="button" onClick={() => setTopicSel("all")} className="font-bold underline">Switch to Whole subject</button>
            </p>
          )}
          <p className="text-xs leading-relaxed text-[var(--dim)]">{subjectTopics.length===0?"No topics yet for this subject — questions will cover the whole subject. Add topics in Subjects for sharper questions.":"Tip: Answer each question in writing before revealing — that's where the marks come from."}</p>
        </div>
        {note && <p className="mt-4 rounded-[18px] bg-[var(--bg)] px-4 py-3 text-sm">{note}</p>}
        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      </section>

      {/* QUESTION LIST */}
      <div className="mt-8 flex items-end justify-between gap-3"><div><h2 className="text-lg font-extrabold sm:text-xl">{filter==="all"?"All questions":filter==="mastered"?"Mastered questions":"Still learning"}</h2><p className="text-[13px] text-[var(--dim)]">{questions.length} shown • {masteredCount}/{allForSubject.length} mastered in {currentSubject?.code}</p></div>{questions.length>0 && <div className="hidden w-36 sm:block"><Bar value={masteryPct}/></div>}</div>
      <div className="mt-4 space-y-3.5">
        {questions.map((q)=>(<QuestionCard key={q.id} data={data} question={q} index={stableIndex.get(q.id) ?? 0} />))}
        {questions.length===0 && (<div className="glass rounded-[24px] border-dashed px-6 py-10 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]"><Target size={22}/></div><p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--dim)]">{allForSubject.length===0?"No questions here yet. Generate your first set above, or add your own below — they'll be saved for revision.":"No questions match this filter. Switch to All above, or generate more."}</p></div>)}
      </div>
      {effSubject!==null && <AddQuestionForm subjectId={effSubject} />}
    </div>
  );
}

// ---------- Weak topics (from real mistakes: question wrong counts + flashcard misses) ----------
type WeakRow = {
  topic: Topic;
  wrongs: number;
  misses: number;
  unmastered: number;
  score: number;
};

function computeWeakTopics(data: State): WeakRow[] {
  const rows: WeakRow[] = [];
  for (const topic of data.topics) {
    const qs = data.questions.filter((q) => q.topicId === topic.id);
    const wrongs = qs.reduce((sum, q) => sum + q.wrongCount, 0);
    const unmastered = qs.filter((q) => !q.mastered).length;
    const misses = data.flashcards
      .filter((c) => c.topicId === topic.id)
      .reduce((sum, c) => sum + c.misses, 0);
    const score = wrongs * 2 + misses;
    if (score > 0) rows.push({ topic, wrongs, misses, unmastered, score });
  }
  return rows.sort((a, b) => b.score - a.score);
}

function WeakTopicsSection({
  data,
  onSelect,
  onGoTests,
}: {
  data: State;
  onSelect: (subjectId: number, topicId: number) => void;
  onGoTests?: () => void;
}) {
  const weak = computeWeakTopics(data);
  const orphanWrongs = data.questions.filter((q) => q.topicId === null && q.wrongCount > 0);
  return (
    <section aria-label="Weak topics" className="card mt-8 p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <AlertTriangle size={18} aria-hidden className="text-amber-500" />
        <h2 className="text-xl font-semibold tracking-tight">Weak topics</h2>
      </div>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">
        Topics where you actually slip up — counted from the questions you marked wrong, mock-test misses, and flashcards you still don't know. No guesses: this list only grows from your own attempts.
      </p>
      {weak.length === 0 && orphanWrongs.length === 0 ? (
        <p className="mt-4 rounded-[18px] bg-[var(--bg)] px-4 py-3 text-sm text-[var(--dim)]">
          No weak spots recorded yet. Use “Got it wrong” on a question below, miss one in a mock test, or mark a flashcard “Still learning” — and the topic will show up here.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {weak.slice(0, 8).map(({ topic, wrongs, misses, unmastered }) => (
            <li key={topic.id} className="flex flex-wrap items-center gap-3 rounded-[18px] bg-[var(--bg)] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium leading-snug">{topic.title}</p>
                <p className="mt-0.5 text-xs text-[var(--dim)]">
                  {subjectCode(data, topic.subjectId)}
                  {topic.unit ? ` · ${topic.unit}` : ""}
                  {wrongs > 0 ? ` · ${wrongs} wrong answer${wrongs === 1 ? "" : "s"}` : ""}
                  {misses > 0 ? ` · ${misses} flashcard miss${misses === 1 ? "" : "es"}` : ""}
                  {unmastered > 0 ? ` · ${unmastered} not mastered` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelect(topic.subjectId, topic.id)}
                aria-label={`Practise weak topic "${topic.title}"`}
                className="btn-glow min-h-10 shrink-0 rounded-full bg-[var(--accent)] px-4 text-[13px] font-bold text-[var(--accent-ink)]"
              >
                Practise this
              </button>
            </li>
          ))}
          {orphanWrongs.length > 0 && (
            <li className="rounded-[18px] bg-[var(--bg)] px-4 py-3 text-sm text-[var(--dim)]">
              Plus {orphanWrongs.reduce((s, q) => s + q.wrongCount, 0)} wrong answer{orphanWrongs.length === 1 ? "" : "s"} on whole-subject questions not tied to a topic.
            </li>
          )}
        </ul>
      )}
      {onGoTests && weak.length > 0 && (
        <button type="button" onClick={onGoTests} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent)]">
          Retest them in a mock test <ArrowRight size={15} aria-hidden />
        </button>
      )}
    </section>
  );
}

function QuestionCard({ data, question, index }: { data: State; question: Question; index?: number }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [revealed, setRevealed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [actionError, setActionError] = useState("");
  const setMastered = useMutation({ mutationFn: (mastered: boolean) => api.setQuestionMastered({ id: question.id, mastered }), onSuccess: () => { setActionError(""); invalidate(); }, onError: (e) => setActionError(e.message) });
  const record = useMutation({ mutationFn: (correct: boolean) => api.recordQuestionResult({ id: question.id, correct }), onSuccess: () => { setActionError(""); invalidate(); }, onError: (e) => setActionError(e.message) });
  const remove = useMutation({ mutationFn: () => api.deleteQuestion({ id: question.id }), onSuccess: invalidate, onError: (e) => setActionError(e.message) });
  const topic = question.topicId !== null ? data.topics.find((t) => t.id === question.topicId) : undefined;
  return (
    <article className={`glass hover-lift-sm overflow-hidden rounded-[20px] ${question.mastered ? "!border-emerald-300/70 dark:!border-emerald-800/70" : ""}`}>
      <div className="flex gap-0">
        <div className={`flex w-11 shrink-0 flex-col items-center pt-5 sm:w-14 ${question.mastered?"bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40":"bg-[var(--bg)] text-[var(--dim)]"}`}><span className="text-sm font-black">{typeof index==="number"?String(index+1).padStart(2,"0"):"Q"}</span>{question.mastered && <Check size={14} className="mt-1.5"/>}</div>
        <div className="min-w-0 flex-1 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-[var(--text)] px-2 py-0.5 text-[11px] font-black tracking-wide text-[var(--surface)]">{subjectCode(data, question.subjectId)}</span>
            {topic && <span className="rounded-md bg-[var(--bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]">{topic.unit?`${topic.unit} • `:""}{topic.title}</span>}
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${question.mastered?"bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300":"bg-amber-50 text-amber-700 ring-1 ring-amber-100 dark:bg-amber-950 dark:text-amber-300"}`}>{question.mastered?"✓ Mastered":"In progress"}</span>
            {question.wrongCount > 0 && <span className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-300">Got wrong ×{question.wrongCount}</span>}
          </div>
          <h3 className="mt-3 text-[16px] font-bold leading-snug sm:text-[17px]">{question.question}</h3>
          {revealed ? (
            <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-[var(--border)]"><div className="flex items-center justify-between bg-[var(--bg)] px-4 py-2.5"><span className="text-[11px] font-black uppercase tracking-wider text-[var(--dim)]">Model answer</span><button type="button" onClick={()=>setRevealed(false)} className="text-xs font-bold text-[var(--accent)]">Hide</button></div><div className="whitespace-pre-wrap bg-[var(--surface)] px-4 py-3.5 text-sm leading-relaxed">{question.answer}</div></div>
          ) : (
            <button type="button" onClick={()=>setRevealed(true)} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg)] px-5 text-sm font-bold hover:border-[var(--accent)] hover:text-[var(--accent)]">Reveal model answer <ArrowRight size={15}/></button>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3.5">
            <span className="text-[13px] font-medium text-[var(--dim)]">Self-check:</span>
            <button type="button" disabled={record.isPending} aria-label={`I got "${question.question}" right`} onClick={() => record.mutate(true)} className="btn-glow inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[var(--go)] px-4 text-[13px] font-bold text-white disabled:opacity-60"><Check size={15}/> Got it right</button>
            <button type="button" disabled={record.isPending} aria-label={`I got "${question.question}" wrong`} onClick={() => record.mutate(false)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-bold text-red-600 ring-1 ring-red-300 transition-colors duration-200 hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950"><X size={15}/> Got it wrong</button>
            <button type="button" disabled={setMastered.isPending} aria-pressed={question.mastered} aria-label={question.mastered?`Mark "${question.question}" as not mastered`:`Mark "${question.question}" as mastered`} onClick={()=>setMastered.mutate(!question.mastered)} className={`btn-glow inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-bold disabled:opacity-60 ${question.mastered?"bg-[var(--go)] text-white":"bg-[var(--text)] text-[var(--surface)]"}`}><Check size={15}/>{question.mastered?"Mastered":"I know this — mark mastered"}</button>
            {confirming ? (
              <span className="ml-auto inline-flex items-center gap-1.5">
                <button type="button" disabled={remove.isPending} aria-label={`Confirm delete question "${question.question}"`} onClick={()=>remove.mutate()} className="min-h-10 rounded-full bg-red-600 px-3.5 text-[13px] font-bold text-white disabled:opacity-60">Yes, delete</button>
                <button type="button" aria-label={`Keep question "${question.question}"`} onClick={()=>setConfirming(false)} className="min-h-10 rounded-full border border-[var(--border)] px-3.5 text-[13px] font-semibold">Keep it</button>
              </span>
            ) : (
              <button type="button" disabled={remove.isPending} aria-label={`Delete question "${question.question}"`} onClick={()=>setConfirming(true)} className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[var(--dim)] hover:text-red-600 disabled:opacity-50"><Trash2 size={15}/> Delete</button>
            )}
          </div>
          {actionError && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{actionError}</p>}
        </div>
      </div>
    </article>
  );
}

function AddQuestionForm({ subjectId }: { subjectId: number }) {
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const add = useMutation({ mutationFn: () => api.addQuestion({ subjectId, question, answer }), onSuccess: () => { setQuestion(""); setAnswer(""); queryClient.invalidateQueries({ queryKey: ["state"] }); }, onError: (e) => setError(e.message) });
  if (!open) return (<button type="button" onClick={()=>setOpen(true)} className="glass hover-lift-sm mt-6 flex w-full items-center justify-center gap-2 rounded-[20px] border-dashed px-5 py-5 text-sm font-bold text-[var(--dim)] hover:!border-[var(--accent)] hover:text-[var(--accent)]"><Plus size={17}/> Add your own question</button>);
  return (
    <form aria-label="Add your own question" className="glass mt-6 rounded-[24px] p-5 sm:p-6" onSubmit={(e)=>{e.preventDefault(); if(!question.trim()||!answer.trim()){setError("Write both the question and its answer.");return;} setError(""); add.mutate();}}>
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-extrabold sm:text-lg">Add your own question</h2><p className="mt-0.5 text-[13px] text-[var(--dim)]">From class, PYQs, or your notes — save it here for revision.</p></div><button type="button" onClick={()=>setOpen(false)} aria-label="Close add question form" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--dim)]"><X size={16}/></button></div>
      <label className="mt-4 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Question</span><textarea {...FIELDS.addQuestion.question} value={question} onChange={(e)=>setQuestion(e.target.value)} rows={2} aria-label="Your question" placeholder="e.g. What is the difference between a list and a tuple in Python?" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-sm leading-relaxed"/></label>
      <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Model answer</span><textarea {...FIELDS.addQuestion.answer} value={answer} onChange={(e)=>setAnswer(e.target.value)} rows={3} aria-label="Your answer" placeholder="Write the answer you'd want to revise from…" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-sm leading-relaxed"/></label>
      <button type="submit" disabled={add.isPending} className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60"><Plus size={16}/>{add.isPending?"Adding…":"Add question"}</button>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

// ---------- Weekly report ----------
// The last 7 days vs the 7 before, computed only from the person's own
// logged data: sessions (incl. auto-logged Pomodoros), plan tasks, daily
// quizzes and mock attempts — plus "what's left": overdue blocks and
// the subjects with the most topics still left before their exam.
function WeeklyReport({ data, today }: { data: State; today: string }) {
  const weekStart = addDaysISO(today, -6);
  const prevStart = addDaysISO(today, -13);
  const prevEnd = addDaysISO(today, -7);
  const inRange = (date: string, from: string, to: string) => date >= from && date <= to;
  const minutesIn = (from: string, to: string) =>
    data.sessions.filter((s) => inRange(s.date, from, to)).reduce((sum, s) => sum + s.minutes, 0);
  const weekMinutes = minutesIn(weekStart, today);
  const prevMinutes = minutesIn(prevStart, prevEnd);
  const weekSessions = data.sessions.filter((s) => inRange(s.date, weekStart, today));
  const pomodoros = weekSessions.filter((s) => s.note.toLowerCase().includes("pomodoro")).length;
  const days: { date: string; minutes: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDaysISO(today, -i);
    days.push({ date, minutes: data.sessions.filter((s) => s.date === date).reduce((sum, s) => sum + s.minutes, 0) });
  }
  const maxDayMinutes = Math.max(1, ...days.map((d) => d.minutes));
  const bestDay = days.reduce((best, d) => (d.minutes > best.minutes ? d : best), days[0] ?? { date: today, minutes: 0 });
  const weekTasks = data.tasks.filter((t) => inRange(t.date, weekStart, today));
  const weekTasksDone = weekTasks.filter((t) => t.done).length;
  const weekQuizzes = data.dailyQuizAttempts.filter((a) => inRange(a.date, weekStart, today));
  const quizAvg = weekQuizzes.length
    ? Math.round(weekQuizzes.reduce((sum, a) => sum + (a.total ? a.correct / a.total : 0), 0) / weekQuizzes.length * 100)
    : null;
  const weekMocks = data.mockAttempts.filter((a) => inRange(toISODate(new Date(a.takenAt)), weekStart, today));
  const overdue = data.tasks.filter((t) => t.date < today && !t.done);
  const pendingBySubject = data.subjects
    .map((s) => ({
      subject: s,
      pending: data.topics.filter((t) => t.subjectId === s.id && t.status !== "done").length,
      total: data.topics.filter((t) => t.subjectId === s.id).length,
    }))
    .filter((r) => r.pending > 0)
    .sort((a, b) => a.subject.examDate.localeCompare(b.subject.examDate));
  const delta = weekMinutes - prevMinutes;
  const hasAnyData = data.sessions.length > 0 || weekTasks.length > 0 || weekQuizzes.length > 0 || weekMocks.length > 0;

  return (
    <section aria-label="Weekly report" className="glass mt-6 rounded-xl p-4">
      <h2 className="flex items-center gap-2 text-base font-bold">
        <BarChart3 size={17} aria-hidden className="text-[var(--accent)]" /> Weekly report
        <span className="ml-auto font-mono text-[11px] font-medium tracking-wide text-[var(--dim)]">{fmtDayShort(weekStart).toUpperCase()} – {fmtDayShort(today).toUpperCase()}</span>
      </h2>
      {!hasAnyData ? (
        <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
          This week's report needs something logged first — log a session, run a Pomodoro or take the daily quiz. As data comes in, the whole week's picture will show up here.
        </p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "STUDY THIS WEEK", value: `${Math.floor(weekMinutes / 60)}h ${weekMinutes % 60}m` },
              { label: "VS LAST WEEK", value: prevMinutes === 0 && weekMinutes === 0 ? "—" : delta === 0 ? "Same" : delta > 0 ? `+${delta}m ↑` : `${delta}m ↓` },
              { label: "SESSIONS", value: `${weekSessions.length}${pomodoros ? ` · ${pomodoros} 🍅` : ""}` },
              { label: "TASKS DONE", value: weekTasks.length ? `${weekTasksDone}/${weekTasks.length}` : "—" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-lg bg-[var(--bg)] px-3 py-3">
                <p className="text-lg font-extrabold leading-none">{stat.value}</p>
                <p className="mt-1.5 font-mono text-[10px] tracking-widest text-[var(--dim)]">{stat.label}</p>
              </div>
            ))}
          </div>

          <div className="mt-5">
            <div className="flex items-end gap-2" role="img" aria-label={`Daily study minutes this week: ${days.map((d) => `${fmtDayShort(d.date)} ${d.minutes} minutes`).join(", ")}. Daily goal ${data.dailyMinutes} minutes.`}>
              {days.map((d) => (
                <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-[11px] font-semibold tabular-nums">{d.minutes > 0 ? `${d.minutes}m` : "·"}</span>
                  <div className="flex h-24 w-full items-end rounded-md bg-[var(--bg)]">
                    <div
                      className={`w-full rounded-md ${d.minutes >= data.dailyMinutes ? "bg-[var(--go)]" : "bg-[var(--accent)]"}`}
                      style={{ height: `${Math.max(3, Math.round((d.minutes / maxDayMinutes) * 100))}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-[var(--dim)]">{parseDate(d.date).toLocaleDateString("en-IN", { weekday: "narrow" })}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[13px] text-[var(--dim)]">
              Daily goal: {data.dailyMinutes}m · Best day: {bestDay.minutes > 0 ? `${fmtDate(bestDay.date)} (${bestDay.minutes}m)` : "no day yet"}
              {quizAvg !== null && <> · Daily quiz average: {quizAvg}% ({weekQuizzes.length} quiz{weekQuizzes.length === 1 ? "" : "zes"})</>}
              {weekMocks.length > 0 && <> · Mock tests: {weekMocks.length} ({weekMocks.reduce((s, a) => s + a.correct, 0)}/{weekMocks.reduce((s, a) => s + a.total, 0)} correct)</>}
            </p>
          </div>

          <div className="mt-5 border-t border-[var(--border)] pt-4">
            <h3 className="text-sm font-bold">What's left</h3>
            {overdue.length === 0 && pendingBySubject.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--go)]">Nothing pending — all blocks and topics are up to date. 🎉</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-sm leading-relaxed">
                {overdue.length > 0 && (
                  <li><span className="font-semibold text-red-600 dark:text-red-400">{overdue.length} overdue block{overdue.length === 1 ? "" : "s"}</span> <span className="text-[var(--dim)]">— blocks from past days that still aren't ticked. You'll find them in “Overdue — catch up” on the dashboard.</span></li>
                )}
                {pendingBySubject.slice(0, 4).map((r) => {
                  const daysLeft = daysBetween(today, r.subject.examDate);
                  return (
                    <li key={r.subject.id}>
                      <span className="font-semibold">{r.subject.code}</span>{" "}
                      <span className="text-[var(--dim)]">— {r.pending}/{r.total} topics left{daysLeft >= 0 ? `, exam ${daysLeft === 0 ? "is today" : `in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`}` : ""}.</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// ---------- Log ----------
function LogView({ data, today }: { data: State; today: string }) {
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["state"] });
  const [subjectSel, setSubjectSel] = useState<string>("");
  const [minutes, setMinutes] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");
  const [savedNote, setSavedNote] = useState("");

  const [confirmingSessionId, setConfirmingSessionId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const log = useMutation({
    mutationFn: () =>
      api.logSession({
        date,
        subjectId: subjectSel === "" ? null : Number(subjectSel),
        minutes: Number(minutes),
        note,
      }),
    onSuccess: () => {
      setMinutes("");
      setNote("");
      setSavedNote("Session logged.");
      invalidate();
    },
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteSession({ id }),
    onSuccess: () => { setConfirmingSessionId(null); setDeleteError(""); invalidate(); },
    onError: (e) => setDeleteError(e.message),
  });

  const weekStart = addDaysISO(today, -6);
  const todayMinutes = data.sessions
    .filter((s) => s.date === today)
    .reduce((sum, s) => sum + s.minutes, 0);
  const weekMinutes = data.sessions
    .filter((s) => s.date >= weekStart && s.date <= today)
    .reduce((sum, s) => sum + s.minutes, 0);
  const topicsDone = data.topics.filter((t) => t.status === "done").length;
  // Real consecutive-day streak: count back from today (or yesterday, if
  // today has no session yet) while every day has at least one session.
  const streak = useMemo(() => {
    const daysWithSession = new Set(data.sessions.map((s) => s.date));
    let cursor = daysWithSession.has(today) ? today : addDaysISO(today, -1);
    let count = 0;
    while (daysWithSession.has(cursor)) {
      count += 1;
      cursor = addDaysISO(cursor, -1);
    }
    return count;
  }, [data.sessions, today]);

  return (
    <div>
      <section className="px-2 pb-2 pt-8 text-center sm:pt-14"><h1 className="mx-auto max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">Study log.</h1><p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">Every session counts. Log minutes, watch your streak grow, and see topics turn done.</p></section>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "TODAY", value: `${todayMinutes}m` },
          { label: "LAST 7 DAYS", value: `${weekMinutes}m` },
          { label: "DAY STREAK", value: `${streak}` },
          {
            label: "TOPICS DONE",
            value: `${topicsDone}/${data.topics.length}`,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="glass hover-lift rounded-xl px-3 py-3"
          >
            <p className="text-xl font-extrabold leading-none">{stat.value}</p>
            <p className="mt-1.5 font-mono text-[10px] tracking-widest text-[var(--dim)]">
              {stat.label}
            </p>
          </div>
        ))}
      </div>

      <WeeklyReport data={data} today={today} />

      <form
        aria-label="Log a study session"
        className="glass mt-5 rounded-xl p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const mins = Number(minutes);
          if (!minutes || Number.isNaN(mins) || !Number.isInteger(mins) || mins < 1 || mins > 1440) {
            setError("Minutes must be a whole number between 1 and 1440.");
            return;
          }
          if (!date) {
            setError("Pick the date of the session.");
            return;
          }
          if (date > today) {
            setError("Session date can't be in the future.");
            return;
          }
          setError("");
          setSavedNote("");
          log.mutate();
        }}
      >
        <h2 className="text-base font-bold">Log a session</h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
              Subject
            </span>
            <select
              aria-label="Subject studied"
              value={subjectSel}
              onChange={(e) => setSubjectSel(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
            >
              <option value="">General revision</option>
              {data.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
              Minutes
            </span>
            <input
              {...FIELDS.logSession.minutes}
              type="number"
              inputMode="numeric"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              placeholder="60"
              aria-label="Minutes studied"
              className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
              Date
            </span>
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Session date"
              className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
              Note (optional)
            </span>
            <input
              {...FIELDS.logSession.note}
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What did you cover?"
              aria-label="Session note (optional)"
              className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={log.isPending}
          className="btn-glow mt-3 min-h-11 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
        >
          {log.isPending ? "Logging…" : "Log session"}
        </button>
        {savedNote && (
          <p className="mt-2 text-sm text-[var(--go)]">{savedNote}</p>
        )}
        {error && (
          <p className="mt-2 text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </form>

      <section aria-label="Recent sessions" className="mt-6">
        <h2 className="text-base font-bold">Recent sessions</h2>
        {deleteError && (
          <p className="mt-2 text-sm text-red-600 dark:text-red-400">{deleteError}</p>
        )}
        {data.sessions.length === 0 ? (
          <p className="glass mt-2 rounded-xl p-4 text-sm text-[var(--dim)]">
            No sessions logged yet — log your first one above to start a streak.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {data.sessions.map((s: Session) => (
              <li
                key={s.id}
                className="glass hover-lift-sm flex items-center gap-3 rounded-xl px-4 py-3"
              >
                <div className="min-w-0 grow">
                  <p className="text-sm font-semibold">
                    {subjectCode(data, s.subjectId)} · {s.minutes} min
                  </p>
                  <p className="font-mono text-xs text-[var(--dim)]">
                    {fmtDate(s.date).toUpperCase()}
                    {s.note ? ` · ${s.note}` : ""}
                  </p>
                </div>
                {confirmingSessionId === s.id ? (
                  <span className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={remove.isPending}
                      aria-label={`Confirm delete session: ${subjectCode(data, s.subjectId)}, ${s.minutes} minutes on ${fmtDate(s.date)}`}
                      onClick={() => remove.mutate(s.id)}
                      className="min-h-10 rounded-full bg-red-600 px-3.5 text-[13px] font-bold text-white disabled:opacity-60"
                    >
                      Yes, delete
                    </button>
                    <button
                      type="button"
                      aria-label={`Keep session: ${subjectCode(data, s.subjectId)}, ${s.minutes} minutes on ${fmtDate(s.date)}`}
                      onClick={() => setConfirmingSessionId(null)}
                      className="min-h-10 rounded-full border border-[var(--border)] px-3.5 text-[13px] font-semibold"
                    >
                      Keep it
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={remove.isPending}
                    aria-label={`Delete session: ${subjectCode(data, s.subjectId)}, ${s.minutes} minutes on ${fmtDate(s.date)}`}
                    onClick={() => setConfirmingSessionId(s.id)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[var(--dim)] disabled:opacity-50"
                  >
                    <Trash2 size={16} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------- Revise: flashcards + formula sheet ----------
function ReviseView({ data, onGoSubjects }: { data: State; onGoSubjects?: () => void }) {
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const effSubject = subjectId ?? data.subjects[0]?.id ?? null;
  if (data.subjects.length === 0) {
    return (
      <div className="glass mt-8 rounded-[24px] p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]"><Layers size={22} /></div>
        <h1 className="mt-4 text-xl font-extrabold">Flashcards &amp; formula sheet</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--dim)]">Add a subject first — flashcards and formulas are made from your own syllabus topics.</p>
        {onGoSubjects && <button type="button" onClick={onGoSubjects} className="btn-glow mt-5 min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--accent-ink)]">Go to Subjects</button>}
      </div>
    );
  }
  return (
    <div>
      <section className="px-2 pb-2 pt-8 text-center sm:pt-14">
        <h1 className="mx-auto max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">Revise in minutes.</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">Flip through flashcards for quick recall, and keep every formula for a subject on one sheet.</p>
      </section>
      <div className="mt-6" role="group" aria-label="Choose a subject to revise">
        <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold uppercase tracking-wider text-[var(--dim)]">Choose subject</h2><span className="text-xs text-[var(--dim)]">{data.subjects.length} subjects</span></div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {data.subjects.map((s) => {
            const cards = data.flashcards.filter((c) => c.subjectId === s.id);
            const known = cards.filter((c) => c.known).length;
            const active = effSubject === s.id;
            return (
              <button key={s.id} type="button" aria-pressed={active} onClick={() => setSubjectId(s.id)} className={`glass hover-lift rounded-2xl p-3.5 text-left ${active ? "!border-[var(--accent)] ring-1 ring-[var(--accent)]" : ""}`}>
                <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-black tracking-wide ${active ? "bg-[var(--accent)] text-white" : "bg-[var(--bg)] text-[var(--dim)]"}`}>{s.code}</span>
                <span className="mt-2 line-clamp-2 block min-h-[32px] text-[12.5px] font-semibold leading-snug">{s.name}</span>
                <span className="mt-2 block text-[11px] font-medium text-[var(--dim)]">{cards.length} cards • {known} known</span>
              </button>
            );
          })}
        </div>
      </div>
      {effSubject !== null && <FlashcardDeck data={data} subjectId={effSubject} />}
      {effSubject !== null && <FormulaSheet data={data} subjectId={effSubject} />}
    </div>
  );
}

function FlashcardDeck({ data, subjectId }: { data: State; subjectId: number }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [topicSel, setTopicSel] = useState<string>("all");
  const [count, setCount] = useState(10);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const subjectTopics = data.topics.filter((t) => t.subjectId === subjectId);
  const deck = data.flashcards.filter((c) => c.subjectId === subjectId && (topicSel === "all" || c.topicId === Number(topicSel)));
  const knownCount = deck.filter((c) => c.known).length;
  const safeIdx = deck.length === 0 ? 0 : Math.min(idx, deck.length - 1);
  const card = deck[safeIdx];
  const generate = useMutation({
    mutationFn: () => api.generateFlashcards({ subjectId, topicId: topicSel === "all" ? null : Number(topicSel), count }),
    onSuccess: (r) => { setNote(r.added > 0 ? `${r.added} new flashcards added to your deck.` : "Cards for this focus already exist — they're in the deck below, no duplicates added."); setIdx(0); setFlipped(false); invalidate(); },
    onError: (e) => setError(e.message),
  });
  const mark = useMutation({
    mutationFn: (v: { id: number; known: boolean }) => api.markFlashcard(v),
    onSuccess: () => { setFlipped(false); setIdx((i) => i + 1); invalidate(); },
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteFlashcard({ id }),
    onSuccess: () => { setConfirmingId(null); setFlipped(false); invalidate(); },
    onError: (e) => setError(e.message),
  });
  return (
    <section aria-label="Flashcards" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Layers size={20} aria-hidden className="text-[var(--accent)]" /> Flashcards</h2>
          <p className="mt-1 text-sm text-[var(--dim)]">{deck.length} cards · {knownCount} known · tap a card to flip it, then be honest: Know it, or Still learning.</p>
        </div>
      </div>
      <div className="card mt-4 p-5 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Topic focus</span>
            <select aria-label="Topic for flashcards" value={topicSel} onChange={(e) => { setTopicSel(e.target.value); setIdx(0); setFlipped(false); }} className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm font-medium">
              <option value="all">Whole subject</option>
              {subjectTopics.map((t) => (<option key={t.id} value={t.id}>{t.unit ? `${t.unit} — ` : ""}{t.title}</option>))}
            </select>
          </label>
          <div><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">How many</span>
            <div className="flex gap-1.5" role="group" aria-label="Number of flashcards to generate">{[5, 10, 15, 20].map((n) => (<button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)} className={`min-h-11 min-w-11 rounded-full px-3 text-sm font-medium transition-colors duration-200 ${count === n ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--surface)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{n}</button>))}</div>
          </div>
        </div>
        <button type="button" disabled={generate.isPending} onClick={() => { setError(""); setNote(""); generate.mutate(); }} className="btn-glow mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60"><Sparkles size={16} />{generate.isPending ? "Making cards…" : `Generate ${count} flashcards`}</button>
        {note && <p className="mt-4 rounded-[18px] bg-[var(--bg)] px-4 py-3 text-sm">{note}</p>}
        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>

      {card ? (
        <div className="mt-4">
          <div className="flex items-center justify-between text-[13px] text-[var(--dim)]">
            <span>Card {safeIdx + 1} of {deck.length}</span>
            <span>{knownCount}/{deck.length} known</span>
          </div>
          <div className="mt-2"><Bar value={deck.length ? knownCount / deck.length : 0} /></div>
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? `Flashcard answer: ${card.back}. Tap to see the question again.` : `Flashcard: ${card.front}. Tap to reveal the answer.`}
            aria-pressed={flipped}
            className="card mt-4 flex min-h-[220px] w-full flex-col items-center justify-center p-6 text-center transition-colors duration-200 sm:p-8"
          >
            <span className="text-[11px] font-black uppercase tracking-wider text-[var(--dim)]">{flipped ? "Answer" : "Question"}</span>
            <span className={`mt-3 whitespace-pre-wrap text-lg font-semibold leading-relaxed sm:text-xl ${flipped ? "" : ""}`}>{flipped ? card.back : card.front}</span>
            <span className="mt-4 text-xs text-[var(--dim)]">{flipped ? "Tap to flip back" : "Tap to flip"}</span>
            {card.misses > 0 && <span className="mt-2 rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-300">Missed ×{card.misses}</span>}
          </button>
          {flipped ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={mark.isPending} onClick={() => mark.mutate({ id: card.id, known: true })} className="btn-glow inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[var(--go)] px-5 text-sm font-bold text-white disabled:opacity-60"><Check size={16} /> Know it</button>
              <button type="button" disabled={mark.isPending} onClick={() => mark.mutate({ id: card.id, known: false })} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-bold text-red-600 ring-1 ring-red-300 transition-colors duration-200 hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950"><X size={16} /> Still learning</button>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={safeIdx === 0} onClick={() => { setIdx(safeIdx - 1); setFlipped(false); }} className="min-h-11 rounded-full bg-[var(--surface)] px-5 text-sm font-semibold ring-1 ring-[var(--border)] disabled:opacity-50">Previous</button>
              <button type="button" disabled={safeIdx >= deck.length - 1} onClick={() => { setIdx(safeIdx + 1); setFlipped(false); }} className="min-h-11 rounded-full bg-[var(--surface)] px-5 text-sm font-semibold ring-1 ring-[var(--border)] disabled:opacity-50">Next</button>
              {confirmingId === card.id ? (
                <span className="ml-auto inline-flex items-center gap-1.5">
                  <button type="button" disabled={remove.isPending} aria-label={`Confirm delete flashcard "${card.front}"`} onClick={() => remove.mutate(card.id)} className="min-h-11 rounded-full bg-red-600 px-4 text-[13px] font-bold text-white disabled:opacity-60">Yes, delete</button>
                  <button type="button" aria-label={`Keep flashcard "${card.front}"`} onClick={() => setConfirmingId(null)} className="min-h-11 rounded-full border border-[var(--border)] px-4 text-[13px] font-semibold">Keep it</button>
                </span>
              ) : (
                <button type="button" disabled={remove.isPending} aria-label={`Delete flashcard "${card.front}"`} onClick={() => setConfirmingId(card.id)} className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[var(--dim)] hover:text-red-600 disabled:opacity-50"><Trash2 size={15} /> Delete card</button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="glass mt-4 rounded-[24px] border-dashed px-6 py-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]"><Layers size={22} /></div>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--dim)]">No flashcards for this focus yet. Generate a set above, or add your own below.</p>
        </div>
      )}
      <AddFlashcardForm subjectId={subjectId} />
    </section>
  );
}

function AddFlashcardForm({ subjectId }: { subjectId: number }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addFlashcard({ subjectId, front, back }),
    onSuccess: () => { setFront(""); setBack(""); queryClient.invalidateQueries({ queryKey: ["state"] }); },
    onError: (e) => setError(e.message),
  });
  if (!open) return (<button type="button" onClick={() => setOpen(true)} className="glass hover-lift-sm mt-4 flex w-full items-center justify-center gap-2 rounded-[20px] border-dashed px-5 py-4 text-sm font-bold text-[var(--dim)] hover:!border-[var(--accent)] hover:text-[var(--accent)]"><Plus size={17} /> Add your own flashcard</button>);
  return (
    <form aria-label="Add your own flashcard" className="glass mt-4 rounded-[24px] p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); if (!front.trim() || !back.trim()) { setError("Write both the front and the back of the card."); return; } setError(""); add.mutate(); }}>
      <div className="flex items-start justify-between gap-3"><h3 className="text-base font-extrabold">Add your own flashcard</h3><button type="button" onClick={() => setOpen(false)} aria-label="Close add flashcard form" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--dim)]"><X size={16} /></button></div>
      <label className="mt-4 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Front (question / prompt)</span><textarea {...FIELDS.addFlashcard.front} value={front} onChange={(e) => setFront(e.target.value)} rows={2} aria-label="Flashcard front" placeholder="e.g. What does len() do in Python?" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-sm leading-relaxed" /></label>
      <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Back (answer)</span><textarea {...FIELDS.addFlashcard.back} value={back} onChange={(e) => setBack(e.target.value)} rows={2} aria-label="Flashcard back" placeholder="Returns the number of items in a list, string, tuple…" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-sm leading-relaxed" /></label>
      <button type="submit" disabled={add.isPending} className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60"><Plus size={16} />{add.isPending ? "Adding…" : "Add flashcard"}</button>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

function FormulaSheet({ data, subjectId }: { data: State; subjectId: number }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [pasteText, setPasteText] = useState("");
  const [draft, setDraft] = useState<{ title: string; formula: string; note: string }[] | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const formulas = data.formulas.filter((f) => f.subjectId === subjectId);
  const extract = useMutation({
    mutationFn: () => api.extractFormulas({ text: pasteText }),
    onSuccess: (r) => { setDraft(r.formulas); if (r.formulas.length === 0) setNote("No formulas found in that text — try pasting the part of your notes with the equations."); },
    onError: (e) => setError(e.message),
  });
  const save = useMutation({
    mutationFn: () => api.saveFormulas({ subjectId, formulas: draft ?? [] }),
    onSuccess: (r) => { setDraft(null); setPasteText(""); setNote(r.added > 0 ? `${r.added} formula${r.added === 1 ? "" : "s"} added to the sheet.` : "Those formulas are already on the sheet — nothing new to add."); invalidate(); },
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteFormula({ id }),
    onSuccess: () => { setConfirmingId(null); invalidate(); },
    onError: (e) => setError(e.message),
  });
  return (
    <section aria-label="Formula sheet" className="mt-12">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Sigma size={20} aria-hidden className="text-[var(--accent)]" /> Formula sheet</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Every formula for {subjectCode(data, subjectId)} in one place. Upload or paste notes to extract them automatically, or add them one by one.</p>
      {formulas.length === 0 ? (
        <div className="glass mt-4 rounded-[24px] border-dashed px-6 py-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]"><Sigma size={22} /></div>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--dim)]">No formulas yet for this subject. Add your notes below — upload a file or paste — and PrepPilot will pull the formulas out.</p>
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {formulas.map((f) => (
            <li key={f.id} className="card flex items-start gap-3 p-4 sm:p-5">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold leading-snug">{f.title}</p>
                <p className="mt-1.5 break-words font-mono text-[15px] leading-relaxed text-[var(--accent)]">{f.formula}</p>
                {f.note && <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">{f.note}</p>}
              </div>
              {confirmingId === f.id ? (
                <span className="flex shrink-0 items-center gap-1.5">
                  <button type="button" disabled={remove.isPending} aria-label={`Confirm delete formula "${f.title}"`} onClick={() => remove.mutate(f.id)} className="min-h-10 rounded-full bg-red-600 px-3.5 text-[13px] font-bold text-white disabled:opacity-60">Yes, delete</button>
                  <button type="button" aria-label={`Keep formula "${f.title}"`} onClick={() => setConfirmingId(null)} className="min-h-10 rounded-full border border-[var(--border)] px-3.5 text-[13px] font-semibold">Keep it</button>
                </span>
              ) : (
                <button type="button" disabled={remove.isPending} aria-label={`Delete formula "${f.title}"`} onClick={() => setConfirmingId(f.id)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[var(--dim)] disabled:opacity-50"><Trash2 size={16} aria-hidden /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="card mt-4 p-5 sm:p-6">
        <h3 className="text-[15px] font-semibold tracking-tight">Extract formulas from notes</h3>
        <label className="mt-3 block"><span className="sr-only">Notes text to extract formulas from</span>
          <textarea {...FIELDS.extractFormulas.text} value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={4} placeholder="Paste the part of your notes with formulas and equations — or upload the file below…" aria-label="Notes text to extract formulas from" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-sm leading-relaxed" />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" disabled={extract.isPending || pasteText.trim().length < 10} onClick={() => { setError(""); setNote(""); extract.mutate(); }} className="btn-glow inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-50"><Sparkles size={16} />{extract.isPending ? "Reading…" : "Extract formulas"}</button>
          <NotesFileUpload
            onText={(t) => { setPasteText(t); setDraft(null); setError(""); setNote(""); }}
            onError={(m) => { setError(m); setNote(""); }}
            onNote={setNote}
          />
        </div>
        {draft !== null && draft.length > 0 && (
          <div className="mt-4 rounded-[18px] bg-[var(--bg)] p-4">
            <p className="text-xs font-semibold text-[var(--dim)]">Review {draft.length} extracted formula{draft.length === 1 ? "" : "s"} — remove any you don't need, then save.</p>
            <ul className="mt-2 space-y-1.5">
              {draft.map((f, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span className="min-w-0 grow leading-snug"><span className="font-medium">{f.title}:</span> <span className="font-mono text-[13px]">{f.formula}</span></span>
                  <button type="button" aria-label={`Remove extracted formula "${f.title}"`} onClick={() => setDraft(draft.filter((_, j) => j !== i))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--dim)]"><X size={16} aria-hidden /></button>
                </li>
              ))}
            </ul>
            <button type="button" disabled={save.isPending} onClick={() => { setError(""); save.mutate(); }} className="btn-glow mt-3 min-h-11 rounded-full bg-[var(--go)] px-4 text-sm font-bold text-white disabled:opacity-60">{save.isPending ? "Saving…" : `Save ${draft.length} formula${draft.length === 1 ? "" : "s"}`}</button>
          </div>
        )}
        {note && <p className="mt-3 text-sm text-[var(--go)]">{note}</p>}
        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
      <AddFormulaForm subjectId={subjectId} />
    </section>
  );
}

function AddFormulaForm({ subjectId }: { subjectId: number }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [formula, setFormula] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addFormula({ subjectId, title, formula, note }),
    onSuccess: () => { setTitle(""); setFormula(""); setNote(""); queryClient.invalidateQueries({ queryKey: ["state"] }); },
    onError: (e) => setError(e.message),
  });
  if (!open) return (<button type="button" onClick={() => setOpen(true)} className="glass hover-lift-sm mt-4 flex w-full items-center justify-center gap-2 rounded-[20px] border-dashed px-5 py-4 text-sm font-bold text-[var(--dim)] hover:!border-[var(--accent)] hover:text-[var(--accent)]"><Plus size={17} /> Add a formula by hand</button>);
  return (
    <form aria-label="Add a formula by hand" className="glass mt-4 rounded-[24px] p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); if (!title.trim() || !formula.trim()) { setError("Give the formula a name and write the formula itself."); return; } setError(""); add.mutate(); }}>
      <div className="flex items-start justify-between gap-3"><h3 className="text-base font-extrabold">Add a formula</h3><button type="button" onClick={() => setOpen(false)} aria-label="Close add formula form" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg)] text-[var(--dim)]"><X size={16} /></button></div>
      <label className="mt-4 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Name</span><input {...FIELDS.addFormula.title} type="text" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Formula name" placeholder="e.g. Bayes' theorem" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm" /></label>
      <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Formula</span><input {...FIELDS.addFormula.formula} type="text" value={formula} onChange={(e) => setFormula(e.target.value)} aria-label="The formula" placeholder="P(A|B) = P(B|A) × P(A) / P(B)" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 font-mono text-sm" /></label>
      <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Note (optional)</span><input {...FIELDS.addFormula.note} type="text" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Formula note (optional)" placeholder="What it's used for…" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm" /></label>
      <button type="submit" disabled={add.isPending} className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60"><Plus size={16} />{add.isPending ? "Adding…" : "Add formula"}</button>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

// ---------- Tests: mock test mode + UT tracker ----------
function fmtClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function TestsView({ data, today, onGoPractice }: { data: State; today: string; onGoPractice?: () => void }) {
  if (data.subjects.length === 0) {
    return (
      <div className="glass mt-8 rounded-[24px] p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]"><ClipboardList size={22} /></div>
        <h1 className="mt-4 text-xl font-extrabold">Mock tests &amp; unit tests</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--dim)]">Add a subject first — mock tests are built from your saved practice questions, and unit tests hang off your subjects.</p>
      </div>
    );
  }
  return (
    <div>
      <section className="px-2 pb-2 pt-8 text-center sm:pt-14">
        <h1 className="mx-auto max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">Test yourself.</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">Timed mock tests from your own questions, with a score at the end — and every unit test date and mark in one place.</p>
      </section>
      <MockTest data={data} onGoPractice={onGoPractice} />
      <UTTracker data={data} today={today} />
    </div>
  );
}

type MockPhase = "setup" | "running" | "done";

function MockTest({ data, onGoPractice }: { data: State; onGoPractice?: () => void }) {
  const queryClient = useQueryClient();
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const effSubject = subjectId ?? data.subjects[0]?.id ?? null;
  const [count, setCount] = useState(10);
  const [minsPerQ, setMinsPerQ] = useState(2);
  const [phase, setPhase] = useState<MockPhase>("setup");
  const [testQs, setTestQs] = useState<Question[]>([]);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [answers, setAnswers] = useState<Record<number, boolean>>({});
  const [remaining, setRemaining] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const startedAtRef = useRef<number>(0);
  const totalSecondsRef = useRef<number>(0);
  const phaseRef = useRef<MockPhase>("setup");
  phaseRef.current = phase;
  const answersRef = useRef<Record<number, boolean>>({});
  answersRef.current = answers;

  const subjectQuestions = data.questions.filter((q) => q.subjectId === effSubject);
  const current = testQs[idx];
  const answeredCount = Object.keys(answers).length;
  const correctCount = testQs.filter((q) => answers[q.id] === true).length;

  const finish = (finalAnswers: Record<number, boolean>, usedSeconds: number) => {
    setPhase("done");
    const wrongIds = testQs.filter((q) => finalAnswers[q.id] === false).map((q) => q.id);
    const correct = testQs.filter((q) => finalAnswers[q.id] === true).length;
    if (effSubject !== null && testQs.length > 0) {
      record.mutate({ subjectId: effSubject, total: testQs.length, correct, durationSeconds: usedSeconds, wrongQuestionIds: wrongIds });
    }
  };
  const record = useMutation({
    mutationFn: (v: { subjectId: number; total: number; correct: number; durationSeconds: number; wrongQuestionIds: number[] }) => api.recordMockAttempt(v),
    onSuccess: () => { setSavedNote("Result saved — questions you missed now count toward your Weak Topics."); queryClient.invalidateQueries({ queryKey: ["state"] }); },
    onError: (e) => setError(e.message),
  });

  useEffect(() => {
    if (phase !== "running") return;
    const tick = () => {
      const used = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsed(used);
      const left = totalSecondsRef.current - used;
      setRemaining(Math.max(0, left));
      if (left <= 0 && phaseRef.current === "running") {
        finish(answersRef.current, totalSecondsRef.current);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const start = () => {
    if (effSubject === null) return;
    const pool = [...subjectQuestions];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j] as Question;
      pool[j] = tmp as Question;
    }
    const picked = pool.slice(0, Math.min(count, pool.length));
    setTestQs(picked);
    setAnswers({});
    setIdx(0);
    setRevealed(false);
    setError("");
    setSavedNote("");
    totalSecondsRef.current = picked.length * minsPerQ * 60;
    setRemaining(totalSecondsRef.current);
    setElapsed(0);
    startedAtRef.current = Date.now();
    setPhase("running");
  };

  const markCurrent = (correct: boolean) => {
    if (!current) return;
    const next = { ...answers, [current.id]: correct };
    setAnswers(next);
    if (idx + 1 < testQs.length) {
      setIdx(idx + 1);
      setRevealed(false);
    } else {
      finish(next, Math.min(elapsed, totalSecondsRef.current));
    }
  };

  const attempts = data.mockAttempts.filter((a) => a.subjectId === effSubject);

  return (
    <section aria-label="Mock test" className="mt-10">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Timer size={20} aria-hidden className="text-[var(--accent)]" /> Mock test mode</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Exam conditions: a timer, your saved questions one at a time, no peeking until you reveal — then a score at the end.</p>

      {phase === "setup" && (
        <div className="card mt-4 p-5 sm:p-6">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a subject for the mock test">
            {data.subjects.map((s) => {
              const n = data.questions.filter((q) => q.subjectId === s.id).length;
              const active = effSubject === s.id;
              return (
                <button key={s.id} type="button" aria-pressed={active} onClick={() => setSubjectId(s.id)} className={`rounded-full px-4 py-2 text-[13px] font-medium transition-colors duration-200 ${active ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>
                  {s.code} · {n} Qs
                </button>
              );
            })}
          </div>
          {subjectQuestions.length === 0 ? (
            <div className="mt-4 rounded-[18px] bg-[var(--bg)] px-4 py-4 text-sm leading-relaxed text-[var(--dim)]">
              No saved questions for this subject yet — a mock test needs questions to draw from. Generate a practice set first.
              {onGoPractice && <button type="button" onClick={onGoPractice} className="mt-2 flex min-h-11 items-center gap-2 font-semibold text-[var(--accent)]">Go to Practice <ArrowRight size={15} aria-hidden /></button>}
            </div>
          ) : (
            <>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Questions</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Number of questions in the mock test">{[5, 10, 15, 20].map((n) => (<button key={n} type="button" aria-pressed={count === n} onClick={() => setCount(n)} className={`min-h-11 min-w-11 rounded-full px-3 text-sm font-medium transition-colors duration-200 ${count === n ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{n}</button>))}</div>
                  <p className="mt-2 text-xs text-[var(--dim)]">{subjectQuestions.length} questions available — the test uses up to {Math.min(count, subjectQuestions.length)}.</p>
                </div>
                <div><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Minutes per question</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Minutes per question">{[1, 2, 3].map((n) => (<button key={n} type="button" aria-pressed={minsPerQ === n} onClick={() => setMinsPerQ(n)} className={`min-h-11 min-w-11 rounded-full px-3 text-sm font-medium transition-colors duration-200 ${minsPerQ === n ? "bg-[var(--text)] text-[var(--surface)]" : "bg-[var(--bg)] text-[var(--dim)] hover:text-[var(--text)]"}`}>{n}m</button>))}</div>
                  <p className="mt-2 text-xs text-[var(--dim)]">Total time: {Math.min(count, subjectQuestions.length) * minsPerQ} minutes. When it runs out, the test ends.</p>
                </div>
              </div>
              <button type="button" onClick={start} className="btn-glow mt-5 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white"><Play size={16} /> Start mock test</button>
            </>
          )}
          {attempts.length > 0 && (
            <div className="mt-6 border-t border-[var(--border)] pt-4">
              <h3 className="text-sm font-semibold">Past attempts — {subjectCode(data, effSubject)}</h3>
              <ul className="mt-2 space-y-1.5">
                {attempts.slice(0, 5).map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span>{a.correct}/{a.total} correct · {a.total ? Math.round((a.correct / a.total) * 100) : 0}%</span>
                    <span className="text-[13px] text-[var(--dim)]">{new Date(a.takenAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {fmtClock(a.durationSeconds)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {phase === "running" && current && (
        <div className="card mt-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium text-[var(--dim)]">Question {idx + 1} of {testQs.length} · {answeredCount} answered</span>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-sm font-bold ${remaining <= 60 ? "bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-400" : "bg-[var(--bg)]"}`} role="timer" aria-label={`${fmtClock(remaining)} remaining`}>
              <Timer size={15} aria-hidden /> {fmtClock(remaining)}
            </span>
          </div>
          <div className="mt-3"><Bar value={testQs.length ? answeredCount / testQs.length : 0} /></div>
          <h3 className="mt-5 text-lg font-bold leading-snug sm:text-xl">{current.question}</h3>
          {current.topicId !== null && (() => { const t = data.topics.find((tp) => tp.id === current.topicId); return t ? <p className="mt-1.5 text-[13px] text-[var(--dim)]">{t.unit ? `${t.unit} • ` : ""}{t.title}</p> : null; })()}
          {revealed ? (
            <>
              <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-[var(--border)]"><div className="bg-[var(--bg)] px-4 py-2.5"><span className="text-[11px] font-black uppercase tracking-wider text-[var(--dim)]">Model answer</span></div><div className="whitespace-pre-wrap bg-[var(--surface)] px-4 py-3.5 text-sm leading-relaxed">{current.answer}</div></div>
              <p className="mt-4 text-sm font-medium">Be honest — did you get it right?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => markCurrent(true)} className="btn-glow inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[var(--go)] px-5 text-sm font-bold text-white"><Check size={16} /> I got it right</button>
                <button type="button" onClick={() => markCurrent(false)} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-bold text-red-600 ring-1 ring-red-300 transition-colors duration-200 hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950"><X size={16} /> I got it wrong</button>
              </div>
            </>
          ) : (
            <button type="button" onClick={() => setRevealed(true)} className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg)] px-6 text-sm font-bold hover:border-[var(--accent)] hover:text-[var(--accent)]">Reveal model answer <ArrowRight size={15} /></button>
          )}
          <button type="button" onClick={() => finish(answers, Math.min(elapsed, totalSecondsRef.current))} className="mt-5 min-h-11 text-sm font-medium text-[var(--dim)] hover:text-red-600">End test early</button>
        </div>
      )}

      {phase === "done" && (
        <div className="card mt-4 p-6 text-center sm:p-8">
          <p className="text-sm font-medium text-[var(--dim)]">Your score — {subjectCode(data, effSubject)}</p>
          <p className="mt-2 text-[56px] font-bold leading-none tracking-tight">{correctCount}<span className="text-[var(--dim)]">/{testQs.length}</span></p>
          <p className="mt-2 text-lg text-[var(--dim)]">{testQs.length ? Math.round((correctCount / testQs.length) * 100) : 0}% · finished in {fmtClock(Math.min(elapsed, totalSecondsRef.current))}</p>
          <div className="mx-auto mt-5 max-w-sm"><Bar value={testQs.length ? correctCount / testQs.length : 0} /></div>
          {savedNote && <p className="mx-auto mt-4 max-w-md text-sm text-[var(--go)]">{savedNote}</p>}
          {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
          <ul className="mx-auto mt-6 max-w-lg space-y-2 text-left">
            {testQs.map((q, i) => {
              const a = answers[q.id];
              return (
                <li key={q.id} className="flex items-start gap-2.5 rounded-[14px] bg-[var(--bg)] px-3.5 py-2.5 text-sm">
                  <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${a === true ? "bg-[var(--go)] text-white" : "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400"}`}>{a === true ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}</span>
                  <span className="min-w-0 flex-1 leading-snug"><span className="font-medium">Q{i + 1}.</span> {q.question}{a === undefined ? <span className="text-[var(--dim)]"> (not answered)</span> : null}</span>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={() => { setPhase("setup"); setTestQs([]); setAnswers({}); }} className="btn-glow mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white">Take another test</button>
        </div>
      )}
    </section>
  );
}

function UTTracker({ data, today }: { data: State; today: string }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [subjectSel, setSubjectSel] = useState<string>("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [maxMarks, setMaxMarks] = useState("20");
  const [marks, setMarks] = useState("");
  const [error, setError] = useState("");
  const [rowError, setRowError] = useState("");
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [marksDraft, setMarksDraft] = useState<Record<number, string>>({});
  const add = useMutation({
    mutationFn: () => api.addUnitTest({ subjectId: Number(subjectSel), title, date, maxMarks: Number(maxMarks), marks: marks.trim() === "" ? null : Number(marks) }),
    onSuccess: () => { setTitle(""); setDate(""); setMarks(""); invalidate(); },
    onError: (e) => setError(e.message),
  });
  const update = useMutation({
    mutationFn: (v: { id: number; marks: number | null }) => api.updateUnitTest({ id: v.id, marks: v.marks }),
    onSuccess: () => { setRowError(""); invalidate(); },
    onError: (e) => setRowError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteUnitTest({ id }),
    onSuccess: () => { setConfirmingId(null); invalidate(); },
    onError: (e) => setRowError(e.message),
  });
  const upcoming = data.unitTests.filter((u) => u.date >= today);
  const past = data.unitTests.filter((u) => u.date < today || u.marks !== null);
  const scored = data.unitTests.filter((u) => u.marks !== null);
  const avgPct = scored.length ? scored.reduce((s, u) => s + (u.marks ?? 0) / u.maxMarks, 0) / scored.length : null;
  const renderRow = (u: UnitTest) => {
    const left = daysBetween(today, u.date);
    const pct = u.marks !== null ? Math.round((u.marks / u.maxMarks) * 100) : null;
    const draft = marksDraft[u.id];
    return (
      <li key={u.id} className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold leading-snug">{u.title} <span className="font-normal text-[var(--dim)]">· {subjectCode(data, u.subjectId)}</span></p>
            <p className="mt-0.5 text-[13px] text-[var(--dim)]">{fmtDate(u.date)} · {left < 0 ? `${-left} day${left === -1 ? "" : "s"} ago` : left === 0 ? "Today" : `in ${left} day${left === 1 ? "" : "s"}`} · out of {u.maxMarks}</p>
          </div>
          {pct !== null ? (
            <span className="shrink-0 text-right">
              <span className="block text-xl font-bold leading-none">{u.marks}/{u.maxMarks}</span>
              <span className="mt-1 block text-xs font-medium text-[var(--dim)]">{pct}%</span>
            </span>
          ) : confirmingId === u.id ? (
            <span className="flex shrink-0 items-center gap-1.5">
              <button type="button" disabled={remove.isPending} aria-label={`Confirm delete unit test "${u.title}"`} onClick={() => remove.mutate(u.id)} className="min-h-10 rounded-full bg-red-600 px-3.5 text-[13px] font-bold text-white disabled:opacity-60">Yes, delete</button>
              <button type="button" aria-label={`Keep unit test "${u.title}"`} onClick={() => setConfirmingId(null)} className="min-h-10 rounded-full border border-[var(--border)] px-3.5 text-[13px] font-semibold">Keep it</button>
            </span>
          ) : (
            <button type="button" disabled={remove.isPending} aria-label={`Delete unit test "${u.title}"`} onClick={() => setConfirmingId(u.id)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[var(--dim)] disabled:opacity-50"><Trash2 size={16} aria-hidden /></button>
          )}
        </div>
        {u.marks === null && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">Marks obtained</span>
              <input {...FIELDS.updateUnitTest.marks} type="number" inputMode="numeric" value={draft ?? ""} onChange={(e) => setMarksDraft({ ...marksDraft, [u.id]: e.target.value })} aria-label={`Marks obtained in ${u.title}`} placeholder={`out of ${u.maxMarks}`} className="min-h-11 w-32 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm" />
            </label>
            <button
              type="button"
              disabled={update.isPending}
              onClick={() => {
                const v = Number(draft);
                if (draft === undefined || draft.trim() === "" || !Number.isInteger(v) || v < 0 || v > u.maxMarks) { setRowError(`Marks for ${u.title} must be a whole number between 0 and ${u.maxMarks}.`); return; }
                setRowError("");
                update.mutate({ id: u.id, marks: v });
              }}
              className="btn-glow min-h-11 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              Save marks
            </button>
          </div>
        )}
      </li>
    );
  };
  return (
    <section aria-label="Unit test tracker" className="mt-12">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><ClipboardList size={20} aria-hidden className="text-[var(--accent)]" /> Unit test tracker</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Every UT date and result, per subject.{avgPct !== null ? ` Your average across ${scored.length} scored UT${scored.length === 1 ? "" : "s"} is ${Math.round(avgPct * 100)}%.` : ""}</p>
      <h3 className="mt-5 text-sm font-semibold">Coming up</h3>
      {upcoming.filter((u) => u.marks === null).length === 0 ? (
        <p className="mt-2 rounded-[18px] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--dim)] ring-1 ring-[var(--border)]">No upcoming unit tests — add the next one below when the date is announced.</p>
      ) : (
        <ul className="mt-2 space-y-2">{upcoming.filter((u) => u.marks === null).map(renderRow)}</ul>
      )}
      <h3 className="mt-6 text-sm font-semibold">Results</h3>
      {past.length === 0 ? (
        <p className="mt-2 rounded-[18px] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--dim)] ring-1 ring-[var(--border)]">No UT results yet. When a test is done, enter your marks on its card.</p>
      ) : (
        <ul className="mt-2 space-y-2">{past.map(renderRow)}</ul>
      )}
      {rowError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{rowError}</p>}
      <form
        aria-label="Add a unit test"
        className="glass mt-6 rounded-[24px] p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!subjectSel) { setError("Choose the subject for this unit test."); return; }
          if (!title.trim()) { setError("Give the unit test a name — like UT-1 or Unit Test 2."); return; }
          if (!date) { setError("Pick the unit test date."); return; }
          const mx = Number(maxMarks);
          if (!Number.isInteger(mx) || mx < 1 || mx > 1000) { setError("Maximum marks must be a whole number between 1 and 1000."); return; }
          if (marks.trim() !== "") {
            const mk = Number(marks);
            if (!Number.isInteger(mk) || mk < 0 || mk > mx) { setError(`Marks obtained must be a whole number between 0 and ${mx}.`); return; }
          }
          setError("");
          add.mutate();
        }}
      >
        <h3 className="text-base font-extrabold">Add a unit test</h3>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Subject</span>
            <select aria-label="Subject for the unit test" value={subjectSel} onChange={(e) => setSubjectSel(e.target.value)} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
              <option value="">Choose subject…</option>
              {data.subjects.map((s) => (<option key={s.id} value={s.id}>{s.code} — {s.name}</option>))}
            </select>
          </label>
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Unit test date" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm" />
          </label>
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Name</span>
            <input {...FIELDS.addUnitTest.title} type="text" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Unit test name" placeholder="UT-1" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Max marks</span>
              <input {...FIELDS.addUnitTest.maxMarks} type="number" inputMode="numeric" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} aria-label="Maximum marks" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm" />
            </label>
            <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Marks (if done)</span>
              <input {...FIELDS.addUnitTest.marks} type="number" inputMode="numeric" value={marks} onChange={(e) => setMarks(e.target.value)} aria-label="Marks obtained (optional)" placeholder="—" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm" />
            </label>
          </div>
        </div>
        <button type="submit" disabled={add.isPending} className="btn-glow mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60"><Plus size={16} />{add.isPending ? "Adding…" : "Add unit test"}</button>
        {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
      </form>
    </section>
  );
}

// ---------- Sources: saved notes, study guide & Ask your notes ----------
type StudyGuide = { summary: string; keyPoints: string[]; faqs: { question: string; answer: string }[] };
type ChatMsg = { role: "user" | "assistant"; text: string; inSources?: boolean };

function SourcesView({ data, onGoSubjects }: { data: State; onGoSubjects?: () => void }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [selected, setSelected] = useState<number[] | null>(null);
  const selectedIds = selected ?? data.sources.map((s) => s.id);
  const [guide, setGuide] = useState<StudyGuide | null>(null);
  const [guideError, setGuideError] = useState("");
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [askText, setAskText] = useState("");
  const [askError, setAskError] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [listError, setListError] = useState("");

  const guideMutation = useMutation({
    mutationFn: () => api.generateStudyGuide({ sourceIds: selectedIds }),
    onSuccess: (r) => { setGuide(r); setOpenFaq(null); },
    onError: (e) => setGuideError(e.message),
  });
  const askMutation = useMutation({
    mutationFn: (q: string) => api.askNotes({ sourceIds: selectedIds, question: q }),
    onSuccess: (r) => setChat((c) => [...c, { role: "assistant", text: r.answer, inSources: r.inSources }]),
    onError: (e) => setAskError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteSource({ id }),
    onSuccess: () => { setConfirmingId(null); setGuide(null); invalidate(); },
    onError: (e) => setListError(e.message),
  });

  const toggleSelected = (id: number) => {
    const base = selected ?? data.sources.map((s) => s.id);
    setSelected(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
    setGuide(null);
  };

  if (data.subjects.length === 0) {
    return (
      <div className="glass mt-8 rounded-[24px] p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]"><FileText size={22} /></div>
        <h1 className="mt-4 text-xl font-extrabold">Sources</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--dim)]">Add a subject first — sources are your own notes, saved under a subject or topic.</p>
        {onGoSubjects && <button type="button" onClick={onGoSubjects} className="btn-glow mt-5 min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--accent-ink)]">Go to Subjects</button>}
      </div>
    );
  }
  return (
    <div>
      <section className="px-2 pb-2 pt-8 text-center sm:pt-14">
        <h1 className="mx-auto max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">Your notes, working for you.</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">Save your notes as sources — upload a PDF, Word, .txt or .md file, or paste the text — one per subject or topic. Then build a study guide from them, or ask questions and get answers grounded only in what you saved. If it's not in your sources, PrepPilot will say so.</p>
      </section>

      <AddSourceForm data={data} />

      <section aria-label="Your sources" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-xl font-semibold tracking-tight">Your sources</h2>
          <span className="text-[13px] text-[var(--dim)]">{selectedIds.length} of {data.sources.length} selected for the guide &amp; chat</span>
        </div>
        {listError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{listError}</p>}
        {data.sources.length === 0 ? (
          <p className="mt-3 rounded-[18px] bg-[var(--surface)] px-4 py-4 text-sm leading-relaxed text-[var(--dim)] ring-1 ring-[var(--border)]">No sources yet. Add your first notes above — upload a notes file or paste the text — give it a title, and save it under its subject.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {data.sources.map((s) => {
              const topic = s.topicId !== null ? data.topics.find((t) => t.id === s.topicId) : undefined;
              const isSel = selectedIds.includes(s.id);
              const viewing = viewingId === s.id;
              return (
                <li key={s.id} className={`card p-4 sm:p-5 ${isSel ? "" : "opacity-70"}`}>
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={isSel}
                      onChange={() => toggleSelected(s.id)}
                      aria-label={`Include source "${s.title}" in the study guide and Ask your notes`}
                      className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold leading-snug">{s.title}</p>
                      <p className="mt-0.5 text-[13px] text-[var(--dim)]">{subjectCode(data, s.subjectId)}{topic ? ` · ${topic.unit ? `${topic.unit} • ` : ""}${topic.title}` : " · Whole subject"} · {s.content.length.toLocaleString("en-IN")} characters</p>
                      {viewing && <div className="mt-3 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-[14px] bg-[var(--bg)] px-4 py-3 text-sm leading-relaxed">{s.content}</div>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" aria-expanded={viewing} aria-label={viewing ? `Hide source "${s.title}"` : `Read source "${s.title}"`} onClick={() => setViewingId(viewing ? null : s.id)} className="min-h-10 rounded-full px-3 text-[13px] font-semibold text-[var(--accent)]">{viewing ? "Hide" : "Read"}</button>
                      {confirmingId === s.id ? (
                        <span className="inline-flex items-center gap-1.5">
                          <button type="button" disabled={remove.isPending} aria-label={`Confirm delete source "${s.title}"`} onClick={() => remove.mutate(s.id)} className="min-h-10 rounded-full bg-red-600 px-3.5 text-[13px] font-bold text-white disabled:opacity-60">Yes, delete</button>
                          <button type="button" aria-label={`Keep source "${s.title}"`} onClick={() => setConfirmingId(null)} className="min-h-10 rounded-full border border-[var(--border)] px-3.5 text-[13px] font-semibold">Keep it</button>
                        </span>
                      ) : (
                        <button type="button" disabled={remove.isPending} aria-label={`Delete source "${s.title}"`} onClick={() => setConfirmingId(s.id)} className="flex h-10 w-10 items-center justify-center rounded-md text-[var(--dim)] disabled:opacity-50"><Trash2 size={16} aria-hidden /></button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="Study guide" className="card mt-8 p-6 sm:p-7">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><BookOpen size={20} aria-hidden className="text-[var(--accent)]" /> Study guide</h2>
        <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">A summary, the key points, and FAQs — generated only from the {selectedIds.length} source{selectedIds.length === 1 ? "" : "s"} you've ticked above. Nothing from outside your notes.</p>
        <button type="button" disabled={guideMutation.isPending || selectedIds.length === 0} onClick={() => { setGuideError(""); guideMutation.mutate(); }} className="btn-glow mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60"><Sparkles size={16} />{guideMutation.isPending ? "Building your guide…" : "Generate study guide"}</button>
        {selectedIds.length === 0 && <p className="mt-3 text-sm text-[var(--dim)]">Tick at least one source above first.</p>}
        {guideError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{guideError}</p>}
        {guide && (
          <div className="mt-6 space-y-6">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Summary</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{guide.summary}</p>
            </div>
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Key points</h3>
              <ul className="mt-2 space-y-1.5">
                {guide.keyPoints.map((p, i) => (
                  <li key={i} className="flex gap-2.5 text-sm leading-relaxed"><Check size={16} aria-hidden className="mt-0.5 shrink-0 text-[var(--go)]" /><span>{p}</span></li>
                ))}
              </ul>
            </div>
            {guide.faqs.length > 0 && (
              <div>
                <h3 className="text-[15px] font-semibold tracking-tight">FAQs from your sources</h3>
                <ul className="mt-2 space-y-2">
                  {guide.faqs.map((f, i) => {
                    const open = openFaq === i;
                    return (
                      <li key={i} className="overflow-hidden rounded-[16px] bg-[var(--bg)]">
                        <button type="button" aria-expanded={open} aria-label={`FAQ: ${f.question}`} onClick={() => setOpenFaq(open ? null : i)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                          <span className="text-sm font-medium leading-snug">{f.question}</span>
                          <ChevronDown size={16} aria-hidden className={`shrink-0 text-[var(--dim)] transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                        </button>
                        {open && <p className="whitespace-pre-wrap px-4 pb-3.5 text-sm leading-relaxed text-[var(--dim)]">{f.answer}</p>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      <section aria-label="Ask your notes" className="card mt-4 p-6 sm:p-7">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><NotebookPen size={20} aria-hidden className="text-[var(--accent)]" /> Ask your notes</h2>
        <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Ask anything about the selected sources. Answers come only from your notes — when something isn't covered, the reply will say that clearly instead of guessing.</p>
        {chat.length > 0 && (
          <ul className="mt-5 space-y-3" aria-live="polite">
            {chat.map((m, i) => (
              <li key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-[18px] px-4 py-3 ${m.role === "user" ? "bg-[var(--accent)] text-white" : "bg-[var(--bg)]"}`}>
                  {m.role === "assistant" && (
                    <span className={`mb-1.5 inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${m.inSources ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-50 text-amber-700 ring-1 ring-amber-100 dark:bg-amber-950 dark:text-amber-300"}`}>
                      {m.inSources ? "From your sources" : "Not in your sources"}
                    </span>
                  )}
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.text}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {askMutation.isPending && <p className="mt-4 text-sm text-[var(--dim)]">Searching your sources…</p>}
        <form
          className="mt-5 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const q = askText.trim();
            if (!q) { setAskError("Type a question first."); return; }
            if (selectedIds.length === 0) { setAskError("Tick at least one source above first."); return; }
            setAskError("");
            setChat((c) => [...c, { role: "user", text: q }]);
            setAskText("");
            askMutation.mutate(q);
          }}
        >
          <label className="block min-w-52 flex-1">
            <span className="sr-only">Ask a question about your notes</span>
            <input {...FIELDS.askNotes.question} type="text" value={askText} onChange={(e) => setAskText(e.target.value)} placeholder="e.g. What is the difference between a list and a tuple?" aria-label="Ask a question about your notes" className="min-h-12 w-full rounded-full bg-[var(--bg)] px-5 text-[15px]" />
          </label>
          <button type="submit" disabled={askMutation.isPending || selectedIds.length === 0} className="btn-glow min-h-12 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60">Ask</button>
        </form>
        {askError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{askError}</p>}
      </section>
    </div>
  );
}

function AddSourceForm({ data }: { data: State }) {
  const queryClient = useQueryClient();
  const [subjectSel, setSubjectSel] = useState<string>("");
  const effSubject = subjectSel === "" ? (data.subjects[0]?.id ?? null) : Number(subjectSel);
  const [topicSel, setTopicSel] = useState<string>("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const subjectTopics = data.topics.filter((t) => t.subjectId === effSubject);
  const add = useMutation({
    mutationFn: () => api.addSource({ subjectId: effSubject ?? 0, topicId: topicSel === "" ? null : Number(topicSel), title, content }),
    onSuccess: () => { setTitle(""); setContent(""); setTopicSel(""); setSavedNote("Source saved — it's now available for the study guide and Ask your notes."); queryClient.invalidateQueries({ queryKey: ["state"] }); },
    onError: (e) => setError(e.message),
  });
  return (
    <form
      aria-label="Add a source"
      className="card mt-8 p-6 sm:p-7"
      onSubmit={(e) => {
        e.preventDefault();
        if (effSubject === null) { setError("Add a subject first, then save sources under it."); return; }
        if (!title.trim()) { setError("Give the source a title — like “Unit 2 class notes”."); return; }
        if (content.trim().length < 10) { setError("Add a little more of your notes — at least a few lines — so there's something to work with."); return; }
        setError("");
        setSavedNote("");
        add.mutate();
      }}
    >
      <h2 className="text-xl font-semibold tracking-tight">Add a source</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Upload your notes file — PDF, Word (.docx), .txt or .md — or paste the text, give it a title, and file it under a subject (and a topic, if it belongs to one). PrepPilot reads the text out of the file; the file itself isn't stored.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Subject</span>
          <select aria-label="Subject for this source" value={effSubject ?? ""} onChange={(e) => { setSubjectSel(e.target.value); setTopicSel(""); }} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
            {data.subjects.map((s) => (<option key={s.id} value={s.id}>{s.code} — {s.name}</option>))}
          </select>
        </label>
        <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Topic (optional)</span>
          <select aria-label="Topic for this source (optional)" value={topicSel} onChange={(e) => setTopicSel(e.target.value)} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
            <option value="">Whole subject</option>
            {subjectTopics.map((t) => (<option key={t.id} value={t.id}>{t.unit ? `${t.unit} — ` : ""}{t.title}</option>))}
          </select>
        </label>
      </div>
      <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Title</span>
        <input {...FIELDS.addSource.title} type="text" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Source title" placeholder="e.g. Unit 2 — Functions, class notes" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm" />
      </label>
      <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Your notes (upload a file or paste text)</span>
        <textarea {...FIELDS.addSource.content} value={content} onChange={(e) => setContent(e.target.value)} rows={7} aria-label="Your notes text" placeholder="Upload a file below, or paste your notes here…" className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3 text-sm leading-relaxed" />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <NotesFileUpload
          onText={(t, fileName) => {
            setContent(t);
            setError("");
            setSavedNote("");
            if (!title.trim()) setTitle(fileName.replace(/\.[^.]+$/, ""));
          }}
          onError={(m) => { setError(m); setSavedNote(""); }}
          onNote={setSavedNote}
        />
      </div>
      <button type="submit" disabled={add.isPending} className="btn-glow mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60"><Plus size={16} />{add.isPending ? "Saving…" : "Save source"}</button>
      {savedNote && <p className="mt-3 text-sm text-[var(--go)]">{savedNote}</p>}
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

// ---------- Learn Hub: video lessons, handwritten notes, Ask Preppo,
// most repeated questions & last-minute prep ----------
// Video recommendations come ONLY from the student's own tried-and-tested
// sources (recorded from their own revision plan): CodeWithHarry for
// Python, Apna College for Web Dev, Neso for Electronics, NPTEL for
// Probability & Statistics and 3Blue1Brown for Linear Algebra. For many
// topics the server also has one specific curated video (getBestVideoPick
// — every link verified by hand, never guessed) which plays right here
// in an embedded player. Where no verified pick exists, the topic card
// honestly offers a YouTube search for that topic on the recommended
// channel — PrepPilot recommends the channel and opens the search; the
// student picks the actual video. Lessons they save themselves sit
// alongside.
type KnownSource = { channel: string; why: string };
const LINEAR_ALGEBRA_WORDS = ["linear", "matrix", "matrices", "vector", "eigen", "determinant", "rank", "subspace", "transformation", "span", "basis", "orthogonal"];
function knownSourceFor(subject: Subject, topicTitle?: string): KnownSource | null {
  const code = subject.code.toUpperCase();
  const name = subject.name.toLowerCase();
  const topic = (topicTitle ?? "").toLowerCase();
  if (code.includes("CSE101") || name.includes("python")) {
    return { channel: "CodeWithHarry", why: "Your tried-and-tested source for Python — this is the channel your revision plan was built on." };
  }
  if (code.includes("CSE102") || name.includes("web")) {
    return { channel: "Apna College", why: "Your own playlist source for Web Dev — HTML, CSS, Flexbox/Grid and JavaScript were all planned from here." };
  }
  if (code.includes("ECE") || name.includes("electronic") || name.includes("digital logic")) {
    return { channel: "Neso Academy", why: "Your own source for Electronics — Boolean algebra, number systems, K-map and flip-flops were all planned from here." };
  }
  if (code.includes("MAT") || name.includes("math") || name.includes("probability") || name.includes("statistics") || name.includes("algebra")) {
    if (LINEAR_ALGEBRA_WORDS.some((w) => topic.includes(w))) {
      return { channel: "3Blue1Brown", why: "Your own source for understanding Linear Algebra visually — the Essence of Linear Algebra series." };
    }
    return { channel: "NPTEL", why: "Your own lecture source for Probability and Statistics." };
  }
  return null;
}
function youtubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

type PreppoMsg = { role: "user" | "preppo"; question?: string; answer?: string; steps?: string[]; example?: string; examTip?: string };

function LearnHubView({ data, today, onGoSubjects }: { data: State; today: string; onGoSubjects?: () => void }) {
  void today;
  if (data.subjects.length === 0) {
    return (
      <div className="glass mt-8 rounded-[24px] p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]"><MonitorPlay size={22} /></div>
        <h1 className="mt-4 text-xl font-extrabold">Learn Hub</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--dim)]">Add a subject first — video lessons, handwritten notes, doubts and last-minute prep are all filed under your subjects and topics.</p>
        {onGoSubjects && <button type="button" onClick={onGoSubjects} className="btn-glow mt-5 min-h-11 rounded-full bg-[var(--accent)] px-6 text-sm font-medium text-[var(--accent-ink)]">Go to Subjects</button>}
      </div>
    );
  }
  return (
    <div>
      <section className="px-2 pb-2 pt-8 text-center sm:pt-14">
        <h1 className="mx-auto max-w-2xl text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">All your study material. One place.</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-[var(--dim)]">Pick a topic and get its video pick plus notes from your own material in the Topic Guide — alongside a recommended video source for every topic, photos of your handwritten notes, the most repeated PYQ questions, Ask Preppo for any doubt, and last-minute prep before the exam.</p>
      </section>
      <AskPreppoCard data={data} />
      <TopicGuideSection data={data} />
      <VideoLessonsSection data={data} />
      <HandwrittenNotesSection data={data} />
      <RepeatedQuestionsSection data={data} />
      <LastMinutePrepSection data={data} />
    </div>
  );
}

function AskPreppoCard({ data }: { data: State }) {
  const [subjectSel, setSubjectSel] = useState<string>("");
  const effSubject = subjectSel === "" ? null : Number(subjectSel);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [chat, setChat] = useState<PreppoMsg[]>([]);
  const ask = useMutation({
    mutationFn: (q: string) => api.askPreppo({ question: q, subjectId: effSubject }),
    onSuccess: (r, q) => setChat((c) => [...c, { role: "preppo", question: q, answer: r.answer, steps: r.steps, example: r.example, examTip: r.examTip }]),
    onError: (e) => setError(e.message),
  });
  return (
    <section aria-label="Ask Preppo" className="card mt-8 p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Sparkles size={20} aria-hidden className="text-[var(--accent)]" /> Ask Preppo</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Any doubt at all — a concept, a formula, a program, or "how will this come in the exam" — ask Preppo. You'll get a step-by-step explanation, with a worked example and an exam tip. Pick a subject and the answer comes in the context of your syllabus and saved notes.</p>
      {chat.length > 0 && (
        <ul className="mt-5 space-y-4" aria-live="polite">
          {chat.map((m, i) => m.role === "user" ? (
            <li key={i} className="flex justify-end"><div className="max-w-[85%] rounded-[18px] bg-[var(--accent)] px-4 py-3 text-white"><p className="whitespace-pre-wrap text-sm leading-relaxed">{m.question}</p></div></li>
          ) : (
            <li key={i} className="rounded-[18px] bg-[var(--bg)] px-4 py-4 sm:px-5">
              <span className="inline-block rounded-md bg-[var(--accent)]/10 px-2 py-0.5 text-[11px] font-bold text-[var(--accent)]">Preppo</span>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{m.answer}</p>
              {m.steps && m.steps.length > 0 && (
                <div className="mt-3">
                  <h3 className="text-[13px] font-semibold tracking-tight">Step by step</h3>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-[var(--dim)]">
                    {m.steps.map((s, j) => <li key={j}>{s}</li>)}
                  </ol>
                </div>
              )}
              {m.example && m.example.trim() && (
                <div className="mt-3">
                  <h3 className="text-[13px] font-semibold tracking-tight">Example</h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[var(--dim)]">{m.example}</p>
                </div>
              )}
              {m.examTip && m.examTip.trim() && <p className="mt-3 rounded-[12px] bg-[var(--surface)] px-3.5 py-2.5 text-[13px] leading-relaxed ring-1 ring-[var(--border)]"><span className="font-semibold">Exam tip: </span>{m.examTip}</p>}
            </li>
          ))}
        </ul>
      )}
      {ask.isPending && <p className="mt-4 text-sm text-[var(--dim)]">Preppo is thinking…</p>}
      <form
        className="mt-5 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const q = text.trim();
          if (!q) { setError("Write your doubt first."); return; }
          setError("");
          setChat((c) => [...c, { role: "user", question: q }]);
          setText("");
          ask.mutate(q);
        }}
      >
        <label className="block">
          <span className="sr-only">Subject for this doubt (optional)</span>
          <select aria-label="Subject for this doubt (optional)" value={subjectSel} onChange={(e) => setSubjectSel(e.target.value)} className="min-h-12 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 text-sm">
            <option value="">Any subject</option>
            {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </select>
        </label>
        <label className="block min-w-52 flex-1">
          <span className="sr-only">Your doubt</span>
          <input {...FIELDS.askPreppo.question} type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Explain recursion — what is a base case?" aria-label="Your doubt" className="min-h-12 w-full rounded-full bg-[var(--bg)] px-5 text-[15px]" />
        </label>
        <button type="submit" disabled={ask.isPending} className="btn-glow min-h-12 rounded-full bg-[var(--accent)] px-6 text-sm font-bold text-white disabled:opacity-60">Ask Preppo</button>
      </form>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}

type TopicGuide = ApiResponse<typeof api, "getTopicGuide">;

function TopicGuideSection({ data }: { data: State }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [subjectSel, setSubjectSel] = useState<string>("");
  const effSubject = subjectSel === "" ? (data.subjects[0]?.id ?? null) : Number(subjectSel);
  const subject = data.subjects.find((s) => s.id === effSubject) ?? null;
  const subjectTopics = data.topics.filter((t) => t.subjectId === effSubject);
  const [topicSel, setTopicSel] = useState<string>("");
  const effTopic = topicSel === "" ? (subjectTopics[0]?.id ?? null) : Number(topicSel);
  const topic = subjectTopics.find((t) => t.id === effTopic) ?? null;
  const [guide, setGuide] = useState<TopicGuide | null>(null);
  const [error, setError] = useState("");
  const build = useMutation({
    mutationFn: () => api.getTopicGuide({ subjectId: effSubject ?? 0, topicId: effTopic ?? 0 }),
    onSuccess: (r) => { setGuide(r); setError(""); },
    onError: (e) => setError(e.message),
  });
  const savePick = useMutation({
    mutationFn: (v: { topicId: number; title: string; url: string }) => api.addVideoLesson({ subjectId: effSubject ?? 0, topicId: v.topicId, title: v.title, url: v.url, note: "PrepPilot pick" }),
    onSuccess: () => invalidate(),
    onError: (e) => setError(e.message),
  });
  const src = subject && topic ? knownSourceFor(subject, topic.title) : null;
  const savedForGuideTopic = guide ? data.videoLessons.filter((v) => v.topicId === guide.topicId) : [];
  const pickSaved = guide?.pick.found ? savedForGuideTopic.some((v) => v.url === guide.pick.url) : false;
  return (
    <section aria-label="Topic Guide" className="card mt-4 p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><BookOpen size={20} aria-hidden className="text-[var(--accent)]" /> Topic Guide</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Pick one topic and get everything for it in one place: the PrepPilot video pick and YouTube search for that topic, plus study notes — a summary, key points, formulas and a worked example — built only from your own saved sources, questions and formula sheet. Anything your material doesn't cover is labelled "Not in your material" instead of being made up.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Subject</span>
          <select aria-label="Subject for topic guide" value={effSubject ?? ""} onChange={(e) => { setSubjectSel(e.target.value); setTopicSel(""); setGuide(null); setError(""); }} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
            {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Topic</span>
          <select aria-label="Topic for topic guide" value={effTopic ?? ""} onChange={(e) => { setTopicSel(e.target.value); setGuide(null); setError(""); }} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
            {subjectTopics.map((t) => <option key={t.id} value={t.id}>{t.unit ? `${t.unit} — ` : ""}{t.title}</option>)}
          </select>
        </label>
      </div>
      {subjectTopics.length === 0 ? (
        <p className="mt-4 rounded-[14px] bg-[var(--bg)] px-4 py-3 text-sm text-[var(--dim)]">This subject has no topics yet — add topics from the syllabus in the Subjects tab, then pick one here.</p>
      ) : (
        <button type="button" disabled={build.isPending || effTopic === null} onClick={() => { setError(""); build.mutate(); }} className="btn-glow mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)] disabled:opacity-60"><BookOpen size={15} aria-hidden />{build.isPending ? "Building your guide…" : "Build topic guide"}</button>
      )}
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {guide && topic && subject && (
        <div className="mt-6 space-y-6">
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight">Watch — {guide.topicTitle}</h3>
            {guide.pick.found ? (
              <div className="mt-2.5">
                <div className="aspect-video w-full overflow-hidden rounded-[14px] bg-black">
                  <iframe src={guide.pick.embedUrl} title={guide.pick.title} className="h-full w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" />
                </div>
                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
                  <p className="min-w-0 flex-1 text-[13px] leading-relaxed"><span className="font-semibold">PrepPilot pick · {guide.pick.channel}: </span>{guide.pick.title}</p>
                  <a href={guide.pick.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--accent)]">Watch on YouTube <ExternalLink size={13} aria-hidden className="shrink-0" /></a>
                  {pickSaved ? (
                    <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--go)]"><Check size={14} aria-hidden /> Saved</span>
                  ) : (
                    <button type="button" disabled={savePick.isPending} onClick={() => savePick.mutate({ topicId: guide.topicId, title: guide.pick.title, url: guide.pick.url })} aria-label={`Save PrepPilot's pick for "${guide.topicTitle}" to my videos`} className="btn-glow inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 text-[13px] font-bold text-[var(--on-accent)] disabled:opacity-60"><Plus size={14} aria-hidden /> Save this video</button>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-2.5 rounded-[12px] bg-[var(--bg)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--dim)]">There's no verified PrepPilot pick for this topic yet — use the search below to browse this topic's videos on YouTube{src ? ` on ${src.channel}` : ""} and save the best one in Video lessons.</p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a href={youtubeSearchUrl(src ? `${guide.topicTitle} ${src.channel}` : `${guide.topicTitle} ${subject.name}`)} target="_blank" rel="noreferrer" aria-label={`Search YouTube for "${guide.topicTitle}"${src ? ` on ${src.channel}` : ""}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] px-4 text-[13px] font-semibold"><Search size={14} aria-hidden /> Search YouTube for this topic</a>
              {src && <span className="text-[13px] text-[var(--dim)]">Recommended source: <span className="font-semibold text-[var(--text)]">{src.channel}</span></span>}
            </div>
            {savedForGuideTopic.length > 0 && (
              <ul className="mt-3 space-y-2">
                {savedForGuideTopic.map((v) => (
                  <li key={v.id} className="rounded-[14px] bg-[var(--bg)] px-4 py-3">
                    <a href={v.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold leading-snug text-[var(--accent)]">{v.title}<ExternalLink size={13} aria-hidden className="shrink-0" /></a>
                    {v.note && <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--dim)]">{v.note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight">Notes — from your own material</h3>
            {!guide.hasMaterial ? (
              <div className="glass border-dashed mt-2.5 rounded-[14px] px-4 py-4">
                <p className="text-sm font-semibold">Not in your material yet</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">You haven't saved any sources, practice questions or formulas for this topic, so there are no notes to build. Add your notes for this topic in the Sources tab, or save questions and formulas for it — then build the guide again.</p>
              </div>
            ) : !guide.covered ? (
              <div className="glass border-dashed mt-2.5 rounded-[14px] px-4 py-4">
                <p className="text-sm font-semibold">Not in your material</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">Your saved material for {subject.code} — {guide.sourceTitles.length} source{guide.sourceTitles.length === 1 ? "" : "s"}, {guide.questionCount} question{guide.questionCount === 1 ? "" : "s"} and {guide.formulaCount} formula{guide.formulaCount === 1 ? "" : "s"} checked — doesn't cover "{guide.topicTitle}", so no notes are shown rather than invented ones. Add notes on this topic in the Sources tab and build again.</p>
                {guide.formulas.length > 0 && (
                  <div className="mt-3">
                    <h4 className="text-[13px] font-semibold tracking-tight">Formulas you filed under this topic</h4>
                    <ul className="mt-1.5 space-y-1.5">
                      {guide.formulas.map((f, i) => (
                        <li key={i} className="rounded-[10px] bg-[var(--bg)] px-3 py-2 text-sm leading-relaxed"><span className="font-semibold">{f.title}: </span><span className="font-mono text-[13px]">{f.formula}</span>{f.note && <span className="text-[var(--dim)]"> — {f.note}</span>}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2.5 space-y-4">
                <div>
                  <h4 className="text-[13px] font-semibold tracking-tight">Summary</h4>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{guide.summary}</p>
                </div>
                {guide.keyPoints.length > 0 && (
                  <div>
                    <h4 className="text-[13px] font-semibold tracking-tight">Key points</h4>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-relaxed">
                      {guide.keyPoints.map((k, i) => <li key={i}>{k}</li>)}
                    </ul>
                  </div>
                )}
                <div>
                  <h4 className="text-[13px] font-semibold tracking-tight">Formulas</h4>
                  {guide.formulas.length > 0 ? (
                    <ul className="mt-1.5 space-y-1.5">
                      {guide.formulas.map((f, i) => (
                        <li key={i} className="rounded-[10px] bg-[var(--bg)] px-3 py-2 text-sm leading-relaxed"><span className="font-semibold">{f.title}: </span><span className="font-mono text-[13px]">{f.formula}</span>{f.note && <span className="text-[var(--dim)]"> — {f.note}</span>}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">Not in your material — no formulas for this topic on your formula sheet yet.</p>
                  )}
                </div>
                <div>
                  <h4 className="text-[13px] font-semibold tracking-tight">Worked example</h4>
                  {guide.example.trim() ? (
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{guide.example}</p>
                  ) : (
                    <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">Not in your material — your saved notes for this topic don't include a worked example.</p>
                  )}
                </div>
                <p className="text-[13px] leading-relaxed text-[var(--dim)]">Built only from your saved material: {guide.sourceTitles.length > 0 ? <>sources — {guide.sourceTitles.join(", ")}; </> : null}{guide.questionCount} practice question{guide.questionCount === 1 ? "" : "s"} and {guide.formulaCount} formula{guide.formulaCount === 1 ? "" : "s"} for this topic.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function VideoLessonsSection({ data }: { data: State }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [subjectSel, setSubjectSel] = useState<string>("");
  const effSubject = subjectSel === "" ? (data.subjects[0]?.id ?? null) : Number(subjectSel);
  const subject = data.subjects.find((s) => s.id === effSubject) ?? null;
  const subjectTopics = data.topics.filter((t) => t.subjectId === effSubject);
  const savedForTopic = (topicId: number) => data.videoLessons.filter((v) => v.topicId === topicId);
  const generalSaved = data.videoLessons.filter((v) => v.subjectId === effSubject && v.topicId === null);
  const [topicSel, setTopicSel] = useState<string>("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [listError, setListError] = useState("");
  const add = useMutation({
    mutationFn: () => api.addVideoLesson({ subjectId: effSubject ?? 0, topicId: topicSel === "" ? null : Number(topicSel), title, url, note }),
    onSuccess: () => { setTitle(""); setUrl(""); setNote(""); setTopicSel(""); setSavedNote("Video saved — it will always be here with this topic."); invalidate(); },
    onError: (e) => setFormError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteVideoLesson({ id }),
    onSuccess: () => { setConfirmingId(null); invalidate(); },
    onError: (e) => setListError(e.message),
  });
  const setWatched = useMutation({
    mutationFn: (v: { id: number; watched: boolean }) => api.setVideoWatched(v),
    onSuccess: () => invalidate(),
    onError: (e) => setListError(e.message),
  });
  type VideoPick = { found: boolean; videoId: string; title: string; channel: string; url: string; embedUrl: string; startSeconds: number };
  const [picks, setPicks] = useState<Record<number, VideoPick | "loading" | "error">>({});
  const loadPick = async (topicId: number) => {
    setPicks((p) => ({ ...p, [topicId]: "loading" }));
    try {
      const r = await api.getBestVideoPick({ subjectId: effSubject ?? 0, topicId });
      setPicks((p) => ({ ...p, [topicId]: r }));
    } catch {
      setPicks((p) => ({ ...p, [topicId]: "error" }));
    }
  };
  const savePick = useMutation({
    mutationFn: (v: { topicId: number; title: string; url: string }) => api.addVideoLesson({ subjectId: effSubject ?? 0, topicId: v.topicId, title: v.title, url: v.url, note: "PrepPilot pick" }),
    onSuccess: () => invalidate(),
    onError: (e) => setListError(e.message),
  });
  const watchedCount = data.videoLessons.filter((v) => v.watched).length;
  const renderSaved = (v: State["videoLessons"][number]) => (
    <li key={v.id} className="flex items-start gap-3 rounded-[14px] bg-[var(--bg)] px-4 py-3">
      <button type="button" role="checkbox" aria-checked={v.watched} aria-label={v.watched ? `Mark "${v.title}" as not watched` : `Mark "${v.title}" as watched`} onClick={() => setWatched.mutate({ id: v.id, watched: !v.watched })} className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ring-1 ${v.watched ? "bg-[var(--go)] text-white ring-[var(--go)]" : "bg-[var(--surface)] ring-[var(--border)]"}`}>{v.watched && <Check size={14} aria-hidden />}</button>
      <div className="min-w-0 flex-1">
        <a href={v.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold leading-snug text-[var(--accent)]">{v.title}<ExternalLink size={13} aria-hidden className="shrink-0" /></a>
        {v.note && <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--dim)]">{v.note}</p>}
      </div>
      {confirmingId === v.id ? (
        <span className="inline-flex shrink-0 items-center gap-1.5">
          <button type="button" disabled={remove.isPending} aria-label={`Confirm delete video "${v.title}"`} onClick={() => remove.mutate(v.id)} className="min-h-9 rounded-full bg-red-600 px-3 text-[13px] font-bold text-white disabled:opacity-60">Delete</button>
          <button type="button" aria-label={`Keep video "${v.title}"`} onClick={() => setConfirmingId(null)} className="min-h-9 rounded-full border border-[var(--border)] px-3 text-[13px] font-semibold">Keep</button>
        </span>
      ) : (
        <button type="button" disabled={remove.isPending} aria-label={`Delete video "${v.title}"`} onClick={() => setConfirmingId(v.id)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--dim)] disabled:opacity-50"><Trash2 size={15} aria-hidden /></button>
      )}
    </li>
  );
  return (
    <section aria-label="Video lessons" className="card mt-4 p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><MonitorPlay size={20} aria-hidden className="text-[var(--accent)]" /> Video lessons</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Your recommended source for every topic — the same channels your revision plan was built on. For many topics PrepPilot also gives one specific verified video pick, which plays right here. Where there's no pick, the search button simply opens a YouTube search — PrepPilot recommends the channel, but you choose the best video yourself; save the link of the one that feels right and you won't have to hunt for it again. {data.videoLessons.length > 0 && <>{watchedCount} of {data.videoLessons.length} saved videos watched.</>}</p>
      <label className="mt-4 block max-w-xs">
        <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Subject</span>
        <select aria-label="Subject for video lessons" value={effSubject ?? ""} onChange={(e) => { setSubjectSel(e.target.value); setTopicSel(""); }} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
          {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
        </select>
      </label>
      {subject && (
        <div className="mt-4">
          {subjectTopics.length === 0 ? (
            <p className="rounded-[14px] bg-[var(--bg)] px-4 py-3 text-sm text-[var(--dim)]">This subject has no topics yet — add topics from the syllabus in the Subjects tab, and every topic will get a recommended video source here.</p>
          ) : (
            <ul className="space-y-2">
              {subjectTopics.map((t) => {
                const src = knownSourceFor(subject, t.title);
                const saved = savedForTopic(t.id);
                const pick = picks[t.id];
                return (
                  <li key={t.id} className="rounded-[16px] bg-[var(--bg)] px-4 py-3.5">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug">{t.unit ? <span className="text-[var(--dim)]">{t.unit} · </span> : null}{t.title}</p>
                        {src ? (
                          <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]"><span className="font-semibold text-[var(--text)]">Recommended: {src.channel}</span> — {src.why}</p>
                        ) : (
                          <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">No fixed source is set for this subject — search by the topic name, pick the best video and save it below.</p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={pick === "loading"} onClick={() => void loadPick(t.id)} aria-label={`Show PrepPilot's video pick for "${t.title}"`} className="btn-glow inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-[13px] font-bold text-white disabled:opacity-60"><Play size={14} aria-hidden /> {pick === "loading" ? "Loading…" : "PrepPilot pick"}</button>
                        <a href={youtubeSearchUrl(src ? `${t.title} ${src.channel}` : `${t.title} ${subject.name}`)} target="_blank" rel="noreferrer" aria-label={`Search YouTube for "${t.title}"${src ? ` on ${src.channel}` : ""}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] px-4 text-[13px] font-semibold"><Search size={14} aria-hidden /> Search YouTube for this topic</a>
                      </div>
                    </div>
                    {pick === "error" && <p className="mt-3 text-sm text-red-600 dark:text-red-400">The pick couldn't load — try again, or find a video via search.</p>}
                    {pick && typeof pick === "object" && !pick.found && (
                      <p className="mt-3 rounded-[12px] bg-[var(--surface)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--dim)]">There's no verified PrepPilot pick for this topic yet. Use the search button above to browse this topic's videos on YouTube — save the best one below.</p>
                    )}
                    {pick && typeof pick === "object" && pick.found && (
                      <div className="mt-3">
                        <div className="aspect-video w-full overflow-hidden rounded-[14px] bg-black">
                          <iframe src={pick.embedUrl} title={pick.title} className="h-full w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" />
                        </div>
                        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
                          <p className="min-w-0 flex-1 text-[13px] leading-relaxed"><span className="font-semibold">PrepPilot pick · {pick.channel}: </span>{pick.title}</p>
                          <a href={pick.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--accent)]">Watch on YouTube <ExternalLink size={13} aria-hidden className="shrink-0" /></a>
                          {saved.some((v) => v.url === pick.url) ? (
                            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--go)]"><Check size={14} aria-hidden /> Saved</span>
                          ) : (
                            <button type="button" disabled={savePick.isPending} onClick={() => savePick.mutate({ topicId: t.id, title: pick.title, url: pick.url })} aria-label={`Save PrepPilot's pick for "${t.title}" to my videos`} className="btn-glow inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 text-[13px] font-bold text-white disabled:opacity-60"><Plus size={14} aria-hidden /> Save this video</button>
                          )}
                        </div>
                      </div>
                    )}
                    {saved.length > 0 && <ul className="mt-3 space-y-2">{saved.map(renderSaved)}</ul>}
                  </li>
                );
              })}
            </ul>
          )}
          {generalSaved.length > 0 && (
            <div className="mt-4">
              <h3 className="text-[15px] font-semibold tracking-tight">Saved for the whole subject</h3>
              <ul className="mt-2 space-y-2">{generalSaved.map(renderSaved)}</ul>
            </div>
          )}
          {listError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{listError}</p>}
        </div>
      )}
      <form
        aria-label="Save a video lesson"
        className="mt-6 rounded-[16px] bg-[var(--bg)] p-4 sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (effSubject === null) { setFormError("Add a subject first."); return; }
          if (!title.trim()) { setFormError("Write the video's title — like “Python OOP in one shot”."); return; }
          if (!/^https?:\/\/\S+$/i.test(url.trim())) { setFormError("Paste a valid video link (starting with http:// or https://)."); return; }
          setFormError(""); setSavedNote("");
          add.mutate();
        }}
      >
        <h3 className="text-[15px] font-semibold tracking-tight">Save a video you found</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">Save the link of the video that looks best from your search — it will be attached to the topic.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Topic (optional)</span>
            <select aria-label="Topic for this video (optional)" value={topicSel} onChange={(e) => setTopicSel(e.target.value)} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
              <option value="">Whole subject</option>
              {subjectTopics.map((t) => <option key={t.id} value={t.id}>{t.unit ? `${t.unit} — ` : ""}{t.title}</option>)}
            </select>
          </label>
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Title</span>
            <input {...FIELDS.addVideoLesson.title} type="text" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Video title" placeholder="e.g. K-Map in one video — Neso" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm" />
          </label>
        </div>
        <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Video link</span>
          <input {...FIELDS.addVideoLesson.url} type="url" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Video link" placeholder="https://www.youtube.com/watch?v=…" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm" />
        </label>
        <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Note (optional)</span>
          <input {...FIELDS.addVideoLesson.note} type="text" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Video note (optional)" placeholder="e.g. Only the first 40 minutes are enough" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm" />
        </label>
        <button type="submit" disabled={add.isPending} className="btn-glow mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-60"><Plus size={15} aria-hidden />{add.isPending ? "Saving…" : "Save video"}</button>
        {savedNote && <p className="mt-3 text-sm text-[var(--go)]">{savedNote}</p>}
        {formError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{formError}</p>}
      </form>
    </section>
  );
}

function HandwrittenNotesSection({ data }: { data: State }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [subjectSel, setSubjectSel] = useState<string>("");
  const effSubject = subjectSel === "" ? (data.subjects[0]?.id ?? null) : Number(subjectSel);
  const [topicSel, setTopicSel] = useState<string>("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [filterSubject, setFilterSubject] = useState<string>("");
  const subjectTopics = data.topics.filter((t) => t.subjectId === effSubject);
  const visible = data.handwrittenNotes.filter((n) => filterSubject === "" || n.subjectId === Number(filterSubject));
  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a photo first.");
      if (file.size > 10 * 1024 * 1024) throw new Error("The photo is bigger than 10 MB — use a smaller one.");
      const { dataBase64, mimeType } = await fileToBase64(file);
      return api.addHandwrittenNote({ subjectId: effSubject ?? 0, topicId: topicSel === "" ? null : Number(topicSel), title, dataBase64, mimeType });
    },
    onSuccess: () => { setTitle(""); setFile(null); setTopicSel(""); setSavedNote("Handwritten notes saved — they'll be right here now, no more hunting through your phone gallery."); invalidate(); },
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteHandwrittenNote({ id }),
    onSuccess: () => { setConfirmingId(null); invalidate(); },
    onError: (e) => setError(e.message),
  });
  return (
    <section aria-label="Handwritten notes" className="card mt-4 p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><NotebookPen size={20} aria-hidden className="text-[var(--accent)]" /> Handwritten notes</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Save a photo of your handwritten notes here — filed under a subject and topic. Before the exam you won't have to scroll your gallery; all your handwritten material will be in one place.</p>
      <form
        aria-label="Upload handwritten notes"
        className="mt-5 rounded-[16px] bg-[var(--bg)] p-4 sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (effSubject === null) { setError("Add a subject first."); return; }
          if (!title.trim()) { setError("Give the notes a title — like “Unit 2 — Functions, page 1-2”."); return; }
          if (!file) { setError("Choose a photo of your notes first."); return; }
          setError(""); setSavedNote("");
          upload.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Subject</span>
            <select aria-label="Subject for handwritten notes" value={effSubject ?? ""} onChange={(e) => { setSubjectSel(e.target.value); setTopicSel(""); }} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
              {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
          </label>
          <label className="block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Topic (optional)</span>
            <select aria-label="Topic for handwritten notes (optional)" value={topicSel} onChange={(e) => setTopicSel(e.target.value)} className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
              <option value="">Whole subject</option>
              {subjectTopics.map((t) => <option key={t.id} value={t.id}>{t.unit ? `${t.unit} — ` : ""}{t.title}</option>)}
            </select>
          </label>
        </div>
        <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Title</span>
          <input {...FIELDS.addHandwrittenNote.title} type="text" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Handwritten notes title" placeholder="e.g. K-Map tricks — my notes" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm" />
        </label>
        <label className="mt-3 block"><span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Photo of your notes</span>
          <span className="flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm text-[var(--dim)]">
            <ImagePlus size={16} aria-hidden className="shrink-0" />
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="Choose a photo of your handwritten notes" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="min-w-0 flex-1 text-sm" />
          </span>
          {file && <span className="mt-1 block text-[13px] text-[var(--dim)]">{file.name} · {(file.size / 1024).toFixed(0)} KB</span>}
        </label>
        <button type="submit" disabled={upload.isPending} className="btn-glow mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-60"><Upload size={15} aria-hidden />{upload.isPending ? "Uploading…" : "Save notes photo"}</button>
        {savedNote && <p className="mt-3 text-sm text-[var(--go)]">{savedNote}</p>}
        {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
      </form>
      {data.handwrittenNotes.length > 0 && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold tracking-tight">Your handwritten notes ({visible.length})</h3>
            <label className="block">
              <span className="sr-only">Filter handwritten notes by subject</span>
              <select aria-label="Filter handwritten notes by subject" value={filterSubject} onChange={(e) => setFilterSubject(e.target.value)} className="min-h-10 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 text-[13px]">
                <option value="">All subjects</option>
                {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </select>
            </label>
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {visible.map((n) => {
              const topic = n.topicId !== null ? data.topics.find((t) => t.id === n.topicId) : undefined;
              const viewing = viewingId === n.id;
              return (
                <li key={n.id} className="overflow-hidden rounded-[16px] bg-[var(--bg)]">
                  <button type="button" onClick={() => setViewingId(viewing ? null : n.id)} aria-expanded={viewing} aria-label={viewing ? `Close "${n.title}"` : `View "${n.title}" full size`} className="block w-full">
                    <img src={n.imageUrl} alt={`Handwritten notes: ${n.title}`} className={`w-full object-cover ${viewing ? "max-h-[480px] object-contain" : "h-32"}`} loading="lazy" />
                  </button>
                  <div className="px-3 py-2.5">
                    <p className="text-[13px] font-semibold leading-snug">{n.title}</p>
                    <p className="mt-0.5 text-xs text-[var(--dim)]">{subjectCode(data, n.subjectId)}{topic ? ` · ${topic.title}` : ""}</p>
                    <div className="mt-1.5 flex items-center gap-1">
                      <button type="button" onClick={() => setViewingId(viewing ? null : n.id)} aria-label={viewing ? `Close "${n.title}"` : `View "${n.title}"`} className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-[var(--accent)]"><Eye size={13} aria-hidden />{viewing ? "Close" : "View"}</button>
                      {confirmingId === n.id ? (
                        <span className="inline-flex items-center gap-1">
                          <button type="button" disabled={remove.isPending} aria-label={`Confirm delete "${n.title}"`} onClick={() => remove.mutate(n.id)} className="min-h-8 rounded-full bg-red-600 px-2.5 text-xs font-bold text-white disabled:opacity-60">Delete</button>
                          <button type="button" aria-label={`Keep "${n.title}"`} onClick={() => setConfirmingId(null)} className="min-h-8 rounded-full border border-[var(--border)] px-2.5 text-xs font-semibold">Keep</button>
                        </span>
                      ) : (
                        <button type="button" disabled={remove.isPending} aria-label={`Delete "${n.title}"`} onClick={() => setConfirmingId(n.id)} className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--dim)] disabled:opacity-50"><Trash2 size={14} aria-hidden /></button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function RepeatedQuestionsSection({ data }: { data: State }) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const [subjectSel, setSubjectSel] = useState<string>("");
  const effSubject = subjectSel === "" ? (data.subjects[0]?.id ?? null) : Number(subjectSel);
  const [analysis, setAnalysis] = useState<{ repeated: { question: string; appearances: number; note: string }[]; papersUsed: number } | null>(null);
  const [analysisError, setAnalysisError] = useState("");
  const [stepError, setStepError] = useState("");
  const analyze = useMutation({
    mutationFn: () => api.analyzeRepeatedQuestions({ subjectId: effSubject ?? 0 }),
    onSuccess: (r) => { setAnalysis(r); setAnalysisError(""); },
    onError: (e) => setAnalysisError(e.message),
  });
  const setTimes = useMutation({
    mutationFn: (v: { id: number; timesAsked: number }) => api.setQuestionTimesAsked(v),
    onSuccess: () => invalidate(),
    onError: (e) => setStepError(e.message),
  });
  const subjectQuestions = data.questions.filter((q) => q.subjectId === effSubject).sort((a, b) => b.timesAsked - a.timesAsked || b.wrongCount - a.wrongCount);
  const repeated = subjectQuestions.filter((q) => q.timesAsked > 0);
  const subjectPyqs = data.pyqs.filter((p) => p.subjectId === effSubject);
  return (
    <section aria-label="Most repeated questions" className="card mt-4 p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Repeat size={20} aria-hidden className="text-[var(--accent)]" /> PYQ &amp; most repeated questions</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">The question that keeps coming back in PYQs is the one that earns the most marks. Here you can track repeated questions from your saved papers — you set the count yourself when a question shows up in a paper, and PrepPilot can also read your pasted PYQs and pull the repeats out for you.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Subject</span>
          <select aria-label="Subject for repeated questions" value={effSubject ?? ""} onChange={(e) => { setSubjectSel(e.target.value); setAnalysis(null); setAnalysisError(""); }} className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
            {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </select>
        </label>
        <button type="button" disabled={analyze.isPending || effSubject === null} onClick={() => analyze.mutate()} className="btn-glow inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-60"><Sparkles size={15} aria-hidden />{analyze.isPending ? "Reading your papers…" : "Find repeats in my PYQs"}</button>
      </div>
      <p className="mt-2 text-[13px] text-[var(--dim)]">{subjectPyqs.length} PYQ paper{subjectPyqs.length === 1 ? "" : "s"} saved for this subject ({subjectPyqs.filter((p) => p.kind === "note").length} with pasted questions). Papers are saved in the Dashboard's “Exam countdown & PYQ” section.</p>
      {analysisError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{analysisError}</p>}
      {analysis && (
        <div className="mt-4 rounded-[16px] bg-[var(--bg)] px-4 py-4">
          <h3 className="text-[15px] font-semibold tracking-tight">Repeated across your {analysis.papersUsed} pasted paper{analysis.papersUsed === 1 ? "" : "s"}</h3>
          {analysis.repeated.length === 0 ? (
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">No question repeats across these papers. Paste papers from more years and the pattern will get clearer.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {analysis.repeated.map((r, i) => (
                <li key={i} className="flex gap-3 text-sm leading-relaxed">
                  <span className="inline-flex h-6 shrink-0 items-center rounded-md bg-[var(--accent)]/10 px-2 text-xs font-bold text-[var(--accent)]">{r.appearances}×</span>
                  <span><span className="font-medium">{r.question}</span>{r.note && <span className="block text-[13px] text-[var(--dim)]">{r.note}</span>}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="mt-5">
        <h3 className="text-[15px] font-semibold tracking-tight">Most repeated — your count {repeated.length > 0 && `(${repeated.length})`}</h3>
        {subjectQuestions.length === 0 ? (
          <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">This subject has no practice questions yet — create questions from your topics in the Practice tab, then raise the count here for any that show up in a PYQ.</p>
        ) : repeated.length === 0 ? (
          <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">No question has a repeat count yet. Use + on your questions below to set the count when one shows up in a PYQ.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {repeated.map((q) => (
              <li key={q.id} className="flex items-start gap-3 rounded-[14px] bg-[var(--bg)] px-4 py-3">
                <span className="inline-flex h-7 shrink-0 items-center rounded-md bg-[var(--accent)] px-2.5 text-[13px] font-bold text-white">{q.timesAsked}× in PYQs</span>
                <p className="min-w-0 flex-1 text-sm font-medium leading-snug">{q.question}</p>
              </li>
            ))}
          </ul>
        )}
        {subjectQuestions.length > 0 && (
          <div className="mt-4">
            <h3 className="text-[15px] font-semibold tracking-tight">Set repeat counts</h3>
            <ul className="mt-2 space-y-2">
              {subjectQuestions.slice(0, 30).map((q) => (
                <li key={q.id} className="flex items-center gap-3 rounded-[14px] bg-[var(--bg)] px-4 py-2.5">
                  <p className="min-w-0 flex-1 truncate text-sm leading-snug" title={q.question}>{q.question}</p>
                  <span className="inline-flex shrink-0 items-center gap-1.5">
                    <button type="button" disabled={setTimes.isPending || q.timesAsked <= 0} aria-label={`One less PYQ appearance for: ${q.question}`} onClick={() => setTimes.mutate({ id: q.id, timesAsked: q.timesAsked - 1 })} className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] text-base font-bold disabled:opacity-40">−</button>
                    <span className="w-8 text-center text-sm font-bold" aria-label={`${q.timesAsked} times in PYQs`}>{q.timesAsked}×</span>
                    <button type="button" disabled={setTimes.isPending || q.timesAsked >= 50} aria-label={`One more PYQ appearance for: ${q.question}`} onClick={() => setTimes.mutate({ id: q.id, timesAsked: q.timesAsked + 1 })} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-base font-bold text-white disabled:opacity-40">+</button>
                  </span>
                </li>
              ))}
            </ul>
            {stepError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{stepError}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

type LastMinuteSheet = { overview: string; mustRevise: { title: string; why: string; minutes: number }[]; keyFormulas: string[]; rapidFire: { question: string; answer: string }[]; checklist: string[]; timePlan: string };

function LastMinutePrepSection({ data }: { data: State }) {
  const [subjectSel, setSubjectSel] = useState<string>("");
  const effSubject = subjectSel === "" ? (data.subjects[0]?.id ?? null) : Number(subjectSel);
  const subject = data.subjects.find((s) => s.id === effSubject) ?? null;
  const [sheet, setSheet] = useState<LastMinuteSheet | null>(null);
  const [openRapid, setOpenRapid] = useState<number | null>(null);
  const gen = useMutation({
    mutationFn: () => api.generateLastMinutePrep({ subjectId: effSubject ?? 0 }),
    onSuccess: (r) => { setSheet(r); setOpenRapid(null); },
    onError: () => { /* error shown from gen.error below */ },
  });
  const totalMinutes = sheet ? sheet.mustRevise.reduce((s, m) => s + m.minutes, 0) : 0;
  return (
    <section aria-label="Last minute prep" className="card mt-4 p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><Zap size={20} aria-hidden className="text-[var(--accent)]" /> Last minute prep</h2>
      <p className="mt-1 max-w-lg text-sm leading-relaxed text-[var(--dim)]">Exam close and time short? Pick a subject — PrepPilot builds a crash sheet from your own material: what to revise first (unfinished + weak + most repeated first), your saved formulas, rapid-fire questions and a timed plan. Nothing is invented from outside.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Subject</span>
          <select aria-label="Subject for last minute prep" value={effSubject ?? ""} onChange={(e) => { setSubjectSel(e.target.value); setSheet(null); }} className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
            {data.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
          </select>
        </label>
        <button type="button" disabled={gen.isPending || effSubject === null} onClick={() => gen.mutate()} className="btn-glow inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-60"><Zap size={15} aria-hidden />{gen.isPending ? "Building crash sheet…" : `Make my ${subject?.code ?? ""} crash sheet`}</button>
      </div>
      {gen.error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{gen.error.message}</p>}
      {sheet && (
        <div className="mt-6 space-y-6">
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{sheet.overview}</p>
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight">Revise in this order {totalMinutes > 0 && <span className="font-normal text-[var(--dim)]">· ~{totalMinutes} min total</span>}</h3>
            <ol className="mt-2 space-y-2">
              {sheet.mustRevise.map((m, i) => (
                <li key={i} className="flex gap-3 rounded-[14px] bg-[var(--bg)] px-4 py-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[13px] font-bold text-white">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug">{m.title} <span className="ml-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--dim)]"><Timer size={12} aria-hidden />{m.minutes} min</span></p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--dim)]">{m.why}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          {sheet.keyFormulas.length > 0 && (
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Key formulas — from your sheet</h3>
              <ul className="mt-2 space-y-1.5">
                {sheet.keyFormulas.map((f, i) => <li key={i} className="rounded-[12px] bg-[var(--bg)] px-4 py-2.5 font-mono text-[13px] leading-relaxed">{f}</li>)}
              </ul>
            </div>
          )}
          {sheet.rapidFire.length > 0 && (
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Rapid fire — test yourself</h3>
              <ul className="mt-2 space-y-2">
                {sheet.rapidFire.map((r, i) => {
                  const open = openRapid === i;
                  return (
                    <li key={i} className="overflow-hidden rounded-[14px] bg-[var(--bg)]">
                      <button type="button" aria-expanded={open} aria-label={`Rapid fire question: ${r.question}`} onClick={() => setOpenRapid(open ? null : i)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                        <span className="text-sm font-medium leading-snug">{r.question}</span>
                        <ChevronDown size={16} aria-hidden className={`shrink-0 text-[var(--dim)] transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
                      </button>
                      {open && <p className="whitespace-pre-wrap px-4 pb-3.5 text-sm leading-relaxed text-[var(--dim)]">{r.answer}</p>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {sheet.checklist.length > 0 && (
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Final-hours checklist</h3>
              <ul className="mt-2 space-y-1.5">
                {sheet.checklist.map((c, i) => <li key={i} className="flex gap-2.5 text-sm leading-relaxed"><Check size={16} aria-hidden className="mt-0.5 shrink-0 text-[var(--go)]" /><span>{c}</span></li>)}
              </ul>
            </div>
          )}
          <div className="rounded-[14px] bg-[var(--bg)] px-4 py-3.5">
            <h3 className="text-[15px] font-semibold tracking-tight">Time plan</h3>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[var(--dim)]">{sheet.timePlan}</p>
          </div>
        </div>
      )}
    </section>
  );
}
