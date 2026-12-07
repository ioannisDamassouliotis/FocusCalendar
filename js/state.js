/* =========================================================
   CENTRAL APPLICATION STATE & EVENT BUS
   Layer 1 — Single source of truth shared by all modules.
   Cross-feature UI refreshes subscribe via on()/emit() so
   feature modules stay decoupled with zero circular imports.
   ========================================================= */
import { todayKey } from "./utils.js";

export const events    = [];          // live timers on the desk (runtime state)
export const records   = new Map();   // every saved calendar event, by id
export const subjects  = new Map();   // subjects, by id
export const sessions  = new Map();   // studied sessions, by id
export const exams     = new Map();   // exams, by id
export const templates = new Map();   // quick-start templates, by id
export const stickers  = new Map();   // sticky notes, by id

export const settings = {
  dailyGoalMin: 0,
  backfillV2: false,
  notifyEnabled: false,
  remindLeadMin: 5,
  showExamStrip: true,
  askNotes: true,
  showQuickStart: true,
  templatesSeeded: false,
  bgPreset: "cafe",
  customBg: ""
};

const initToday = todayKey();
const initMonth = new Date();
initMonth.setDate(1);

export const ui = {
  selectedDate: initToday,
  currentToday: initToday,
  viewMonth: initMonth,
  stageEventId: null,
  focusEvent: null,
  statsRange: "week",
  lastStatsRender: 0,
  lastReminderCheck: 0,
  lastSubjectId: null,
  storageOk: true
};

/* ---------- Shared Query Helpers ---------- */
export function recordsOn(key) {
  const out = [];
  records.forEach(function (r) { if (r.date === key) out.push(r); });
  out.sort(function (a, b) {
    if (a.time && b.time) return a.time < b.time ? -1 : a.time > b.time ? 1 : 0;
    if (a.time) return -1;
    if (b.time) return 1;
    return (a.createdAt || "") < (b.createdAt || "") ? -1 : 1;
  });
  return out;
}

/* ---------- Lightweight Event Bus ---------- */
const listeners = new Map();

export function on(type, fn) {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
  return function () {
    const set = listeners.get(type);
    if (set) set.delete(fn);
  };
}

export function emit(type, payload) {
  const set = listeners.get(type);
  if (!set) return;
  set.forEach(function (fn) { fn(payload); });
}
