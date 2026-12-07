/* =========================================================
   SETTINGS MODAL, THEMES, GLOW, NIGHT DIM & BACKGROUNDS
   Layer 3
   ========================================================= */
import { settings, emit, on } from "../state.js";
import { saveSetting } from "../storage/db.js";
import { updateAmbientUI } from "../media/audio.js";
import {
  THEME_KEY, PRESET_KEY, GLOW_KEY, DIM_KEY, BG_KEY,
  PRESETS, BG_PRESETS, PRESET_TO_BG, toast
} from "../utils.js";

const rootEl = document.documentElement;

let themeToggle, presetOptions;
let quickGlowToggle, quickDimToggle;
let bgPhotoEl, bgPresetsEl, bgUploadBtn, bgUploadFile, bgClearBtn, bgStatusEl;
let settingsOverlay, settingsBtn, settingsCloseBtn;

function storedTheme() {
  try { const v = localStorage.getItem(THEME_KEY); return (v === "light" || v === "dark") ? v : null; }
  catch (e) { return null; }
}

function applyThemeUI(theme) {
  if (!themeToggle) return;
  const dark = theme === "dark";
  themeToggle.setAttribute("aria-checked", dark ? "true" : "false");
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  themeToggle.setAttribute("aria-label", label);
  themeToggle.title = label;
}

function applyPresetUI(preset) {
  if (!presetOptions) return;
  presetOptions.querySelectorAll("[data-preset]").forEach(function (chip) {
    const onState = chip.dataset.preset === preset;
    chip.classList.toggle("active", onState);
    chip.setAttribute("aria-pressed", onState ? "true" : "false");
  });
}

export function applyBackgroundUI() {
  if (!bgPhotoEl) return;
  const custom = settings.customBg;
  const key = BG_PRESETS[settings.bgPreset] ? settings.bgPreset : "cafe";
  if (custom) {
    bgPhotoEl.classList.remove("minimal");
    bgPhotoEl.style.backgroundImage = 'url("' + custom.replace(/"/g, "") + '")';
  } else if (key === "minimal") {
    bgPhotoEl.classList.add("minimal");
    bgPhotoEl.style.backgroundImage = "none";
  } else {
    bgPhotoEl.classList.remove("minimal");
    bgPhotoEl.style.backgroundImage = 'url("' + BG_PRESETS[key].url + '")';
  }
  if (bgPresetsEl) {
    bgPresetsEl.querySelectorAll("[data-bg]").forEach(function (c) {
      c.classList.toggle("active", !custom && c.dataset.bg === key);
    });
  }
  if (bgClearBtn) bgClearBtn.hidden = !custom;
  if (bgStatusEl) bgStatusEl.textContent = custom ? "Custom photo active" : BG_PRESETS[key].label;
}

function setBackgroundPreset(key, persist) {
  if (!BG_PRESETS[key]) key = "cafe";
  settings.bgPreset = key;
  settings.customBg = "";
  if (persist) {
    saveSetting("bgPreset", key);
    saveSetting("customBg", "");
    try { localStorage.setItem(BG_KEY, key); } catch (e) {}
  }
  applyBackgroundUI();
}

function applyPresetBackgroundSync(themePreset) {
  if (settings.customBg || settings.bgPreset === "minimal") return;
  const mapped = PRESET_TO_BG[themePreset] || "cafe";
  setBackgroundPreset(mapped, true);
}

function setTheme(theme, persist) {
  rootEl.setAttribute("data-theme", theme);
  applyThemeUI(theme);
  if (persist) { try { localStorage.setItem(THEME_KEY, theme); } catch (e) {} }
  emit("theme:changed", { theme });
}

function setPreset(preset, persist) {
  rootEl.setAttribute("data-preset", preset);
  applyPresetUI(preset);
  if (persist) { try { localStorage.setItem(PRESET_KEY, preset); } catch (e) {} }
  applyPresetBackgroundSync(preset);
  emit("theme:changed", { preset });
}

function setGlow(isOn, persist) {
  rootEl.setAttribute("data-glow", isOn ? "on" : "off");
  if (quickGlowToggle) quickGlowToggle.setAttribute("aria-checked", isOn ? "true" : "false");
  if (persist) { try { localStorage.setItem(GLOW_KEY, isOn ? "on" : "off"); } catch (e) {} }
}

function setDim(isOn, persist) {
  rootEl.setAttribute("data-dim", isOn ? "on" : "off");
  if (quickDimToggle) quickDimToggle.setAttribute("aria-checked", isOn ? "true" : "false");
  if (persist) { try { localStorage.setItem(DIM_KEY, isOn ? "on" : "off"); } catch (e) {} }
}

export function setSettingsOpen(open) {
  if (!settingsOverlay) return;
  settingsOverlay.classList.toggle("open", open);
  if (settingsBtn) settingsBtn.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    emit("menus:close", null);
    emit("notif:render");
    updateAmbientUI();
    applyBackgroundUI();
  }
}

