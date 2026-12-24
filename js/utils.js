/* =========================================================
   UTILITIES, CONSTANTS, FORMATTERS & NORMALIZERS
   Layer 0 — Zero app-state dependencies.
   ========================================================= */

export const THEME_KEY  = "focusEventsTheme";
export const PRESET_KEY = "focusEventsPreset";
export const GLOW_KEY   = "focusEventsGlow";
export const DIM_KEY    = "focusEventsDim";
export const BG_KEY     = "focusEventsBgPreset";

export const PRESETS = ["cafe", "midnight", "forest", "rainy"];
export const BG_PRESETS = {
  cafe:    { url: "backgrounds/cafe.jpg",    label: "Warm café interior" },
  library: { url: "backgrounds/library.jpg", label: "Midnight study library" },
  forest:  { url: "backgrounds/forest.jpg",  label: "Forest cabin twilight" },
  rainy:   { url: "backgrounds/rainy.jpg",   label: "Rainy café window" },
  minimal: { url: "",                        label: "Minimal gradient" }
};
export const PRESET_TO_BG = { cafe: "cafe", midnight: "library", forest: "forest", rainy: "rainy" };

export const STREAK_MIN  = 25;   // minutes needed for a day to count toward the streak
export const SUBJ_COLORS = 8;

export const DEFAULT_TEMPLATES = [
  { name: "🍅 Pomodoro",     durationMin: 100, breakEnabled: true,  everyMin: 25, lenMin: 5 },
  { name: "📖 Deep work",    durationMin: 90,  breakEnabled: true,  everyMin: 45, lenMin: 10 },
  { name: "⚡ Quick review", durationMin: 15,  breakEnabled: false, everyMin: 45, lenMin: 5 }
];

/* ---------- Numbers & IDs ---------- */
export function clampInt(value, min, max, fallback) {
  let n = parseInt(value, 10);
  if (!Number.isFinite(n)) n = fallback;
  return Math.min(max, Math.max(min, n));
}

export function clampNum(v, min, max, fallback) {
  v = Number(v);
  if (!Number.isFinite(v)) v = fallback;
  return Math.min(max, Math.max(min, v));
}

export function nonNeg(x) {
  x = +x;
  return Number.isFinite(x) && x >= 0 ? x : 0;
}

