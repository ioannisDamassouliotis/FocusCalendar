/* =========================================================
   MONTHLY CALENDAR & SCHEDULE DAY HEADER
   Layer 3
   ========================================================= */
import { records, exams, settings, ui, recordsOn, emit, on } from "../state.js";
import { subjectOf, subjColor, studiedByDay } from "./sessions.js";
import { examLabel } from "./exams.js";
import { todayKey, dateKey, parseKey, fmtMinutes } from "../utils.js";

let calGrid, calTitle, dayTitle, dayMeta;

export function renderCalendar() {
  if (!calGrid || !calTitle) return;
  calTitle.textContent = ui.viewMonth.toLocaleDateString([], { month: "long", year: "numeric" });

  const byDay = {};
  records.forEach(function (r) { (byDay[r.date] = byDay[r.date] || []).push(r); });
  const examsByDay = {};
  exams.forEach(function (x) { (examsByDay[x.date] = examsByDay[x.date] || []).push(x); });

  const frag = document.createDocumentFragment();
  for (let i = 0; i < 7; i++) {
    const h = document.createElement("div");
    h.className = "cal-dow";
    h.textContent = new Date(2024, 0, 1 + i).toLocaleDateString([], { weekday: "short" });
    frag.appendChild(h);
  }

  const first = new Date(ui.viewMonth.getFullYear(), ui.viewMonth.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(ui.viewMonth.getFullYear(), ui.viewMonth.getMonth() + 1, 0).getDate();
  const totalCells = (offset + daysInMonth) > 35 ? 42 : 35;
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
  const tKey = todayKey();

  for (let i = 0; i < totalCells; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = dateKey(d);
    const list = byDay[key] || [];

    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cal-day";
    if (d.getMonth() !== ui.viewMonth.getMonth()) cell.classList.add("other");
    if (key === tKey) cell.classList.add("today");
    if (key === ui.selectedDate) cell.classList.add("selected");
    cell.dataset.date = key;
    cell.setAttribute("aria-label",
      d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }) +
      (list.length ? " — " + list.length + " event" + (list.length > 1 ? "s" : "") : ""));

    const num = document.createElement("span");
    num.className = "cal-num";
    num.textContent = d.getDate();
    cell.appendChild(num);

    const dayExams = examsByDay[key];
    if (dayExams) {
      cell.classList.add("has-exam");
      cell.style.setProperty("--c", subjColor(subjectOf(dayExams[0].subjectId)));
      const mark = document.createElement("span");
      mark.className = "exam-mark";
      mark.textContent = "🎓";
      num.appendChild(mark);
      cell.title = dayExams.map(examLabel).join(" · ");
      cell.setAttribute("aria-label", cell.getAttribute("aria-label") + " — exam: " + cell.title);
    }

    if (list.length) {
      const dots = document.createElement("span");
      dots.className = "cal-dots";
      list.slice(0, 4).forEach(function (r) {
        const dot = document.createElement("span");
        dot.className = "cal-dot" + (r.status === "completed" ? " done" : "");
        dot.style.setProperty("--c", subjColor(subjectOf(r.subjectId)));
        dots.appendChild(dot);
      });
      if (list.length > 4) {
        const more = document.createElement("span");
        more.className = "cal-more";
        more.textContent = "+" + (list.length - 4);
        dots.appendChild(more);
      }
      cell.appendChild(dots);
    }
    frag.appendChild(cell);
  }

  calGrid.textContent = "";
  calGrid.appendChild(frag);
}

export function renderDayHead() {
  if (!dayTitle || !dayMeta) return;
  const d = parseKey(ui.selectedDate);
  if (ui.selectedDate === todayKey()) {
    dayTitle.textContent = "Today's Schedule";
  } else {
    dayTitle.textContent = d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  }

  const list = recordsOn(ui.selectedDate);
  const studiedMin = Math.floor((studiedByDay()[ui.selectedDate] || 0) / 60);
  const parts = [];
  if (list.length) {
    let mins = 0;
    list.forEach(function (r) { mins += r.durationMin; });
    parts.push(list.length + " event" + (list.length > 1 ? "s" : ""), fmtMinutes(mins));
  }
  if (studiedMin > 0 || (settings.dailyGoalMin && ui.selectedDate === todayKey())) {
    parts.push(fmtMinutes(studiedMin) + " studied");
  }
  dayMeta.textContent = parts.join(" · ");
  emit("progress:mini");
}

export function initCalendar() {
  calGrid  = document.getElementById("calGrid");
  calTitle = document.getElementById("calTitle");
  dayTitle = document.getElementById("dayTitle");
  dayMeta  = document.getElementById("dayMeta");

  if (calGrid) {
    calGrid.addEventListener("click", function (e) {
      const cell = e.target.closest(".cal-day");
      if (!cell) return;
      emit("day:select", cell.dataset.date);
    });
  }

  const calPrev = document.getElementById("calPrev");
  const calNext = document.getElementById("calNext");
  const calToday = document.getElementById("calToday");

  if (calPrev) {
    calPrev.addEventListener("click", function () {
      ui.viewMonth = new Date(ui.viewMonth.getFullYear(), ui.viewMonth.getMonth() - 1, 1);
      renderCalendar();
    });
  }
  if (calNext) {
    calNext.addEventListener("click", function () {
      ui.viewMonth = new Date(ui.viewMonth.getFullYear(), ui.viewMonth.getMonth() + 1, 1);
      renderCalendar();
    });
  }
  if (calToday) {
    calToday.addEventListener("click", function () {
      emit("day:select", todayKey());
    });
  }

  on("calendar:render", renderCalendar);
  on("dayhead:render", renderDayHead);
  on("subjects:changed", renderCalendar);
}
