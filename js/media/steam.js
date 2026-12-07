/* =========================================================
   SUBTLE ORGANIC RISING STEAM (Strictly Behind Glass Panels)
   Layer 2 — Canvas animation subscribed to theme changes.
   ========================================================= */
import { on } from "../state.js";

const rootEl = document.documentElement;
let steamCanvas = null;
let steamCtx = null;
const steamMotionMQ = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
let steamRgb = "248,232,210", steamHi = "255,246,232", steamAlpha = 0.11;
let steamW = 0, steamH = 0, steamRaf = 0, steamLast = 0, steamTime = 0;

const STEAM_SEED = Math.random() * 10000;
function hash2(ix, iy) {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + STEAM_SEED) * 43758.5453123;
  return n - Math.floor(n);
}
function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm2(x, y) {
  let v = 0, amp = 0.54, freq = 1;
  for (let i = 0; i < 3; i++) {
    v += (noise2(x * freq, y * freq) * 2 - 1) * amp;
    freq *= 2.04; amp *= 0.48;
  }
  return v;
}

const plumeFlow = { gust: 0, gustTarget: 0, nextGust: 0, flowOffset: Math.random() * 100 };
const STEAM_STRANDS = [
  { seed:  4.2, widthBase: 22, widthGrow: 38, rippleAmp: 18, rippleFreq: 3.4, speed: 0.30, alphaMult: 0.45, hi: false },
  { seed: 14.9, widthBase: 12, widthGrow: 22, rippleAmp: 24, rippleFreq: 4.3, speed: 0.36, alphaMult: 0.62, hi: true  },
  { seed: 28.6, widthBase:  6, widthGrow: 10, rippleAmp: 28, rippleFreq: 5.2, speed: 0.42, alphaMult: 0.78, hi: true  }
];

function drawSteamFrame() {
  if (!steamCtx || !steamW || !steamH) return;
  steamCtx.clearRect(0, 0, steamW, steamH);
  const t = steamTime + plumeFlow.flowOffset;
  const steps = 48;
  const yBottom = steamH * 1.04, yTop = steamH * 0.14, spanY = yBottom - yTop;
  const cx0 = steamW * 0.36;
  const scaleX = Math.min(steamW, 1280) / 1280;
  const spineX = new Array(steps + 1), spineY = new Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const y = yBottom - s * spanY;
    spineX[i] = cx0 + fbm2(s * 1.5 - t * 0.15, t * 0.07 + 1.9) * 110 * scaleX * Math.pow(s, 0.8)
                    + plumeFlow.gust * 78 * scaleX * Math.pow(s, 1.3);
    spineY[i] = y;
  }
  for (let k = 0; k < STEAM_STRANDS.length; k++) {
    const st = STEAM_STRANDS[k];
    const leftPts = new Array(steps + 1), rightPts = new Array(steps + 1);
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const curl = fbm2(s * st.rippleFreq - t * st.speed, st.seed + t * 0.09) * st.rippleAmp * scaleX * (0.28 + 0.9 * s);
      const cx = spineX[i] + curl;
      const pinch = 0.74 + 0.38 * noise2(s * st.rippleFreq - t * st.speed, st.seed + 5.1);
      const hw = (st.widthBase + st.widthGrow * s) * pinch;
      leftPts[i] = [cx - hw, spineY[i]];
      rightPts[i] = [cx + hw, spineY[i]];
    }
    const rgb = st.hi ? steamHi : steamRgb;
    const a = steamAlpha * st.alphaMult;
    const g = steamCtx.createLinearGradient(0, yBottom, 0, yTop);
    g.addColorStop(0, "rgba(" + rgb + ",0)");
    g.addColorStop(0.18, "rgba(" + rgb + "," + (a * 0.85).toFixed(4) + ")");
    g.addColorStop(0.50, "rgba(" + rgb + "," + a.toFixed(4) + ")");
    g.addColorStop(0.80, "rgba(" + rgb + "," + (a * 0.4).toFixed(4) + ")");
    g.addColorStop(1, "rgba(" + rgb + ",0)");
    steamCtx.beginPath();
    steamCtx.moveTo(leftPts[0][0], leftPts[0][1]);
    for (let i = 1; i < steps; i++) {
      steamCtx.quadraticCurveTo(leftPts[i][0], leftPts[i][1], (leftPts[i][0] + leftPts[i + 1][0]) * 0.5, (leftPts[i][1] + leftPts[i + 1][1]) * 0.5);
    }
    steamCtx.lineTo(leftPts[steps][0], leftPts[steps][1]);
    steamCtx.lineTo(rightPts[steps][0], rightPts[steps][1]);
    for (let i = steps - 1; i > 0; i--) {
      steamCtx.quadraticCurveTo(rightPts[i][0], rightPts[i][1], (rightPts[i][0] + rightPts[i - 1][0]) * 0.5, (rightPts[i][1] + rightPts[i - 1][1]) * 0.5);
    }
    steamCtx.closePath();
    steamCtx.fillStyle = g;
    steamCtx.fill();
  }
}

