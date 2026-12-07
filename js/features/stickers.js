/* =========================================================
   FREE-FLOATING DRAGGABLE & RESIZABLE DOODLE STICKY NOTES
   Layer 3 — Completely self-contained feature module.
   ========================================================= */
import { stickers } from "../state.js";
import { saveTo, removeFrom } from "../storage/db.js";
import { newId, clampInt, clampNum, toast } from "../utils.js";

const NOTE_COLORS = [
  { name: "Butter",     paper: "#efdfa0", ink: "#6a4f10" },
  { name: "Apricot",    paper: "#f4cfa9", ink: "#7a4520" },
  { name: "Rose",       paper: "#efc2c9", ink: "#7a3340" },
  { name: "Lilac",      paper: "#ddc9ef", ink: "#523274" },
  { name: "Periwinkle", paper: "#c7d4ee", ink: "#35476e" },
  { name: "Sea glass",  paper: "#bfdcde", ink: "#2b5257" },
  { name: "Mint",       paper: "#c4e1c3", ink: "#305a38" },
  { name: "Sage",       paper: "#d4d8b5", ink: "#4a5230" },
  { name: "Sand",       paper: "#e1d3b9", ink: "#5c4a33" }
];
const NOTE_MIN_W = 170, NOTE_MIN_H = 150, NOTE_MAX_W = 1100, NOTE_MAX_H = 900;
const NOTE_BRUSH = 0.013;
const MAX_STROKES = 600, MAX_POINTS = 1600, MAX_NOTE_TEXT = 2000;

let stickerLayer = null;
let stickerZ = 0, noteColorCursor = 0;

function normSticker(raw) {
  if (!raw || typeof raw !== "object") return null;
  const strokes = [];
  (Array.isArray(raw.strokes) ? raw.strokes : []).slice(0, MAX_STROKES).forEach(function (s) {
    if (!s || !Array.isArray(s.p) || !s.p.length) return;
    const pts = [];
    s.p.slice(0, MAX_POINTS).forEach(function (p) {
      if (!Array.isArray(p) || p.length < 2) return;
      pts.push([
        Math.round(clampNum(p[0], 0, 1, 0) * 1000) / 1000,
        Math.round(clampNum(p[1], 0, 1, 0) * 1000) / 1000
      ]);
    });
    if (pts.length) strokes.push({ w: clampNum(s.w, 0.002, 0.08, NOTE_BRUSH), p: pts });
  });
  return {
    id: String(raw.id || newId()),
    x: clampNum(raw.x, 0, 40000, 60),
    y: clampNum(raw.y, 0, 40000, 60),
    w: clampNum(raw.w, NOTE_MIN_W, NOTE_MAX_W, 270),
    h: clampNum(raw.h, NOTE_MIN_H, NOTE_MAX_H, 230),
    color: clampInt(raw.color, 0, NOTE_COLORS.length - 1, 0),
    text: typeof raw.text === "string" ? raw.text.slice(0, MAX_NOTE_TEXT) : "",
    strokes: strokes,
    z: clampInt(raw.z, 1, 999999, 1),
    createdAt: raw.createdAt || new Date().toISOString()
  };
}

function stickerRecord(st) {
  return {
    id: st.id,
    x: Math.round(st.x), y: Math.round(st.y),
    w: Math.round(st.w), h: Math.round(st.h),
    color: st.color, text: st.text, strokes: st.strokes,
    z: st.z, createdAt: st.createdAt
  };
}

function saveSticker(st) {
  saveTo("stickers", stickerRecord(st));
}
function saveStickerSoon(st) {
  clearTimeout(st._saveTimer);
  st._saveTimer = setTimeout(function () { saveSticker(st); }, 400);
}

function notePageSize() {
  const d = document.documentElement;
  return { w: Math.max(d.scrollWidth, window.innerWidth), h: Math.max(d.scrollHeight, window.innerHeight) };
}

