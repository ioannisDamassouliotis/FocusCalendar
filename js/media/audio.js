/* =========================================================
   WEB AUDIO CONTEXT, AMBIENT SOUNDSCAPE ENGINE & CHIMES
   Layer 2 — Self-contained audio synthesis (no external files).
   ========================================================= */

let audioCtx = null;

export function ac() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

const AMB_VOL_KEY = "focusEventsAmbientVol";
const AMBIENT_DESC = {
  none:  "Quiet café layers soft room warmth with distant espresso steam and a gentle door bell.",
  cafe:  "Calm quiet café — warm room tone, occasional distant steam & soft door chime.",
  rain:  "Steady soft rainfall against the window.",
  brown: "Deep, even brown noise for blocking out distractions.",
  fire:  "Low hearth warmth with gentle ember crackles.",
  pad:   "Slow-breathing warm harmonic chord."
};

export const Ambient = {
  current: "none",
  lastSound: "cafe",
  volume: 0.35,
  muted: false,
  master: null,
  nodes: [],
  timers: [],
  timeouts: []
};

function effectiveAmbientGain() {
  if (Ambient.muted || Ambient.current === "none" || Ambient.volume <= 0) return 0;
  return Math.pow(Ambient.volume, 1.55) * 0.9;
}

function applyAmbientGain(smooth) {
  if (!Ambient.master || !audioCtx) return;
  const target = effectiveAmbientGain();
  const now = audioCtx.currentTime;
  try {
    Ambient.master.gain.cancelScheduledValues(now);
    if (smooth) Ambient.master.gain.setTargetAtTime(target, now, 0.08);
    else Ambient.master.gain.setValueAtTime(target, now);
  } catch (e) {
    Ambient.master.gain.value = target;
  }
}

function ambCtx() {
  const ctx = ac();
  if (!ctx) return null;
  if (!Ambient.master) {
    Ambient.master = ctx.createGain();
    Ambient.master.gain.value = 0;
    Ambient.master.connect(ctx.destination);
  }
  return ctx;
}

function makeNoise(ctx, seconds, kind) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  if (kind === "white") {
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } else if (kind === "pink") {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
  }
  return buf;
}

function loopSource(ctx, buffer) {
  const s = ctx.createBufferSource();
  s.buffer = buffer; s.loop = true; s.start();
  Ambient.nodes.push(s);
  return s;
}
function makeFilter(ctx, type, freq, q) {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq;
  if (q != null) f.Q.value = q;
  Ambient.nodes.push(f);
  return f;
}
function makeGain(ctx, v) {
  const g = ctx.createGain(); g.gain.value = v;
  Ambient.nodes.push(g);
  return g;
}

export function stopAmbient() {
  Ambient.timers.forEach(function (t) { clearInterval(t); });
  Ambient.timers = [];
  Ambient.timeouts.forEach(function (t) { clearTimeout(t); });
  Ambient.timeouts = [];
  Ambient.nodes.forEach(function (n) {
    try { if (n.stop) n.stop(); } catch (e) {}
    try { n.disconnect(); } catch (e) {}
  });
  Ambient.nodes = [];
}

function playCafeSteamCue(ctx, dest) {
  const now = ctx.currentTime;
  const dur = 2.6 + Math.random() * 1.4;
  const src = ctx.createBufferSource();
  src.buffer = makeNoise(ctx, dur + 0.2, "pink");

  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 650;

  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(1150 + Math.random() * 220, now);
  bp.frequency.linearRampToValueAtTime(1550 + Math.random() * 250, now + dur * 0.45);
  bp.frequency.linearRampToValueAtTime(1000, now + dur);
  bp.Q.value = 1.6;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2800;

  const env = ctx.createGain();
  const peak = 0.06 + Math.random() * 0.025;
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(peak, now + 0.55);
  env.gain.setValueAtTime(peak * 0.9, now + dur - 0.85);
  env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  src.connect(hp); hp.connect(bp); bp.connect(lp); lp.connect(env); env.connect(dest);
  src.start(now); src.stop(now + dur + 0.08);
}

