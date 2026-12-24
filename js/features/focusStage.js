/* =========================================================
   HERO FOCUS STAGE (DUAL RINGS) & FULL-SCREEN FOCUS MODE
   Layer 3
   ========================================================= */
import { events, ui, emit, on } from "../state.js";
import { subjectOf, subjColor, noteForEvent } from "./sessions.js";
import { saveEventAsTemplate } from "./templates.js";
import { toggleEvent, resetEvent, endSession } from "./timer.js";
import { fmt, fmtMinutes } from "../utils.js";

const MAIN_CIRC = 2 * Math.PI * 94;
const SEC_CIRC  = 2 * Math.PI * 39;

let focusStageEl, stageMainRing, stageSecRing, stageSecPct;
let stageTimeEl, stagePhaseEl, stageLiveText, stageTitleEl, stageWhenEl;
let stageStatFocus, stageStatBreak, stageStatMeta;
let stageToggleBtn, stageEndBtn, stageResetBtn, stageExpandBtn;
let stageToolsEl, stageMenuBtn, stageMenuEl, stageEmptyCue;

let focusOverlay, focusExit, focusName, focusTime, focusSub, focusBar;
let focusToggle, focusEnd, focusReset;

export function getStageEvent() {
  if (ui.stageEventId) {
    for (let i = 0; i < events.length; i++) {
      if (
        events[i].id === ui.stageEventId &&
        (events[i].rec.date === ui.selectedDate ||
         events[i].state === "running" ||
         events[i].state === "break" ||
         events[i].state === "overtime")
      ) {
        return events[i];
      }
    }
  }
  for (let i = 0; i < events.length; i++) {
    if (events[i].state === "running" || events[i].state === "break" || events[i].state === "overtime") {
      return events[i];
    }
  }
  for (let i = 0; i < events.length; i++) {
    if (events[i].rec.date === ui.selectedDate) return events[i];
  }
  return null;
}

export function selectStageEvent(ev) {
  ui.stageEventId = ev ? ev.id : null;
  updateFocusStage();
}