export function refreshSteamStyle() {
  if (!steamCanvas) return;
  const cs = getComputedStyle(rootEl);
  const rgb = cs.getPropertyValue("--steam-rgb").trim();
  const hi  = cs.getPropertyValue("--steam-hi").trim();
  const a   = parseFloat(cs.getPropertyValue("--steam-alpha"));
  if (rgb) steamRgb = rgb;
  if (hi)  steamHi  = hi;
  if (Number.isFinite(a)) steamAlpha = a;
  drawSteamFrame();
}

function resizeSteam() {
  if (!steamCanvas || !steamCtx) return;
  const sc = 0.75;
  steamW = window.innerWidth; steamH = window.innerHeight;
  steamCanvas.width = Math.max(1, Math.round(steamW * sc));
  steamCanvas.height = Math.max(1, Math.round(steamH * sc));
  steamCtx.setTransform(sc, 0, 0, sc, 0, 0);
  drawSteamFrame();
}

function tickSteam(now) {
  steamRaf = 0;
  if (document.hidden || (steamMotionMQ && steamMotionMQ.matches)) return;
  if (!steamLast) steamLast = now;
  const dt = Math.min(0.06, (now - steamLast) / 1000);
  steamLast = now;
  steamTime += dt;
  if (steamTime >= plumeFlow.nextGust) {
    plumeFlow.gustTarget = (Math.random() - 0.5) * 1.1;
    plumeFlow.nextGust = steamTime + 3.2 + Math.random() * 4.5;
  }
  plumeFlow.gust += (plumeFlow.gustTarget - plumeFlow.gust) * Math.min(1, dt * 0.35);
  drawSteamFrame();
  steamRaf = requestAnimationFrame(tickSteam);
}

function startSteamLoop() {
  if (!steamCanvas || !steamCtx) return;
  if (steamRaf) { cancelAnimationFrame(steamRaf); steamRaf = 0; }
  steamLast = 0;
  if (steamMotionMQ && steamMotionMQ.matches) { drawSteamFrame(); return; }
  if (!document.hidden) steamRaf = requestAnimationFrame(tickSteam);
}

export function initSteam() {
  steamCanvas = document.getElementById("steamCanvas");
  steamCtx = steamCanvas ? steamCanvas.getContext("2d") : null;
  if (!steamCanvas || !steamCtx) return;

  resizeSteam();
  refreshSteamStyle();
  window.addEventListener("resize", resizeSteam);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) startSteamLoop(); });
  if (steamMotionMQ) {
    const onM = function () { startSteamLoop(); };
    if (steamMotionMQ.addEventListener) steamMotionMQ.addEventListener("change", onM);
    else if (steamMotionMQ.addListener) steamMotionMQ.addListener(onM);
  }
  on("theme:changed", refreshSteamStyle);
  startSteamLoop();
}
