/* =========================================================
   PROGRESS BENTO MINI-CHART & FULL STATISTICS MODAL
   Layer 3
   ========================================================= */
import { subjects, sessions, settings, ui, emit, on } from "../state.js";
import { saveTo, saveSetting } from "../storage/db.js";
import {
  subjectOf, subjColor, createSubject, subjectsChanged,
  studiedByDay, renderJournal, avgFocusBySubject
} from "./sessions.js";
import { renderExams } from "./exams.js";
import {
  STREAK_MIN, SUBJ_COLORS, todayKey, dateKey, parseKey,
  weekStart, addDays, fmtDur, fmtMinutes, el, escapeHtml, toast
} from "../utils.js";

let statsOverlay, statsEl, statsBtn, statTiles, subjBars, heatWrap, subjList, goalHours, vizTip;
let miniBarsEl, miniProgressMeta;

function rangeStartKey(range) {
  const now = new Date();
  if (range === "week")  return dateKey(weekStart(now));
  if (range === "month") return dateKey(new Date(now.getFullYear(), now.getMonth(), 1));
  return "0000-00-00";
}

function sumSince(byDay, startKey) {
  let s = 0;
  const end = todayKey();
  Object.keys(byDay).forEach(function (k) { if (k >= startKey && k <= end) s += byDay[k]; });
  return s;
}

function streaks(byDay) {
  const ok = function (k) { return (byDay[k] || 0) >= STREAK_MIN * 60; };
  let d = new Date(), cur = 0;
  if (!ok(dateKey(d))) d = addDays(d, -1);
  while (ok(dateKey(d))) { cur++; d = addDays(d, -1); }
  const days = Object.keys(byDay).filter(ok).sort();
  let best = 0, run = 0, prev = null;
  days.forEach(function (k) {
    run = (prev && dateKey(addDays(parseKey(prev), 1)) === k) ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  });
  return { current: cur, best: Math.max(best, cur) };
}

function tile(label, value, sub, goalPct) {
  const t = el("div", "tile");
  t.appendChild(el("div", "tile-label", label));
  t.appendChild(el("div", "tile-value", value));
  if (goalPct != null) {
    const bar = el("div", "goal-bar");
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", "100");
    bar.setAttribute("aria-valuenow", String(Math.round(goalPct)));
    const f = el("div");
    f.style.width = Math.min(100, goalPct) + "%";
    bar.appendChild(f);
    t.appendChild(bar);
  }
  if (sub) t.appendChild(el("div", "tile-sub", sub));
  return t;
}

function renderTiles(byDay) {
  if (!statTiles) return;
  const today = byDay[todayKey()] || 0;
  const goal = settings.dailyGoalMin * 60;
  const st = streaks(byDay);
  statTiles.textContent = "";
  statTiles.appendChild(tile(
    "Today",
    fmtDur(today),
    goal ? Math.min(100, Math.round(today / goal * 100)) + "% of " + fmtMinutes(settings.dailyGoalMin) + " goal" : "No daily goal set",
    goal ? today / goal * 100 : null
  ));
  statTiles.appendChild(tile("This week", fmtDur(sumSince(byDay, rangeStartKey("week"))), "Since Monday"));
  statTiles.appendChild(tile("This month", fmtDur(sumSince(byDay, rangeStartKey("month"))),
    new Date().toLocaleDateString([], { month: "long" })));
  statTiles.appendChild(tile("Streak", "🔥 " + st.current + (st.current === 1 ? " day" : " days"),
    "Best: " + st.best + (st.best === 1 ? " day" : " days") + " · " + STREAK_MIN + "+ min/day"));
}