export function updateFocusStage() {
  if (!focusStageEl) return;
  const ev = getStageEvent();
  if (ev) ui.stageEventId = ev.id;

  events.forEach(function (item) {
    if (item.el && item.el.card) {
      item.el.card.classList.toggle("selected-stage", !!(ev && item.id === ev.id));
    }
  });

  if (!ev) {
    focusStageEl.classList.remove("running", "on-break", "done");
    stageTimeEl.textContent = "45:00";
    stageTimeEl.classList.remove("has-hours");
    stagePhaseEl.textContent = "Ready";
    stageLiveText.textContent = "Ready when you are";
    stageTitleEl.textContent = "The café is quiet";
    stageWhenEl.textContent = "";
    stageMainRing.style.strokeDashoffset = String(MAIN_CIRC);
    stageMainRing.style.opacity = "0";
    stageSecRing.style.strokeDashoffset  = String(SEC_CIRC);
    stageSecRing.style.opacity = "0";
    stageSecPct.textContent = "0%";
    stageStatFocus.textContent = "45m";
    stageStatBreak.textContent = "5m";
    stageStatMeta.textContent  = "No session";
    stageToggleBtn.textContent = "Start";
    stageToggleBtn.hidden = false;
    if (stageEndBtn) stageEndBtn.hidden = true;
    stageResetBtn.disabled = true;
    stageExpandBtn.disabled = true;
    if (stageToolsEl) stageToolsEl.style.visibility = "hidden";
    if (stageEmptyCue) stageEmptyCue.hidden = false;
    return;
  }

  if (stageToolsEl) stageToolsEl.style.visibility = "";
  if (stageEmptyCue) stageEmptyCue.hidden = true;
  stageResetBtn.disabled = false;
  stageExpandBtn.disabled = false;

  const onBreak = ev.state === "break" || (ev.state === "paused" && ev.resumeTo === "break");
  const pct = ev.total > 0 ? Math.min(1, Math.max(0, (ev.total - ev.remaining) / ev.total)) : 0;
  const breakPct = ev.breakLen > 0 ? Math.min(1, Math.max(0, (ev.breakLen - ev.breakRemaining) / ev.breakLen)) : 0;

  focusStageEl.classList.toggle("running", ev.state === "running");
  focusStageEl.classList.toggle("on-break", onBreak);
  focusStageEl.classList.toggle("done", ev.state === "overtime");

  let stageTimeText;
  if (onBreak) {
    stageTimeText = fmt(ev.breakRemaining);
    stagePhaseEl.textContent = ev.state === "paused" ? "Break · Paused" : "Break";
    stageLiveText.textContent = "Break — stretch & breathe";
    stageMainRing.style.strokeDashoffset = String(MAIN_CIRC * (1 - breakPct));
    stageMainRing.style.opacity = breakPct > 0.001 ? "1" : "0";
  } else if (ev.state === "overtime") {
    stageTimeText = "+" + fmt(ev.overtimeElapsed);
    stagePhaseEl.textContent = "Overtime";
    stageLiveText.textContent = "Session complete · wrap up gently";
    stageMainRing.style.strokeDashoffset = "0";
    stageMainRing.style.opacity = "1";
  } else {
    stageTimeText = fmt(ev.remaining);
    stagePhaseEl.textContent = ev.state === "paused" ? "Paused" : ev.state === "running" ? "Focus" : "Ready";
    stageLiveText.textContent = ev.state === "running" ? "Studying…" : ev.state === "paused" ? "Paused" : "Ready when you are";
    stageMainRing.style.strokeDashoffset = String(MAIN_CIRC * (1 - pct));
    stageMainRing.style.opacity = pct > 0.001 ? "1" : "0";
  }
  stageTimeEl.textContent = stageTimeText;
  stageTimeEl.classList.toggle("has-hours", stageTimeText.split(":").length > 2);

  stageSecRing.style.strokeDashoffset = String(SEC_CIRC * (1 - pct));
  stageSecRing.style.opacity = pct > 0.001 ? "1" : "0";
  stageSecPct.textContent = Math.round(pct * 100) + "%";
  stageTitleEl.textContent = ev.name;

  stageWhenEl.textContent = "";
  const r = ev.rec;
  const subj = subjectOf(r.subjectId);
  if (subj) {
    const chip = document.createElement("span");
    chip.className = "subj-chip";
    const dot = document.createElement("span");
    dot.className = "subj-dot";
    dot.style.setProperty("--c", subjColor(subj));
    chip.appendChild(dot);
    chip.appendChild(document.createTextNode(subj.name));
    stageWhenEl.appendChild(chip);
  }
  const whenSpan = document.createElement("span");
  whenSpan.textContent = r.time ? "🕘 " + r.time : "🕘 Any time";
  stageWhenEl.appendChild(whenSpan);
  if (r.seriesId) {
    const s = document.createElement("span");
    s.className = "series-tag";
    s.textContent = "🔁 " + (r.seriesLabel || "Repeats");
    stageWhenEl.appendChild(s);
  }
  if (r.status === "completed") {
    const b = document.createElement("span");
    b.className = "badge";
    b.textContent = "✓ Completed";
    stageWhenEl.appendChild(b);
  }

  const remMin = Math.ceil(ev.remaining / 60);
  stageStatFocus.textContent = ev.state === "overtime" ? fmtMinutes(r.durationMin) : fmtMinutes(remMin) + " / " + fmtMinutes(r.durationMin);
  if (ev.breakEnabled) {
    stageStatBreak.textContent = onBreak ? fmt(ev.breakRemaining) + " left"
      : ev.state === "idle" ? fmtMinutes(r.lenMin) + " every " + fmtMinutes(r.everyMin)
      : "in " + fmtMinutes(Math.ceil(Math.max(0, ev.untilBreak) / 60)) + " (" + fmtMinutes(r.lenMin) + ")";
  } else {
    stageStatBreak.textContent = "No breaks";
  }
  stageStatMeta.textContent = ev.state === "overtime" ? "+" + fmt(ev.overtimeElapsed) + " extra"
    : fmtMinutes(Math.floor((ev.total - ev.remaining) / 60)) + " elapsed";

  const inOvertime = ev.state === "overtime";
  stageToggleBtn.hidden = inOvertime;
  if (stageEndBtn) stageEndBtn.hidden = !inOvertime;
  stageToggleBtn.textContent =
    (ev.state === "running" || ev.state === "break") ? "Pause"
    : ev.state === "paused" ? "Resume"
    : inOvertime ? "Restart"
    : "Start";
}

/* ---------- Full-Screen Focus Mode ---------- */
export function openFocus(ev) {
  if (!focusOverlay) return;
  ui.focusEvent = ev;
  focusOverlay.classList.add("open");
  focusOverlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("focus-open");
  updateFocus();
}

export function closeFocus() {
  if (!focusOverlay) return;
  ui.focusEvent = null;
  focusOverlay.classList.remove("open", "on-break", "done");
  focusOverlay.setAttribute("aria-hidden", "true");
  document.body.classList.remove("focus-open");
}

export function updateFocus() {
  const ev = ui.focusEvent;
  if (!ev || !focusOverlay) return;

  const onBreak = ev.state === "break" || (ev.state === "paused" && ev.resumeTo === "break");
  let big, sub;
  if (onBreak) {
    big = fmt(ev.breakRemaining);
    sub = "Break — walk around 🚶";
  } else if (ev.state === "overtime") {
    big = "+" + fmt(ev.overtimeElapsed);
    sub = "Overtime — wrap up gently ☕";
  } else {
    big = fmt(ev.remaining);
    sub = ev.state === "idle"   ? "Ready when you are"
        : ev.state === "paused" ? "Paused"
        : "Studying…";
  }

  focusName.textContent = ev.name;
  focusTime.textContent = big;
  focusTime.classList.toggle("has-hours", big.split(":").length > 2);
  focusSub.textContent  = sub;

  const pct = ev.total > 0 ? ((ev.total - ev.remaining) / ev.total) * 100 : 0;
  focusBar.style.width = Math.min(100, Math.max(0, pct)).toFixed(2) + "%";

  const inOvertime = ev.state === "overtime";
  focusToggle.hidden = inOvertime;
  if (focusEnd) focusEnd.hidden = !inOvertime;
  focusToggle.textContent =
    (ev.state === "running" || ev.state === "break") ? "Pause"
    : ev.state === "paused" ? "Resume"
    : inOvertime ? "Restart"
    : "Start";

  focusOverlay.classList.toggle("on-break", onBreak);
  focusOverlay.classList.toggle("done", inOvertime);
}