export function newId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/* ---------- Dates & Time Formatting ---------- */
export function pad2(n) { return String(n).padStart(2, "0"); }
export function dateKey(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
export function parseKey(k) { const p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
export function todayKey() { return dateKey(new Date()); }
export function isDateKey(k) { return typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k); }

export function weekStart(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

export function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function fmt(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

export function fmtMinutes(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? (h + "h" + (m ? " " + m + "m" : "")) : (m + "m");
}

export function fmtDur(sec) {
  return fmtMinutes(Math.floor(sec / 60));
}

/* ---------- DOM & UI Helpers ---------- */
export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

export function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function toast(msg, kind, action) {
  const toastBox = document.getElementById("toasts");
  if (!toastBox) return;
  const t = document.createElement("div");
  t.className = "toast" + (kind ? " " + kind : "");
  const text = document.createElement("span");
  text.textContent = msg;
  t.appendChild(text);
  if (action) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = action.label;
    btn.addEventListener("click", function () {
      t.classList.add("out");
      setTimeout(function () { t.remove(); }, 380);
      action.fn();
    });
    t.appendChild(btn);
  }
  toastBox.appendChild(t);
  setTimeout(function () {
    t.classList.add("out");
    setTimeout(function () { t.remove(); }, 380);
  }, action ? 9000 : 6500);
}

/* ---------- Record Normalizers ---------- */
export function normTimer(t) {
  if (!t || typeof t !== "object") return null;
  if (["running", "break", "paused", "overtime"].indexOf(t.state) === -1) return null;
  function num(x) { x = +x; return Number.isFinite(x) && x >= 0 ? x : 0; }
  return {
    state: t.state,
    resumeTo: t.resumeTo === "break" ? "break" : t.resumeTo === "running" ? "running" : null,
    remaining: num(t.remaining),
    untilBreak: num(t.untilBreak),
    breakRemaining: num(t.breakRemaining),
    overtimeElapsed: num(t.overtimeElapsed),
    savedAt: typeof t.savedAt === "string" ? t.savedAt : null,
    sessionId: typeof t.sessionId === "string" ? t.sessionId : null
  };
}

export function normalize(r) {
  if (!r || typeof r !== "object" || !isDateKey(r.date)) return null;
  return {
    id: String(r.id || newId()),
    name: String(r.name || "Focus session").slice(0, 48),
    date: r.date,
    time: (typeof r.time === "string" && /^\d{2}:\d{2}$/.test(r.time)) ? r.time : "",
    durationMin: clampInt(r.durationMin, 1, 180, 45),
    breakEnabled: !!r.breakEnabled,
    everyMin: clampInt(r.everyMin, 1, 180, 45),
    lenMin: clampInt(r.lenMin, 1, 60, 5),
    status: r.status === "completed" ? "completed" : "planned",
    createdAt: r.createdAt || new Date().toISOString(),
    completedAt: r.completedAt || null,
    subjectId: (typeof r.subjectId === "string" && r.subjectId) ? r.subjectId : null,
    remindedFor: typeof r.remindedFor === "string" ? r.remindedFor : null,
    seriesId: (typeof r.seriesId === "string" && r.seriesId) ? r.seriesId : null,
    seriesLabel: typeof r.seriesLabel === "string" ? r.seriesLabel.slice(0, 60) : "",
    timer: normTimer(r.timer)
  };
}

export function normSubject(s) {
  if (!s || typeof s !== "object") return null;
  const name = String(s.name || "").trim().slice(0, 32);
  if (!name) return null;
  return {
    id: String(s.id || newId()),
    name: name,
    color: clampInt(s.color, 0, SUBJ_COLORS - 1, 0),
    archived: !!s.archived,
    createdAt: s.createdAt || new Date().toISOString()
  };
}

export function normSession(s) {
  if (!s || typeof s !== "object" || !isDateKey(s.date)) return null;
  return {
    id: String(s.id || newId()),
    eventId: s.eventId ? String(s.eventId) : null,
    subjectId: (typeof s.subjectId === "string" && s.subjectId) ? s.subjectId : null,
    date: s.date,
    startedAt: s.startedAt || null,
    endedAt: s.endedAt || null,
    focusedSec: nonNeg(s.focusedSec),
    breakSec: nonNeg(s.breakSec),
    overtimeSec: nonNeg(s.overtimeSec),
    completed: !!s.completed,
    estimated: !!s.estimated,
    note: typeof s.note === "string" ? s.note.slice(0, 500) : "",
    focus: clampInt(s.focus, 0, 5, 0)
  };
}

export function normExam(x) {
  if (!x || typeof x !== "object" || !isDateKey(x.date)) return null;
  const created = x.createdAt || new Date().toISOString();
  const t = +x.targetHours;
  return {
    id: String(x.id || newId()),
    subjectId: (typeof x.subjectId === "string" && x.subjectId) ? x.subjectId : null,
    title: String(x.title || "Exam").trim().slice(0, 40) || "Exam",
    date: x.date,
    time: (typeof x.time === "string" && /^\d{2}:\d{2}$/.test(x.time)) ? x.time : "",
    targetHours: Number.isFinite(t) && t > 0 ? Math.min(500, Math.round(t * 2) / 2) : 0,
    startDate: isDateKey(x.startDate) ? x.startDate : dateKey(new Date(created)),
    createdAt: created,
    remind: { prev: !!(x.remind && x.remind.prev), day: !!(x.remind && x.remind.day) }
  };
}

export function normTemplate(t) {
  if (!t || typeof t !== "object") return null;
  const name = String(t.name || "").trim().slice(0, 48);
  if (!name) return null;
  return {
    id: String(t.id || newId()),
    name: name,
    subjectId: (typeof t.subjectId === "string" && t.subjectId) ? t.subjectId : null,
    durationMin: clampInt(t.durationMin, 1, 180, 45),
    breakEnabled: !!t.breakEnabled,
    everyMin: clampInt(t.everyMin, 1, 180, 45),
    lenMin: clampInt(t.lenMin, 1, 60, 5),
    order: Number.isFinite(+t.order) ? +t.order : 0,
    createdAt: t.createdAt || new Date().toISOString()
  };
}
