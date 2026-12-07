/* =========================================================
   CREATE / EDIT EVENT & TEMPLATE MODAL (WITH REPEATING SERIES)
   Layer 3
   ========================================================= */
import { events, records, templates, ui, emit, on } from "../state.js";
import { save, saveTo, saveMany } from "../storage/db.js";
import { ac } from "../media/audio.js";
import { NEW_SUBJECT, subjectOf, subjColor, activeSubjects, nextSubjectColor, createSubject } from "./sessions.js";
import { sortedTemplates, addTemplate, sameAsTemplate, renderQuickBar, openTplManager } from "./templates.js";
import { persistTimer, resetEvent, markCompleted } from "./timer.js";
import { ensureEvent, showDay, seriesFrom, renderWhen, updateCard } from "./schedule.js";
import {
  SUBJ_COLORS, clampInt, newId, dateKey, parseKey, isDateKey,
  addDays, fmtMinutes, normalize, normTemplate, el, toast
} from "../utils.js";

const MANAGE_TPL = "__manage__";
const MAX_SERIES_DAYS = 366;

let overlay, openBtn, cancelBtn, form;
let fName, fDate, fTime, fDuration, fBreaks, fEvery, fLen, breakFields;
let fSubject, fSubjectDot, newSubjFields, fNewSubject, fNewSwatches;
let modalTitle, modalHint, submitBtn, HINT_CREATE;
let dateRow, fromTplWrap, saveTplWrap, fFromTpl, fSaveTpl;
let repeatFields, editScope, fRepeat, fUntil, fUntilWrap, fWeekdays;

let newSubjColor = 0;
let editingId = null;
let tplMode = null;
let returnToTplManager = false;
let pickedDays = [];

function dayName(dow, style) {
  return new Date(2024, 0, 7 + dow).toLocaleDateString([], { weekday: style || "short" });
}

export function populateSubjectSelect(selectedId) {
  if (!fSubject) return;
  fSubject.textContent = "";
  const none = el("option", null, "— No subject —");
  none.value = "";
  fSubject.appendChild(none);
  const list = activeSubjects();
  const cur = subjectOf(selectedId);
  if (cur && cur.archived) list.push(cur);
  list.forEach(function (s) {
    const o = el("option", null, s.name + (s.archived ? " (archived)" : ""));
    o.value = s.id;
    fSubject.appendChild(o);
  });
  const add = el("option", null, "＋ New subject…");
  add.value = NEW_SUBJECT;
  fSubject.appendChild(add);
  fSubject.value = cur ? cur.id : (selectedId === NEW_SUBJECT ? NEW_SUBJECT : "");
  onSubjectPick();
}

function renderNewSwatches() {
  if (!fNewSwatches) return;
  fNewSwatches.textContent = "";
  for (let i = 0; i < SUBJ_COLORS; i++) {
    const b = el("button", "swatch");
    b.type = "button";
    b.style.setProperty("--c", "var(--s" + i + ")");
    b.setAttribute("aria-label", "Color " + (i + 1));
    b.setAttribute("aria-pressed", i === newSubjColor ? "true" : "false");
    b.dataset.color = i;
    fNewSwatches.appendChild(b);
  }
}

function onSubjectPick() {
  if (!fSubject) return;
  const isNew = fSubject.value === NEW_SUBJECT;
  newSubjFields.classList.toggle("fieldset-hidden", !isNew);
  fSubjectDot.style.setProperty("--c", isNew ? "var(--s" + newSubjColor + ")" : subjColor(subjectOf(fSubject.value)));
}

function resolveSubject() {
  if (fSubject.value !== NEW_SUBJECT) return fSubject.value || null;
  const s = createSubject(fNewSubject.value, newSubjColor);
  if (!s) {
    toast("Give the new subject a name (or pick “No subject”).", "break");
    fNewSubject.focus();
    return undefined;
  }
  emit("stats:refresh");
  return s.id;
}

