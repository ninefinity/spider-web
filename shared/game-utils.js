/**
 * Shared helpers for main-games (escapeHtml, confetti).
 */
(function () {
  "use strict";

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clearConfetti(layerId = "confetti-layer") {
    const layer = document.getElementById(layerId);
    if (layer) layer.innerHTML = "";
  }

  function spawnConfetti(count = 48, layerId = "confetti-layer") {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const layer = document.getElementById(layerId);
    if (!layer) return;

    layer.innerHTML = "";
    const colors = ["#e07b39", "#27ae60", "#7c4dbd", "#4a7bd5", "#f1c40f", "#e84a4a"];

    for (let i = 0; i < count; i++) {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${Math.random() * 0.35}s`;
      piece.style.animationDuration = `${0.9 + Math.random() * 0.6}s`;
      layer.appendChild(piece);
    }

    window.setTimeout(() => clearConfetti(layerId), 2200);
  }

  window.GameUtils = {
    escapeHtml,
    clearConfetti,
    spawnConfetti,
  };
})();
