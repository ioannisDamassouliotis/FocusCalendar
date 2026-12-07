/* =========================================================
   TODAY'S SCHEDULE — CARDS, PORTALED MENUS, 2-EVENT SCROLL CAP
   Layer 3
   ========================================================= */
import { events, records, ui, recordsOn, emit, on } from "../state.js";
import { removeFrom } from "../storage/db.js";
import { askChoice } from "./dialog.js";
import { updateFavicon } from "./favicon.js";
import { subjectOf, subjColor, closeSession, noteForEvent } from "./sessions.js";
import { saveEventAsTemplate } from "./templates.js";
import { createEventModel, toggleEvent, resetEvent, endSession } from "./timer.js";
import { fmt, parseKey, toast } from "../utils.js";

let grid = null;
let emptyState = null;

export function closeCardMenus(exceptTools) {
  document.querySelectorAll(".card-tools.open").forEach(function (tools) {
    if (tools === exceptTools) return;
    tools.classList.remove("open");
    const gear = tools.querySelector(".card-gear");
    if (gear) gear.setAttribute("aria-expanded", "false");
    const c = tools.closest(".card, .focus-stage");
    if (c) c.classList.remove("menu-open");
    if (tools._floatingMenu) {
      const m = tools._floatingMenu;
      m.classList.remove("floating");
      m.style.top = "";
      m.style.left = "";
      tools.appendChild(m);
      tools._floatingMenu = null;
    }
  });
  document.querySelectorAll("body > .card-menu.floating").forEach(function (m) {
    if (!exceptTools || exceptTools._floatingMenu !== m) m.remove();
  });
}

export function syncScheduleScroll() {
  if (!grid) return;
  const visible = [];
  for (let i = 0; i < grid.children.length; i++) {
    const c = grid.children[i];
    if (c.classList && c.classList.contains("card") && c.style.display !== "none") visible.push(c);
  }
  if (visible.length >= 3) {
    grid.classList.add("scrollable");
    const h0 = visible[0].offsetHeight;
    const h1 = visible[1].offsetHeight;
    let cap = (h0 && h1) ? (h0 + h1 + 7 + 2) : 0;
    if (window.innerWidth > 940) {
      const prog = document.querySelector(".progress-bento");
      const sched = document.querySelector(".schedule-bento");
      const schedHead = sched ? sched.querySelector(".bento-head") : null;
      if (prog && sched && schedHead) {
        const cs = getComputedStyle(sched);
        const chrome = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) +
                       schedHead.offsetHeight + parseFloat(getComputedStyle(schedHead).marginBottom);
        const avail = Math.max(120, Math.floor(prog.offsetHeight - chrome));
        cap = cap ? Math.min(cap, avail) : avail;
      }
    }
    grid.style.maxHeight = cap ? (cap + "px") : "";
  } else {
    grid.classList.remove("scrollable");
    grid.style.maxHeight = "";
    grid.scrollTop = 0;
  }
}

export function refreshEmpty() {
  if (!emptyState) return;
  const has = recordsOn(ui.selectedDate).length > 0;
  emptyState.style.display = has ? "none" : "";
  if (!has) {
    const any = records.size > 0;
    const titleEl = document.getElementById("emptyTitle");
    const textEl = document.getElementById("emptyText");
    if (titleEl) titleEl.textContent = any ? "Nothing planned for this day." : "The café is quiet.";
    if (textEl) {
      textEl.textContent = any
        ? "Pick another day in the calendar, or create a session for this one."
        : "Pull up a chair and create your first session — e.g. “Mathematical Analysis” for 45 minutes.";
    }
  }
  syncScheduleScroll();
}

export function renderWhen(ev) {
  const el = ev.el;
  if (!el) return;
  el.when.textContent = "";
  const r = ev.rec;
  const subj = subjectOf(r.subjectId);
  el.card.style.setProperty("--subj", subj ? subjColor(subj) : "transparent");
  if (subj) {
    const chip = document.createElement("span");
    chip.className = "subj-chip";
    const dot = document.createElement("span");
    dot.className = "subj-dot";
    dot.style.setProperty("--c", subjColor(subj));
    chip.appendChild(dot);
    chip.appendChild(document.createTextNode(subj.name));
    el.when.appendChild(chip);
  }
  const span = document.createElement("span");
  span.textContent = r.time ? "🕘 " + r.time : "🕘 Any time";
  el.when.appendChild(span);
  if (r.seriesId) {
    const s = document.createElement("span");
    s.className = "series-tag";
    s.textContent = "🔁 " + (r.seriesLabel || "Repeats");
    s.title = "Part of a repeating series";
    el.when.appendChild(s);
  }
  if (r.status === "completed") {
    const b = document.createElement("span");
    b.className = "badge" + (ev._freshBadge ? " fresh" : "");
    ev._freshBadge = false;
    b.textContent = "✓ Completed";
    el.when.appendChild(b);
  }
}