function drawStrokes(st) {
  const ctx = st.ctx;
  if (!ctx || !st.cw) return;
  ctx.clearRect(0, 0, st.cw, st.ch);
  if (!st.strokes.length) return;
  ctx.strokeStyle = st.ink;
  ctx.fillStyle = st.ink;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  st.strokes.forEach(function (s) {
    const pts = s.p;
    if (!pts || !pts.length) return;
    const lw = Math.max(1, s.w * Math.min(st.cw, st.ch));
    ctx.lineWidth = lw;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0] * st.cw, pts[0][1] * st.ch, lw / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * st.cw, pts[0][1] * st.ch);
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      ctx.quadraticCurveTo(
        a[0] * st.cw, a[1] * st.ch,
        ((a[0] + b[0]) / 2) * st.cw, ((a[1] + b[1]) / 2) * st.ch
      );
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0] * st.cw, last[1] * st.ch);
    ctx.stroke();
  });
}

function sizeCanvas(st) {
  const c = st.canvasEl;
  if (!c) return;
  const w = Math.max(20, c.clientWidth), h = Math.max(20, c.clientHeight);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  st.cw = w; st.ch = h;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  st.ctx = c.getContext("2d");
  if (st.ctx) st.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawStrokes(st);
}

function positionSticker(st) {
  if (!st.node) return;
  st.node.style.left = st.x + "px";
  st.node.style.top = st.y + "px";
  st.node.style.width = st.w + "px";
  st.node.style.height = st.h + "px";
}

function raiseSticker(st) {
  st.z = ++stickerZ;
  if (st.node) st.node.style.zIndex = String(st.z);
}

function closeColorPickers(exceptId) {
  stickers.forEach(function (st) {
    if (st.id === exceptId || !st.node || !st.node.classList.contains("picking")) return;
    st.node.classList.remove("picking");
    const btn = st.node.querySelector('.sticker-tool[data-act="color"]');
    if (btn) btn.setAttribute("aria-pressed", "false");
  });
}

function applyNoteColor(st) {
  const c = NOTE_COLORS[st.color] || NOTE_COLORS[0];
  st.ink = c.ink;
  if (st.node) {
    st.node.style.setProperty("--note", c.paper);
    st.node.style.setProperty("--ink", c.ink);
    st.node.querySelectorAll(".swatch").forEach(function (b) {
      b.setAttribute("aria-pressed", String(+b.dataset.color === st.color));
    });
  }
  drawStrokes(st);
}

function wireDrag(st, handle) {
  let g = null;
  handle.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest(".sticker-tool")) return;
    e.preventDefault();
    const r = st.node.getBoundingClientRect();
    g = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    try { handle.setPointerCapture(e.pointerId); } catch (err) {}
    st.node.classList.add("dragging");
    raiseSticker(st);
    saveStickerSoon(st);
  });
  handle.addEventListener("pointermove", function (e) {
    if (!g || e.pointerId !== g.id) return;
    const page = notePageSize();
    st.x = clampNum(e.clientX + window.scrollX - g.dx, 0, Math.max(0, page.w - st.w), st.x);
    st.y = clampNum(e.clientY + window.scrollY - g.dy, 0, Math.max(0, page.h - 46), st.y);
    positionSticker(st);
  });
  function stop(e) {
    if (!g || (e && e.pointerId !== g.id)) return;
    g = null;
    st.node.classList.remove("dragging");
    saveSticker(st);
  }
  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);
}

