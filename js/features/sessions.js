/* =========================================================
   SUBJECTS, SESSIONS, SESSION NOTES & STUDY JOURNAL
   Layer 3
   ========================================================= */
import { records, subjects, sessions, settings, emit } from "../state.js";
import { saveTo, saveMany, removeFrom, saveSetting } from "../storage/db.js";
import {
  SUBJ_COLORS, newId, todayKey, dateKey, parseKey, fmtDur,
  normSubject, normSession, el, toast
} from "../utils.js";

export const NEW_SUBJECT = "__new__";

/* ---------- Subjects ---------- */
export function subjectOf(id) { return id ? subjects.get(id) || null : null; }
export function subjColor(s) { return s ? "var(--s" + s.color + ")" : "var(--s-none)"; }

export function nextSubjectColor() {
  const used = new Array(SUBJ_COLORS).fill(0);
  subjects.forEach(function (s) { if (!s.archived) used[s.color]++; });
  let best = 0;
  for (let i = 1; i < SUBJ_COLORS; i++) if (used[i] < used[best]) best = i;
  return best;
}

export function createSubject(name, color) {
  const s = normSubject({
    id: newId(),
    name: name,
    color: color == null ? nextSubjectColor() : color
  });
  if (!s) return null;
  subjects.set(s.id, s);
  saveTo("subjects", s);
  return s;
}

export function activeSubjects() {
  const out = [];
  subjects.forEach(function (s) { if (!s.archived) out.push(s); });
  out.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return out;
}

export function subjectsChanged() {
  emit("subjects:changed");
}

/* ---------- Sessions (Real Study Time) ---------- */
export function startSession(ev) {
  const now = new Date().toISOString();
  const s = {
    id: newId(),
    eventId: ev.id,
    subjectId: ev.rec.subjectId || null,
    date: todayKey(),
    startedAt: now,
    endedAt: now,
    focusedSec: 0,
    breakSec: 0,
    overtimeSec: 0,
    completed: false,
    estimated: false,
    note: "",
    focus: 0
  };
  sessions.set(s.id, s);
  ev.session = s;
}

export function closeSession(ev) {
  const s = ev.session;
  if (!s) return;
  ev.session = null;
  if (s.focusedSec + s.overtimeSec < 1) {
    sessions.delete(s.id);
    removeFrom("sessions", s.id);
  } else {
    s.endedAt = new Date().toISOString();
    saveTo("sessions", s);
  }
  emit("stats:refresh");
}

export function addTime(ev, key, sec) {
  if (ev.session) ev.session[key] += sec;
}

export function studiedByDay() {
  const m = {};
  sessions.forEach(function (s) { m[s.date] = (m[s.date] || 0) + s.focusedSec + s.overtimeSec; });
  return m;
}

export function backfillSessions() {
  if (settings.backfillV2) return;
  const have = {};
  sessions.forEach(function (s) { if (s.eventId) have[s.eventId] = true; });
  const added = [];
  records.forEach(function (r) {
    if (r.status !== "completed" || have[r.id]) return;
    const d = r.completedAt ? dateKey(new Date(r.completedAt)) : r.date;
    const s = normSession({
      id: newId(), eventId: r.id, subjectId: r.subjectId, date: d,
      startedAt: null, endedAt: r.completedAt, focusedSec: r.durationMin * 60,
      completed: true, estimated: true
    });
    sessions.set(s.id, s);
    added.push(s);
  });
  if (added.length) saveMany("sessions", added);
  saveSetting("backfillV2", true);
}

/* ---------- Session Notes & Study Journal ---------- */
const FOCUS_LABELS = ["", "Very distracted", "Distracted", "Okay", "Focused", "Deep focus"];
const JOURNAL_STEP = 15;

let noteOverlay, nText, nRating, nRateText, journalEl, askNotesToggle;
let noteSession = null, noteFocus = 0, journalLimit = JOURNAL_STEP;

function stars(n) { return n ? "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n) : ""; }
function sessionName(s) {
  const r = s.eventId ? records.get(s.eventId) : null;
  return r ? r.name : (s.estimated ? "Completed session" : "Study session");
}

function renderRating() {
  if (!nRating) return;
  nRating.textContent = "";
  for (let i = 1; i <= 5; i++) {
    const b = el("button", "rate-btn", String(i));
    b.type = "button";
    b.dataset.v = i;
    b.title = FOCUS_LABELS[i];
    b.setAttribute("aria-label", i + " — " + FOCUS_LABELS[i]);
    b.setAttribute("aria-pressed", i === noteFocus ? "true" : "false");
    nRating.appendChild(b);
  }
  if (nRateText) nRateText.textContent = noteFocus ? stars(noteFocus) + "  " + FOCUS_LABELS[noteFocus] : "";
}

export function openNoteDialog(s) {
  if (!noteOverlay) return;
  noteSession = s;
  noteFocus = s.focus || 0;
  nText.value = s.note || "";
  const info = document.getElementById("noteSession");
  info.textContent = "";
  const dot = el("span", "subj-dot");
  dot.style.setProperty("--c", subjColor(subjectOf(s.subjectId)));
  info.appendChild(dot);
  info.appendChild(document.createTextNode(
    sessionName(s) + " · " + fmtDur(s.focusedSec + s.overtimeSec) +
    " studied · " + parseKey(s.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })
  ));
  renderRating();
  noteOverlay.classList.add("open");
  setTimeout(function () { nText.focus(); }, 120);
}

