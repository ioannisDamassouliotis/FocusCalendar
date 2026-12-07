/* =========================================================
   LIVE WALL CLOCK (Self-correcting to the second boundary)
   Layer 2
   ========================================================= */

export function initClock() {
  const clockTimeEl = document.getElementById("clockTime");
  const clockDateEl = document.getElementById("clockDate");
  if (!clockTimeEl || !clockDateEl) return;

  function renderClock() {
    const now = new Date();
    clockTimeEl.textContent = now.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit"
    });
    clockDateEl.textContent = now.toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric"
    });
  }

  function scheduleClock() {
    renderClock();
    const delay = 1000 - (Date.now() % 1000);
    setTimeout(scheduleClock, delay);
  }
  scheduleClock();
}
