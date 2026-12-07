/* =========================================================
   EXAMS — COUNTDOWN STRIP, STATS LIST, MODAL & REMINDERS
   Layer 3
   ========================================================= */
import { events, records, sessions, exams, settings, ui, emit, on } from "../state.js";
import { saveTo, removeFrom, saveSetting } from "../storage/db.js";
import { playReminder } from "../media/audio.js";
import { askChoice } from "./dialog.js";
import { notify } from "./notifications.js";
import { NEW_SUBJECT, subjectOf, subjColor, activeSubjects, nextSubjectColor, createSubject } from "./sessions.js";
import {
  todayKey, dateKey, parseKey, isDateKey, addDays, pad2,
  fmtDur, fmtMinutes, newId, normExam, el, escapeHtml, toast
} from "../utils.js";

const STRIP_DAYS = 60;
let editingExamId = null;

let examStrip, examList, examStripToggle, examOverlay, examForm;
let xSubject, xSubjectDot, xNewSubjectWrap, xNewSubject;
let xName, xDate, xTime, xTarget, xStart;

export function examLabel(x) {
  const s = subjectOf(x.subjectId);
  return (s ? s.name + " · " : "") + x.title;
}

function daysUntil(key) {
  return Math.round((parseKey(key) - parseKey(todayKey())) / 86400000);
}

function whenText(x) {
  const n = daysUntil(x.date);
  if (n < 0) return n === -1 ? "yesterday" : -n + " days ago";
  if (n === 0) return "today" + (x.time ? " at " + x.time : "");
  if (n === 1) return "tomorrow" + (x.time ? " at " + x.time : "");
  return "in " + n + " days";
}

function urgency(x) {
  const n = daysUntil(x.date);
  return n < 0 ? "past" : n <= 3 ? "urgent" : n <= 14 ? "soon" : "";
}

function upcomingExams(withinDays) {
  const out = [];
  exams.forEach(function (x) {
    const n = daysUntil(x.date);
    if (n >= 0 && (withinDays == null || n <= withinDays)) out.push(x);
  });
  out.sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; });
  return out;
}

function examProgress(x) {
  const tKey = todayKey();
  let studied = 0, planned = 0;
  sessions.forEach(function (s) {
    if (x.subjectId && s.subjectId === x.subjectId && s.date >= x.startDate && s.date <= x.date) {
      studied += s.focusedSec + s.overtimeSec;
    }
  });
  records.forEach(function (r) {
    if (!x.subjectId || r.subjectId !== x.subjectId || r.status === "completed") return;
    if (r.date < tKey || r.date > x.date) return;
    if (r.date === x.date && x.time && r.time && r.time >= x.time) return;
    let left = r.durationMin * 60;
    for (let i = 0; i < events.length; i++) {
      if (events[i].id === r.id && events[i].state !== "idle") left = Math.max(0, events[i].remaining);
    }
    planned += left;
  });
  return { studied, planned };
}

export function renderExamStrip() {
  if (!examStrip) return;
  const list = settings.showExamStrip ? upcomingExams(STRIP_DAYS) : [];
  examStrip.hidden = !list.length;
  examStrip.textContent = "";
  if (!list.length) return;

  examStrip.appendChild(el("span", "exam-strip-label", "🎓 Exams"));
  list.slice(0, 6).forEach(function (x) {
    const u = urgency(x);
    const chip = el("button", "exam-chip" + (u ? " " + u : ""));
    chip.type = "button";
    const dot = el("span", "subj-dot");
    dot.style.setProperty("--c", subjColor(subjectOf(x.subjectId)));
    chip.appendChild(dot);
    chip.appendChild(el("strong", null, examLabel(x)));
    chip.appendChild(el("span", "when", (u === "urgent" ? "⚠ " : u === "soon" ? "⏳ " : "") + whenText(x)));
    chip.title = parseKey(x.date).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }) +
                 (x.time ? " at " + x.time : "") + " — click for details";
    chip.addEventListener("click", function () { emit("stats:open", { scrollIntoView: true }); });
    examStrip.appendChild(chip);
  });
  if (list.length > 6) examStrip.appendChild(el("span", "exam-strip-label", "+" + (list.length - 6)));
  const close = el("button", "strip-close", "✕");
  close.type = "button";
  close.title = "Hide the countdown bar (turn it back on in 📊 → Exams)";
  close.setAttribute("aria-label", "Hide countdown bar");
  close.addEventListener("click", function () {
    saveSetting("showExamStrip", false);
    renderExamStrip();
    if (examStripToggle) examStripToggle.checked = false;
    toast("Countdown bar hidden — turn it back on in 📊 → Exams.", "good");
  });
  examStrip.appendChild(close);
}