function wireResize(st, handle) {
  let g = null, raf = 0;
  handle.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, w: st.w, h: st.h };
    try { handle.setPointerCapture(e.pointerId); } catch (err) {}
    st.node.classList.add("resizing");
    raiseSticker(st);
  });
  handle.addEventListener("pointermove", function (e) {
    if (!g || e.pointerId !== g.id) return;
    st.w = clampNum(g.w + (e.clientX - g.x), NOTE_MIN_W, NOTE_MAX_W, st.w);
    st.h = clampNum(g.h + (e.clientY - g.y), NOTE_MIN_H, NOTE_MAX_H, st.h);
    st.node.style.width = st.w + "px";
    st.node.style.height = st.h + "px";
    if (!raf) {
      raf = requestAnimationFrame(function () { raf = 0; sizeCanvas(st); });
    }
  });
  function stop(e) {
    if (!g || (e && e.pointerId !== g.id)) return;
    g = null;
    st.node.classList.remove("resizing");
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    sizeCanvas(st);
    saveSticker(st);
  }
  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);
}

function wireCanvas(st) {
  const c = st.canvasEl;
  let drawing = false, last = null;

  function pos(e) {
    const r = c.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return [
      clampNum((e.clientX - r.left) / r.width, 0, 1, 0),
      clampNum((e.clientY - r.top) / r.height, 0, 1, 0)
    ];
  }

  c.addEventListener("pointerdown", function (e) {
    if (!st.pen) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const p = pos(e);
    if (!p) return;
    e.preventDefault();
    try { c.setPointerCapture(e.pointerId); } catch (err) {}
    if (st.strokes.length >= MAX_STROKES) { toast("This note is full of doodles — undo a stroke to keep drawing.", "break"); return; }
    const stroke = { w: NOTE_BRUSH, p: [p] };
    st.strokes.push(stroke);
    st.curStroke = stroke;
    drawing = true;
    last = p;
    if (st.ctx) {
      st.ctx.fillStyle = st.ink;
      st.ctx.beginPath();
      st.ctx.arc(p[0] * st.cw, p[1] * st.ch, Math.max(0.8, stroke.w * Math.min(st.cw, st.ch) / 2), 0, Math.PI * 2);
      st.ctx.fill();
    }
  });

  c.addEventListener("pointermove", function (e) {
    if (!drawing || !st.curStroke || !st.ctx) return;
    const p = pos(e);
    if (!p) return;
    if (st.curStroke.p.length >= MAX_POINTS) return;
    const dx = (p[0] - last[0]) * st.cw, dy = (p[1] - last[1]) * st.ch;
    if (Math.sqrt(dx * dx + dy * dy) < 1.1) return;
    st.curStroke.p.push(p);
    const ctx = st.ctx;
    ctx.strokeStyle = st.ink;
    ctx.lineWidth = Math.max(1, st.curStroke.w * Math.min(st.cw, st.ch));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last[0] * st.cw, last[1] * st.ch);
    ctx.lineTo(p[0] * st.cw, p[1] * st.ch);
    ctx.stroke();
    last = p;
  });

  function finish(e) {
    if (!drawing) return;
    drawing = false;
    st.curStroke = null;
    last = null;
    if (e && e.pointerId != null && c.hasPointerCapture && c.hasPointerCapture(e.pointerId)) {
      try { c.releasePointerCapture(e.pointerId); } catch (err) {}
    }
    drawStrokes(st);
    saveStickerSoon(st);
  }
  c.addEventListener("pointerup", finish);
  c.addEventListener("pointercancel", finish);
}