function closeNoteDialog() {
  if (!noteOverlay) return;
  noteOverlay.classList.remove("open");
  noteSession = null;
}

export function maybeAskNote(s) {
  if (!settings.askNotes || !s || s.note || s.focus) return;
  if (s.focusedSec + s.overtimeSec < 60) return;
  const focusOverlay = document.getElementById("focusOverlay");
  if (document.querySelector(".overlay.open") || (focusOverlay && focusOverlay.classList.contains("open"))) {
    setTimeout(function () { maybeAskNote(s); }, 2000);
    return;
  }
  openNoteDialog(s);
}

export function noteForEvent(ev) {
  let s = ev.session;
  if (!s) {
    sessions.forEach(function (x) {
      if (x.eventId === ev.id && (!s || (x.endedAt || "") > (s.endedAt || ""))) s = x;
    });
  }
  if (!s) { toast("Start the timer first — notes belong to a study session.", "break"); return; }
  openNoteDialog(s);
}

export function renderJournal() {
  if (!journalEl) return;
  if (askNotesToggle) askNotesToggle.checked = !!settings.askNotes;
  journalEl.textContent = "";
  const list = [];
  sessions.forEach(function (s) { if (s.focusedSec + s.overtimeSec >= 60) list.push(s); });
  list.sort(function (a, b) {
    const ka = (a.endedAt || a.date), kb = (b.endedAt || b.date);
    return ka < kb ? 1 : ka > kb ? -1 : 0;
  });
  if (!list.length) {
    journalEl.appendChild(el("div", "stats-empty", "Your finished sessions will appear here, with your notes."));
    return;
  }
  list.slice(0, journalLimit).forEach(function (s) {
    const subj = subjectOf(s.subjectId);
    const row = el("div", "jrow");
    const dot = el("span", "subj-dot");
    dot.style.setProperty("--c", subjColor(subj));
    row.appendChild(dot);
    const head = el("div", "jhead");
    head.appendChild(el("strong", null, sessionName(s)));
    head.appendChild(el("span", "jmeta",
      (subj ? subj.name + " · " : "") +
      parseKey(s.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) +
      " · " + fmtDur(s.focusedSec + s.overtimeSec) + (s.estimated ? " (estimated)" : "")));
    if (s.focus) {
      const st = el("span", "jstars", stars(s.focus));
      st.title = FOCUS_LABELS[s.focus];
      st.setAttribute("aria-label", "Focus " + s.focus + " of 5");
      head.appendChild(st);
    }
    row.appendChild(head);
    const ed = el("button", "icon-btn focus-icon", s.note || s.focus ? "✎" : "📝");
    ed.type = "button";
    ed.title = s.note || s.focus ? "Edit note" : "Add note";
    ed.setAttribute("aria-label", ed.title + " for " + sessionName(s));
    ed.addEventListener("click", function () { openNoteDialog(s); });
    row.appendChild(ed);
    row.appendChild(el("div", "jnote" + (s.note ? "" : " empty"), s.note || "No note"));
    journalEl.appendChild(row);
  });
  if (list.length > journalLimit) {
    const more = el("button", "btn ghost small jmore", "Show more (" + (list.length - journalLimit) + ")");
    more.type = "button";
    more.addEventListener("click", function () { journalLimit += JOURNAL_STEP; renderJournal(); });
    journalEl.appendChild(more);
  }
}

export function avgFocusBySubject(startKey) {
  const sum = {}, n = {};
  sessions.forEach(function (s) {
    if (!s.focus || s.date < startKey) return;
    const k = s.subjectId && subjects.has(s.subjectId) ? s.subjectId : "";
    sum[k] = (sum[k] || 0) + s.focus;
    n[k] = (n[k] || 0) + 1;
  });
  const out = {};
  Object.keys(sum).forEach(function (k) { out[k] = sum[k] / n[k]; });
  return out;
}

export function initSessions() {
  noteOverlay    = document.getElementById("noteOverlay");
  nText          = document.getElementById("nText");
  nRating        = document.getElementById("nRating");
  nRateText      = document.getElementById("nRateText");
  journalEl      = document.getElementById("journal");
  askNotesToggle = document.getElementById("askNotesToggle");

  if (nRating) {
    nRating.addEventListener("click", function (e) {
      const b = e.target.closest(".rate-btn");
      if (!b) return;
      noteFocus = +b.dataset.v === noteFocus ? 0 : +b.dataset.v;
      renderRating();
    });
  }

  const noteForm = document.getElementById("noteForm");
  if (noteForm) {
    noteForm.addEventListener("submit", function (e) {
      e.preventDefault();
      const s = noteSession;
      if (!s) return;
      s.note = nText.value.trim().slice(0, 500);
      s.focus = noteFocus;
      if (sessions.has(s.id)) saveTo("sessions", s);
      closeNoteDialog();
      emit("stats:refresh");
      toast("📝 Note saved.", "good");
    });
  }

  const nSkip = document.getElementById("nSkip");
  if (nSkip) nSkip.addEventListener("click", closeNoteDialog);
  if (noteOverlay) {
    noteOverlay.addEventListener("mousedown", function (e) {
      if (e.target === noteOverlay) closeNoteDialog();
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && noteOverlay && noteOverlay.classList.contains("open")) closeNoteDialog();
  });

  if (askNotesToggle) {
    askNotesToggle.addEventListener("change", function () {
      saveSetting("askNotes", askNotesToggle.checked);
    });
  }
}
