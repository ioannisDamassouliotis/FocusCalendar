/* =========================================================
   TIMER ENGINE, CONTROLS & BACKGROUND-SAFE MAIN LOOP
   Layer 3 — Pure timer logic; emits UI events rather than
             coupling directly to view modules.
   ========================================================= */
import { events, sessions, ui, emit } from "../state.js";
import { save, saveTo } from "../storage/db.js";
import { ac, playDone, playBreakStart, playBreakEnd } from "../media/audio.js";
import { notify } from "./notifications.js";
import { startSession, closeSession, addTime, maybeAskNote } from "./sessions.js";
import { fmt, fmtDur, todayKey, toast } from "../utils.js";

export function createEventModel(rec) {
  const ev = {
    id: rec.id,
    rec: rec,
    name: rec.name,
    total: rec.durationMin * 60,
    remaining: rec.durationMin * 60,
    breakEnabled: rec.breakEnabled,
    breakEvery: rec.everyMin * 60,
    breakLen: rec.lenMin * 60,
    untilBreak: rec.everyMin * 60,
    breakRemaining: 0,
    overtimeElapsed: 0,
    state: "idle",
    resumeTo: null,
    lastPersist: 0,
    session: null,
    el: null
  };

  const t = rec.timer;
  if (t) {
    if (t.sessionId && sessions.has(t.sessionId)) ev.session = sessions.get(t.sessionId);
    ev.remaining       = Math.min(ev.total, t.remaining);
    ev.untilBreak      = Math.min(ev.breakEvery, t.untilBreak);
    ev.breakRemaining  = Math.min(ev.breakLen, t.breakRemaining);
    ev.overtimeElapsed = t.overtimeElapsed;
    if (t.state === "overtime") {
      ev.state = "overtime";
    } else {
      ev.state = "paused";
      ev.resumeTo = t.state === "paused" ? (t.resumeTo || "running") : t.state;
      if (t.state !== "paused") {
        toast(
          '⏸ “' + rec.name + '” was in progress — paused at ' +
          fmt(ev.resumeTo === "break" ? ev.breakRemaining : ev.remaining) +
          '. Press Resume to continue.',
          "break"
        );
      }
    }
  }

  events.push(ev);
  return ev;
}

export function persistTimer(ev) {
  const rec = ev.rec;
  if (!rec) return;
  rec.timer = ev.state === "idle" ? null : {
    state: ev.state,
    resumeTo: ev.resumeTo,
    remaining: ev.remaining,
    untilBreak: ev.untilBreak,
    breakRemaining: ev.breakRemaining,
    overtimeElapsed: ev.overtimeElapsed,
    savedAt: new Date().toISOString(),
    sessionId: ev.session ? ev.session.id : null
  };
  ev.lastPersist = performance.now();
  save(rec);
  if (ev.session) {
    ev.session.endedAt = new Date().toISOString();
    saveTo("sessions", ev.session);
  }
}

function celebrateCompletion(ev) {
  function pulseEl(host) {
    if (!host) return;
    host.querySelectorAll(".complete-ring,.complete-mark").forEach(function (n) { n.remove(); });
    host.classList.remove("just-completed");
    void host.offsetWidth;
    host.classList.add("just-completed");
    const ring = document.createElement("span");
    ring.className = "complete-ring";
    ring.setAttribute("aria-hidden", "true");
    host.appendChild(ring);
    const mark = document.createElement("span");
    mark.className = "complete-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "✓";
    host.appendChild(mark);
    setTimeout(function () {
      host.classList.remove("just-completed");
      ring.remove();
      mark.remove();
    }, 1550);
  }
  if (ev.el && ev.el.card) pulseEl(ev.el.card);
  if (ui.stageEventId === ev.id) pulseEl(document.getElementById("focusStage"));
  const focusOverlay = document.getElementById("focusOverlay");
  if (ui.focusEvent === ev && focusOverlay && focusOverlay.classList.contains("open")) {
    focusOverlay.classList.remove("just-completed");
    void focusOverlay.offsetWidth;
    focusOverlay.classList.add("just-completed");
    setTimeout(function () { focusOverlay.classList.remove("just-completed"); }, 1500);
  }
}

export function markCompleted(ev, withReward) {
  const rec = ev.rec;
  if (!rec) return;
  const wasDone = rec.status === "completed";
  if (!wasDone) {
    rec.status = "completed";
    rec.completedAt = new Date().toISOString();
    save(rec);
  }
  if (withReward) {
    celebrateCompletion(ev);
    if (!wasDone) {
      setTimeout(function () {
        ev._freshBadge = true;
        emit("card:when", ev);
        emit("calendar:render");
        emit("dayhead:render");
      }, 520);
      return;
    }
  }
  if (!wasDone) {
    emit("card:when", ev);
    emit("calendar:render");
    emit("dayhead:render");
  }
}

export function toggleEvent(ev) {
  ac();
  if (ev.state === "running" || ev.state === "break") {
    ev.resumeTo = ev.state;
    ev.state = "paused";
  } else if (ev.state === "paused") {
    ev.state = ev.resumeTo || "running";
    ev.resumeTo = null;
  } else if (ev.state === "idle") {
    if (ev.remaining <= 0) resetEvent(ev);
    ev.state = "running";
  } else if (ev.state === "overtime") {
    resetEvent(ev);
    ev.state = "running";
  }
  if ((ev.state === "running" || ev.state === "break") && !ev.session) startSession(ev);
  persistTimer(ev);
  emit("card:render", ev);
  emit("stage:update");
  emit("focus:update");
}