export function initFocusStage() {
  focusStageEl   = document.getElementById("focusStage");
  stageMainRing  = document.getElementById("stageMainRing");
  stageSecRing   = document.getElementById("stageSecRing");
  stageSecPct    = document.getElementById("stageSecPct");
  stageTimeEl    = document.getElementById("stageTime");
  stagePhaseEl   = document.getElementById("stagePhase");
  stageLiveText  = document.getElementById("stageLiveText");
  stageTitleEl   = document.getElementById("stageTitle");
  stageWhenEl    = document.getElementById("stageWhen");
  stageStatFocus = document.getElementById("stageStatFocus");
  stageStatBreak = document.getElementById("stageStatBreak");
  stageStatMeta  = document.getElementById("stageStatMeta");
  stageToggleBtn = document.getElementById("stageToggle");
  stageEndBtn    = document.getElementById("stageEnd");
  stageResetBtn  = document.getElementById("stageReset");
  stageExpandBtn = document.getElementById("stageExpand");
  stageToolsEl   = document.getElementById("stageTools");
  stageMenuBtn   = document.getElementById("stageMenuBtn");
  stageMenuEl    = document.getElementById("stageMenu");
  stageEmptyCue  = document.getElementById("stageEmptyCue");

  focusOverlay = document.getElementById("focusOverlay");
  focusExit    = document.getElementById("focusExit");
  focusName    = document.getElementById("focusName");
  focusTime    = document.getElementById("focusTime");
  focusSub     = document.getElementById("focusSub");
  focusBar     = document.getElementById("focusBar");
  focusToggle  = document.getElementById("focusToggle");
  focusEnd     = document.getElementById("focusEnd");
  focusReset   = document.getElementById("focusReset");

  if (stageToggleBtn) {
    stageToggleBtn.addEventListener("click", function () {
      const ev = getStageEvent();
      if (!ev) { emit("modal:open", null); return; }
      toggleEvent(ev);
    });
  }
  if (stageEndBtn) {
    stageEndBtn.addEventListener("click", function () {
      const ev = getStageEvent();
      if (ev && ev.state === "overtime") endSession(ev);
    });
  }
  if (stageResetBtn) {
    stageResetBtn.addEventListener("click", function () {
      const ev = getStageEvent();
      if (ev) resetEvent(ev);
    });
  }
  if (stageExpandBtn) {
    stageExpandBtn.addEventListener("click", function () {
      const ev = getStageEvent();
      if (ev) openFocus(ev);
    });
  }
  if (stageMenuBtn && stageToolsEl) {
    stageMenuBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      const opening = !stageToolsEl.classList.contains("open");
      emit("menus:close", stageToolsEl);
      if (opening) emit("settings:close");
      stageToolsEl.classList.toggle("open", opening);
      focusStageEl.classList.toggle("menu-open", opening);
      stageMenuBtn.setAttribute("aria-expanded", opening ? "true" : "false");
    });
  }
  if (stageMenuEl) {
    stageMenuEl.addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-stage-act]");
      if (!btn) return;
      emit("menus:close", null);
      const ev = getStageEvent();
      if (!ev) return;
      const act = btn.dataset.stageAct;
      if (act === "tpl") saveEventAsTemplate(ev.rec);
      else if (act === "note") noteForEvent(ev);
      else if (act === "edit") emit("modal:open", ev);
      else if (act === "focus") openFocus(ev);
      else if (act === "remove") emit("event:remove", ev);
    });
  }

  if (focusExit) focusExit.addEventListener("click", closeFocus);
  if (focusOverlay) {
    focusOverlay.addEventListener("mousedown", function (e) {
      if (e.target === focusOverlay) closeFocus();
    });
  }
  if (focusToggle) {
    focusToggle.addEventListener("click", function () {
      if (ui.focusEvent) toggleEvent(ui.focusEvent);
    });
  }
  if (focusEnd) {
    focusEnd.addEventListener("click", function () {
      if (ui.focusEvent && ui.focusEvent.state === "overtime") endSession(ui.focusEvent);
    });
  }
  if (focusReset) {
    focusReset.addEventListener("click", function () {
      if (ui.focusEvent) resetEvent(ui.focusEvent);
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && focusOverlay && focusOverlay.classList.contains("open")) closeFocus();
  });

  on("stage:select", selectStageEvent);
  on("stage:update", updateFocusStage);
  on("focus:open", openFocus);
  on("focus:close", closeFocus);
  on("focus:update", updateFocus);
}