export function renderExams() {
  if (!examList) return;
  if (examStripToggle) examStripToggle.checked = !!settings.showExamStrip;
  examList.textContent = "";
  const upcoming = upcomingExams(null);
  const past = [];
  exams.forEach(function (x) { if (daysUntil(x.date) < 0) past.push(x); });
  past.sort(function (a, b) { return a.date < b.date ? 1 : -1; });

  if (!upcoming.length) {
    examList.appendChild(el("div", "stats-empty",
      "No upcoming exams. Add one to see a countdown and whether your study plan covers it."));
  }
  upcoming.forEach(function (x) {
    const u = urgency(x);
    const subj = subjectOf(x.subjectId);
    const p = examProgress(x);
    const card = el("div", "exam-card" + (u ? " " + u : ""));
    card.style.setProperty("--c", subjColor(subj));

    const top = el("div", "exam-top");
    top.appendChild(el("strong", null, examLabel(x)));
    top.appendChild(el("span", "exam-when",
      parseKey(x.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) +
      (x.time ? " " + x.time : "") + " · " + (u === "urgent" ? "⚠ " : u === "soon" ? "⏳ " : "") + whenText(x)));
    const btns = el("div", "head-btns");
    const ed = el("button", "icon-btn focus-icon", "✎");
    ed.type = "button"; ed.title = "Edit exam"; ed.setAttribute("aria-label", "Edit " + examLabel(x));
    ed.addEventListener("click", function () { openExamModal(x, null); });
    const del = el("button", "icon-btn", "✕");
    del.type = "button"; del.title = "Delete exam"; del.setAttribute("aria-label", "Delete " + examLabel(x));
    del.addEventListener("click", function () { deleteExam(x); });
    btns.appendChild(ed); btns.appendChild(del);
    top.appendChild(btns);
    card.appendChild(top);

    const goal = x.targetHours * 3600;
    if (goal) {
      const bar = el("div", "exam-bar");
      const sw = Math.min(100, p.studied / goal * 100);
      const pw = Math.min(100 - sw, p.planned / goal * 100);
      const s1 = el("div", "studied"); s1.style.width = sw + "%";
      const s2 = el("div", "planned"); s2.style.width = pw + "%";
      bar.appendChild(s1); bar.appendChild(s2);
      bar.dataset.tip = "<strong>" + escapeHtml(examLabel(x)) + "</strong><br>Studied: " + fmtDur(p.studied) +
                        "<br>Scheduled: " + fmtDur(p.planned) + "<br>Goal: " + fmtMinutes(x.targetHours * 60);
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", fmtDur(p.studied) + " studied and " + fmtDur(p.planned) +
                       " scheduled of a " + fmtMinutes(x.targetHours * 60) + " goal");
      card.appendChild(bar);
      card.appendChild(el("div", "exam-meta", fmtDur(p.studied) + " studied + " + fmtDur(p.planned) +
                                              " scheduled / " + fmtMinutes(x.targetHours * 60) + " goal"));
      const missing = goal - p.studied - p.planned;
      const days = Math.max(1, daysUntil(x.date));
      card.appendChild(missing <= 0
        ? el("div", "exam-advice ok", "✓ Your schedule covers the goal.")
        : el("div", "exam-advice", "→ " + fmtDur(missing) + " not scheduled yet: about " +
             fmtDur(missing / days) + " a day for the next " + days + (days === 1 ? " day." : " days.")));
    } else {
      card.appendChild(el("div", "exam-meta", fmtDur(p.studied) + " studied · " + fmtDur(p.planned) +
                                              " scheduled before the exam"));
      card.appendChild(el("div", "exam-advice", "Set a study goal (✎) to see if your schedule covers it."));
    }
    if (!subj) card.appendChild(el("div", "exam-advice", "No subject linked — study time can't be counted."));
    examList.appendChild(card);
  });

  if (past.length) {
    const det = el("details", "past-exams");
    det.appendChild(el("summary", null, "Past exams (" + past.length + ")"));
    const ul = el("ul");
    past.forEach(function (x) {
      const p = examProgress(x);
      const li = el("li", null, examLabel(x) + " — " +
        parseKey(x.date).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) +
        " · " + fmtDur(p.studied) + " studied" + (x.targetHours ? " of " + fmtMinutes(x.targetHours * 60) + " goal" : ""));
      const del = el("button", "icon-btn", "✕");
      del.type = "button"; del.title = "Delete"; del.setAttribute("aria-label", "Delete " + examLabel(x));
      del.addEventListener("click", function () { deleteExam(x); });
      li.appendChild(del);
      ul.appendChild(li);
    });
    det.appendChild(ul);
    examList.appendChild(det);
  }
}

