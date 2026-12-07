/* =========================================================
   TEMPLATES & CENTERED HORIZONTAL QUICK START BAR
   Layer 3
   ========================================================= */
import { records, templates, settings, ui, emit, on } from "../state.js";
import { save, saveTo, saveMany, removeFrom, saveSetting } from "../storage/db.js";
import { ac } from "../media/audio.js";
import { subjectOf, subjColor } from "./sessions.js";
import {
  DEFAULT_TEMPLATES, newId, todayKey, parseKey, fmtMinutes,
  normalize, normTemplate, el, toast
} from "../utils.js";

let quickBento, quickBar, tplOverlay, tplList, quickToggle;

export function sortedTemplates() {
  return Array.from(templates.values()).sort(function (a, b) {
    return (a.order - b.order) || (a.createdAt < b.createdAt ? -1 : 1);
  });
}

export function tplMeta(t) {
  const subj = subjectOf(t.subjectId);
  return fmtMinutes(t.durationMin) +
    (t.breakEnabled ? " · " + t.lenMin + "′ break every " + t.everyMin + "′" : " · no breaks") +
    (subj ? " · " + subj.name : "");
}

export function seedTemplates() {
  if (settings.templatesSeeded) return;
  if (!templates.size) {
    const list = DEFAULT_TEMPLATES.map(function (d, i) {
      return normTemplate(Object.assign({ id: newId(), order: i }, d));
    });
    list.forEach(function (t) { templates.set(t.id, t); });
    saveMany("templates", list);
  }
  saveSetting("templatesSeeded", true);
}

export function addTemplate(fields) {
  let maxOrder = -1;
  templates.forEach(function (t) { maxOrder = Math.max(maxOrder, t.order); });
  const t = normTemplate(Object.assign({ id: newId(), order: maxOrder + 1 }, fields));
  if (!t) return null;
  templates.set(t.id, t);
  saveTo("templates", t);
  renderQuickBar();
  return t;
}

export function sameAsTemplate(f) {
  let found = null;
  templates.forEach(function (t) {
    if (
      t.name === f.name &&
      t.subjectId === (f.subjectId || null) &&
      t.durationMin === f.durationMin &&
      t.breakEnabled === f.breakEnabled &&
      (!f.breakEnabled || (t.everyMin === f.everyMin && t.lenMin === f.lenMin))
    ) found = t;
  });
  return found;
}

export function saveEventAsTemplate(rec) {
  const f = {
    name: rec.name,
    subjectId: rec.subjectId,
    durationMin: rec.durationMin,
    breakEnabled: rec.breakEnabled,
    everyMin: rec.everyMin,
    lenMin: rec.lenMin
  };
  if (sameAsTemplate(f)) {
    toast("☆ “" + rec.name + "” is already a template.", "good");
    return;
  }
  addTemplate(f);
  toast("☆ Saved “" + rec.name + "” as a template — it's in Quick start now.", "good");
}

function startFromTemplate(t) {
  ac();
  const subj = subjectOf(t.subjectId);
  const rec = normalize({
    id: newId(),
    name: t.name,
    subjectId: subj ? subj.id : null,
    date: ui.selectedDate,
    time: "",
    durationMin: t.durationMin,
    breakEnabled: t.breakEnabled,
    everyMin: t.everyMin,
    lenMin: t.lenMin,
    status: "planned",
    createdAt: new Date().toISOString()
  });
  records.set(rec.id, rec);
  save(rec);
  if (subj) ui.lastSubjectId = subj.id;
  emit("template:started", { rec, template: t });
}

export function renderQuickBar() {
  if (!quickBar) return;
  const list = sortedTemplates();
  if (quickBento) quickBento.hidden = !settings.showQuickStart;
  quickBar.hidden = !settings.showQuickStart;
  quickBar.textContent = "";
  if (!settings.showQuickStart) return;
  if (!list.length) {
    const add = el("button", "tpl-chip", "＋ Add a template");
    add.type = "button";
    add.addEventListener("click", openTplManager);
    quickBar.appendChild(add);
    return;
  }
  list.forEach(function (t) {
    const b = el("button", "tpl-chip");
    b.type = "button";
    const subj = subjectOf(t.subjectId);
    if (subj) {
      const dot = el("span", "subj-dot");
      dot.style.setProperty("--c", subjColor(subj));
      b.appendChild(dot);
    }
    b.appendChild(document.createTextNode(t.name));
    b.appendChild(el("span", "dur", fmtMinutes(t.durationMin)));
    b.title = tplMeta(t) + " — click to " + (ui.selectedDate === todayKey() ? "start now" : "add to this day");
    b.addEventListener("click", function () { startFromTemplate(t); });
    quickBar.appendChild(b);
  });
}