function playCafeEspressoHumCue(ctx, dest) {
  const now = ctx.currentTime;
  const dur = 3.6 + Math.random() * 1.4;

  const osc1 = ctx.createOscillator();
  osc1.type = "sine";
  osc1.frequency.value = 104 + Math.random() * 8;
  const osc2 = ctx.createOscillator();
  osc2.type = "triangle";
  osc2.frequency.value = osc1.frequency.value * 2;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 220;

  const env = ctx.createGain();
  const peak = 0.032 + Math.random() * 0.012;
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(peak, now + 0.85);
  env.gain.setValueAtTime(peak, now + dur - 1.0);
  env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc1.connect(lp); osc2.connect(lp); lp.connect(env); env.connect(dest);
  osc1.start(now); osc2.start(now);
  osc1.stop(now + dur + 0.08); osc2.stop(now + dur + 0.08);

  const hiss = ctx.createBufferSource();
  hiss.buffer = makeNoise(ctx, dur + 0.1, "pink");
  const hbp = ctx.createBiquadFilter();
  hbp.type = "bandpass"; hbp.frequency.value = 780; hbp.Q.value = 1.2;
  const hEnv = ctx.createGain();
  hEnv.gain.setValueAtTime(0.0001, now);
  hEnv.gain.linearRampToValueAtTime(0.025, now + 0.9);
  hEnv.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  hiss.connect(hbp); hbp.connect(hEnv); hEnv.connect(dest);
  hiss.start(now); hiss.stop(now + dur + 0.08);
}

function playCafeDoorChimeCue(ctx, dest) {
  const now = ctx.currentTime;
  const notes = Math.random() < 0.5 ? [783.99, 987.77] : [659.25, 880.00];
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2200;
  lp.connect(dest);

  notes.forEach(function (freq, idx) {
    const t0 = now + idx * 0.24;
    const dur = 1.75;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t0);

    const over = ctx.createOscillator();
    over.type = "sine";
    over.frequency.setValueAtTime(freq * 2.01, t0);

    const og = ctx.createGain();
    og.gain.value = 0.2;

    const env = ctx.createGain();
    const peak = idx === 0 ? 0.036 : 0.028;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(env);
    over.connect(og); og.connect(env);
    env.connect(lp);
    osc.start(t0); over.start(t0);
    osc.stop(t0 + dur + 0.08); over.stop(t0 + dur + 0.08);
  });
}