function examsChanged() {
  renderExamStrip();
  emit("calendar:render");
  emit("stats:refresh");
}

function deleteExam(x) {
  askChoice("Delete exam?", "“" + examLabel(x) + "” will be removed. Your study time stays in your stats.", [
    { label: "Delete", value: "yes", kind: "danger" }
  ]).then(function (v) {
    if (!v) return;
    exams.delete(x.id);
    removeFrom("exams", x.id);
    examsChanged();
  });
}

function fillExamSubjects(selectedId) {
  xSubject.textContent = "";
  const list = activeSubjects();
  const cur = subjectOf(selectedId);
  if (cur && cur.archived) list.push(cur);
  list.forEach(function (s) {
    const o = el("option", null, s.name);
    o.value = s.id;
    xSubject.appendChild(o);
  });
  const add = el("option", null, "＋ New subject…");
  add.value = NEW_SUBJECT;
  xSubject.appendChild(add);
  xSubject.value = cur ? cur.id : (list.length ? list[0].id : NEW_SUBJECT);
  onExamSubject();
}

function onExamSubject() {
  const isNew = xSubject.value === NEW_SUBJECT;
  xNewSubjectWrap.classList.toggle("fieldset-hidden", !isNew);
  xSubjectDot.style.setProperty("--c", isNew ? "var(--s" + nextSubjectColor() + ")" : subjColor(subjectOf(xSubject.value)));
}

export function openExamModal(x, dateKeyForNew) {
  editingExamId = x ? x.id : null;
  document.getElementById("examTitle").textContent = x ? "Edit exam" : "Add exam";
  document.getElementById("xSubmit").textContent = x ? "Save changes" : "Add exam";
  fillExamSubjects(x ? x.subjectId : null);
  xNewSubject.value = "";
  xName.value = x ? x.title : "";
  xDate.value = x ? x.date : (dateKeyForNew || dateKey(addDays(new Date(), 14)));
  xTime.value = x ? x.time : "";
  xTarget.value = x && x.targetHours ? x.targetHours : "";
  xStart.value = x ? x.startDate : todayKey();
  examOverlay.classList.add("open");
  setTimeout(function () { (x ? xName : xSubject).focus(); }, 120);
}

function closeExamModal() {
  examOverlay.classList.remove("open");
  editingExamId = null;
}