export function initSettings() {
  themeToggle      = document.getElementById("themeToggle");
  presetOptions    = document.getElementById("presetOptions");
  quickGlowToggle  = document.getElementById("quickGlowToggle");
  quickDimToggle   = document.getElementById("quickDimToggle");
  bgPhotoEl        = document.getElementById("bgPhoto");
  bgPresetsEl      = document.getElementById("bgPresets");
  bgUploadBtn      = document.getElementById("bgUploadBtn");
  bgUploadFile     = document.getElementById("bgUploadFile");
  bgClearBtn       = document.getElementById("bgClearBtn");
  bgStatusEl       = document.getElementById("bgStatus");
  settingsOverlay  = document.getElementById("settingsOverlay");
  settingsBtn      = document.getElementById("settingsBtn");
  settingsCloseBtn = document.getElementById("settingsClose");

  // Paint cached preset background right away before IndexedDB finishes
  if (bgPhotoEl) {
    let initBg = "cafe";
    try {
      const savedBg = localStorage.getItem(BG_KEY);
      if (savedBg && BG_PRESETS[savedBg]) initBg = savedBg;
    } catch (e) {}
    if (initBg === "minimal") {
      bgPhotoEl.classList.add("minimal");
      bgPhotoEl.style.backgroundImage = "none";
    } else {
      bgPhotoEl.style.backgroundImage = 'url("' + BG_PRESETS[initBg].url + '")';
    }
  }

  setGlow(rootEl.getAttribute("data-glow") !== "off", false);
  setDim(rootEl.getAttribute("data-dim") === "on", false);
  applyThemeUI(rootEl.getAttribute("data-theme") || "dark");
  applyPresetUI(rootEl.getAttribute("data-preset") || "cafe");

  if (quickGlowToggle) {
    quickGlowToggle.addEventListener("click", function () {
      setGlow(rootEl.getAttribute("data-glow") === "off", true);
    });
  }
  if (quickDimToggle) {
    quickDimToggle.addEventListener("click", function () {
      setDim(rootEl.getAttribute("data-dim") !== "on", true);
    });
  }
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      const next = rootEl.getAttribute("data-theme") === "dark" ? "light" : "dark";
      setTheme(next, true);
    });
  }
  if (presetOptions) {
    presetOptions.addEventListener("click", function (e) {
      const chip = e.target.closest("[data-preset]");
      if (!chip) return;
      const v = PRESETS.indexOf(chip.dataset.preset) !== -1 ? chip.dataset.preset : "cafe";
      setPreset(v, true);
    });
  }
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = function (e) {
      if (!storedTheme()) setTheme(e.matches ? "dark" : "light", false);
    };
    if (mq.addEventListener) mq.addEventListener("change", onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
  }

  if (bgPresetsEl) {
    bgPresetsEl.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-bg]");
      if (!btn) return;
      setBackgroundPreset(btn.dataset.bg, true);
    });
  }
  if (bgUploadBtn && bgUploadFile) {
    bgUploadBtn.addEventListener("click", function () { bgUploadFile.click(); });
    bgUploadFile.addEventListener("change", function () {
      const file = bgUploadFile.files && bgUploadFile.files[0];
      bgUploadFile.value = "";
      if (!file || !file.type.startsWith("image/")) {
        toast("Please choose an image file (JPG, PNG, WebP).", "break");
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          const maxDim = 1440;
          let w = img.naturalWidth || 1280, h = img.naturalHeight || 720;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }
          const c = document.createElement("canvas");
          c.width = w; c.height = h;
          const cx = c.getContext("2d");
          cx.drawImage(img, 0, 0, w, h);
          const dataUrl = c.toDataURL("image/jpeg", 0.80);
          saveSetting("customBg", dataUrl);
          applyBackgroundUI();
          toast("📷 Background photo updated.", "good");
        };
        img.onerror = function () { toast("⚠️ Couldn't load that image.", "break"); };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  if (bgClearBtn) {
    bgClearBtn.addEventListener("click", function () {
      setBackgroundPreset(settings.bgPreset || "cafe", true);
      toast("Background reset to preset.", "good");
    });
  }

  if (settingsBtn) {
    settingsBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      setSettingsOpen(!(settingsOverlay && settingsOverlay.classList.contains("open")));
    });
  }
  if (settingsCloseBtn) {
    settingsCloseBtn.addEventListener("click", function () {
      setSettingsOpen(false);
      if (settingsBtn) settingsBtn.focus();
    });
  }
  if (settingsOverlay) {
    settingsOverlay.addEventListener("mousedown", function (e) {
      if (e.target === settingsOverlay) {
        setSettingsOpen(false);
        if (settingsBtn) settingsBtn.focus();
      }
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && settingsOverlay && settingsOverlay.classList.contains("open")) {
      e.stopImmediatePropagation();
      setSettingsOpen(false);
      if (settingsBtn) settingsBtn.focus();
    }
  });

  on("settings:close", function () { setSettingsOpen(false); });
}