function renderWeekdayChips() {
  if (!fWeekdays) return;
  fWeekdays.textContent = "";
  [1, 2, 3, 4, 5, 6, 0].forEach(function (dow) {
    const b = el("button", "wd-chip", dayName(dow));
    b.type = "button";
    b.dataset.dow = dow;
    b.setAttribute("aria-pressed", pickedDays.indexOf(dow) !== -1 ? "true" : "false");
    fWeekdays.appendChild(b);
  });
}

function onRepeatChange() {
  const v = fRepeat.value;
  fUntilWrap.classList.toggle("fieldset-hidden", v === "none");
  fWeekdays.classList.toggle("fieldset-hidden", v !== "weekly");
  const start = isDateKey(fDate.value) ? fDate.value : ui.selectedDate;
  if (v !== "none" && (!isDateKey(fUntil.value) || fUntil.value < start)) {
    fUntil.value = dateKey(addDays(parseKey(start), 7 * 8 - 1));
  }
  if (v === "weekly" && !pickedDays.length) pickedDays = [parseKey(start).getDay()];
  renderWeekdayChips();
}

function seriesDates(startKey, untilKey, freq, days) {
  const out = [];
  let d = parseKey(startKey);
  const end = parseKey(untilKey);
  for (let n = 0; n < MAX_SERIES_DAYS && d <= end; n++, d = addDays(d, 1)) {
    const dow = d.getDay();
    if (freq === "daily" || (freq === "weekdays" && dow >= 1 && dow <= 5) ||
        (freq === "weekly" && days.indexOf(dow) !== -1)) out.push(dateKey(d));
  }
  return out;
}

function seriesLabelFor(freq, days) {
  if (freq === "daily") return "Every day";
  if (freq === "weekdays") return "Weekdays";
  const order = [1, 2, 3, 4, 5, 6, 0];
  return "Weekly · " + days.slice().sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); })
                            .map(function (d) { return dayName(d); }).join(", ");
}

function fillFormFromTemplate(t) {
  fName.value = t.name;
  fDuration.value = t.durationMin;
  fBreaks.checked = t.breakEnabled;
  fEvery.value = t.everyMin;
  fLen.value = t.lenMin;
  breakFields.classList.toggle("fieldset-hidden", !t.breakEnabled);
  const s = subjectOf(t.subjectId);
  populateSubjectSelect(s && !s.archived ? s.id : (s ? s.id : null));
}

function fillFromTplSelect() {
  fFromTpl.textContent = "";
  const blank = el("option", null, "— Blank —");
  blank.value = "";
  fFromTpl.appendChild(blank);
  sortedTemplates().forEach(function (t) {
    const o = el("option", null, t.name + " · " + fmtMinutes(t.durationMin));
    o.value = t.id;
    fFromTpl.appendChild(o);
  });
  const m = el("option", null, "⚙ Manage templates…");
  m.value = MANAGE_TPL;
  fFromTpl.appendChild(m);
  fFromTpl.value = "";
}

export function openModal(ev) {
  ac();
  if (ev && ev.rec) {
    const r = ev.rec;
    editingId = r.id;
    modalTitle.textContent = "Edit Event";
    modalHint.textContent = "Change anything — progress on a running timer is kept.";
    submitBtn.textContent = "Save changes";
    fName.value = r.name;
    fDate.value = r.date;
    fTime.value = r.time;
    fDuration.value = r.durationMin;
    fBreaks.checked = r.breakEnabled;
    fEvery.value = r.everyMin;
    fLen.value = r.lenMin;
    breakFields.classList.toggle("fieldset-hidden", !r.breakEnabled);
    populateSubjectSelect(r.subjectId);
  } else {
    editingId = null;
    fDate.value = ui.selectedDate;
    const ls = subjectOf(ui.lastSubjectId);
    populateSubjectSelect(ls && !ls.archived ? ls.id : null);
  }
  const editingSeries = !!(ev && ev.rec && ev.rec.seriesId);
  repeatFields.classList.toggle("fieldset-hidden", !!(ev && ev.rec));
  editScope.classList.toggle("fieldset-hidden", !editingSeries);
  if (editingSeries) {
    form.querySelector('input[name="scope"][value="one"]').checked = true;
    editScope.querySelector("legend").textContent =
      "Apply changes to (🔁 " + (ev.rec.seriesLabel || "series") + ")";
  }
  onRepeatChange();
  tplMode = null;
  dateRow.classList.remove("fieldset-hidden");
  fromTplWrap.classList.toggle("fieldset-hidden", !!(ev && ev.rec));
  saveTplWrap.classList.toggle("fieldset-hidden", !!(ev && ev.rec));
  if (!(ev && ev.rec)) fillFromTplSelect();
  overlay.classList.add("open");
  setTimeout(function () { fName.focus(); }, 120);
}