function buildSticker(st, animate) {
  const node = document.createElement("div");
  node.className = "sticker";
  node.dataset.id = st.id;
  st.node = node;
  st.ink = (NOTE_COLORS[st.color] || NOTE_COLORS[0]).ink;
  node.style.zIndex = String(st.z);
  node.style.setProperty("--note", (NOTE_COLORS[st.color] || NOTE_COLORS[0]).paper);
  node.style.setProperty("--ink", st.ink);

  node.innerHTML =
    '<div class="sticker-bar">' +
      '<span class="sticker-grip" aria-hidden="true"></span>' +
      '<div class="sticker-tools">' +
        '<button type="button" class="sticker-tool" data-act="pen" aria-pressed="false"' +
          ' title="Doodle with the pen" aria-label="Doodle with the pen">✏️</button>' +
        '<button type="button" class="sticker-tool" data-act="undo"' +
          ' title="Undo the last stroke" aria-label="Undo the last stroke">↶</button>' +
        '<button type="button" class="sticker-tool" data-act="color" aria-pressed="false"' +
          ' title="Choose a colour" aria-label="Choose a colour">🎨</button>' +
        '<button type="button" class="sticker-tool" data-act="remove"' +
          ' title="Delete this note" aria-label="Delete this note">✕</button>' +
      '</div>' +
    '</div>' +
    '<div class="sticker-body">' +
      '<canvas class="sticker-canvas" aria-hidden="true"></canvas>' +
      '<div class="sticker-text" contenteditable="true" spellcheck="true" role="textbox"' +
        ' aria-multiline="true" aria-label="Sticky note" data-ph="Write a note…"></div>' +
    '</div>' +
    '<div class="sticker-swatches" role="group" aria-label="Note colour"></div>' +
    '<div class="sticker-resize" role="separator" aria-label="Resize note" title="Drag to resize"></div>';

  const swatchBox = node.querySelector(".sticker-swatches");
  NOTE_COLORS.forEach(function (c, i) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch";
    b.dataset.color = String(i);
    b.title = c.name;
    b.setAttribute("aria-label", c.name);
    b.setAttribute("aria-pressed", "false");
    b.style.setProperty("--sw", c.paper);
    swatchBox.appendChild(b);
  });

  st.canvasEl = node.querySelector(".sticker-canvas");
  st.textEl = node.querySelector(".sticker-text");
  st.textEl.textContent = st.text;

  positionSticker(st);
  stickerLayer.appendChild(node);
  sizeCanvas(st);

  node.addEventListener("pointerdown", function () { raiseSticker(st); saveStickerSoon(st); }, true);

  node.querySelector(".sticker-tools").addEventListener("click", function (e) {
    const btn = e.target.closest(".sticker-tool");
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === "pen") {
      st.pen = !st.pen;
      node.classList.toggle("pen", st.pen);
      btn.setAttribute("aria-pressed", String(st.pen));
      if (st.pen) {
        closeColorPickers(null);
        if (document.activeElement === st.textEl) st.textEl.blur();
      }
    } else if (act === "undo") {
      if (!st.strokes.length) { toast("No doodles to undo on this note.", "break"); return; }
      st.strokes.pop();
      drawStrokes(st);
      saveSticker(st);
    } else if (act === "color") {
      const opening = !node.classList.contains("picking");
      closeColorPickers(st.id);
      node.classList.toggle("picking", opening);
      btn.setAttribute("aria-pressed", String(opening));
      if (opening) {
        node.classList.toggle("swatches-below", st.y < 78);
        const vw = window.scrollX + document.documentElement.clientWidth;
        node.classList.toggle("swatches-right", st.x + 310 > vw);
      }
    } else if (act === "remove") {
      removeSticker(st);
    }
  });

  st.textEl.addEventListener("input", function () {
    st.text = String(st.textEl.innerText || "").replace(/\u00a0/g, " ").slice(0, MAX_NOTE_TEXT);
    if (!st.textEl.textContent && !st.textEl.querySelector("br")) st.textEl.innerHTML = "";
    saveStickerSoon(st);
  });
  st.textEl.addEventListener("paste", function (e) {
    e.preventDefault();
    const txt = (e.clipboardData || window.clipboardData).getData("text/plain");
    document.execCommand("insertText", false, txt);
  });
  st.textEl.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { st.textEl.blur(); }
  });

  swatchBox.addEventListener("click", function (e) {
    const b = e.target.closest(".swatch");
    if (!b) return;
    st.color = clampInt(b.dataset.color, 0, NOTE_COLORS.length - 1, 0);
    applyNoteColor(st);
    node.classList.remove("picking");
    node.querySelector('.sticker-tool[data-act="color"]').setAttribute("aria-pressed", "false");
    saveSticker(st);
  });

  wireCanvas(st);
  wireDrag(st, node.querySelector(".sticker-bar"));
  wireResize(st, node.querySelector(".sticker-resize"));

  if (animate) {
    node.classList.add("in");
    setTimeout(function () { node.classList.remove("in"); }, 400);
  }
}

