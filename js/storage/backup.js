/* =========================================================
   JSON BACKUP — EXPORT & IMPORT
   Layer 1 — Merges imported items without overwriting local data.
   ========================================================= */
import { records, subjects, sessions, exams, templates, stickers, settings, ui, emit } from "../state.js";
import { saveMany, saveSetting } from "./db.js";
import { todayKey, clampInt, toast, normalize, normSubject, normSession, normExam, normTemplate } from "../utils.js";

export function initBackup({ stickersForExport, importStickers }) {
  const exportBtn = document.getElementById("calExport");
  const importBtn = document.getElementById("calImport");
  const importFile = document.getElementById("calImportFile");

  if (exportBtn) {
    exportBtn.addEventListener("click", function () {
      const data = {
        app: "focus-events",
        version: 3,
        exportedAt: new Date().toISOString(),
        events: Array.from(records.values()),
        subjects: Array.from(subjects.values()),
        sessions: Array.from(sessions.values()),
        exams: Array.from(exams.values()),
        templates: Array.from(templates.values()),
        stickers: stickersForExport(),
        settings: { dailyGoalMin: settings.dailyGoalMin }
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "focus-events-backup-" + todayKey() + ".json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      toast("⬇ Exported " + records.size + " events and " + stickers.size + " sticky notes.", "good");
    });
  }

  if (importBtn && importFile) {
    importBtn.addEventListener("click", function () { importFile.click(); });
    importFile.addEventListener("change", function () {
      const file = importFile.files && importFile.files[0];
      importFile.value = "";
      if (!file) return;
      file.text().then(function (txt) {
        const parsed = JSON.parse(txt);
        const isArr = Array.isArray(parsed);
        function merge(raw, norm, map, table) {
          const added = (raw || []).map(norm).filter(function (x) { return x && !map.has(x.id); });
          added.forEach(function (x) { map.set(x.id, x); });
          if (added.length) saveMany(table, added);
          return added.length;
        }
        const nS = merge(isArr ? [] : parsed.subjects, normSubject, subjects, "subjects");
        const nE = merge(isArr ? parsed : parsed.events, normalize, records, "events");
        const nX = merge(isArr ? [] : parsed.sessions, normSession, sessions, "sessions");
        const nM = merge(isArr ? [] : parsed.exams, normExam, exams, "exams");
        const nT = merge(isArr ? [] : parsed.templates, normTemplate, templates, "templates");
        const nN = isArr ? 0 : importStickers(parsed.stickers);

        if (!nS && !nE && !nX && !nM && !nT && !nN) {
          toast("⚠️ Nothing new to import in that file.", "break");
          return;
        }
        if (!isArr && parsed.settings && !settings.dailyGoalMin && parsed.settings.dailyGoalMin) {
          saveSetting("dailyGoalMin", clampInt(parsed.settings.dailyGoalMin, 0, 960, 0));
        }
        emit("data:imported", { nS, nE, nX, nM, nT, nN, selectedDate: ui.selectedDate });
        toast(
          "⬆ Imported " + nE + " events, " + nS + " subjects, " + nX + " sessions" +
          (nN ? ", " + nN + " sticky notes" : "") + " (existing ones kept).",
          "good"
        );
      }).catch(function () {
        toast("⚠️ That file isn't a valid backup.", "break");
      });
    });
  }
}
