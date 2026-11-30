/* theme.js — visitor theme customizer (self-contained).
   Loaded on every page. Injects /theme.css, builds its own DOM, writes only
   CSS custom properties on :root, stores state in localStorage.

   Tokens written: --accent --on-accent --paper --paper-2 --paper-3 --ink
                   --r-scale (cards) --r-btn (buttons) --font
   Storage: theme:v1 | theme:pos | theme:hidden
   URL: ?accent=&paper=&radius=&font=  (wins for that load, not persisted) */

(function () {
  "use strict";

  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__themeUI) return;
  window.__themeUI = true;

  /* ---------------------------------------------------------------- config */
  var STORE_KEY = "theme:v1";
  var POS_KEY = "theme:pos";
  var HIDDEN_KEY = "theme:hidden";
  var DEBOUNCE = 300;
  var TAP_THRESHOLD = 6;
  var EDGE = 20;
  var SAFE = 8;

  var ACCENTS = [
    { id: "oranye", name: "Oranye", hex: "#F4471D" },
    { id: "marun", name: "Marun", hex: "#B0284A" },
    { id: "amber", name: "Amber", hex: "#C97A00" },
    { id: "hijau", name: "Hijau", hex: "#2F6B4F" },
    { id: "biru", name: "Biru", hex: "#1F5FA8" },
    { id: "ungu", name: "Ungu", hex: "#7A3E9D" }
  ];

  var PAPERS = [
    { id: "warm", name: "Hangat", paper: "#F2F1EC", paper2: "#EEEEED", paper3: "#E8E6DE", ink: "#1C1C1A" },
    { id: "neutral", name: "Netral", paper: "#F5F5F3", paper2: "#F0F0EE", paper3: "#EAEAE7", ink: "#1B1B1B" },
    { id: "cool", name: "Sejuk", paper: "#EDF1F0", paper2: "#E9EEED", paper3: "#E2E8E6", ink: "#15211F" }
  ];

  var FONTS = [
    { id: "instrument", name: "Instrument Sans", google: "",
      stack: '"Instrument Sans","Helvetica Neue",Helvetica,Arial,sans-serif' },
    { id: "inter", name: "Inter", google: "Inter:wght@400;500;600;700",
      stack: '"Inter","Helvetica Neue",Helvetica,Arial,sans-serif' },
    { id: "grotesk", name: "Space Grotesk", google: "Space+Grotesk:wght@400;500;600;700",
      stack: '"Space Grotesk","Helvetica Neue",Helvetica,Arial,sans-serif' },
    { id: "dm", name: "DM Sans", google: "DM+Sans:wght@400;500;600;700",
      stack: '"DM Sans","Helvetica Neue",Helvetica,Arial,sans-serif' },
    { id: "plex", name: "IBM Plex Sans", google: "IBM+Plex+Sans:wght@400;500;600;700",
      stack: '"IBM Plex Sans","Helvetica Neue",Helvetica,Arial,sans-serif' }
  ];

  /* Card/panel corner radius is a multiplier on the sheet's own scale:
     --r-xl = 32px * var(--r-scale). Scales map to 0 / 8 / 16 / 24 / 32 px. */
  /* One request for every family, added only while the panel is open and
     removed on close; the chosen family keeps its own link. */
  var FONT_CATALOG = "https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;600" +
    "&family=Inter:wght@400;600&family=Space+Grotesk:wght@400;600&family=DM+Sans:wght@400;600" +
    "&family=IBM+Plex+Sans:wght@400;600&display=swap";

  var CARD_STEPS = [
    { scale: 0, label: "Kotak", px: 0 },
    { scale: 0.25, label: "Sedikit", px: 8 },
    { scale: 0.5, label: "Bulat", px: 16 },
    { scale: 0.75, label: "Sangat bulat", px: 24 },
    { scale: 1, label: "Bawaan", px: 32 }
  ];
  var BTN_STEPS = [0, 8, 16, 999];
  var BTN_NAMES = { 0: "Kotak", 8: "Sedikit", 16: "Bulat", 999: "Pil" };

  var MANAGED_VARS = [
    "--accent", "--on-accent", "--paper", "--paper-2", "--paper-3", "--ink",
    "--r-scale", "--r-lg", "--r-xl", "--r-btn", "--font"
  ];

  /* ----------------------------------------------------------------- utils */
  function $(sel, root) { return (root || document).querySelector(sel); }

  function clamp(n, min, max) { return Math.min(Math.max(n, min), Math.max(min, max)); }

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        if (k === "class") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else node.setAttribute(k, attrs[k]);
      }
    }
    if (text != null) node.textContent = text;
    return node;
  }

  function checkMark() {
    return el("span", { class: "tc-check", "aria-hidden": "true" });
  }

  function normHex(value) {
    if (value == null) return null;
    var s = String(value).trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(s)) {
      s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    }
    if (!/^[0-9a-f]{6}$/i.test(s)) return null;
    return "#" + s.toUpperCase();
  }

  /* Accepts a scale (0 / 0.25 / ... / 1) or a pixel step (8 / 16 / 24 / 32),
     so old stored themes and ?radius=16 links keep working. */
  function cardScale(value) {
    var n = Number(value);
    if (!isFinite(n)) return null;
    for (var i = 0; i < CARD_STEPS.length; i++) {
      if (CARD_STEPS[i].scale === n) return n;
    }
    for (var j = 0; j < CARD_STEPS.length; j++) {
      if (CARD_STEPS[j].px === n) return CARD_STEPS[j].scale;
    }
    return null;
  }

  function cardStep(scale) {
    for (var i = 0; i < CARD_STEPS.length; i++) {
      if (CARD_STEPS[i].scale === scale) return CARD_STEPS[i];
    }
    return CARD_STEPS[CARD_STEPS.length - 1];
  }

  function paperById(id) {
    for (var i = 0; i < PAPERS.length; i++) if (PAPERS[i].id === id) return PAPERS[i];
    return null;
  }

  function fontById(id) {
    for (var i = 0; i < FONTS.length; i++) if (FONTS[i].id === id) return FONTS[i];
    return null;
  }

  function fontByName(name) {
    if (!name) return null;
    var n = String(name).toLowerCase().replace(/[^a-z]/g, "");
    if (n === "instrument" || n === "instrumentsans") return FONTS[0];
    if (n === "inter") return FONTS[1];
    if (n === "grotesk" || n === "spacegrotesk") return FONTS[2];
    if (n === "dm" || n === "dmsans") return FONTS[3];
    if (n === "plex" || n === "ibmplexsans") return FONTS[4];
    return null;
  }

  function accentByName(value) {
    if (!value) return null;
    var n = String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
    for (var i = 0; i < ACCENTS.length; i++) {
      if (ACCENTS[i].id === n || ACCENTS[i].name.toLowerCase() === n) return ACCENTS[i].hex;
    }
    return null;
  }

  /* ------------------------------------------------------------- contrast */
  function channel(v) {
    v = v / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function luminance(hex) {
    var h = normHex(hex);
    if (!h) return 0;
    var r = parseInt(h.slice(1, 3), 16);
    var g = parseInt(h.slice(3, 5), 16);
    var b = parseInt(h.slice(5, 7), 16);
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }

  function contrast(a, b) {
    var la = luminance(a), lb = luminance(b);
    var hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  function fmt(n) {
    return (Math.round(n * 100) / 100).toFixed(2).replace(".", ",");
  }

  function rgbDistance(a, b) {
    var x = normHex(a), y = normHex(b);
    if (!x || !y) return Infinity;
    var d = 0;
    for (var i = 1; i < 7; i += 2) {
      var v = parseInt(x.slice(i, i + 2), 16) - parseInt(y.slice(i, i + 2), 16);
      d += v * v;
    }
    return d;
  }

  /* Text on accent uses ink when ink passes; otherwise paper. Shapes (accent
     against the page) need 3:1. Returns the chosen on-accent or null. */
  function evaluateAccent(hex, paper) {
    var h = normHex(hex);
    if (!h) return { ok: false, hex: null, reason: "hex" };
    var onInk = contrast(h, paper.ink);
    var onPaper = contrast(h, paper.paper);
    var on = onInk >= 4.5 ? paper.ink : (onPaper >= 4.5 ? paper.paper : null);
    var shape = onPaper;
    return {
      ok: on !== null && shape >= 3,
      hex: h,
      onAccent: on,
      textRatio: on === paper.ink ? onInk : onPaper,
      shapeRatio: shape,
      textOk: on !== null,
      shapeOk: shape >= 3
    };
  }

  function isPreset(hex) {
    for (var i = 0; i < ACCENTS.length; i++) if (ACCENTS[i].hex === hex) return true;
    return false;
  }

  function nearestPassing(hex, paper) {
    var best = null, bestD = Infinity;
    for (var i = 0; i < ACCENTS.length; i++) {
      var p = ACCENTS[i];
      var ev = evaluateAccent(p.hex, paper);
      var passes = ev.textOk && (ev.shapeOk || isPreset(p.hex));
      if (!passes) continue;
      var d = rgbDistance(hex, p.hex);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  /* ---------------------------------------------------------------- state */
  function defaults() {
    return { accent: ACCENTS[0].hex, paper: "warm", card: 1, btn: 999, font: "instrument" };
  }

  function sanitize(raw) {
    var s = defaults();
    if (!raw || typeof raw !== "object") return s;
    var a = normHex(raw.accent);
    if (a) s.accent = a;
    if (paperById(raw.paper)) s.paper = raw.paper;
    var card = cardScale(raw.card);
    if (card !== null) s.card = card;
    if (BTN_STEPS.indexOf(Number(raw.btn)) >= 0) s.btn = Number(raw.btn);
    if (fontById(raw.font)) s.font = raw.font;
    return s;
  }

  function readJSON(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function readStore() {
    try { return window.localStorage.getItem(HIDDEN_KEY) === "1"; } catch (e) { return false; }
  }

  function readURLTheme() {
    var out = null;
    try {
      var q = new URLSearchParams(window.location.search);
      var a = q.get("accent");
      var p = q.get("paper");
      var r = q.get("radius");
      var f = q.get("font");
      if (a) {
        var hex = normHex(a) || accentByName(a);
        if (hex) { out = out || {}; out.accent = hex; }
      }
      if (p) {
        var preset = paperById(String(p).toLowerCase());
        var asHex = normHex(p);
        if (!preset && asHex) {
          for (var i = 0; i < PAPERS.length; i++) {
            if (PAPERS[i].paper.toUpperCase() === asHex) preset = PAPERS[i];
          }
        }
        if (preset) { out = out || {}; out.paper = preset.id; }
      }
      if (r != null) {
        var scale = cardScale(r);
        if (scale !== null) { out = out || {}; out.card = scale; }
      }
      if (f) {
        var font = fontById(String(f).toLowerCase()) || fontByName(f);
        if (font) { out = out || {}; out.font = font.id; }
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  function clearURLTheme() {
    try {
      var url = new URL(window.location.href);
      ["accent", "paper", "radius", "font"].forEach(function (k) { url.searchParams.delete(k); });
      var next = url.pathname + (url.searchParams.toString() ? "?" + url.searchParams.toString() : "") + url.hash;
      window.history.replaceState(null, "", next);
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ boot */
  var root = document.documentElement;
  var state = defaults();
  var bootInline = {};
  var hasScaleToken = false;
  var booted = false;

  var btn = null;
  var panel = null;
  var scrim = null;
  var panelOpen = false;
  var pos = null;
  var drag = null;
  var suppressClick = false;

  var saveTimer = null;

  var fontLink = null;
  var fontToken = 0;

  var restoreBtn = null;
  var restoreObserver = null;
  var ui = {};

  function injectCSS() {
    if (document.querySelector('link[data-theme-css]')) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/theme.css";
    link.setAttribute("data-theme-css", "");
    document.head.appendChild(link);
  }

  function captureOriginal() {
    for (var i = 0; i < MANAGED_VARS.length; i++) {
      bootInline[MANAGED_VARS[i]] = root.style.getPropertyValue(MANAGED_VARS[i]) || "";
    }
    var computed = window.getComputedStyle(root).getPropertyValue("--r-scale").trim();
    hasScaleToken = computed !== "";
  }

  function currentPaper() {
    return paperById(state.paper) || PAPERS[0];
  }

  function applyState(next, opts) {
    state = next;
    var paper = currentPaper();
    root.style.setProperty("--paper", paper.paper);
    root.style.setProperty("--paper-2", paper.paper2);
    root.style.setProperty("--paper-3", paper.paper3);
    root.style.setProperty("--ink", paper.ink);

    var ev = evaluateAccent(state.accent, paper);
    var onAccent = ev.onAccent || (contrast(state.accent, paper.ink) >= contrast(state.accent, paper.paper) ? paper.ink : paper.paper);
    root.style.setProperty("--accent", state.accent);
    root.style.setProperty("--on-accent", onAccent);

    root.style.setProperty("--r-scale", String(state.card));
    if (!hasScaleToken) {
      /* Compatibility bridge for a sheet without --r-scale: write the px the
         scale stands for. Skipped once the stylesheet defines --r-scale. */
      var cardPx = cardStep(state.card).px + "px";
      root.style.setProperty("--r-lg", cardPx);
      root.style.setProperty("--r-xl", cardPx);
    }
    root.style.setProperty("--r-btn", state.btn + "px");

    var font = fontById(state.font) || FONTS[0];
    root.style.setProperty("--font", font.stack);

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", paper.paper);

    if (!opts || !opts.skipFont) loadFont(font);
  }

  /* ---------------------------------------------------------------- fonts */
  function fontStateLabel(font, ok) {
    if (!ui.fontState) return;
    ui.fontState.textContent = font.name + (ok ? " · siap" : " · fallback");
  }

  function waitForFont(font, token) {
    if (!document.fonts || !document.fonts.ready) {
      fontStateLabel(font, false);
      return Promise.resolve(false);
    }
    /* fonts.check() is vacuously true for a family that is not registered yet,
       so load() the face explicitly and use its result as the source of truth. */
    var load = document.fonts.load
      ? document.fonts.load('400 16px "' + font.name + '"')
      : Promise.resolve([]);
    return document.fonts.ready.then(function () { return load; }).then(function (faces) {
      if (token !== fontToken) return false;
      var ok = !!(faces && faces.length) && document.fonts.check('400 16px "' + font.name + '"');
      fontStateLabel(font, ok);
      if (ui.preview) ui.preview.style.fontFamily = font.stack;
      return ok;
    }).catch(function () {
      if (token === fontToken) fontStateLabel(font, false);
      return false;
    });
  }

  function ensureFontCatalog() {
    if (document.querySelector("link[data-theme-font-catalog]")) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FONT_CATALOG;
    link.setAttribute("data-theme-font-catalog", "");
    document.head.appendChild(link);
  }

  function removeFontCatalog() {
    var link = document.querySelector("link[data-theme-font-catalog]");
    if (link) link.remove();
  }

  function loadFont(font) {
    var token = ++fontToken;
    if (!font.google) {
      if (fontLink) { fontLink.remove(); fontLink = null; }
      return waitForFont(font, token);
    }
    if (fontLink && fontLink.getAttribute("data-theme-font") === font.id) {
      return waitForFont(font, token);
    }
    if (fontLink) { fontLink.remove(); fontLink = null; }
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=" + font.google + "&display=swap";
    link.setAttribute("data-theme-font", font.id);
    fontLink = link;
    document.head.appendChild(link);
    return new Promise(function (resolve) {
      link.onload = resolve;
      link.onerror = resolve;
    }).then(function () {
      if (token !== fontToken) return false;
      return waitForFont(font, token);
    });
  }

  /* ------------------------------------------------------------ persistence */
  function persist() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      persist();
    }, DEBOUNCE);
  }

  function flushSave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      persist();
    }
  }

  /* -------------------------------------------------------------- position */
  function defaultPos() {
    return {
      x: window.innerWidth - 44 - EDGE,
      y: window.innerHeight - 44 - EDGE
    };
  }

  function clampPos(p) {
    return {
      x: clamp(p.x, SAFE, window.innerWidth - 44 - SAFE),
      y: clamp(p.y, SAFE, window.innerHeight - 44 - SAFE)
    };
  }

  function loadPos() {
    var stored = readJSON(POS_KEY);
    if (stored && typeof stored.x === "number" && typeof stored.y === "number" &&
        isFinite(stored.x) && isFinite(stored.y)) {
      return clampPos(stored);
    }
    return clampPos(defaultPos());
  }

  function setPos(p) {
    if (!btn) return;
    btn.style.left = Math.round(p.x) + "px";
    btn.style.top = Math.round(p.y) + "px";
    btn.style.right = "auto";
    btn.style.bottom = "auto";
  }

  function savePos() {
    try { window.localStorage.setItem(POS_KEY, JSON.stringify({ x: Math.round(pos.x), y: Math.round(pos.y) })); }
    catch (e) { /* ignore */ }
  }

  function updateScrollCue() {
    if (!ui.cue || !ui.scroll) return;
    var sc = ui.scroll;
    var more = sc.scrollHeight - sc.clientHeight > 4 &&
      sc.scrollTop + sc.clientHeight < sc.scrollHeight - 4;
    ui.cue.hidden = !more;
  }

  function isSheet() {
    return window.matchMedia("(max-width: 719.98px)").matches;
  }

  /* ----------------------------------------------------------------- panel */
  function panelContentHeight() {
    var head = panel.querySelector(".tc-head");
    var scroll = panel.querySelector(".tc-scroll");
    var actions = panel.querySelector(".tc-actions");
    var chrome = 8; /* 1px sides + 5px accent top + 1px bottom border */
    return (head ? head.offsetHeight : 0) +
      (scroll ? scroll.scrollHeight : 0) +
      (actions ? actions.offsetHeight : 0) + chrome;
  }

  function placePanel() {
    if (!panel) return;
    if (isSheet()) {
      panel.style.left = "";
      panel.style.top = "";
      panel.style.right = "";
      panel.style.bottom = "";
      panel.style.maxHeight = "";
      return;
    }
    var pw = panel.offsetWidth || 348;
    var contentH = panelContentHeight() || 360;
    var b = btn.getBoundingClientRect();
    var margin = 12;
    var gap = 10;
    var aboveAvail = b.top - gap - margin;
    var belowAvail = window.innerHeight - b.bottom - gap - margin;
    /* Prefer the side with room for the whole panel, then the roomier side. */
    var openAbove = aboveAvail >= Math.min(contentH, 420) || aboveAvail >= belowAvail;
    var avail = Math.max(240, openAbove ? aboveAvail : belowAvail);
    panel.style.maxHeight = Math.round(avail) + "px";

    var ph = Math.min(contentH, avail);
    var left = clamp(b.right - pw, margin, window.innerWidth - margin - pw);
    var top = openAbove ? b.top - gap - ph : b.bottom + gap;
    top = clamp(top, margin, window.innerHeight - margin - ph);

    panel.style.left = Math.round(left) + "px";
    panel.style.top = Math.round(top) + "px";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  function openPanel() {
    if (!panel || inlineEditMode()) return;
    ensureFontCatalog();
    placePanel();
    panel.classList.add("is-open");
    panelOpen = true;
    if (btn) {
      btn.setAttribute("aria-expanded", "true");
      btn.setAttribute("data-state", "open");
    }
    if (scrim) scrim.classList.add("is-open");
    if (ui.scroll) ui.scroll.scrollTop = 0;
    try { panel.focus({ preventScroll: true }); } catch (e) { panel.focus(); }
    updateScrollCue();
  }

  function closePanel(opts) {
    if (!panel || !panelOpen) return;
    panel.classList.remove("is-open");
    panelOpen = false;
    panel.style.transform = "";
    if (btn) {
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("data-state", "closed");
    }
    if (scrim) scrim.classList.remove("is-open");
    if (ui.cue) ui.cue.hidden = true;
    removeFontCatalog();
    if (!opts || !opts.noFocus) {
      try { btn.focus({ preventScroll: true }); } catch (e) { return; }
    }
  }

  function togglePanel() {
    if (panelOpen) closePanel();
    else openPanel();
  }

  /* ------------------------------------------------------------------- UI */
  function build() {
    if (btn || !document.body) return;

    btn = el("button", {
      type: "button",
      class: "tc-btn",
      "aria-label": "Atur tampilan",
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      "aria-controls": "tc-panel",
      "data-state": "closed",
      title: "Atur tampilan"
    });
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" aria-hidden="true" focusable="false">' +
      '<path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/>' +
      '<circle cx="19.4" cy="4.6" r="1.4" fill="currentColor" stroke="none"/></svg>';

    panel = el("div", {
      class: "tc-panel",
      id: "tc-panel",
      role: "dialog",
      "aria-modal": "false",
      "aria-labelledby": "tc-title",
      tabindex: "-1"
    });

    panel.innerHTML = [
      '<div class="tc-grab" id="tc-grab" aria-hidden="true"><span></span></div>',
      '<div class="tc-head">',
      '  <div>',
      '    <p class="tc-eyebrow">Tema halaman</p>',
      '    <h2 class="tc-title" id="tc-title">Atur tampilan</h2>',
      '  </div>',
      '  <button type="button" class="tc-close" id="tc-close" aria-label="Tutup panel tema">',
      '    <svg viewBox="0 0 14 14" aria-hidden="true" focusable="false">',
      '      <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
      '    </svg>',
      '  </button>',
      '</div>',
      '<div class="tc-scroll" id="tc-scroll">',
      '  <section class="tc-sec" aria-labelledby="tc-l-accent">',
      '    <p class="tc-label" id="tc-l-accent">Warna aksen <span class="tc-value" id="tc-v-accent">#F4471D</span></p>',
      '    <div class="tc-sw-grid" role="group" aria-labelledby="tc-l-accent" id="tc-sw"></div>',
      '    <div class="tc-hex">',
      '      <button type="button" class="tc-kustom" id="tc-kustom" aria-pressed="false" aria-label="Aksen kustom">',
      '        <span class="tc-kdot" id="tc-kdot" aria-hidden="true"></span>',
      '        <span aria-hidden="true">Kustom</span>',
      '        <span class="tc-check" aria-hidden="true"></span>',
      '      </button>',
      '      <div class="tc-hex-field" id="tc-hex-field">',
      '        <span class="tc-hash" aria-hidden="true">#</span>',
      '        <input class="tc-hex-input" id="tc-hex" type="text" autocomplete="off" spellcheck="false"',
      '          maxlength="7" placeholder="F4471D" aria-label="Kode warna heksadesimal" aria-describedby="tc-msg">',
      '      </div>',
      '      <button type="button" class="tc-apply" id="tc-apply" disabled>Terapkan</button>',
      '    </div>',
      '    <p class="tc-msg" id="tc-msg" role="status" hidden></p>',
      '  </section>',
      '  <section class="tc-sec" aria-labelledby="tc-l-paper">',
      '    <p class="tc-label" id="tc-l-paper">Kertas <span class="tc-value" id="tc-v-paper">Hangat</span></p>',
      '    <div class="tc-papers" role="group" aria-labelledby="tc-l-paper" id="tc-papers"></div>',
      '  </section>',
      '  <section class="tc-sec" aria-labelledby="tc-l-card">',
      '    <p class="tc-label" id="tc-l-card">Sudut kartu <span class="tc-value" id="tc-v-card">Bawaan · 32 px</span></p>',
      '    <div class="tc-radius tc-radius--cards" role="group" aria-labelledby="tc-l-card" id="tc-card"></div>',
      '  </section>',
      '  <section class="tc-sec" aria-labelledby="tc-l-btn">',
      '    <p class="tc-label" id="tc-l-btn">Sudut tombol <span class="tc-value" id="tc-v-btn">Pil · 999 px</span></p>',
      '    <div class="tc-radius" role="group" aria-labelledby="tc-l-btn" id="tc-btns"></div>',
      '  </section>',
      '  <section class="tc-sec" aria-labelledby="tc-l-font">',
      '    <p class="tc-label" id="tc-l-font">Huruf <span class="tc-value" id="tc-v-font">Instrument Sans</span></p>',
      '    <div class="tc-fonts" role="group" aria-labelledby="tc-l-font" id="tc-fonts"></div>',
      '    <div class="tc-preview" id="tc-preview">Halo, saya Arif.',
      '      <small id="tc-fontstate">Instrument Sans · siap</small>',
      '    </div>',
      '  </section>',
      '  <div class="tc-cue" id="tc-cue" hidden><span>Gulir ke bawah</span></div>',
      '</div>',
      '<div class="tc-actions">',
      '  <div class="tc-actions-row">',
      '    <button type="button" class="tc-reset" id="tc-reset">Reset</button>',
      '    <button type="button" class="tc-hide" id="tc-hide" aria-describedby="tc-hide-note">Sembunyikan tombol</button>',
      '  </div>',
      '  <p class="tc-note" id="tc-hide-note">Bisa dimunculkan lagi lewat tautan di footer.</p>',
      '</div>'
    ].join("");

    ui.head = $("#tc-title", panel);
    ui.close = $("#tc-close", panel);
    ui.swatches = $("#tc-sw", panel);
    ui.hex = $("#tc-hex", panel);
    ui.apply = $("#tc-apply", panel);
    ui.msg = $("#tc-msg", panel);
    ui.accentValue = $("#tc-v-accent", panel);
    ui.papers = $("#tc-papers", panel);
    ui.paperValue = $("#tc-v-paper", panel);
    ui.card = $("#tc-card", panel);
    ui.cardValue = $("#tc-v-card", panel);
    ui.btns = $("#tc-btns", panel);
    ui.btnValue = $("#tc-v-btn", panel);
    ui.fonts = $("#tc-fonts", panel);
    ui.fontValue = $("#tc-v-font", panel);
    ui.preview = $("#tc-preview", panel);
    ui.fontState = $("#tc-fontstate", panel);
    ui.reset = $("#tc-reset", panel);
    ui.hide = $("#tc-hide", panel);
    ui.kustom = $("#tc-kustom", panel);
    ui.kustomDot = $("#tc-kdot", panel);
    ui.hexField = $("#tc-hex-field", panel);
    ui.cue = $("#tc-cue", panel);
    ui.scroll = $("#tc-scroll", panel);
    ui.grab = $("#tc-grab", panel);

    buildSwatches();
    buildPapers();
    buildSteps();

    scrim = el("div", { class: "tc-scrim", id: "tc-scrim", "aria-hidden": "true" });

    document.body.appendChild(scrim);
    document.body.appendChild(btn);
    document.body.appendChild(panel);

    wire();
    pos = loadPos();
    setPos(pos);
    syncUI();
    setHexField(state.accent);
  }

  function buildSwatches() {
    ACCENTS.forEach(function (a) {
      var b = el("button", {
        type: "button",
        class: "tc-sw",
        "aria-label": "Aksen " + a.name + " " + a.hex,
        "aria-pressed": "false",
        "data-accent": a.hex,
        title: a.name + " · " + a.hex
      });
      b.style.setProperty("--sw", a.hex);
      b.addEventListener("click", function () {
        state.accent = a.hex;
        applyState(state);
        scheduleSave();
        syncUI();
        setHexField(a.hex);
        closeMessage();
      });
      ui.swatches.appendChild(b);
    });
  }

  function buildPapers() {
    PAPERS.forEach(function (p) {
      var b = el("button", {
        type: "button",
        class: "tc-paper",
        "aria-pressed": "false",
        "aria-label": "Kertas " + p.name,
        "data-paper": p.id
      });
      b.style.setProperty("--pp", p.paper);
      b.style.setProperty("--pi", p.ink);
      b.appendChild(el("span", { class: "tc-aa", "aria-hidden": "true" }, "Aa"));
      b.appendChild(el("span", { class: "tc-pname", "aria-hidden": "true" }, p.name));
      b.appendChild(checkMark());
      b.addEventListener("click", function () {
        state.paper = p.id;
        applyState(state);
        scheduleSave();
        syncUI();
        refreshDraft();
      });
      ui.papers.appendChild(b);
    });
  }

  function buildSteps() {
    CARD_STEPS.forEach(function (step) {
      var b = el("button", {
        type: "button",
        class: "tc-chip",
        "aria-pressed": "false",
        "aria-label": "Sudut kartu " + step.label + ", " + step.px + " piksel",
        "data-card": String(step.scale),
        title: step.label + " · " + step.px + " px"
      });
      var shape = el("span", { class: "tc-shape", "aria-hidden": "true" });
      /* The 22px glyph cannot show 24px vs 32px literally, so scales are drawn
         proportionally (0 / 2.8 / 5.5 / 8.3 / 11 px) and stay distinguishable. */
      shape.style.setProperty("--chip-r", (step.scale * 11).toFixed(1) + "px");
      b.appendChild(shape);
      b.appendChild(el("span", { class: "tc-chip-txt", "aria-hidden": "true" }, step.label));
      b.appendChild(checkMark());
      b.addEventListener("click", function () {
        state.card = step.scale;
        applyState(state);
        scheduleSave();
        syncUI();
      });
      ui.card.appendChild(b);
    });

    BTN_STEPS.forEach(function (v) {
      var name = BTN_NAMES[v];
      var b = el("button", {
        type: "button",
        class: "tc-chip",
        "aria-pressed": "false",
        "aria-label": "Sudut tombol " + name + (v === 999 ? " (pil)" : " " + v + " piksel"),
        "data-btn": String(v),
        title: name + " · " + v + " px"
      });
      var shape = el("span", { class: "tc-shape", "aria-hidden": "true" });
      /* Preview glyph is 24px, so radii are drawn proportionally to stay
         distinguishable (16px and a pill would both clamp to a circle). */
      shape.style.setProperty("--chip-r", Math.min(v * 0.55, 12).toFixed(1) + "px");
      b.appendChild(shape);
      b.appendChild(el("span", { class: "tc-chip-txt", "aria-hidden": "true" }, name));
      b.appendChild(checkMark());
      b.addEventListener("click", function () {
        state.btn = v;
        applyState(state);
        scheduleSave();
        syncUI();
      });
      ui.btns.appendChild(b);
    });

    FONTS.forEach(function (f) {
      var b = el("button", {
        type: "button",
        class: "tc-font",
        "aria-pressed": "false",
        "aria-label": "Huruf " + f.name,
        "data-font": f.id
      });
      b.style.fontFamily = f.stack;
      b.appendChild(el("span", null, f.name));
      b.appendChild(checkMark());
      b.addEventListener("click", function () {
        state.font = f.id;
        applyState(state);
        scheduleSave();
        syncUI();
      });
      ui.fonts.appendChild(b);
    });
  }

  function setHexField(hex) {
    if (!ui.hex) return;
    ui.hex.value = hex ? hex.slice(1) : "";
    ui.hex.placeholder = state.accent.slice(1);
    refreshDraft();
  }

  /* ------------------------------------------------------------ sync state */
  function syncUI() {
    if (!btn || !panel) return;
    var paper = currentPaper();

    var swatches = ui.swatches.querySelectorAll(".tc-sw");
    for (var i = 0; i < swatches.length; i++) {
      var hex = swatches[i].getAttribute("data-accent");
      var ev = evaluateAccent(hex, paper);
      var on = ev.onAccent || paper.ink;
      swatches[i].style.setProperty("--sw-on", on);
      swatches[i].setAttribute("aria-pressed", hex === state.accent ? "true" : "false");
    }

    var papers = ui.papers.querySelectorAll(".tc-paper");
    for (var j = 0; j < papers.length; j++) {
      papers[j].setAttribute("aria-pressed", papers[j].getAttribute("data-paper") === state.paper ? "true" : "false");
    }

    var cards = ui.card.querySelectorAll(".tc-chip");
    for (var k = 0; k < cards.length; k++) {
      cards[k].setAttribute("aria-pressed", Number(cards[k].getAttribute("data-card")) === state.card ? "true" : "false");
    }

    var btns = ui.btns.querySelectorAll(".tc-chip");
    for (var m = 0; m < btns.length; m++) {
      btns[m].setAttribute("aria-pressed", Number(btns[m].getAttribute("data-btn")) === state.btn ? "true" : "false");
    }

    var fonts = ui.fonts.querySelectorAll(".tc-font");
    for (var n = 0; n < fonts.length; n++) {
      fonts[n].setAttribute("aria-pressed", fonts[n].getAttribute("data-font") === state.font ? "true" : "false");
    }

    var customAccent = !isPreset(state.accent);
    if (ui.kustom) {
      ui.kustom.setAttribute("aria-pressed", customAccent ? "true" : "false");
      if (ui.kustomDot) ui.kustomDot.style.background = customAccent ? state.accent : "";
    }

    var font = fontById(state.font) || FONTS[0];
    ui.accentValue.textContent = state.accent;
    ui.paperValue.textContent = paper.name;
    ui.cardValue.textContent = cardStep(state.card).label + " · " + cardStep(state.card).px + " px";
    ui.btnValue.textContent = BTN_NAMES[state.btn] + " · " + state.btn + " px";
    ui.fontValue.textContent = font.name;
    ui.hex.placeholder = state.accent.slice(1);
    ui.preview.style.fontFamily = font.stack;
    if (ui.fontState && !font.google) ui.fontState.textContent = font.name + " · siap";
    updateScrollCue();
  }

  /* --------------------------------------------------------------- message */
  function closeMessage() {
    ui.msg.hidden = true;
    ui.msg.textContent = "";
    updateScrollCue();
  }

  function showMessage(parts) {
    ui.msg.textContent = "";
    ui.msg.hidden = false;
    parts.forEach(function (part) {
      if (typeof part === "string") {
        ui.msg.appendChild(document.createTextNode(part));
      } else {
        ui.msg.appendChild(part);
      }
    });
  }

  function nearestButton(hex, paper) {
    var near = nearestPassing(hex, paper);
    if (!near) return null;
    var b = el("button", {
      type: "button",
      class: "tc-near",
      "data-accent": near.hex
    }, near.name);
    b.addEventListener("click", function () {
      state.accent = near.hex;
      applyState(state);
      scheduleSave();
      syncUI();
      setHexField(near.hex);
      closeMessage();
    });
    return b;
  }

  function refreshDraft() {
    var raw = ui.hex.value;
    if (!raw || !raw.replace(/^#/, "")) {
      ui.apply.disabled = true;
      closeMessage();
      return null;
    }
    var hex = normHex(raw);
    if (!hex) {
      ui.apply.disabled = true;
      closeMessage();
      return null;
    }
    var paper = currentPaper();
    var ev = evaluateAccent(hex, paper);
    var trusted = isPreset(hex);
    var ok = ev.ok || (trusted && ev.textOk);
    ui.apply.disabled = !ok;
    if (ok) {
      closeMessage();
      return hex;
    }
    var parts = [];
    if (!ev.textOk) {
      parts.push("Teks di atas aksen hanya " + fmt(Math.max(ev.textRatio, 0)) + ":1 — butuh 4,5:1.");
    } else if (!ev.shapeOk) {
      parts.push("Aksen terhadap kertas hanya " + fmt(ev.shapeRatio) + ":1 — butuh 3:1.");
    }
    var near = nearestButton(hex, paper);
    if (near) {
      parts.push(" Terdekat yang lolos: ", near, ".");
    }
    showMessage(parts);
    updateScrollCue();
    return hex;
  }

  function applyHex() {
    var raw = ui.hex.value;
    var hex = normHex(raw);
    if (!hex) return;
    var paper = currentPaper();
    var ev = evaluateAccent(hex, paper);
    if (!ev.ok && !(isPreset(hex) && ev.textOk)) { refreshDraft(); return; }
    state.accent = hex;
    applyState(state);
    scheduleSave();
    syncUI();
    setHexField(hex);
    closeMessage();
  }

  /* ---------------------------------------------------------------- wiring */
  function wire() {
    btn.addEventListener("pointerdown", onPointerDown);
    btn.addEventListener("pointermove", onPointerMove);
    btn.addEventListener("pointerup", onPointerUp);
    btn.addEventListener("pointercancel", onPointerCancel);
    btn.addEventListener("contextmenu", function (e) { if (drag) e.preventDefault(); });
    btn.addEventListener("keydown", onButtonKeydown);
    btn.addEventListener("click", function (e) {
      /* AT-generated activation only; pointer taps are handled in pointerup. */
      if (e.detail === 0 && !suppressClick) togglePanel();
      suppressClick = false;
    });

    ui.close.addEventListener("click", function () { closePanel(); });
    ui.apply.addEventListener("click", applyHex);
    ui.hex.addEventListener("input", refreshDraft);
    ui.hex.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        if (!ui.apply.disabled) applyHex();
      }
    });
    ui.kustom.addEventListener("click", function () {
      ui.hex.focus();
      ui.hex.select();
    });
    ui.hexField.addEventListener("click", function (e) {
      if (e.target !== ui.hex) ui.hex.focus();
    });
    if (scrim) scrim.addEventListener("click", function () { closePanel({ noFocus: true }); });
    ui.scroll.addEventListener("scroll", updateScrollCue, { passive: true });
    bindGrab();

    ui.reset.addEventListener("click", resetTheme);
    ui.hide.addEventListener("click", function () { setHidden(true); });

    document.addEventListener("pointerdown", onDocPointerDown, true);
    document.addEventListener("keydown", onDocKeydown);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, { passive: true });
    window.addEventListener("pagehide", flushSave);
  }

  function bindGrab() {
    var grab = ui.grab;
    if (!grab || !panel) return;
    var sheetDrag = null;

    grab.addEventListener("pointerdown", function (e) {
      if (window.innerWidth >= 720) return;
      sheetDrag = { id: e.pointerId, y: e.clientY, dy: 0 };
      panel.style.transition = "none";
      try { grab.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    grab.addEventListener("pointermove", function (e) {
      if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
      sheetDrag.dy = Math.max(0, e.clientY - sheetDrag.y);
      panel.style.transform = "translateY(" + sheetDrag.dy + "px)";
      e.preventDefault();
    });

    function end(e) {
      if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
      var dy = sheetDrag.dy;
      sheetDrag = null;
      panel.style.transition = "";
      if (dy > 90) {
        closePanel();
      } else {
        panel.style.transform = "";
      }
    }

    grab.addEventListener("pointerup", end);
    grab.addEventListener("pointercancel", end);
  }

  function onPointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    var rect = btn.getBoundingClientRect();
    drag = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      bx: rect.left,
      by: rect.top,
      moved: false
    };
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    try { btn.focus({ preventScroll: true }); } catch (err) { btn.focus(); }
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.sx;
    var dy = e.clientY - drag.sy;

    if (!drag.moved) {
      if (Math.sqrt(dx * dx + dy * dy) < TAP_THRESHOLD) return;
      drag.moved = true;
      btn.classList.add("is-dragging");
      root.classList.add("tc-dragging");
      if (panelOpen) closePanel({ noFocus: true });
    }

    e.preventDefault();
    pos = clampPos({ x: drag.bx + dx, y: drag.by + dy });
    setPos(pos);
  }

  /* A tap also produces a synthetic click. On touch the panel/sheet opens
     under the finger, so that click would land on a control inside it. */
  function swallowNextClick() {
    var kill = function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      document.removeEventListener("click", kill, true);
    };
    document.addEventListener("click", kill, true);
    setTimeout(function () { document.removeEventListener("click", kill, true); }, 400);
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var moved = drag.moved;
    drag = null;
    try { btn.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    btn.classList.remove("is-dragging");
    root.classList.remove("tc-dragging");

    if (moved) {
      suppressClick = true;
      savePos();
    } else {
      togglePanel();
      swallowNextClick();
    }
  }

  function onPointerCancel() {
    drag = null;
    if (!btn) return;
    btn.classList.remove("is-dragging");
    root.classList.remove("tc-dragging");
  }

  function onButtonKeydown(e) {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      suppressClick = true;
      togglePanel();
      return;
    }
    var step = 8;
    var dx = 0, dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else return;
    e.preventDefault();
    pos = clampPos({ x: (pos || loadPos()).x + dx, y: (pos || loadPos()).y + dy });
    setPos(pos);
    savePos();
    if (panelOpen) placePanel();
  }

  function onDocPointerDown(e) {
    if (!panelOpen || !panel) return;
    var t = e.target;
    if (panel.contains(t) || (btn && btn.contains(t))) return;
    closePanel({ noFocus: true });
  }

  function onDocKeydown(e) {
    if (e.key === "Escape" || e.key === "Esc") {
      if (panelOpen) {
        e.preventDefault();
        closePanel();
      }
    }
  }

  function onViewportChange() {
    if (!btn) return;
    pos = clampPos(pos || loadPos());
    setPos(pos);
    if (panelOpen) placePanel();
    updateScrollCue();
  }

  /* ------------------------------------------------------------ reset/hide */
  function resetTheme() {
    try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
    MANAGED_VARS.forEach(function (name) {
      if (bootInline[name]) root.style.setProperty(name, bootInline[name]);
      else root.style.removeProperty(name);
    });
    if (fontLink) { fontLink.remove(); fontLink = null; }
    fontToken++;
    state = defaults();
    clearURLTheme();

    var meta = document.querySelector('meta[name="theme-color"]');
    var paper = currentPaper();
    if (meta) meta.setAttribute("content", paper.paper);

    if (ui.hex) setHexField("");
    closeMessage();
    syncUI();
    if (ui.fontState) ui.fontState.textContent = FONTS[0].name + " · siap";
  }

  function removeRestore() {
    if (restoreBtn) {
      restoreBtn.remove();
      restoreBtn = null;
    }
    if (restoreObserver) {
      restoreObserver.disconnect();
      restoreObserver = null;
    }
  }

  function ensureRestore() {
    if (restoreBtn && restoreBtn.isConnected) return;
    var footer = document.querySelector(".footer");
    if (!footer) return;
    if (!restoreBtn) {
      restoreBtn = el("button", {
        type: "button",
        class: "tc-restore",
        "data-theme-restore": ""
      }, "Tampilkan tombol tema");
      restoreBtn.addEventListener("click", function () { setHidden(false); });
    }
    footer.appendChild(restoreBtn);

    if (!restoreObserver && window.MutationObserver) {
      restoreObserver = new MutationObserver(function () {
        if (!btn || btn.hidden) ensureRestore();
      });
      var footerParent = footer.parentNode;
      if (footerParent) {
        restoreObserver.observe(footerParent, { childList: true, subtree: true });
      }
    }
  }

  function setHidden(hidden, opts) {
    if (!btn) return;
    if (hidden) {
      try { window.localStorage.setItem(HIDDEN_KEY, "1"); } catch (e) { /* ignore */ }
      closePanel({ noFocus: true });
      btn.hidden = true;
      btn.style.display = "none";
      ensureRestore();
    } else {
      try { window.localStorage.removeItem(HIDDEN_KEY); } catch (e) { /* ignore */ }
      btn.hidden = false;
      btn.style.display = "";
      removeRestore();
      pos = clampPos(pos || loadPos());
      setPos(pos);
      if (!opts || !opts.silent) {
        try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }
    }
  }

  /* ------------------------------------------------------------------ boot */
  /* Inline edit (/admin-fastedit) owns the bottom-right corner: no launcher,
     no dialog, no listeners, no timers. Path check keeps it deterministic even
     when the dataset is set after this script is fetched. */
  function inlineEditMode() {
    return /^\/admin-fastedit(\/|$)/.test(window.location.pathname) ||
      root.getAttribute("data-cms-mode") === "edit";
  }

  function boot() {
    if (booted) return;
    booted = true;

    injectCSS();
    /* Inline edit: tokens may still apply (the editor sees the page as the
       visitor does) but no button, panel, listeners, timers or animations. */
    var editMode = inlineEditMode();
    if (editMode) root.setAttribute("data-theme-skipped", "edit");
    captureOriginal();

    var stored = readJSON(STORE_KEY);
    var urlTheme = readURLTheme();
    var hasTheme = !!(stored || urlTheme);
    state = sanitize(stored);
    if (urlTheme) {
      for (var key in urlTheme) {
        if (Object.prototype.hasOwnProperty.call(urlTheme, key)) state[key] = urlTheme[key];
      }
    }
    if (hasTheme) {
      applyState(state);
    }

    if (editMode) return;

    build();

    if (readStore()) setHidden(true, { silent: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
