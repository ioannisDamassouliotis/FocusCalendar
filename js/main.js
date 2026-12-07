/* =========================================================
   FOCUS EVENTS — APPLICATION ENTRY POINT (ES Modules)
   Layer 4 — Wires modules, event bus bridges, IndexedDB boot,
             and the background-safe timer loop.
   ========================================================= */
import { records, subjects, sessions, exams, templates, settings, ui, on } from "./state.js";
import { loadAllFromDB } from "./storage/db.js";
import { initBackup } from "./storage/backup.js";
import { initAudio } from "./media/audio.js";
import { initSteam } from "./media/steam.js";
import { initClock } from "./features/clock.js";
import { initFavicon, updateFavicon } from "./features/favicon.js";
import { initDialog } from "./features/dialog.js";
import { initPWA } from "./features/pwa.js";
import { initSettings, applyBackgroundUI } from "./features/settings.js";
import { initNotifications, renderNotifUI, checkReminders } from "./features/notifications.js";
import { initSessions, backfillSessions } from "./features/sessions.js";
import { initExams, renderExamStrip } from "./features/exams.js";
import { initCalendar, renderCalendar, renderDayHead } from "./features/calendar.js";
import { initProgress, renderMiniProgress, renderStatsIfOpen, tickStats } from "./features/progress.js";
import { initTemplates, seedTemplates, renderQuickBar } from "./features/templates.js";
import { initStickers, loadStickers, importStickers, stickersForExport } from "./features/stickers.js";
import { toggleEvent, startLoop } from "./features/timer.js";
import { initSchedule, ensureEvent, showDay, refreshEmpty } from "./features/schedule.js";
import { initFocusStage, selectStageEvent, updateFocusStage, updateFocus } from "./features/focusStage.js";
import { initEventModal, populateSubjectSelect } from "./features/eventModal.js";
import {
  BG_PRESETS, clampInt, todayKey, parseKey, fmtMinutes,
  normalize, normSubject, normSession, normExam, normTemplate, toast
} from "./utils.js";

/* ---------- 1. Initialize UI & Infrastructure Modules ---------- */
initClock();
initPWA();
initDialog();
initSteam();
initAudio();
initSettings();
initNotifications();
initSessions();
initExams();
initCalendar();
initProgress();
initTemplates();
initSchedule();
initFocusStage();
initEventModal();
initStickers();
initBackup({ stickersForExport, importStickers });
initFavicon();

/* ---------- 2. Wire Cross-Module Event Bus Bridges ---------- */
on("template:started", function ({ rec, template }) {
  showDay(rec.date);
  const ev = ensureEvent(rec);
  selectStageEvent(ev);
  if (rec.date === todayKey()) {
    toggleEvent(ev);
    toast("▶ Started “" + template.name + "” — " + fmtMinutes(template.durationMin) + ". Enjoy the focus. ☕", "good");
  } else {
    toast(
      "✅ Added “" + template.name + "” to " +
      parseKey(rec.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) + ".",
      "good"
    );
  }
  renderStatsIfOpen();
});

on("data:imported", function ({ nM, nT }) {
  if (nM) renderExamStrip();
  if (nT) renderQuickBar();
  populateSubjectSelect(null);
  showDay(ui.selectedDate);
  renderStatsIfOpen();
});

on("exams:strip", renderExamStrip);

/* ---------- 3. Initial Empty Paint & IndexedDB Hydration ---------- */
renderCalendar();
renderDayHead();
refreshEmpty();

function loadInto(list, norm, map) {
  (list || []).forEach(function (x) {
    const n = norm(x);
    if (n) map.set(n.id, n);
  });
}

loadAllFromDB()
  .then(function (res) {
    loadInto(res[4], normExam, exams);
    loadInto(res[5], normTemplate, templates);
    loadInto(res[0], normSubject, subjects);
    loadInto(res[1], normSession, sessions); // before events: timers re-attach to sessions
    (res[2] || []).forEach(function (kv) { if (kv && kv.key in settings) settings[kv.key] = kv.value; });
    settings.dailyGoalMin   = clampInt(settings.dailyGoalMin, 0, 960, 0);
    settings.remindLeadMin  = clampInt(settings.remindLeadMin, -1, 120, 5);
    settings.notifyEnabled  = !!settings.notifyEnabled;
    settings.showExamStrip  = settings.showExamStrip !== false;
    settings.askNotes       = settings.askNotes !== false;
    settings.showQuickStart = settings.showQuickStart !== false;
    if (typeof settings.bgPreset !== "string" || !BG_PRESETS[settings.bgPreset]) settings.bgPreset = "cafe";
    if (typeof settings.customBg !== "string") settings.customBg = "";
    applyBackgroundUI();
    loadInto(res[3], normalize, records);
    loadStickers(res[6]);
    backfillSessions();
  })
  .catch(function () {
    ui.storageOk = false;
    toast("⚠️ This browser blocked local storage — events won't be kept after closing.", "break");
  })
  .then(function () {
    populateSubjectSelect(null);
    seedTemplates();
    showDay(ui.selectedDate);
    renderNotifUI();
    renderExamStrip();
    renderQuickBar();
    renderMiniProgress();
    updateFocusStage();
    ui.lastReminderCheck = 0;
  });

/* ---------- 4. Start Background-Safe Timer Loop ---------- */
startLoop({
  onFrame: function (now) {
    tickStats(now);
    checkReminders(now);
    updateFocusStage();
    updateFocus();
    updateFavicon();
  }
});