function renderSubjectBars() {
  if (!subjBars) return;
  const startKey = rangeStartKey(ui.statsRange), end = todayKey();
  const per = {}, count = {};
  let total = 0;
  sessions.forEach(function (s) {
    if (s.date < startKey || s.date > end) return;
    const k = s.subjectId && subjects.has(s.subjectId) ? s.subjectId : "";
    const sec = s.focusedSec + s.overtimeSec;
    per[k] = (per[k] || 0) + sec;
    count[k] = (count[k] || 0) + 1;
    total += sec;
  });
  const keys = Object.keys(per).filter(function (k) { return per[k] >= 60; })
                 .sort(function (a, b) { return per[b] - per[a]; });
  subjBars.textContent = "";
  if (!keys.length) {
    subjBars.appendChild(el("div", "stats-empty", "No study time recorded in this range yet — start a timer and it shows up here."));
    return;
  }
  const max = per[keys[0]];
  const avgFocus = avgFocusBySubject(startKey);
  keys.forEach(function (k) {
    const subj = k ? subjects.get(k) : null;
    const name = subj ? subj.name : "No subject";
    const row = el("div", "sbar");
    const nm = el("div", "sbar-name");
    const dot = el("span", "subj-dot");
    dot.style.setProperty("--c", subjColor(subj));
    nm.appendChild(dot);
    nm.appendChild(document.createTextNode(name));
    const track = el("div", "sbar-track");
    const fill = el("div", "sbar-fill");
    fill.style.width = (per[k] / max * 100).toFixed(1) + "%";
    fill.style.setProperty("--c", subjColor(subj));
    track.appendChild(fill);
    row.appendChild(nm);
    row.appendChild(track);
    row.appendChild(el("div", "sbar-val", fmtDur(per[k])));
    row.dataset.tip = "<strong>" + escapeHtml(name) + "</strong><br>" + fmtDur(per[k]) +
      " · " + Math.round(per[k] / total * 100) + "% of total<br>" +
      count[k] + " session" + (count[k] > 1 ? "s" : "") +
      (avgFocus[k] ? "<br>Avg focus: " + avgFocus[k].toFixed(1) + " / 5" : "");
    row.setAttribute("aria-label", name + ": " + fmtDur(per[k]));
    subjBars.appendChild(row);
  });
}

function heatLevel(sec) {
  const m = sec / 60;
  if (m <= 0) return 0;
  if (m < STREAK_MIN) return 1;
  if (m < 60) return 2;
  if (m < 120) return 3;
  return 4;
}

function renderHeatmap(byDay) {
  if (!heatWrap) return;
  const WEEKS = 26;
  const today = new Date(), tKey = todayKey();
  const start = addDays(weekStart(today), -7 * (WEEKS - 1));

  const outer = el("div", "heat-outer");
  outer.appendChild(el("div"));
  const months = el("div", "heat-months");
  const days = el("div", "heat-days");
  const heat = el("div", "heat");
  let activeDays = 0, lastMonth = -1;

  ["Mon", "", "Wed", "", "Fri", "", ""].forEach(function (_, i) {
    days.appendChild(el("span", null, i % 2 === 0 && i < 6
      ? new Date(2024, 0, 1 + i).toLocaleDateString([], { weekday: "short" }) : ""));
  });

  for (let w = 0; w < WEEKS; w++) {
    const wk = addDays(start, 7 * w);
    const label = el("span");
    if (wk.getMonth() !== lastMonth) {
      lastMonth = wk.getMonth();
      const nextChange = addDays(wk, 7 * 3).getMonth() !== wk.getMonth();
      if (!(w === 0 && nextChange)) label.textContent = wk.toLocaleDateString([], { month: "short" });
    }
    months.appendChild(label);
    for (let i = 0; i < 7; i++) {
      const d = addDays(wk, i), k = dateKey(d);
      const c = el("span", "hcell");
      if (k > tKey) { c.classList.add("future"); heat.appendChild(c); continue; }
      const sec = byDay[k] || 0;
      const lv = heatLevel(sec);
      if (lv) { c.classList.add("l" + lv); activeDays++; }
      if (k === tKey) c.classList.add("today");
      c.dataset.tip = "<strong>" + escapeHtml(d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })) +
                      "</strong><br>" + (sec >= 60 ? fmtDur(sec) + " studied" : "No study time");
      heat.appendChild(c);
    }
  }
  outer.appendChild(months);
  outer.appendChild(days);
  outer.appendChild(heat);
  outer.setAttribute("role", "img");
  outer.setAttribute("aria-label", "Study heatmap, last " + WEEKS + " weeks: " + activeDays + " days with study time.");
  heatWrap.textContent = "";
  heatWrap.appendChild(outer);
  heatWrap.scrollLeft = heatWrap.scrollWidth;
}