export function resetEvent(ev) {
  const s = ev.session;
  closeSession(ev);
  if (s && !s.completed && sessions.has(s.id)) maybeAskNote(s);
  ev.state = "idle";
  ev.resumeTo = null;
  ev.remaining = ev.total;
  ev.untilBreak = ev.breakEvery;
  ev.breakRemaining = 0;
  ev.overtimeElapsed = 0;
  persistTimer(ev);
  emit("card:render", ev);
  emit("stage:update");
  emit("focus:update");
}

export function endSession(ev) {
  const extra = Math.round(ev.overtimeElapsed);
  const s = ev.session;
  const totalLogged = s ? Math.round(s.focusedSec + s.overtimeSec) : (ev.total + extra);
  closeSession(ev);
  ev.state = "idle";
  ev.resumeTo = null;
  ev.remaining = ev.total;
  ev.untilBreak = ev.breakEvery;
  ev.breakRemaining = 0;
  ev.overtimeElapsed = 0;
  persistTimer(ev);
  emit("card:render", ev);
  emit("stage:update");
  emit("focus:update");
  emit("calendar:render");
  const extraLabel = extra >= 60 ? " (+" + fmtDur(extra) + " overtime)"
                   : extra > 0 ? " (+" + extra + "s overtime)" : "";
  toast("✅ Session ended — logged " + fmtDur(totalLogged) + extraLabel + ".", "good");
}

export function tickEvent(ev, dt) {
  let guard = 0;
  while (dt > 0.0005 && guard++ < 500) {
    if (ev.state === "running") {
      let step = ev.remaining;
      if (ev.breakEnabled) step = Math.min(step, Math.max(ev.untilBreak, 0.0001));
      step = Math.min(step, dt);
      if (step <= 0) { ev.state = "overtime"; break; }

      ev.remaining -= step;
      if (ev.breakEnabled) ev.untilBreak -= step;
      addTime(ev, "focusedSec", step);
      dt -= step;

      if (ev.remaining <= 0.0005) {
        ev.remaining = 0;
        ev.state = "overtime";
        ev.overtimeElapsed = 0;
        ev.breakRemaining = 0;
        if (ev.session) ev.session.completed = true;
        playDone();
        markCompleted(ev, true);
        toast('🎉 “' + ev.name + '” is complete — lovely work. Time for a coffee refill?', "good");
        notify(
          "🎉 Session complete",
          "“" + ev.name + "” — " + fmtDur(ev.total) + " done. Lovely work.",
          function () { emit("day:select", ev.rec.date); }
        );
        const completedSession = ev.session;
        setTimeout(function () { maybeAskNote(completedSession); }, 1550);
        return;
      }

      if (ev.breakEnabled && ev.untilBreak <= 0.0005) {
        ev.untilBreak = 0;
        ev.state = "break";
        ev.breakRemaining = ev.breakLen;
        playBreakStart();
        toast('🚶 Break time — stretch your legs for ' + fmt(ev.breakLen) + '.', "break");
        notify(
          "🚶 Break time",
          fmtDur(ev.breakLen) + " break from “" + ev.name + "”. Stretch your legs.",
          function () { emit("day:select", ev.rec.date); }
        );
      }

    } else if (ev.state === "break") {
      const step = Math.min(ev.breakRemaining, dt);
      ev.breakRemaining -= step;
      addTime(ev, "breakSec", step);
      dt -= step;

      if (ev.breakRemaining <= 0.0005) {
        ev.breakRemaining = 0;
        ev.state = "running";
        ev.untilBreak = ev.breakEvery;
        playBreakEnd();
        toast('▶ Break over — back to “' + ev.name + '”.', "good");
        notify(
          "▶ Break over",
          "Back to “" + ev.name + "” — " + fmt(ev.remaining) + " left.",
          function () { emit("day:select", ev.rec.date); }
        );
      }

    } else if (ev.state === "overtime") {
      ev.overtimeElapsed += dt;
      addTime(ev, "overtimeSec", dt);
      dt = 0;
    } else {
      break;
    }
  }
}

export function startLoop({ onFrame }) {
  let last = performance.now();
  let lastHeadRender = 0;

  function mainLoop() {
    const now = performance.now();
    if (now - last < 150) return;
    const dt = (now - last) / 1000;
    last = now;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.state === "running" || ev.state === "break" || ev.state === "overtime") {
        const before = ev.state;
        tickEvent(ev, dt);
        if (ev.state !== before || now - ev.lastPersist > 5000) persistTimer(ev);
      }
      emit("card:render", ev);
    }

    const tk = todayKey();
    if (tk !== ui.currentToday) {
      ui.currentToday = tk;
      emit("calendar:render");
      emit("dayhead:render");
      emit("exams:strip");
    }

    if (now - lastHeadRender > 5000 && events.some(function (ev) {
      return ev.state === "running" || ev.state === "overtime";
    })) {
      lastHeadRender = now;
      emit("dayhead:render");
    }

    if (onFrame) onFrame(now);
  }

  setInterval(mainLoop, 200);
  try {
    const src = "setInterval(function(){postMessage(0)},250);";
    const worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
    worker.onmessage = mainLoop;
  } catch (e) { /* clock 1 still works */ }

  function persistActive() {
    events.forEach(function (ev) {
      if (ev.state === "running" || ev.state === "break" || ev.state === "overtime") persistTimer(ev);
    });
  }
  window.addEventListener("pagehide", persistActive);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") persistActive();
  });
}