export function openTemplateModal(t, fromManager) {
  openModal(null);
  tplMode = t ? t.id : "new";
  returnToTplManager = !!fromManager;
  modalTitle.textContent = t ? "Edit template" : "New template";
  modalHint.textContent = "Templates remember the name, subject, duration and breaks — not the date.";
  submitBtn.textContent = t ? "Save template" : "Create template";
  [dateRow, repeatFields, fromTplWrap, saveTplWrap].forEach(function (x) { x.classList.add("fieldset-hidden"); });
  if (t) fillFormFromTemplate(t);
}

function closeModal() {
  overlay.classList.remove("open");
  editingId = null;
  tplMode = null;
  dateRow.classList.remove("fieldset-hidden");
  if (returnToTplManager) { returnToTplManager = false; setTimeout(openTplManager, 50); }
  modalTitle.textContent = "Create Event";
  modalHint.textContent = HINT_CREATE;
  submitBtn.textContent = "Create Event";
  form.reset();
  fDuration.value = 45;
  fBreaks.checked = true;
  fEvery.value = 45;
  fLen.value = 5;
  breakFields.classList.remove("fieldset-hidden");
  fNewSubject.value = "";
  newSubjFields.classList.add("fieldset-hidden");
  fRepeat.value = "none";
  fUntil.value = "";
  pickedDays = [];
}

function applyEdit(rec, cfg, quiet) {
  const timingChanged = rec.durationMin !== cfg.durationMin || rec.breakEnabled !== cfg.breakEnabled ||
                        rec.everyMin !== cfg.everyMin || rec.lenMin !== cfg.lenMin;
  const moved = rec.date !== cfg.date;
  Object.keys(cfg).forEach(function (k) { rec[k] = cfg[k]; });

  let ev = null;
  for (let i = 0; i < events.length; i++) if (events[i].id === rec.id) ev = events[i];

  if (ev) {
    ev.name = rec.name;
    if (ev.el) ev.el.card.querySelector(".card-title").textContent = rec.name;
    if (ev.session) { ev.session.subjectId = rec.subjectId; saveTo("sessions", ev.session); }

    if (timingChanged) {
      const elapsed = ev.total - ev.remaining;
      ev.total        = rec.durationMin * 60;
      ev.breakEnabled = rec.breakEnabled;
      ev.breakEvery   = rec.everyMin * 60;
      ev.breakLen     = rec.lenMin * 60;

      if (ev.state === "idle") {
        resetEvent(ev);
      } else {
        ev.remaining      = Math.max(0, ev.total - elapsed);
        ev.untilBreak     = Math.min(ev.untilBreak, ev.breakEvery);
        ev.breakRemaining = Math.min(ev.breakRemaining, ev.breakLen);
        if (ev.state === "overtime" && ev.remaining > 0) {
          ev.state = "paused"; ev.resumeTo = "running"; ev.overtimeElapsed = 0;
        } else if (ev.remaining <= 0 && ev.state !== "overtime") {
          ev.state = "overtime"; ev.resumeTo = null; ev.overtimeElapsed = 0;
          markCompleted(ev);
        }
        persistTimer(ev);
      }
    }
    renderWhen(ev);
    updateCard(ev);
    emit("focus:update");
  }

  save(rec);
  if (quiet) return;
  showDay(rec.date);
  emit("stats:refresh");
  toast("✎ Saved “" + rec.name + "”" + (moved
    ? " — moved to " + parseKey(rec.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) + "."
    : "."), "good");
}