export function checkExamReminders() {
  if (settings.remindLeadMin < 0) return;
  const now = new Date(), tKey = todayKey();
  const tomorrow = dateKey(addDays(now, 1));
  exams.forEach(function (x) {
    let msg = null, which = null;
    if (x.date === tomorrow && !x.remind.prev && now.getHours() >= 9) {
      which = "prev"; msg = "Tomorrow" + (x.time ? " at " + x.time : "") + ". You've got this. ☕";
    } else if (x.date === tKey && !x.remind.day) {
      const nowHM = pad2(now.getHours()) + ":" + pad2(now.getMinutes());
      if (!x.time || nowHM < x.time) { which = "day"; msg = "Today" + (x.time ? " at " + x.time : "") + ". Good luck! 🍀"; }
    }
    if (!which) return;
    x.remind[which] = true;
    saveTo("exams", x);
    playReminder();
    toast("🎓 " + examLabel(x) + " — " + msg, "break");
    notify("🎓 " + examLabel(x), msg, function () { emit("stats:open", {}); });
  });
}

export function initExams() {
  examStrip       = document.getElementById("examStrip");
  examList        = document.getElementById("examList");
  examStripToggle = document.getElementById("examStripToggle");
  examOverlay     = document.getElementById("examOverlay");
  examForm        = document.getElementById("examForm");
  xSubject        = document.getElementById("xSubject");
  xSubjectDot     = document.getElementById("xSubjectDot");
  xNewSubjectWrap = document.getElementById("xNewSubjectWrap");
  xNewSubject     = document.getElementById("xNewSubject");
  xName           = document.getElementById("xName");
  xDate           = document.getElementById("xDate");
  xTime           = document.getElementById("xTime");
  xTarget         = document.getElementById("xTarget");
  xStart          = document.getElementById("xStart");

  if (examStripToggle) {
    examStripToggle.addEventListener("change", function () {
      saveSetting("showExamStrip", examStripToggle.checked);
      renderExamStrip();
    });
  }
  if (xSubject) {
    xSubject.addEventListener("change", function () {
      onExamSubject();
      if (xSubject.value === NEW_SUBJECT) setTimeout(function () { xNewSubject.focus(); }, 0);
    });
  }
  const xCancel = document.getElementById("xCancel");
  if (xCancel) xCancel.addEventListener("click", closeExamModal);
  if (examOverlay) {
    examOverlay.addEventListener("mousedown", function (e) { if (e.target === examOverlay) closeExamModal(); });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && examOverlay && examOverlay.classList.contains("open")) closeExamModal();
  });

  const addExamBtn = document.getElementById("addExamBtn");
  if (addExamBtn) addExamBtn.addEventListener("click", function () { openExamModal(null, null); });
  const calAddExam = document.getElementById("calAddExam");
  if (calAddExam) {
    calAddExam.addEventListener("click", function () {
      openExamModal(null, ui.selectedDate >= todayKey() ? ui.selectedDate : null);
    });
  }

  if (examForm) {
    examForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!isDateKey(xDate.value)) { toast("Pick the exam date.", "break"); xDate.focus(); return; }
      let subjectId = xSubject.value;
      if (subjectId === NEW_SUBJECT) {
        const s = createSubject(xNewSubject.value);
        if (!s) { toast("Give the new subject a name.", "break"); xNewSubject.focus(); return; }
        subjectId = s.id;
        emit("subjects:populate");
      }
      const prev = editingExamId ? exams.get(editingExamId) : null;
      const startDate = isDateKey(xStart.value) ? xStart.value : todayKey();
      const x = normExam({
        id: prev ? prev.id : newId(),
        subjectId: subjectId,
        title: xName.value,
        date: xDate.value,
        time: xTime.value,
        targetHours: parseFloat(xTarget.value),
        startDate: startDate > xDate.value ? xDate.value : startDate,
        createdAt: prev ? prev.createdAt : new Date().toISOString(),
        remind: prev && prev.date === xDate.value && prev.time === xTime.value ? prev.remind : null
      });
      exams.set(x.id, x);
      saveTo("exams", x);
      closeExamModal();
      examsChanged();
      const n = daysUntil(x.date);
      toast(
        "🎓 " + (prev ? "Saved" : "Added") + " “" + examLabel(x) + "”" +
        (n >= 0 ? " — " + whenText(x) + "." : "."),
        "good"
      );
    });
  }

  on("reminders:checkExams", checkExamReminders);
}