export function startAmbient(kind) {
  stopAmbient();
  Ambient.current = kind;
  if (kind !== "none") {
    Ambient.lastSound = kind;
    Ambient.muted = false;
  }
  if (kind === "none") {
    applyAmbientGain(true);
    return;
  }

  const ctx = ambCtx();
  if (!ctx) return;
  const m = Ambient.master;
  applyAmbientGain(true);

  if (kind === "rain") {
    const src = loopSource(ctx, makeNoise(ctx, 4, "white"));
    const hp  = makeFilter(ctx, "highpass", 600);
    const lp  = makeFilter(ctx, "lowpass", 7200);
    const g   = makeGain(ctx, 0.38);
    src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(m);

    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
    const lg  = ctx.createGain(); lg.gain.value = 1400;
    lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    Ambient.nodes.push(lfo, lg);

  } else if (kind === "brown") {
    const src = loopSource(ctx, makeNoise(ctx, 4, "brown"));
    const lp  = makeFilter(ctx, "lowpass", 800);
    const g   = makeGain(ctx, 0.55);
    src.connect(lp); lp.connect(g); g.connect(m);

  } else if (kind === "fire") {
    const src = loopSource(ctx, makeNoise(ctx, 4, "brown"));
    const lp  = makeFilter(ctx, "lowpass", 500);
    const g   = makeGain(ctx, 0.5);
    src.connect(lp); lp.connect(g); g.connect(m);

    const timer = setInterval(function () {
      if (Ambient.current !== "fire" || !Ambient.master || Ambient.muted) return;
      if (Math.random() > 0.45) return;
      const now = ctx.currentTime;
      const b  = ctx.createBufferSource();
      b.buffer = makeNoise(ctx, 0.06, "white");
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1500 + Math.random() * 1600;
      bp.Q.value = 1.2;
      const eg = ctx.createGain();
      eg.gain.setValueAtTime(0.0001, now);
      eg.gain.exponentialRampToValueAtTime(0.12 + Math.random() * 0.14, now + 0.005);
      eg.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      b.connect(bp); bp.connect(eg); eg.connect(m);
      b.start(now); b.stop(now + 0.12);
    }, 260);
    Ambient.timers.push(timer);

  } else if (kind === "cafe") {
    const roomBrown = loopSource(ctx, makeNoise(ctx, 6, "brown"));
    const roomLp    = makeFilter(ctx, "lowpass", 260);
    const roomG     = makeGain(ctx, 0.30);
    roomBrown.connect(roomLp); roomLp.connect(roomG); roomG.connect(m);

    const roomPink = loopSource(ctx, makeNoise(ctx, 6, "pink"));
    const roomBp   = makeFilter(ctx, "bandpass", 340, 0.6);
    const pinkG    = makeGain(ctx, 0.17);
    roomPink.connect(roomBp); roomBp.connect(pinkG); pinkG.connect(m);

    const airPink = loopSource(ctx, makeNoise(ctx, 5, "pink"));
    const airLp   = makeFilter(ctx, "lowpass", 920);
    const airG    = makeGain(ctx, 0.045);
    airPink.connect(airLp); airLp.connect(airG); airG.connect(m);

    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06;
    const lg  = ctx.createGain(); lg.gain.value = 0.035;
    lfo.connect(lg); lg.connect(pinkG.gain); lfo.start();
    Ambient.nodes.push(lfo, lg);

    let lastCue = -1;
    function scheduleNextCafeCue(firstDelay) {
      const delayMs = firstDelay != null ? firstDelay : (14000 + Math.random() * 18000);
      const tid = setTimeout(function () {
        if (Ambient.current !== "cafe" || !Ambient.master) return;
        if (!Ambient.muted) {
          const roll = Math.random();
          let pick = roll < 0.45 ? 0 : roll < 0.72 ? 1 : 2;
          if (pick === lastCue) pick = (pick + 1) % 3;
          lastCue = pick;
          if (pick === 0) playCafeSteamCue(ctx, m);
          else if (pick === 1) playCafeEspressoHumCue(ctx, m);
          else playCafeDoorChimeCue(ctx, m);
        }
        scheduleNextCafeCue();
      }, delayMs);
      Ambient.timeouts.push(tid);
    }
    scheduleNextCafeCue(6000 + Math.random() * 4000);

  } else if (kind === "pad") {
    const freqs = [174.61, 220.00, 261.63, 329.63, 349.23];
    freqs.forEach(function (f, i) {
      const o = ctx.createOscillator();
      o.type = (i % 2) ? "triangle" : "sine";
      o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = 0.04;
      o.connect(og); og.connect(m); o.start();

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.017;
      const lg = ctx.createGain(); lg.gain.value = 0.016;
      lfo.connect(lg); lg.connect(og.gain); lfo.start();

      Ambient.nodes.push(o, og, lfo, lg);
    });
  }
}

export function setAmbientVolume(v, persist) {
  Ambient.volume = Math.max(0, Math.min(1, v));
  if (Ambient.volume > 0 && Ambient.muted) Ambient.muted = false;
  applyAmbientGain(true);
  if (persist) {
    try { localStorage.setItem(AMB_VOL_KEY, String(Math.round(Ambient.volume * 100))); } catch (e) {}
  }
}

export function updateAmbientUI() {
  const settingsBtn      = document.getElementById("settingsBtn");
  const quickSoundToggle = document.getElementById("quickSoundToggle");
  const ambientOptions   = document.getElementById("ambientOptions");
  const ambientVolVal    = document.getElementById("ambientVolVal");
  const ambientVolWrap   = document.getElementById("ambientVolWrap");
  const ambientMuteBtn   = document.getElementById("ambientMuteBtn");
  const ambientDesc      = document.getElementById("ambientDesc");

  const playing = Ambient.current !== "none" && !Ambient.muted && Ambient.volume > 0;
  if (settingsBtn) settingsBtn.classList.toggle("has-sound", playing);
  if (quickSoundToggle) quickSoundToggle.setAttribute("aria-checked", playing ? "true" : "false");
  if (ambientOptions) {
    ambientOptions.querySelectorAll(".sound-chip").forEach(function (c) {
      c.classList.toggle("active", c.dataset.sound === Ambient.current);
    });
  }
  const pct = Math.round(Ambient.volume * 100);
  if (ambientVolVal) ambientVolVal.textContent = Ambient.muted ? "Muted" : pct + "%";
  if (ambientVolWrap) ambientVolWrap.classList.toggle("muted", Ambient.muted || Ambient.current === "none");
  if (ambientDesc) ambientDesc.textContent = AMBIENT_DESC[Ambient.current] || "";
  if (ambientMuteBtn) {
    if (Ambient.current === "none") {
      ambientMuteBtn.textContent = "☕ Play café";
      ambientMuteBtn.setAttribute("aria-pressed", "false");
      ambientMuteBtn.title = "Start quiet café soundscape";
    } else if (Ambient.muted) {
      ambientMuteBtn.textContent = "🔇 Muted";
      ambientMuteBtn.setAttribute("aria-pressed", "true");
      ambientMuteBtn.title = "Unmute ambient sound";
    } else {
      ambientMuteBtn.textContent = "🔊 Mute";
      ambientMuteBtn.setAttribute("aria-pressed", "false");
      ambientMuteBtn.title = "Mute ambient sound";
    }
  }
}