export function createSticker() {
  if (!stickerLayer) return null;
  const w = 270, h = 230;
  const page = notePageSize();
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const bump = (stickers.size % 6) * 20;
  const st = {
    id: newId(),
    x: window.scrollX + Math.max(0, (vw - w) / 2) + bump,
    y: window.scrollY + Math.max(0, (vh - h) / 2) + bump,
    w: w, h: h,
    color: noteColorCursor % NOTE_COLORS.length,
    text: "", strokes: [], pen: false,
    z: ++stickerZ,
    createdAt: new Date().toISOString()
  };
  noteColorCursor += 1;
  st.x = clampNum(st.x, 0, Math.max(0, page.w - w), 0);
  st.y = clampNum(st.y, 0, Math.max(0, page.h - h), 0);
  stickers.set(st.id, st);
  buildSticker(st, true);
  saveSticker(st);
  return st;
}

function removeSticker(st) {
  clearTimeout(st._saveTimer);
  const snapshot = stickerRecord(st);
  if (st.node) st.node.remove();
  stickers.delete(st.id);
  removeFrom("stickers", st.id);
  toast("Sticky note deleted.", "break", {
    label: "Undo",
    fn: function () { restoreSticker(snapshot); }
  });
}

function restoreSticker(raw) {
  const st = normSticker(raw);
  if (!st || stickers.has(st.id)) return;
  st.pen = false;
  st.z = ++stickerZ;
  stickers.set(st.id, st);
  buildSticker(st, true);
  saveSticker(st);
}

export function loadStickers(list) {
  (list || []).forEach(function (raw) {
    const st = normSticker(raw);
    if (!st || stickers.has(st.id)) return;
    st.pen = false;
    stickers.set(st.id, st);
    stickerZ = Math.max(stickerZ, st.z);
    buildSticker(st, false);
  });
  noteColorCursor = stickers.size;
}

export function importStickers(raw) {
  let added = 0;
  (Array.isArray(raw) ? raw : []).forEach(function (r) {
    const st = normSticker(r);
    if (!st || stickers.has(st.id)) return;
    st.pen = false;
    st.z = ++stickerZ;
    stickers.set(st.id, st);
    buildSticker(st, true);
    saveSticker(st);
    added += 1;
  });
  return added;
}

export function stickersForExport() {
  return Array.from(stickers.values()).map(stickerRecord);
}

export function initStickers() {
  stickerLayer = document.getElementById("stickerLayer");
  const stickerBtn = document.getElementById("stickerBtn");
  if (stickerBtn) {
    stickerBtn.addEventListener("click", function () {
      const st = createSticker();
      if (st && st.textEl) st.textEl.focus();
    });
  }

  document.addEventListener("pointerdown", function (e) {
    if (e.target && e.target.closest && e.target.closest(".sticker")) return;
    closeColorPickers(null);
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    let open = false;
    stickers.forEach(function (st) {
      if (st.node && st.node.classList.contains("picking")) open = true;
    });
    if (open) closeColorPickers(null);
  });

  let noteResizeTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(noteResizeTimer);
    noteResizeTimer = setTimeout(function () {
      const page = notePageSize();
      stickers.forEach(function (st) {
        const nx = clampNum(st.x, 0, Math.max(0, page.w - st.w), st.x);
        const ny = clampNum(st.y, 0, Math.max(0, page.h - 46), st.y);
        if (nx !== st.x || ny !== st.y) {
          st.x = nx; st.y = ny;
          positionSticker(st);
          saveSticker(st);
        }
      });
    }, 220);
  });
}
