/* =========================================================
   全站星河背景的启动脚本（内页共用）
   用法：<link rel="stylesheet" href="../assets/bg.css">
        <script src="../assets/galaxy.js"></script>
        <script src="../assets/bg.js"></script>
   ========================================================= */
(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.add("gx-page");

  // 统一用深色一套变量（页面原本可能默认浅色）
  root.dataset.theme = "dark";
  try { localStorage.setItem("linao-nest-theme", "dark"); } catch (e) {}

  var host = document.body;
  if (!host) return;

  // 暗角罩子
  var veil = document.createElement("div");
  veil.className = "gx-veil";
  veil.setAttribute("aria-hidden", "true");
  host.insertBefore(veil, host.firstChild);

  // 星河画布
  var canvas = document.createElement("canvas");
  canvas.className = "gx-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.insertBefore(canvas, veil);

  if (!window.createGalaxy) return;

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  window.createGalaxy(canvas, document.body, {
    density: 1.15,
    hueShift: 148,
    saturation: 0.22,
    glowIntensity: 0.5,
    starSize: 1.35,
    flareIntensity: 1.1,
    layers: 4,
    speed: 1,
    starSpeed: 0.5,
    rotationSpeed: 0.1,
    twinkleIntensity: 0.4,
    repulsionStrength: 2,
    mouseInteraction: !reduce,
    mouseRepulsion: true,
    clickWarp: true,
    intro: !reduce,
    transparent: true,
    starColors: ["#c9fbe6", "#8fe6c4", "#eafff7"]
  });
})();
