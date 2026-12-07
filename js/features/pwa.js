/* =========================================================
   INSTALLABLE APP (PWA — Service Worker + Install Prompt)
   Layer 2
   ========================================================= */
import { toast } from "../utils.js";

let swReg = null;
let installPrompt = null;

export function getSwReg() {
  return swReg;
}

function isInstalled() {
  return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
         window.navigator.standalone === true;
}

export function initPWA() {
  const installBtn = document.getElementById("installBtn");

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").then(function (reg) { swReg = reg; })
      .catch(function () { /* offline copy unavailable — app still works online */ });
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    installPrompt = e;
    if (installBtn) installBtn.hidden = isInstalled();
  });

  if (installBtn) {
    installBtn.addEventListener("click", function () {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt.userChoice.then(function () {
        installPrompt = null;
        installBtn.hidden = true;
      });
    });
  }

  window.addEventListener("appinstalled", function () {
    if (installBtn) installBtn.hidden = true;
    installPrompt = null;
    toast("☕ Installed! Open Focus Events from your Start menu or desktop.", "good");
  });
}
