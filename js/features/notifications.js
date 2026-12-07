/* =========================================================
   DESKTOP NOTIFICATIONS, TAB TITLE FLASH & REMINDERS
   Layer 3
   ========================================================= */
import { records, subjects, settings, ui, emit, on } from "../state.js";
import { save, saveSetting } from "../storage/db.js";
import { playReminder } from "../media/audio.js";
import { getSwReg } from "./pwa.js";
import { todayKey, parseKey, clampInt, toast } from "../utils.js";

const BASE_TITLE = document.title;
const canNotify = "Notification" in window;
const REMIND_GRACE_MS = 15 * 60 * 1000;
let titleTimer = null;

let notifStatus, notifToggle, remindLead, settingsBtn;

function isAway() { return document.visibilityState !== "visible" || !document.hasFocus(); }
function permission() { return canNotify ? Notification.permission : "unsupported"; }

function stopFlash() {
  if (titleTimer) { clearInterval(titleTimer); titleTimer = null; }
  document.title = BASE_TITLE;
}

function flashTitle(msg) {
  stopFlash();
  let flashOn = false;
  titleTimer = setInterval(function () {
    flashOn = !flashOn;
    document.title = flashOn ? msg : BASE_TITLE;
  }, 1000);
  document.title = msg;
}

export function notify(title, body, onClick, force) {
  if (!force && !isAway()) return;
  if (!force) flashTitle(title);
  if (!settings.notifyEnabled || permission() !== "granted") return;
  const favLink = document.getElementById("favicon");
  try {
    const n = new Notification(title, {
      body: body,
      icon: (favLink && favLink.href) || undefined,
      tag: "focus-events-" + title
    });
    n.onclick = function () {
      window.focus();
      if (onClick) onClick();
      n.close();
    };
  } catch (e) {
    const swReg = getSwReg();
    if (swReg && swReg.showNotification) {
      swReg.showNotification(title, {
        body: body,
        icon: "icons/icon-192.png",
        badge: "icons/icon-192.png",
        tag: "focus-events-" + title
      }).catch(function () {});
    }
  }
}

export function renderNotifUI() {
  if (!notifStatus || !notifToggle || !remindLead) return;
  const p = permission();
  const isOn = settings.notifyEnabled && p === "granted";
  notifStatus.className = "notif-status" + (isOn ? " on" : p === "denied" ? " blocked" : "");
  notifToggle.hidden = false;
  if (p === "unsupported") {
    notifStatus.textContent = "Not supported in this browser — you'll still get in-page alerts.";
    notifToggle.hidden = true;
  } else if (p === "denied") {
    notifStatus.textContent = "Blocked by the browser. Allow notifications for this site in the address-bar settings, then try again.";
    notifToggle.textContent = "Try again";
  } else if (isOn) {
    notifStatus.textContent = "On — breaks, finished sessions and reminders.";
    notifToggle.textContent = "Turn off";
    notifToggle.className = "btn small ghost";
  } else {
    notifStatus.textContent = "Off — you'll only see alerts inside the page.";
    notifToggle.textContent = "Turn on";
    notifToggle.className = "btn small primary";
  }
  if (p === "denied") notifToggle.className = "btn small ghost";
  remindLead.value = String(settings.remindLeadMin);
  if (settingsBtn) settingsBtn.classList.toggle("has-alerts", isOn);
}

export function checkReminders(nowMs) {
  if (nowMs - ui.lastReminderCheck < 10000) return;
  ui.lastReminderCheck = nowMs;
  emit("reminders:checkExams");
  const lead = settings.remindLeadMin;
  if (lead < 0) return;
  const now = Date.now(), tKey = todayKey();
  records.forEach(function (r) {
    if (r.date !== tKey || !r.time || r.status === "completed" || r.timer) return;
    const key = r.date + " " + r.time;
    if (r.remindedFor === key) return;
    const p = r.time.split(":");
    const d = parseKey(r.date);
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), +p[0], +p[1]).getTime();
    if (now < at - lead * 60000 || now > at + REMIND_GRACE_MS) return;
    r.remindedFor = key;
    save(r);
    const mins = Math.round((at - now) / 60000);
    const when = mins > 0 ? "starts in " + mins + " min (" + r.time + ")" : "starts now (" + r.time + ")";
    const subj = r.subjectId ? subjects.get(r.subjectId) || null : null;
    playReminder();
    toast("⏰ “" + r.name + "” " + when + ".", "break");
    notify(
      "⏰ " + r.name,
      when.charAt(0).toUpperCase() + when.slice(1) + (subj ? " · " + subj.name : ""),
      function () { emit("day:select", r.date); }
    );
  });
}

export function initNotifications() {
  notifStatus = document.getElementById("notifStatus");
  notifToggle = document.getElementById("notifToggle");
  remindLead  = document.getElementById("remindLead");
  settingsBtn = document.getElementById("settingsBtn");
  const notifTest = document.getElementById("notifTest");

  window.addEventListener("focus", stopFlash);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && document.hasFocus()) stopFlash();
  });

  if (notifToggle) {
    notifToggle.addEventListener("click", function () {
      if (settings.notifyEnabled && permission() === "granted") {
        saveSetting("notifyEnabled", false);
        renderNotifUI();
        return;
      }
      if (!canNotify) return;
      Promise.resolve(Notification.requestPermission()).then(function (p) {
        saveSetting("notifyEnabled", p === "granted");
        renderNotifUI();
        if (p === "granted") toast("🔔 Notifications on. You'll hear from us when you're in another tab.", "good");
      });
    });
  }

  if (remindLead) {
    remindLead.addEventListener("change", function () {
      saveSetting("remindLeadMin", clampInt(remindLead.value, -1, 120, 5));
      ui.lastReminderCheck = 0;
      toast(
        settings.remindLeadMin < 0
          ? "Reminders off."
          : "⏰ Reminders " + (settings.remindLeadMin ? settings.remindLeadMin + " min before" : "at start time") + ".",
        "good"
      );
    });
  }

  if (notifTest) {
    notifTest.addEventListener("click", function () {
      playReminder();
      if (settings.notifyEnabled && permission() === "granted") {
        notify("🔔 Focus Events", "Notifications are working. ☕", null, true);
      } else {
        toast("🔔 This is how alerts look inside the page. Turn on desktop notifications to get them in other tabs too.", "good");
      }
    });
  }

  on("notif:render", renderNotifUI);
}