function swapOrder(list, i, j) {
  if (j < 0 || j >= list.length) return;
  list.forEach(function (t, k) { t.order = k; });
  const a = list[i], b = list[j];
  const tmp = a.order; a.order = b.order; b.order = tmp;
  saveMany("templates", list);
  renderTplManager();
  renderQuickBar();
}

export function renderTplManager() {
  if (!tplList) return;
  if (quickToggle) quickToggle.checked = !!settings.showQuickStart;
  tplList.textContent = "";
  const list = sortedTemplates();
  if (!list.length) tplList.appendChild(el("div", "stats-empty", "No templates yet. Create one, or use ☆ on any event card."));
  list.forEach(function (t, i) {
    const row = el("div", "tpl-row");
    const dot = el("span", "subj-dot");
    dot.style.setProperty("--c", subjColor(subjectOf(t.subjectId)));
    row.appendChild(dot);
    const info = el("div", "tpl-info");
    info.appendChild(el("div", "tpl-name", t.name));
    info.appendChild(el("div", "tpl-meta", tplMeta(t)));
    row.appendChild(info);
    function btn(txt, title, fn, disabled) {
      const b = el("button", "icon-btn focus-icon", txt);
      b.type = "button"; b.title = title; b.setAttribute("aria-label", title + ": " + t.name);
      b.disabled = !!disabled;
      b.addEventListener("click", fn);
      row.appendChild(b);
    }
    btn("↑", "Move up", function () { swapOrder(list, i, i - 1); }, i === 0);
    btn("↓", "Move down", function () { swapOrder(list, i, i + 1); }, i === list.length - 1);
    btn("✎", "Edit", function () { closeTplManager(); emit("template:openModal", { tpl: t, returnToManager: true }); });
    btn("✕", "Delete", function () {
      templates.delete(t.id);
      removeFrom("templates", t.id);
      renderTplManager();
      renderQuickBar();
    });
    tplList.appendChild(row);
  });
}

export function openTplManager() {
  if (!tplOverlay) return;
  renderTplManager();
  tplOverlay.classList.add("open");
  setTimeout(function () {
    const doneBtn = document.getElementById("tplDone");
    if (doneBtn) doneBtn.focus();
  }, 80);
}

function closeTplManager() {
  if (tplOverlay) tplOverlay.classList.remove("open");
}

export function initTemplates() {
  quickBento  = document.getElementById("quickBento");
  quickBar    = document.getElementById("quickBar");
  tplOverlay  = document.getElementById("tplOverlay");
  tplList     = document.getElementById("tplList");
  quickToggle = document.getElementById("quickToggle");

  const quickGearBtn = document.getElementById("quickGearBtn");
  if (quickGearBtn) quickGearBtn.addEventListener("click", openTplManager);

  const tplDone = document.getElementById("tplDone");
  if (tplDone) tplDone.addEventListener("click", closeTplManager);

  const tplNew = document.getElementById("tplNew");
  if (tplNew) {
    tplNew.addEventListener("click", function () {
      closeTplManager();
      emit("template:openModal", { tpl: null, returnToManager: true });
    });
  }

  if (tplOverlay) {
    tplOverlay.addEventListener("mousedown", function (e) { if (e.target === tplOverlay) closeTplManager(); });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && tplOverlay && tplOverlay.classList.contains("open")) closeTplManager();
  });

  if (quickToggle) {
    quickToggle.addEventListener("change", function () {
      saveSetting("showQuickStart", quickToggle.checked);
      renderQuickBar();
      if (!quickToggle.checked) toast("Quick start hidden — turn it back on from ＋ Create Event → “Manage templates”.", "good");
    });
  }

  on("quickbar:render", renderQuickBar);
  on("subjects:changed", renderQuickBar);
  on("templates:openManager", openTplManager);
}
