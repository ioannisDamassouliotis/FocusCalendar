/* =========================================================
   FAVICON PROGRESS RING & THEME-COLOR META
   Layer 2
   ========================================================= */
import { events, on } from "../state.js";
import { cssVar } from "../utils.js";

const favCanvas = document.createElement("canvas");
favCanvas.width = favCanvas.height = 64;
const fctx = favCanvas.getContext("2d");
let lastFavKey = "";

export function updateThemeColor() {
  const m = document.getElementById("themeColor");
  if (m) m.setAttribute("content", cssVar("--bg") || "#f7f0e4");
}

function drawFavicon(progress, kind) {
  const favLink = document.getElementById("favicon");
  if (!favLink) return;
  const pct = Math.max(0, Math.min(1, progress));
  const key = kind + ":" + Math.round(pct * 100);
  if (key === lastFavKey) return;
  lastFavKey = key;

  fctx.clearRect(0, 0, 64, 64);

  if (kind === "idle") {
    fctx.font = "44px serif";
    fctx.textAlign = "center";
    fctx.textBaseline = "middle";
    fctx.fillText("☕", 32, 36);
  } else {
    const bg     = cssVar("--card")   || "#ffffff";
    const track  = cssVar("--line")   || "#dddddd";
    const accent = kind === "break"    ? (cssVar("--green")  || "#7a9666")
                 : kind === "overtime" ? (cssVar("--amber")  || "#c9963c")
                 :                       (cssVar("--accent") || "#c47a3a");

    fctx.fillStyle = bg;
    fctx.beginPath();
    fctx.arc(32, 32, 30, 0, Math.PI * 2);
    fctx.fill();

    fctx.lineWidth = 7;
    fctx.strokeStyle = track;
    fctx.beginPath();
    fctx.arc(32, 32, 23, 0, Math.PI * 2);
    fctx.stroke();

    fctx.strokeStyle = accent;
    fctx.lineCap = "round";
    fctx.beginPath();
    fctx.arc(32, 32, 23, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    fctx.stroke();
  }

  favLink.href = favCanvas.toDataURL("image/png");
}

export function updateFavicon(force) {
  if (force) lastFavKey = "";
  let active = null;
  for (let i = 0; i < events.length; i++) {
    const s = events[i].state;
    if (s === "running" || s === "break" || s === "overtime" || s === "paused") {
      active = events[i];
      break;
    }
  }
  if (!active) { drawFavicon(0, "idle"); return; }

  if (active.state === "break" || (active.state === "paused" && active.resumeTo === "break")) {
    const p = active.breakLen ? (active.breakLen - active.breakRemaining) / active.breakLen : 0;
    drawFavicon(p, "break");
  } else if (active.state === "overtime") {
    drawFavicon(1, "overtime");
  } else {
    const p = active.total ? (active.total - active.remaining) / active.total : 0;
    drawFavicon(p, "run");
  }
}

export function initFavicon() {
  on("theme:changed", function () {
    updateFavicon(true);
    updateThemeColor();
  });
  updateFavicon(true);
  updateThemeColor();
}