function renderSubjectManager() {
  if (!subjList) return;
  subjList.textContent = "";
  const all = Array.from(subjects.values()).sort(function (a, b) {
    return (a.archived - b.archived) || a.name.localeCompare(b.name);
  });
  if (!all.length) {
    subjList.appendChild(el("div", "stats-empty", "No subjects yet — add one below or from the Create Event form."));
    return;
  }
  all.forEach(function (s) {
    const row = el("div", "subj-row" + (s.archived ? " archived" : ""));
    const sw = el("button", "swatch");
    sw.type = "button";
    sw.style.setProperty("--c", subjColor(s));
    sw.title = "Change color";
    sw.setAttribute("aria-label", "Change color of " + s.name);
    sw.addEventListener("click", function () {
      s.color = (s.color + 1) % SUBJ_COLORS;
      saveTo("subjects", s);
      emit("subjects:populate");
      subjectsChanged();
    });
    const name = el("input");
    name.type = "text";
    name.value = s.name;
    name.maxLength = 32;
    name.setAttribute("aria-label", "Subject name");
    name.addEventListener("change", function () {
      const v = name.value.trim().slice(0, 32);
      if (!v) { name.value = s.name; return; }
      s.name = v;
      saveTo("subjects", s);
      emit("subjects:populate");
      subjectsChanged();
    });
    const arch = el("button", "btn ghost small", s.archived ? "Restore" : "Archive");
    arch.type = "button";
    arch.title = s.archived ? "Show this subject in the form again" : "Hide from the form — its hours stay in your stats";
    arch.addEventListener("click", function () {
      s.archived = !s.archived;
      saveTo("subjects", s);
      emit("subjects:populate");
      subjectsChanged();
    });
    row.appendChild(sw);
    row.appendChild(name);
    row.appendChild(arch);
    subjList.appendChild(row);
  });
}

export function renderMiniProgress() {
  if (!miniBarsEl) return;
  const byDay = studiedByDay();
  const tKey = todayKey();
  const todaySec = byDay[tKey] || 0;
  const st = streaks(byDay);
  const goalSec = settings.dailyGoalMin > 0 ? settings.dailyGoalMin * 60 : 0;
  if (miniProgressMeta) {
    const todayLabel = goalSec
      ? fmtDur(todaySec) + " / " + fmtMinutes(settings.dailyGoalMin) + " today"
      : fmtDur(todaySec) + " today";
    miniProgressMeta.textContent = todayLabel +
      (st.current ? " · 🔥 " + st.current + "d streak" : "");
  }
  const days = [];
  let maxSec = 240 * 60; // slower 4h default ceiling when no daily goal is set
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = addDays(now, -i);
    const k = dateKey(d);
    const sec = byDay[k] || 0;
    if (!goalSec && sec > maxSec) maxSec = sec;
    days.push({
      date: d, key: k, sec: sec,
      short: d.toLocaleDateString([], { weekday: "narrow" })
    });
  }
  const scaleSec = goalSec || maxSec;
  miniBarsEl.textContent = "";
  days.forEach(function (item) {
    const rawPct = scaleSec > 0 ? (item.sec / scaleSec) * 100 : 0;
    const pct = item.sec > 0 ? Math.min(100, Math.max(4, Math.round(rawPct))) : 0;
    const goalMet = goalSec > 0 && item.sec >= goalSec;
    const col = el("div", "mini-bar-col" + (item.key === tKey ? " today" : "") + (goalMet ? " goal-met" : ""));
    const track = el("div", "mini-bar-track");
    const fill = el("div", "mini-bar-fill");
    fill.style.height = pct + "%";
    track.appendChild(fill);
    col.appendChild(track);
    col.appendChild(el("span", "mini-bar-lbl", item.short));
    const goalNote = goalSec > 0
      ? "<br>" + Math.min(100, Math.round((item.sec / goalSec) * 100)) + "% of " +
        fmtMinutes(settings.dailyGoalMin) + " goal" + (goalMet ? " 🎯" : "")
      : "";
    col.dataset.tip = "<strong>" + escapeHtml(item.date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })) +
                      "</strong><br>" + (item.sec >= 60 ? fmtDur(item.sec) + " focused" : "No focus time") + goalNote;
    miniBarsEl.appendChild(col);
  });
}

export function renderStats() {
  const byDay = studiedByDay();
  renderTiles(byDay);
  renderExams();
  renderJournal();
  renderSubjectBars();
  renderHeatmap(byDay);
  renderSubjectManager();
  renderMiniProgress();
  if (goalHours && document.activeElement !== goalHours) {
    goalHours.value = settings.dailyGoalMin ? +(settings.dailyGoalMin / 60).toFixed(2) : 0;
  }
  ui.lastStatsRender = performance.now();
}

export function renderStatsIfOpen() {
  renderMiniProgress();
  if (statsOverlay && statsOverlay.classList.contains("open")) renderStats();
  emit("dayhead:render");
}

export function tickStats(now) {
  if (now - ui.lastStatsRender > 5000 && (!statsEl || !statsEl.contains(document.activeElement))) {
    if (statsOverlay && statsOverlay.classList.contains("open")) renderStats();
    else { renderMiniProgress(); ui.lastStatsRender = now; }
  }
}