export function updateCard(ev) {
  const el = ev.el;
  if (!el) return;

  const onBreak = ev.state === "break" || (ev.state === "paused" && ev.resumeTo === "break");
  let big, sub, meta;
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

  el.time.textContent = big;
  el.sub.textContent  = sub;

  const pct = ev.total > 0 ? ((ev.total - ev.remaining) / ev.total) * 100 : 0;
  el.bar.style.width = Math.min(100, Math.max(0, pct)).toFixed(2) + "%";

  if (ev.state === "overtime") {
    meta = fmt(ev.total) + " complete · +" + fmt(ev.overtimeElapsed) + " overtime";
  } else if (onBreak) {
    meta = fmt(ev.remaining) + " of " + fmt(ev.total) + " left · study timer paused";
  } else {
    meta = fmt(ev.remaining) + " of " + fmt(ev.total) + " left";
    if (ev.breakEnabled && ev.state !== "idle") {
      meta += " · break in " + fmt(Math.max(0, ev.untilBreak));
    }
  }
  el.meta.textContent = meta;

  el.card.classList.toggle("running", ev.state === "running");
  el.card.classList.toggle("on-break", onBreak);
  el.card.classList.toggle("done", ev.state === "overtime");

  el.toggle.textContent =
    (ev.state === "running" || ev.state === "break") ? "Pause"
    : ev.state === "paused" ? "Resume"
    : ev.state === "overtime" ? "Restart"
    : "Start";

  if (el.rowPlay) {
    el.rowPlay.textContent = (ev.state === "running" || ev.state === "break") ? "⏸"
      : ev.state === "overtime" ? "■" : "▶";
    el.rowPlay.title = ev.state === "overtime" ? "End session" : el.toggle.textContent;
  }
}

export function buildCard(ev) {
  const card = document.createElement("div");
  card.className = "card";
  card.innerHTML =
    '<div class="card-head">' +
      '<h3 class="card-title"></h3>' +
      '<div class="time" data-ref="time">00:00</div>' +
      '<div class="card-tools">' +
        '<button type="button" class="icon-btn row-play" data-act="toggle" title="Start / Pause" aria-label="Start or pause timer">▶</button>' +
        '<button type="button" class="icon-btn card-gear" data-act="menu" aria-haspopup="menu" aria-expanded="false" title="Event actions" aria-label="Event actions"><span class="gear-glyph" aria-hidden="true">⚙</span></button>' +
        '<button type="button" class="icon-btn card-dismiss" data-act="remove" title="Delete event" aria-label="Delete event">×</button>' +
        '<div class="card-menu" role="menu">' +
          '<button type="button" role="menuitem" data-act="tpl"><span class="mi" aria-hidden="true">☆</span>Save as template</button>' +
          '<button type="button" role="menuitem" data-act="note"><span class="mi" aria-hidden="true">📝</span>Session note</button>' +
          '<button type="button" role="menuitem" data-act="edit"><span class="mi" aria-hidden="true">✎</span>Edit event</button>' +
          '<button type="button" role="menuitem" data-act="focus"><span class="mi" aria-hidden="true">⛶</span>Focus mode</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="card-when" data-ref="when"></div>' +
    '<div class="sublabel" data-ref="sub"></div>' +
    '<div class="bar"><div class="bar-fill" data-ref="bar"></div></div>' +
    '<div class="meta" data-ref="meta"></div>' +
    '<div class="controls">' +
      '<button type="button" class="btn primary small" data-act="toggle">Start</button>' +
      '<button type="button" class="btn ghost small" data-act="reset">Reset</button>' +
    '</div>';

  card.querySelector(".card-title").textContent = ev.name;
  const tools = card.querySelector(".card-tools");
  const gearBtn = card.querySelector(".card-gear");
  const menuEl = card.querySelector(".card-menu");

  ev.el = {
    card:    card,
    time:    card.querySelector('[data-ref="time"]'),
    sub:     card.querySelector('[data-ref="sub"]'),
    bar:     card.querySelector('[data-ref="bar"]'),
    meta:    card.querySelector('[data-ref="meta"]'),
    when:    card.querySelector('[data-ref="when"]'),
    toggle:  card.querySelector('.controls [data-act="toggle"]'),
    rowPlay: card.querySelector('.row-play')
  };
  renderWhen(ev);

  menuEl.addEventListener("click", function (e) {
    const btn = e.target.closest("button[data-act]");
    if (!btn) return;
    e.stopPropagation();
    const act = btn.dataset.act;
    closeCardMenus(null);
    if (act === "focus") emit("focus:open", ev);
    else if (act === "edit") emit("modal:open", ev);
    else if (act === "note") noteForEvent(ev);
    else if (act === "tpl") saveEventAsTemplate(ev.rec);
  });

  card.addEventListener("click", function (e) {
    const btn = e.target.closest("button[data-act]");
    if (!btn) {
      emit("stage:select", ev);
      return;
    }
    const act = btn.dataset.act;
    if (act === "menu") {
      e.stopPropagation();
      const opening = !tools.classList.contains("open");
      closeCardMenus(opening ? tools : null);
      if (opening) {
        emit("settings:close");
        tools.classList.add("open");
        card.classList.add("menu-open");
        gearBtn.setAttribute("aria-expanded", "true");
        document.body.appendChild(menuEl);
        menuEl.classList.add("floating");
        tools._floatingMenu = menuEl;
        const rect = gearBtn.getBoundingClientRect();
        const mw = menuEl.offsetWidth || 196;
        const mh = menuEl.offsetHeight || 168;
        const left = Math.max(8, Math.min(window.innerWidth - mw - 8, rect.right - mw));
        let top = rect.bottom + 6;
        if (top + mh > window.innerHeight - 10) {
          top = Math.max(8, rect.top - mh - 6);
        }
        menuEl.style.left = Math.round(left) + "px";
        menuEl.style.top = Math.round(top) + "px";
      }
      return;
    }
    if (act === "toggle") {
      emit("stage:select", ev);
      if (ev.state === "overtime") endSession(ev);
      else toggleEvent(ev);
    } else if (act === "reset") {
      emit("stage:select", ev);
      resetEvent(ev);
    } else if (act === "remove") {
      closeCardMenus(null);
      removeEvent(ev);
    } else if (act === "focus") emit("focus:open", ev);
    else if (act === "edit") emit("modal:open", ev);
    else if (act === "note") noteForEvent(ev);
    else if (act === "tpl") saveEventAsTemplate(ev.rec);
  });

  if (grid) grid.appendChild(card);
}