export function initAudio() {
  const ambientOptions   = document.getElementById("ambientOptions");
  const ambientVol       = document.getElementById("ambientVol");
  const ambientMuteBtn   = document.getElementById("ambientMuteBtn");
  const quickSoundToggle = document.getElementById("quickSoundToggle");

  try {
    const savedVol = parseInt(localStorage.getItem(AMB_VOL_KEY), 10);
    if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 100 && ambientVol) {
      ambientVol.value = String(savedVol);
    }
  } catch (e) {}

  function toggleQuickSound() {
    ac();
    if (Ambient.current === "none") {
      startAmbient(Ambient.lastSound || "cafe");
    } else {
      Ambient.muted = !Ambient.muted;
      applyAmbientGain(true);
    }
    updateAmbientUI();
  }

  if (ambientOptions) {
    ambientOptions.addEventListener("click", function (e) {
      const chip = e.target.closest(".sound-chip");
      if (!chip) return;
      ac();
      startAmbient(chip.dataset.sound);
      updateAmbientUI();
    });
  }
  if (ambientMuteBtn) ambientMuteBtn.addEventListener("click", toggleQuickSound);
  if (quickSoundToggle) quickSoundToggle.addEventListener("click", toggleQuickSound);
  if (ambientVol) {
    ambientVol.addEventListener("input", function () {
      setAmbientVolume(parseInt(ambientVol.value, 10) / 100, true);
      updateAmbientUI();
    });
    setAmbientVolume(parseInt(ambientVol.value, 10) / 100, false);
  }
  updateAmbientUI();
}

/* ---------- Timer Chimes ---------- */
function tone(freq, delay, dur, vol, type) {
  const ctx = ac();
  if (!ctx) return;
  vol = (vol == null) ? 0.16 : vol;
  type = type || "sine";
  const t0 = ctx.currentTime + delay;

  const osc = ctx.createOscillator();
  const g   = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  osc.connect(g); g.connect(ctx.destination);

  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  osc.start(t0); osc.stop(t0 + dur + 0.08);
}

export function playDone() {
  ac();
  const seq = [523.25, 659.25, 783.99, 1046.5];
  for (let round = 0; round < 2; round++) {
    seq.forEach(function (f, i) { tone(f, round * 1.15 + i * 0.14, 0.5, 0.18, "triangle"); });
  }
  tone(1318.5, 2.35, 1.4, 0.13, "sine");
}

export function playBreakStart() {
  ac();
  tone(880, 0.00, 0.28, 0.15, "sine");
  tone(659.25, 0.24, 0.34, 0.15, "sine");
  tone(440, 0.52, 0.7, 0.12, "sine");
}

export function playBreakEnd() {
  ac();
  tone(523.25, 0.00, 0.18, 0.16, "sine");
  tone(783.99, 0.16, 0.18, 0.16, "sine");
  tone(1046.5, 0.32, 0.45, 0.14, "sine");
}

export function playReminder() {
  ac();
  tone(659.25, 0.00, 0.22, 0.14, "sine");
  tone(880.00, 0.20, 0.22, 0.14, "sine");
  tone(659.25, 0.40, 0.22, 0.12, "sine");
  tone(880.00, 0.60, 0.45, 0.12, "sine");
}