export function initEventModal() {
  overlay       = document.getElementById("overlay");
  openBtn       = document.getElementById("openBtn");
  cancelBtn     = document.getElementById("cancelBtn");
  form          = document.getElementById("eventForm");
  fName         = document.getElementById("fName");
  fDate         = document.getElementById("fDate");
  fTime         = document.getElementById("fTime");
  fDuration     = document.getElementById("fDuration");
  fBreaks       = document.getElementById("fBreaks");
  fEvery        = document.getElementById("fEvery");
  fLen          = document.getElementById("fLen");
  breakFields   = document.getElementById("breakFields");
  fSubject      = document.getElementById("fSubject");
  fSubjectDot   = document.getElementById("fSubjectDot");
  newSubjFields = document.getElementById("newSubjectFields");
  fNewSubject   = document.getElementById("fNewSubject");
  fNewSwatches  = document.getElementById("fNewSwatches");
  modalTitle    = document.getElementById("modalTitle");
  modalHint     = document.getElementById("modalHint");
  submitBtn     = document.getElementById("submitBtn");
  HINT_CREATE   = modalHint ? modalHint.textContent : "";
  dateRow       = document.getElementById("dateRow");
  fromTplWrap   = document.getElementById("fromTplWrap");
  saveTplWrap   = document.getElementById("saveTplWrap");
  fFromTpl      = document.getElementById("fFromTpl");
  fSaveTpl      = document.getElementById("fSaveTpl");
  repeatFields  = document.getElementById("repeatFields");
  editScope     = document.getElementById("editScope");
  fRepeat       = document.getElementById("fRepeat");
  fUntil        = document.getElementById("fUntil");
  fUntilWrap    = document.getElementById("fUntilWrap");
  fWeekdays     = document.getElementById("fWeekdays");

  if (fNewSwatches) {
    fNewSwatches.addEventListener("click", function (e) {
      const b = e.target.closest(".swatch");
      if (!b) return;
      newSubjColor = +b.dataset.color;
      renderNewSwatches();
      onSubjectPick();
    });
  }
  if (fSubject) {
    fSubject.addEventListener("change", function () {
      if (fSubject.value === NEW_SUBJECT) {
        newSubjColor = nextSubjectColor();
        renderNewSwatches();
        setTimeout(function () { fNewSubject.focus(); }, 0);
      }
      onSubjectPick();
    });
  }
  if (fFromTpl) {
    fFromTpl.addEventListener("change", function () {
      if (fFromTpl.value === MANAGE_TPL) { closeModal(); openTplManager(); return; }
      const t = templates.get(fFromTpl.value);
      if (t) fillFormFromTemplate(t);
    });
  }
  if (openBtn) openBtn.addEventListener("click", function () { openModal(null); });
  if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
  if (overlay) {
    overlay.addEventListener("mousedown", function (e) { if (e.target === overlay) closeModal(); });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && overlay && overlay.classList.contains("open")) closeModal();
  });
  if (fBreaks) {
    fBreaks.addEventListener("change", function () {
      breakFields.classList.toggle("fieldset-hidden", !fBreaks.checked);
    });
  }
  if (fWeekdays) {
    fWeekdays.addEventListener("click", function (e) {
      const b = e.target.closest(".wd-chip");
      if (!b) return;
      const dow = +b.dataset.dow, i = pickedDays.indexOf(dow);
      if (i === -1) pickedDays.push(dow); else pickedDays.splice(i, 1);
      renderWeekdayChips();
    });
  }
  if (fRepeat) fRepeat.addEventListener("change", onRepeatChange);
  if (fDate) fDate.addEventListener("change", function () { if (fRepeat.value !== "none") onRepeatChange(); });

  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      ac();

      const name         = (fName.value || "").trim() || "Focus session";
      const durationMin  = clampInt(fDuration.value, 1, 180, 45);
      const breakEnabled = fBreaks.checked;
      const everyMin     = clampInt(fEvery.value, 1, 180, 45);
      const lenMin       = clampInt(fLen.value, 1, 60, 5);
      const subjectId    = resolveSubject();
      if (subjectId === undefined) return;
      const tplFields = { name, subjectId, durationMin, breakEnabled, everyMin, lenMin };

      if (tplMode) {
        const prev = tplMode !== "new" ? templates.get(tplMode) : null;
        if (prev) {
          const t = normTemplate(Object.assign({}, prev, tplFields));
          templates.set(t.id, t);
          saveTo("templates", t);
          renderQuickBar();
          toast("☆ Template “" + t.name + "” saved.", "good");
        } else {
          addTemplate(tplFields);
          toast("☆ Template “" + name + "” created — it's in Quick start.", "good");
        }
        closeModal();
        return;
      }
      ui.lastSubjectId = subjectId;

      if (!editingId && fSaveTpl.checked) {
        if (!sameAsTemplate(tplFields)) addTemplate(tplFields);
      }

      if (editingId && records.has(editingId)) {
        const target = records.get(editingId);
        const cfg = {
          name,
          date: isDateKey(fDate.value) ? fDate.value : target.date,
          time: fTime.value || "",
          durationMin, breakEnabled, everyMin, lenMin, subjectId
        };
        const scopeEl = form.querySelector('input[name="scope"]:checked');
        if (target.seriesId && scopeEl && scopeEl.value === "following") {
          const shift = Math.round((parseKey(cfg.date) - parseKey(target.date)) / 86400000);
          const list = seriesFrom(target, false);
          list.forEach(function (r) {
            const c = Object.assign({}, cfg, { date: dateKey(addDays(parseKey(r.date), shift)) });
            applyEdit(r, c, true);
          });
          showDay(cfg.date);
          emit("stats:refresh");
          toast("✎ Updated " + list.length + " events in the series.", "good");
        } else {
          applyEdit(target, cfg);
        }
        closeModal();
        return;
      }

      const repeat = fRepeat.value;
      if (repeat !== "none") {
        const start = isDateKey(fDate.value) ? fDate.value : ui.selectedDate;
        const until = isDateKey(fUntil.value) ? fUntil.value : start;
        if (repeat === "weekly" && !pickedDays.length) {
          toast("Pick at least one day of the week.", "break");
          return;
        }
        const dates = seriesDates(start, until, repeat, pickedDays);
        if (!dates.length) {
          toast("No dates match — check the days and the “Until” date.", "break");
          return;
        }
        const seriesId = newId(), label = seriesLabelFor(repeat, pickedDays);
        const now = new Date().toISOString();
        const list = dates.map(function (d) {
          return normalize({
            id: newId(), name, subjectId, date: d, time: fTime.value || "",
            durationMin, breakEnabled, everyMin, lenMin,
            status: "planned", createdAt: now, seriesId, seriesLabel: label
          });
        });
        list.forEach(function (r) { records.set(r.id, r); });
        saveMany("events", list);
        showDay(list[0].date);
        const last = parseKey(dates[dates.length - 1]).toLocaleDateString([], { month: "short", day: "numeric" });
        toast("🔁 Created " + list.length + " sessions of “" + name + "” — " + label + ", until " + last + ".", "good");
        closeModal();
        return;
      }

      const rec = normalize({
        id: newId(), name, subjectId,
        date: isDateKey(fDate.value) ? fDate.value : ui.selectedDate,
        time: fTime.value || "",
        durationMin, breakEnabled, everyMin, lenMin,
        status: "planned", createdAt: new Date().toISOString()
      });
      records.set(rec.id, rec);
      save(rec);
      showDay(rec.date);
      emit("stage:select", ensureEvent(rec));

      const when = parseKey(rec.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) +
                   (rec.time ? " " + rec.time : "");
      toast('✅ Event saved: “' + name + '” — ' + durationMin + ' min · ' + when + '.', "good");
      closeModal();
    });
  }

  on("modal:open", openModal);
  on("template:openModal", function (opts) {
    openTemplateModal(opts ? opts.tpl : null, opts && opts.returnToManager);
  });
  on("subjects:populate", function () {
    populateSubjectSelect(fSubject ? fSubject.value : null);
  });
}