export function ensureEvent(rec) {
  for (let i = 0; i < events.length; i++) if (events[i].id === rec.id) return events[i];
  const ev = createEventModel(rec);
  buildCard(ev);
  updateCard(ev);
  return ev;
}

export function seriesFrom(rec, includeEarlier) {
  const out = [];
  records.forEach(function (r) {
    if (r.seriesId && r.seriesId === rec.seriesId && (includeEarlier || r.date >= rec.date)) out.push(r);
  });
  out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return out;
}

function deleteRecord(rec) {
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.id !== rec.id) continue;
    events.splice(i, 1);
    if (ev.el) ev.el.card.remove();
    if (ui.focusEvent === ev) emit("focus:close");
    closeSession(ev);
    break;
  }
  records.delete(rec.id);
  removeFrom("events", rec.id);
}

export function removeEvent(ev) {
  const rec = ev.rec;
  let ask;
  if (rec.seriesId) {
    const following = seriesFrom(rec, false).length, all = seriesFrom(rec, true).length;
    ask = askChoice("Delete repeating event", "“" + rec.name + "” is part of a series (" + all + " events). Study time you already did stays in your stats.", [
      { label: "Only this event", value: "one", kind: "danger" },
      { label: "This and following (" + following + ")", value: "following", kind: "ghost" },
      { label: "All events in the series (" + all + ")", value: "all", kind: "ghost" }
    ]);
  } else {
    ask = askChoice("Delete event?", "“" + rec.name + "” will be removed from your calendar. Study time you already did stays in your stats.", [
      { label: "Delete", value: "one", kind: "danger" }
    ]);
  }
  ask.then(function (choice) {
    if (!choice) return;
    const list = choice === "one" ? [rec] : seriesFrom(rec, choice === "all");
    list.forEach(deleteRecord);
    emit("calendar:render");
    emit("dayhead:render");
    refreshEmpty();
    emit("stage:update");
    updateFavicon(true);
    if (list.length > 1) toast("🗑 Deleted " + list.length + " events.", "good");
  });
}

export function showDay(key) {
  closeCardMenus(null);
  ui.selectedDate = key;
  const d = parseKey(key);
  if (d.getMonth() !== ui.viewMonth.getMonth() || d.getFullYear() !== ui.viewMonth.getFullYear()) {
    ui.viewMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  }
  recordsOn(key).forEach(function (rec) {
    const ev = ensureEvent(rec);
    if (grid && ev.el) grid.appendChild(ev.el.card);
  });
  events.forEach(function (ev) {
    if (ev.el) ev.el.card.style.display = ev.rec.date === key ? "" : "none";
  });
  emit("calendar:render");
  emit("dayhead:render");
  refreshEmpty();
  emit("quickbar:render");
  emit("stage:update");
}

export function initSchedule() {
  grid       = document.getElementById("grid");
  emptyState = document.getElementById("emptyState");

  document.addEventListener("click", function (e) {
    if (!e.target.closest(".card-tools") && !e.target.closest(".card-menu")) closeCardMenus(null);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    const openTools = document.querySelector(".card-tools.open");
    if (openTools) {
      e.stopImmediatePropagation();
      const gear = openTools.querySelector(".card-gear");
      closeCardMenus(null);
      if (gear) gear.focus();
    }
  });

  if (grid) grid.addEventListener("scroll", function () { closeCardMenus(null); }, { passive: true });
  window.addEventListener("resize", function () {
    closeCardMenus(null);
    syncScheduleScroll();
  });

  on("menus:close", function (except) { closeCardMenus(except || null); });
  on("card:render", updateCard);
  on("card:when", renderWhen);
  on("day:select", showDay);
  on("event:remove", removeEvent);
  on("subjects:changed", function () { events.forEach(renderWhen); });
}
