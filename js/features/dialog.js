/* =========================================================
   PROMISE-BASED CHOICE DIALOG (delete / repeat scope etc.)
   Layer 2
   ========================================================= */

let choiceOverlay = null;
let choiceResolve = null;

function closeChoice(value) {
  if (!choiceOverlay) return;
  choiceOverlay.classList.remove("open");
  const r = choiceResolve;
  choiceResolve = null;
  if (r) r(value);
}

export function askChoice(title, text, options) {
  if (!choiceOverlay) choiceOverlay = document.getElementById("choiceOverlay");
  document.getElementById("choiceTitle").textContent = title;
  document.getElementById("choiceText").textContent = text;
  const box = document.getElementById("choiceBtns");
  box.textContent = "";
  options.concat([{ label: "Cancel", value: null, kind: "ghost" }]).forEach(function (o) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn " + (o.kind || "ghost");
    b.textContent = o.label;
    b.addEventListener("click", function () { closeChoice(o.value); });
    box.appendChild(b);
  });
  choiceOverlay.classList.add("open");
  setTimeout(function () { if (box.lastChild) box.lastChild.focus(); }, 60);
  return new Promise(function (resolve) { choiceResolve = resolve; });
}

export function initDialog() {
  choiceOverlay = document.getElementById("choiceOverlay");
  if (!choiceOverlay) return;
  choiceOverlay.addEventListener("mousedown", function (e) {
    if (e.target === choiceOverlay) closeChoice(null);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && choiceOverlay.classList.contains("open")) {
      e.stopImmediatePropagation();
      closeChoice(null);
    }
  });
}
