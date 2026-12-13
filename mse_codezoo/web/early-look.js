// Runs before the page is first drawn: a plain script at the top of <head>, not a module
// (modules wait until the page is parsed, and app.js loads many). It puts the saved "Look and
// feel" on <html> at once, so a page set to dark colours doesn't flash light while the
// modules load. look.js applies the same settings again, with a teacher's locks on top;
// keep the two in step (the same storage key and attribute values as applyLook()).
(function () {
  var settings = {};
  var locked = {};
  try {
    settings = JSON.parse(localStorage.getItem("codezoo.look") || "{}") || {};
    // colours a classroom's teacher set for this device win (look.js lockLook keeps them)
    locked = JSON.parse(localStorage.getItem("codezoo.look.locked") || "{}") || {};
  } catch (e) {
    // storage blocked: the device's own colours, as without a saved choice
  }
  if (locked.theme) settings.theme = locked.theme;
  var root = document.documentElement;
  // a theme is dark or light mode with its own colours (look.js DARK_THEMES, LIGHT_THEMES)
  var palettes = ["night-safari", "cozy-campfire", "deep-ocean", "cosmic-space"];
  var lightPalettes = ["sunny-meadow", "morning-sky", "peach-sorbet", "botanical-mint"];
  if (palettes.indexOf(settings.theme) >= 0 || lightPalettes.indexOf(settings.theme) >= 0) {
    root.dataset.theme = palettes.indexOf(settings.theme) >= 0 ? "dark" : "light";
    root.dataset.palette = settings.theme;
  } else if (settings.theme === "light" || settings.theme === "dark") root.dataset.theme = settings.theme;
  root.dataset.text = settings.text || "normal";
  root.dataset.easy = String(Boolean(settings.easy));
  root.dataset.contrast = String(Boolean(settings.contrast));
  root.dataset.targets = String(Boolean(settings.targets));
  var reduce = settings.motion === "reduce" ||
    ((settings.motion || "system") === "system" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  root.dataset.motion = reduce ? "reduce" : "full";
  // the goal beside the stage or above it, as look.js layout() decides
  var wide = window.matchMedia("(min-width: 1300px), (min-width: 1000px) and (min-aspect-ratio: 4/3)").matches;
  root.dataset.layout = settings.layout === "above" || settings.layout === "side" ? settings.layout : wide ? "side" : "above";

  // The loading screen (index.html #page-loading): its words in the page's language, picked
  // as i18n.js does (the address, the saved choice, the browser's), before i18n.js loads.
  var lang = (new URLSearchParams(location.search).get("lang") || "").toLowerCase();
  if (lang !== "en" && lang !== "sk") {
    try {
      lang = localStorage.getItem("codezoo.lang") || "";
    } catch (e) {
      lang = "";
    }
  }
  if (lang !== "en" && lang !== "sk") lang = (navigator.language || "en").slice(0, 2).toLowerCase();
  var sk = lang === "sk";
  window.codezooLoading = {
    text: sk ? "Načítava sa…" : "Loading…",
    failed: sk ? "Stránka sa nespustila:" : "The page could not start:",
  };
  document.addEventListener("DOMContentLoaded", function () {
    var text = document.getElementById("page-loading-text");
    if (text) text.textContent = window.codezooLoading.text;
    turnAnimals();
  });

  // Every animal of the game takes a turn in the ring (index.html, 8 places): the place
  // opposite the one hopping is the dimmest, and there the next animal quietly comes in.
  // The same pictures as the 2D stage (stage.js EMOJI), in a new order each time.
  function turnAnimals() {
    var ring = document.querySelector(".page-loading-ring");
    if (!ring) return;
    var places = ring.children;
    var all = ["🐒", "🦫", "🐝", "🦋", "🐱", "🐤", "🦀", "🐶", "🐬", "🐲", "🐘", "🦩", "🦊", "🐸",
      "🦌", "🦒", "🦍", "🦔", "🦛", "🐴", "🐺", "🐨", "🐞", "🦝", "🐆", "🦁", "🐭", "🐙", "🦉",
      "🐼", "🦜", "🐧", "🐷", "🐰", "🦏", "🦥", "🐌", "🐅", "🐢", "🦄", "🐳", "🦓"];
    for (var i = all.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var swap = all[i];
      all[i] = all[j];
      all[j] = swap;
    }
    var next = 0;
    for (var k = 0; k < places.length; k++) places[k].textContent = all[next++];
    // a hop goes once round the ring in 1.6 s (style.css), 0.2 s a place; less motion: 4 s
    var slow = root.dataset.motion === "reduce";
    var step = slow ? 500 : 200;
    var start = performance.now();
    var timer = setInterval(function () {
      if (!document.body.contains(ring) || ring.closest(".failed")) return clearInterval(timer);
      var hopping = Math.floor((performance.now() - start) / step) % places.length;
      places[(hopping + places.length / 2) % places.length].textContent = all[next++ % all.length];
    }, step);
  }
  // an error while the page is still loading (a module that failed, say): show it there
  function failed(message) {
    var box = document.getElementById("page-loading");
    var text = document.getElementById("page-loading-text");
    // gone or going (the page is ready), or the browser's harmless resize notice
    if (!box || !text || box.classList.contains("done") || /ResizeObserver/.test(message)) return;
    box.classList.add("failed");
    text.textContent = window.codezooLoading.failed + " " + message;
  }
  window.codezooLoading.fail = failed;
  window.addEventListener("error", function (event) {
    failed(event.message || String(event.error));
  });
  window.addEventListener("unhandledrejection", function (event) {
    failed((event.reason && event.reason.message) || String(event.reason));
  });
})();