function hideTip() {
  if (vizTip) vizTip.classList.remove("show");
}

function showTipMove(e) {
  if (!vizTip) return;
  const t = e.target.closest("[data-tip]");
  if (!t) { hideTip(); return; }
  vizTip.innerHTML = t.dataset.tip;
  vizTip.classList.add("show");
  const pad = 14, w = vizTip.offsetWidth, h = vizTip.offsetHeight;
  let x = e.clientX + pad, y = e.clientY + pad;
  if (x + w > window.innerWidth - 8) x = e.clientX - w - pad;
  if (y + h > window.innerHeight - 8) y = e.clientY - h - pad;
  vizTip.style.left = x + "px";
  vizTip.style.top = y + "px";
}

export function setStatsOpen(open) {
  if (statsOverlay) statsOverlay.classList.toggle("open", open);
  if (statsEl) statsEl.classList.toggle("open", open);
  if (statsBtn) statsBtn.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    emit("settings:close");
    emit("menus:close", null);
    renderStats();
  } else hideTip();
}

export function initProgress() {
  statsOverlay     = document.getElementById("statsOverlay");
  statsEl          = document.getElementById("stats");
  statsBtn         = document.getElementById("statsBtn");
  statTiles        = document.getElementById("statTiles");
  subjBars         = document.getElementById("subjBars");
  heatWrap         = document.getElementById("heatWrap");
  subjList         = document.getElementById("subjList");
  goalHours        = document.getElementById("goalHours");
  vizTip           = document.getElementById("vizTip");
  miniBarsEl       = document.getElementById("miniBars");
  miniProgressMeta = document.getElementById("miniProgressMeta");

  if (statsBtn) {
    statsBtn.addEventListener("click", function () {
      setStatsOpen(!(statsOverlay && statsOverlay.classList.contains("open")));
    });
  }
  const statsClose = document.getElementById("statsClose");
  if (statsClose) {
    statsClose.addEventListener("click", function () {
      setStatsOpen(false);
      if (statsBtn) statsBtn.focus();
    });
  }
  if (statsOverlay) {
    statsOverlay.addEventListener("mousedown", function (e) {
      if (e.target === statsOverlay) setStatsOpen(false);
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && statsOverlay && statsOverlay.classList.contains("open")) {
      e.stopImmediatePropagation();
      setStatsOpen(false);
      if (statsBtn) statsBtn.focus();
    }
  });

  const rangeSeg = document.getElementById("rangeSeg");
  if (rangeSeg) {
    rangeSeg.addEventListener("click", function (e) {
      const b = e.target.closest("button[data-range]");
      if (!b) return;
      ui.statsRange = b.dataset.range;
      this.querySelectorAll("button").forEach(function (x) {
        x.setAttribute("aria-selected", x === b ? "true" : "false");
      });
      renderSubjectBars();
    });
  }

  const goalForm = document.getElementById("goalForm");
  if (goalForm) {
    goalForm.addEventListener("submit", function (e) {
      e.preventDefault();
      let h = parseFloat(goalHours.value);
      if (!Number.isFinite(h) || h < 0) h = 0;
      h = Math.min(16, h);
      saveSetting("dailyGoalMin", Math.round(h * 60));
      goalHours.blur();
      renderStats();
      emit("dayhead:render");
      toast(h ? "🎯 Daily goal set to " + fmtMinutes(Math.round(h * 60)) + "." : "Daily goal turned off.", "good");
    });
  }

  const addSubjForm = document.getElementById("addSubjForm");
  if (addSubjForm) {
    addSubjForm.addEventListener("submit", function (e) {
      e.preventDefault();
      const inp = document.getElementById("addSubjName");
      const s = createSubject(inp.value);
      if (!s) { inp.focus(); return; }
      inp.value = "";
      emit("subjects:populate");
      renderStats();
      toast("📚 Added subject “" + s.name + "”.", "good");
    });
  }

  if (statsEl) {
    statsEl.addEventListener("mousemove", showTipMove);
    statsEl.addEventListener("mouseleave", hideTip);
  }
  if (miniBarsEl) {
    miniBarsEl.addEventListener("mousemove", showTipMove);
    miniBarsEl.addEventListener("mouseleave", hideTip);
  }

  on("progress:mini", renderMiniProgress);
  on("stats:refresh", renderStatsIfOpen);
  on("subjects:changed", renderStatsIfOpen);
  on("stats:open", function (opts) {
    setStatsOpen(true);
    if (opts && opts.scrollIntoView && statsEl) statsEl.scrollIntoView({ behavior: "smooth" });
  });
}
