/* ==========================================================================
   Fast edit layer for /admin-fastedit
   Runs after app.js has rendered content. Owns only this file and fastedit.css.
   ========================================================================== */

(function () {
  "use strict";

  if (window.__fasteditLoaded) return;
  window.__fasteditLoaded = true;

  var MOBILE_QUERY = "(max-width: 1023.98px)";
  var PASSWORD_KEY = "fastedit:password";
  var SAVE_ENDPOINT = "/api/save";
  var MAX_IMAGE = 2 * 1024 * 1024;
  var IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp" };
  var COVERS = ["jerman", "baca", "basindo", "wellnesia", "tap", "persona"];
  var ARTS = ["braces", "sheets", "stack"];
  var ART_LABELS = { braces: "Kurung kode", sheets: "Lembar konten", stack: "Server bertumpuk" };
  var COVER_LABELS = {
    jerman: "Jerman Schule",
    baca: "Baca Karya Kita",
    basindo: "Basindo UGM",
    wellnesia: "Studio Wellnesia",
    tap: "TAP",
    persona: "Persona Folio"
  };
  var TYPE_MIN = 0.8;
  var TYPE_MAX = 1.3;
  var TYPE_MIN_PCT = 80;
  var TYPE_MAX_PCT = 130;
  var TYPE_GROUPS = [
    { key: "display", label: "Judul utama", hint: "Nama di hero, menu besar, marquee keahlian." },
    { key: "h2", label: "Judul bagian", hint: "Judul tiap bagian halaman." },
    { key: "h3", label: "Judul kartu", hint: "Judul di dalam kartu layanan, karya, prinsip." },
    { key: "body", label: "Teks isi", hint: "Paragraf, ringkasan, keterangan." },
    { key: "ui", label: "Label & navigasi", hint: "Menu, tombol, label kecil, footer." },
    { key: "num", label: "Angka", hint: "Statistik, IPK, angka besar." }
  ];

  var state = {
    status: "idle", // idle | locked | editing | saving | mobile
    draft: null,
    baseline: null,
    password: "",
    dirty: false,
    saving: false
  };

  var ui = { bar: null, gate: null, pop: null, toast: null, mobile: null, stateText: null };
  var injected = [];
  var mediaBits = [];
  var markedItems = [];
  var positionFixes = new Map();
  var observer = null;
  var contentPromise = null;
  var renderTimer = 0;
  var rebuildTimer = 0;
  var toastTimer = 0;
  var popLastFocus = null;
  var popSettleTimers = [];
  var popResizeObserver = null;
  var fieldSeq = 0;
  var listenersInstalled = false;
  var viewportToken = 0;

  /* ------------------------------------------------------------------ utils */

  function h(tag, attrs, text) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        if (attrs[key] === undefined || attrs[key] === null || attrs[key] === false) return;
        if (key === "class") el.className = attrs[key];
        else el.setAttribute(key, attrs[key]);
      });
    }
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function qs(sel, root) {
    try {
      return (root || document).querySelector(sel);
    } catch (err) {
      return null;
    }
  }

  function qsa(sel, root) {
    try {
      return Array.prototype.slice.call((root || document).querySelectorAll(sel));
    } catch (err) {
      return [];
    }
  }

  function on(el, type, fn, opts) {
    if (!el) return;
    el.addEventListener(type, fn, opts);
  }

  function clone(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  function getPath(obj, path) {
    if (!obj || !path) return undefined;
    var parts = String(path).split(".");
    var cur = obj;
    for (var i = 0; i < parts.length; i += 1) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setPath(obj, path, value) {
    if (!obj || !path) return;
    var parts = String(path).split(".");
    var cur = obj;
    for (var i = 0; i < parts.length - 1; i += 1) {
      var key = parts[i];
      if (cur[key] === null || cur[key] === undefined || typeof cur[key] !== "object") {
        cur[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      }
      cur = cur[key];
    }
    cur[parts[parts.length - 1]] = value;
  }

  function escapeText(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function stripTags(value) {
    var tpl = document.createElement("template");
    tpl.innerHTML = String(value === undefined || value === null ? "" : value);
    return tpl.content.textContent || "";
  }

  function formatCount(value) {
    var numeric = Number(value);
    if (value !== "" && isFinite(numeric)) return numeric.toLocaleString("id-ID");
    return value;
  }

  function fileName(path) {
    return String(path || "").split("?")[0].split("/").pop();
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function focusNoScroll(el) {
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
    } catch (err) {
      el.focus();
    }
  }

  function isDesktop() {
    return window.matchMedia("(min-width: 1024px)").matches;
  }

  function track(node) {
    injected.push(node);
    return node;
  }

  function removeTracked() {
    injected.forEach(function (node) {
      if (node && node.parentNode) node.parentNode.removeChild(node);
    });
    injected = [];
    markedItems.forEach(function (el) {
      if (!el) return;
      el.removeAttribute("data-fe-item");
      el.removeAttribute("data-fe-card");
      el.removeAttribute("data-fe-index");
      el.removeAttribute("data-fe-flash");
    });
    markedItems = [];
  }

  function restorePositions() {
    positionFixes.forEach(function (previous, el) {
      el.style.position = previous || "";
    });
    positionFixes.clear();
  }

  function ensurePosition(el) {
    if (!el || positionFixes.has(el)) return;
    if (window.getComputedStyle(el).position === "static") {
      positionFixes.set(el, el.style.position);
      el.style.position = "relative";
    }
  }

  function storageGet(key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.sessionStorage.setItem(key, value);
    } catch (err) {
      /* session storage is optional; the editor still works without it */
    }
  }

  function storageRemove(key) {
    try {
      window.sessionStorage.removeItem(key);
    } catch (err) {
      /* ignore */
    }
  }

  function labelForPath(path) {
    var last = String(path).split(".").pop();
    var map = {
      label: "Teks tombol",
      value: "Nilai",
      title: "Judul",
      text: "Teks",
      category: "Kategori",
      line: "Keterangan",
      meta: "Metadata",
      tag: "Label kecil"
    };
    return map[last] || last.charAt(0).toUpperCase() + last.slice(1);
  }

  /* ---------------------------------------------------------- html hygiene */

  function serializeChildren(node) {
    var out = "";
    Array.prototype.forEach.call(node.childNodes, function (child) {
      if (child.nodeType === 3) {
        out += escapeText(child.nodeValue || "");
        return;
      }
      if (child.nodeType !== 1) return;
      var tag = child.tagName.toLowerCase();
      var inner;
      if (/^(script|style|iframe|object|embed|svg|math|link|meta|base)$/.test(tag)) return;
      if (tag === "br") {
        out += "<br>";
        return;
      }
      if (tag === "strong" || tag === "b") {
        out += "<strong>" + serializeChildren(child) + "</strong>";
        return;
      }
      if (tag === "em" || tag === "i") {
        out += "<em>" + serializeChildren(child) + "</em>";
        return;
      }
      inner = serializeChildren(child);
      if (/^(div|p|li|ul|ol|h[1-6]|blockquote|tr|table)$/.test(tag) && out && !/<br>$/.test(out)) {
        out += "<br>";
      }
      out += inner;
    });
    return out;
  }

  function sanitizeHTML(html) {
    var tpl = document.createElement("template");
    tpl.innerHTML = String(html === undefined || html === null ? "" : html);
    return serializeChildren(tpl.content);
  }

  function plainToHTML(text) {
    return String(text === undefined || text === null ? "" : text)
      .replace(/\r\n|\r|\n/g, "<br>")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function insertHTML(html) {
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount) return false;
    var range = selection.getRangeAt(0);
    range.deleteContents();
    if (!html) return true;
    var tpl = document.createElement("template");
    tpl.innerHTML = html;
    var fragment = document.createDocumentFragment();
    var last = null;
    while (tpl.content.firstChild) {
      last = tpl.content.firstChild;
      fragment.appendChild(last);
    }
    range.insertNode(fragment);
    if (last) {
      range.setStartAfter(last);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    return true;
  }

  function caretToEnd(el) {
    if (!el) return;
    focusNoScroll(el);
    var selection = window.getSelection();
    if (!selection) return;
    var range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function caretFromPoint(el, event) {
    if (!el || !event) return;
    el.focus();
    if (typeof document.caretRangeFromPoint === "function") {
      var range = document.caretRangeFromPoint(event.clientX, event.clientY);
      var selection = window.getSelection();
      if (range && selection && el.contains(range.startContainer)) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
  }

  /* --------------------------------------------------------------- content */

  function normalizeTypography(content) {
    if (!content || typeof content !== "object") return content;
    var source = content.typography && typeof content.typography === "object" ? content.typography : {};
    var next = {};
    TYPE_GROUPS.forEach(function (group) {
      var value = Number(source[group.key]);
      if (!isFinite(value) || value <= 0) value = 1;
      next[group.key] = Math.round(clamp(value, TYPE_MIN, TYPE_MAX) * 100) / 100;
    });
    content.typography = next;
    return content;
  }

  function typeValue(key) {
    var source = state.draft && state.draft.typography;
    var value = source && Number(source[key]);
    if (!isFinite(value) || value <= 0) return 1;
    return Math.round(clamp(value, TYPE_MIN, TYPE_MAX) * 100) / 100;
  }

  function draftTypography() {
    if (!state.draft) return null;
    if (!state.draft.typography || typeof state.draft.typography !== "object") state.draft.typography = {};
    return state.draft.typography;
  }

  function ensureContent() {
    if (state.draft) return Promise.resolve();
    if (contentPromise) return contentPromise;
    contentPromise = Promise.resolve()
      .then(function () {
        if (window.__cmsReady && typeof window.__cmsReady.then === "function") {
          return window.__cmsReady.catch(function () {});
        }
        return null;
      })
      .then(function () {
        if (window.__cmsContent && typeof window.__cmsContent === "object") {
          return clone(window.__cmsContent);
        }
        return fetch("content.json", { cache: "no-store" })
          .then(function (response) {
            if (!response.ok) throw new Error("HTTP " + response.status);
            return response.json();
          })
          .catch(function () {
            throw new Error("Konten belum siap. Muat ulang halaman.");
          });
      })
      .then(function (content) {
        if (!content || typeof content !== "object") throw new Error("Konten belum siap. Muat ulang halaman.");
        state.baseline = normalizeTypography(clone(content));
        state.draft = normalizeTypography(clone(content));
        if (!window.__cmsContent) window.__cmsContent = clone(content);
      })
      .catch(function (err) {
        contentPromise = null;
        throw err;
      });
    return contentPromise;
  }

  function applyDraft(after) {
    if (!state.draft) return;
    if (typeof window.__cmsApply === "function") {
      try {
        window.__cmsApply(state.draft);
      } catch (err) {
        if (window.console && console.error) console.error("[fastedit] __cmsApply failed", err);
      }
    }
    window.__cmsContent = clone(state.draft);
    if (state.status === "editing" || state.status === "saving") {
      decorateText();
      decorateAttributes();
      buildListControls();
    }
    window.cancelAnimationFrame(renderTimer);
    renderTimer = window.requestAnimationFrame(function () {
      if (state.status === "editing" || state.status === "saving") {
        decorateText();
        decorateAttributes();
        buildListControls();
      }
      if (typeof after === "function") after();
    });
  }

  function refreshLayer() {
    if (state.status !== "editing" && state.status !== "saving") return;
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(function () {
      if (state.status !== "editing" && state.status !== "saving") return;
      decorateText();
      decorateAttributes();
      buildListControls();
    }, 16);
  }

  function dirtyNow() {
    if (!state.draft || !state.baseline) return false;
    return JSON.stringify(state.draft) !== JSON.stringify(state.baseline);
  }

  function updateStatus(force) {
    state.dirty = dirtyNow();
    if (!ui.bar) return;
    if (!force) {
      setStateText(state.dirty ? "Belum disimpan" : "Tersimpan", state.dirty ? "is-dirty" : "is-saved");
    }
    if (ui.save) ui.save.disabled = !state.dirty || state.saving;
    if (ui.discard) ui.discard.disabled = !state.dirty || state.saving;
  }

  function setStateText(html, cls) {
    if (!ui.stateText) return;
    ui.stateText.className = "fe-bar-state" + (cls ? " " + cls : "");
    ui.stateText.innerHTML = "";
    ui.stateText.appendChild(h("span", { class: "fe-dot", "aria-hidden": "true" }));
    var span = h("span");
    span.innerHTML = html;
    ui.stateText.appendChild(span);
  }

  function setStateSaved(commit) {
    if (!ui.stateText) return;
    ui.stateText.className = "fe-bar-state is-saved";
    ui.stateText.innerHTML = "";
    ui.stateText.appendChild(h("span", { class: "fe-dot", "aria-hidden": "true" }));
    var span = h("span");
    span.appendChild(document.createTextNode("Tersimpan. Live dalam \u00b115 detik. "));
    if (commit && commit.url && /^https?:\/\//i.test(commit.url)) {
      var link = h("a", {
        href: commit.url,
        target: "_blank",
        rel: "noopener noreferrer",
        title: "Buka commit di GitHub"
      });
      link.textContent = "commit " + String(commit.sha || "").slice(0, 7);
      span.appendChild(link);
    }
    ui.stateText.appendChild(span);
  }

  function toast(message) {
    window.clearTimeout(toastTimer);
    if (!ui.toast) {
      ui.toast = h("div", { class: "fe-toast", "data-fe-ui": "", role: "status", "aria-live": "polite" });
      document.body.appendChild(ui.toast);
    }
    ui.toast.textContent = message;
    ui.toast.hidden = false;
    toastTimer = window.setTimeout(function () {
      if (ui.toast) ui.toast.hidden = true;
    }, 4200);
  }

  /* ------------------------------------------------------------ decoration */

  function decorateText() {
    if (state.status !== "editing") return;
    qsa("[data-cms]").forEach(function (el) {
      if (el.closest("[data-fe-ui]")) return;
      if (el.closest("[aria-hidden='true']")) return;
      if (el.querySelector("[data-cms]")) return;
      if (el.querySelector("[contenteditable='true']")) return;
      if (el.parentElement && el.parentElement.closest("[contenteditable='true']")) return;
      if (el.matches("input, textarea, select, option, script, style")) return;
      el.setAttribute("contenteditable", "true");
      el.classList.add("fe-edit");
    });
  }

  function decorateAttributes() {
    if (state.status !== "editing") return;
    qsa("[data-cms-src]").forEach(function (el) {
      if (el.closest("[data-fe-ui]")) return;
      el.classList.add("fe-media");
      if (!el.hasAttribute("tabindex")) {
        el.setAttribute("tabindex", "0");
        el.setAttribute("data-fe-tabindex", "");
      }
      el.classList.add("fe-media-focus");
      var host = el.parentElement;
      if (!host) return;
      host.classList.add("fe-media-host");
      ensurePosition(host);
      var hasPill = Array.prototype.some.call(host.children, function (child) {
        return child.classList && child.classList.contains("fe-imgpill");
      });
      if (!hasPill) {
        var pill = h("span", {
          class: "fe-imgpill",
          "data-fe-ui": "",
          "aria-hidden": "true"
        }, "Ganti gambar");
        host.appendChild(pill);
        mediaBits.push(pill);
      }
    });
    qsa("[data-cms-href]").forEach(function (el) {
      if (el.closest("[data-fe-ui]")) return;
      el.classList.add("fe-link");
    });
  }

  /* --------------------------------------------------------- text editing */

  function syncSiblings(path, source) {
    var value = getPath(state.draft, path);
    qsa("[data-cms]").forEach(function (node) {
      if (node === source) return;
      if (node.getAttribute("data-cms") !== path) return;
      paintNode(node, value);
    });
  }

  function setPreserveText(node, value) {
    var text = value === undefined || value === null ? "" : String(value);
    var textNodes = [];
    Array.prototype.forEach.call(node.childNodes, function (child) {
      if (child.nodeType === 3) textNodes.push(child);
    });
    if (!textNodes.length) {
      node.insertBefore(document.createTextNode(text + " "), node.firstChild);
      return;
    }
    textNodes[0].nodeValue = text + " ";
    textNodes.slice(1).forEach(function (extra) {
      if (extra.parentNode) extra.parentNode.removeChild(extra);
    });
  }

  function paintNode(node, value) {
    if (!node) return;
    if (node.hasAttribute("data-cms-preserve")) {
      setPreserveText(node, value);
      return;
    }
    if (node.hasAttribute("data-count")) {
      var suffixPath = node.getAttribute("data-cms-suffix");
      var suffix = suffixPath && typeof getPath(state.draft, suffixPath) === "string" ? getPath(state.draft, suffixPath) : "";
      var raw = value === undefined || value === null ? "" : value;
      node.setAttribute("data-count", raw);
      node.setAttribute("data-suffix", suffix);
      node.textContent = formatCount(raw) + suffix;
      return;
    }
    node.innerHTML = value === undefined || value === null ? "" : value;
  }

  function readNode(node) {
    if (node.hasAttribute("data-cms-preserve")) {
      return stripTags(node.innerHTML).trim();
    }
    if (node.hasAttribute("data-count")) {
      return String(node.textContent || "").replace(/[^\d]/g, "");
    }
    return sanitizeHTML(node.innerHTML);
  }

  function syncFromNode(node) {
    if (!node || !state.draft) return;
    var path = node.getAttribute("data-cms");
    if (!path) return;
    var next = readNode(node);
    if (getPath(state.draft, path) === next) return;
    setPath(state.draft, path, next);
    syncSiblings(path, node);
    updateStatus();
  }

  function commitNode(node) {
    if (!node || !state.draft) return;
    var path = node.getAttribute("data-cms");
    if (!path) return;
    var value = getPath(state.draft, path);
    if (node.hasAttribute("data-cms-preserve")) {
      var text = readNode(node);
      if (text !== value) {
        setPath(state.draft, path, text);
        updateStatus();
      }
      paintNode(node, getPath(state.draft, path));
      return;
    }
    if (node.hasAttribute("data-count")) {
      paintNode(node, value);
      return;
    }
    var clean = sanitizeHTML(node.innerHTML);
    if (clean !== node.innerHTML) node.innerHTML = clean;
    if (value !== clean) {
      setPath(state.draft, path, clean);
      syncSiblings(path, node);
      updateStatus();
    }
  }

  function onEditKeydown(event) {
    var node = event.target && event.target.closest
      ? event.target.closest("[data-cms][contenteditable='true']")
      : null;
    if (!node) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      node.blur();
      return;
    }
    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey && !event.isComposing) {
      event.preventDefault();
      if (!insertHTML("<br>")) {
        document.execCommand("insertLineBreak");
      }
      syncFromNode(node);
    }
  }

  function onPaste(event) {
    var node = event.target && event.target.closest
      ? event.target.closest("[data-cms][contenteditable='true']")
      : null;
    if (!node || !event.clipboardData) return;
    event.preventDefault();
    var html = event.clipboardData.getData("text/html");
    var text = event.clipboardData.getData("text/plain");
    var safe = html ? sanitizeHTML(html) : plainToHTML(text);
    insertHTML(safe);
    syncFromNode(node);
    updateStatus();
  }

  function onInput(event) {
    var node = event.target && event.target.closest
      ? event.target.closest("[data-cms][contenteditable='true']")
      : null;
    if (!node) return;
    syncFromNode(node);
  }

  function onFocusOut(event) {
    var node = event.target && event.target.closest
      ? event.target.closest("[data-cms][contenteditable='true']")
      : null;
    if (!node) return;
    commitNode(node);
  }

  /* ------------------------------------------------------------- list data */

  function defaultService(last) {
    var previousArt = last && typeof last.art === "string" && ARTS.indexOf(last.art) !== -1 ? last.art : "braces";
    return {
      art: previousArt,
      image: "",
      tag: "",
      title: "Layanan baru",
      text: "Deskripsi singkat layanan ini.",
      meta: "",
      link: "",
      linkLabel: ""
    };
  }

  function defaultJob() {
    return {
      period: "",
      company: "",
      role: "Posisi baru",
      points: ["Poin pekerjaan."]
    };
  }

  function defaultProject(last) {
    var previousCover = last && typeof last.cover === "string" && last.cover ? last.cover : "jerman";
    return {
      cover: previousCover,
      image: "",
      category: "Kategori · Teknologi",
      title: "Proyek baru",
      line: "Deskripsi singkat proyek ini.",
      href: ""
    };
  }

  function defaultPrinciple() {
    return {
      title: "Prinsip baru",
      text: "Tulis satu paragraf singkat tentang prinsip ini."
    };
  }

  function defaultContactRow() {
    return { label: "Label", value: "Isi", href: "" };
  }

  function defaultStat() {
    return { value: "0", suffix: "", label: "label baru" };
  }

  var LISTS = [
    {
      path: "services.items",
      name: "layanan",
      singular: "layanan",
      defaults: defaultService,
      containers: [".services"],
      placement: "below-center",
      corner: "in-tr",
      card: "service"
    },
    {
      path: "experience.jobs",
      name: "pengalaman",
      singular: "pengalaman",
      defaults: defaultJob,
      containers: [".xp"],
      placement: "below",
      corner: "in-tr"
    },
    {
      path: "work.projects",
      name: "proyek",
      singular: "proyek",
      defaults: defaultProject,
      containers: [".work-grid"],
      placement: "below-center",
      corner: "in-tr",
      card: "project"
    },
    {
      path: "principles.items",
      name: "prinsip",
      singular: "prinsip",
      defaults: defaultPrinciple,
      containers: [".principles-list"],
      placement: "below",
      corner: "in-tr"
    },
    {
      path: "contact.rows",
      name: "kontak",
      singular: "kontak",
      defaults: defaultContactRow,
      containers: [".contact-card"],
      placement: "below",
      corner: "in-tr"
    },
    {
      path: "hero.stats",
      name: "statistik",
      singular: "statistik",
      defaults: defaultStat,
      containers: [".hero-stats"],
      placement: "below",
      corner: "in-tr"
    },
    {
      path: "why.stats",
      name: "statistik",
      singular: "statistik",
      defaults: defaultStat,
      containers: [".why-stats"],
      placement: "below",
      corner: "in-tr"
    },
    {
      path: "principles.skills",
      name: "keahlian",
      singular: "keahlian",
      defaults: function () { return "Keahlian baru"; },
      containers: [".skills-chips"],
      anchorSelectors: [".skills-band"],
      placement: "above",
      manager: true
    }
  ];

  function resolveContainer(spec) {
    if (spec.containerEl && spec.containerEl.isConnected) return spec.containerEl;
    var selectors = spec.containers || [];
    for (var i = 0; i < selectors.length; i += 1) {
      var el = qs(selectors[i]);
      if (el) return el;
    }
    return null;
  }

  function itemFromNodes(container, nodes) {
    var candidates = [];
    nodes.forEach(function (node) {
      var el = node;
      while (el && el.parentElement && el.parentElement !== container) el = el.parentElement;
      if (el && el.parentElement === container && candidates.indexOf(el) === -1) candidates.push(el);
    });
    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1) {
      var first = candidates[0];
      var all = candidates.every(function (el) { return first.contains(el); });
      if (all) return first;
    }
    var common = nodes[0];
    nodes.slice(1).forEach(function (node) {
      while (common && !common.contains(node)) common = common.parentElement;
    });
    return common;
  }

  function itemNodes(container, path) {
    var items = {};
    if (!container) return items;
    var prefix = path + ".";
    var groups = {};
    qsa("[data-cms]", container).forEach(function (node) {
      var full = node.getAttribute("data-cms") || "";
      if (full.indexOf(prefix) !== 0) return;
      var rest = full.slice(prefix.length);
      var match = /^(\d+)(?:\.|$)/.exec(rest);
      if (!match) return;
      var index = Number(match[1]);
      if (!groups[index]) groups[index] = [];
      groups[index].push(node);
    });
    Object.keys(groups).forEach(function (key) {
      items[key] = itemFromNodes(container, groups[key]);
    });
    return items;
  }

  function countDraft(listPath) {
    var value = getPath(state.draft, listPath);
    return Array.isArray(value) ? value.length : 0;
  }

  function addItem(spec) {
    var list = getPath(state.draft, spec.path);
    if (!Array.isArray(list)) {
      list = [];
      setPath(state.draft, spec.path, list);
    }
    var last = list.length ? list[list.length - 1] : null;
    list.push(spec.defaults(last));
    var container = resolveContainer(spec);
    var index = list.length - 1;
    applyDraft(function () {
      focusItem(container, spec.path, index);
    });
    updateStatus();
    toast("Item baru ditambahkan. Sunting teksnya, lalu Simpan.");
  }

  function removeItem(spec, index) {
    var list = getPath(state.draft, spec.path);
    if (!Array.isArray(list) || index < 0 || index >= list.length) return;
    if (!window.confirm("Hapus item ini?")) return;
    list.splice(index, 1);
    applyDraft();
    updateStatus();
    toast("Item dihapus. Batalkan untuk mengembalikan.");
  }

  function focusItem(container, path, index) {
    var items = itemNodes(container, path);
    var item = items[index];
    if (!item) return;
    item.setAttribute("data-fe-flash", "");
    window.setTimeout(function () {
      item.removeAttribute("data-fe-flash");
    }, 1000);
    var edit = Array.prototype.find.call(
      item.querySelectorAll("[data-cms][contenteditable='true']"),
      function (node) { return (node.textContent || "").trim() !== ""; }
    ) || item.querySelector("[data-cms][contenteditable='true']");
    if (edit) {
      caretToEnd(edit);
    } else {
      var control = item.querySelector(".fe-ctl");
      if (control) control.focus();
    }
    if (typeof item.scrollIntoView === "function") {
      item.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    }
  }

  function buildListControls() {
    if (state.status !== "editing") return;
    removeTracked();
    if (!state.draft) return;

    LISTS.forEach(function (spec) {
      var container = resolveContainer(spec);
      if (!container) return;
      renderList(spec, container);
    });

    var jobs = getPath(state.draft, "experience.jobs");
    if (Array.isArray(jobs) && jobs.length) {
      var jobContainer = resolveContainer(LISTS[1]);
      var jobItems = itemNodes(jobContainer, "experience.jobs");
      jobs.forEach(function (job, jobIndex) {
        var item = jobItems[jobIndex];
        if (!item) return;
        var list = item.querySelector(".xp-list") || item.querySelector("ul");
        if (!list) return;
        var pointsSpec = {
          path: "experience.jobs." + jobIndex + ".points",
          name: "poin",
          singular: "poin",
          defaults: function () { return "Poin baru"; },
          containerEl: list,
          placement: "below",
          corner: "in-tr"
        };
        renderList(pointsSpec, list);
      });
    }
  }

  function renderList(spec, container) {
    var total = countDraft(spec.path);
    var items = itemNodes(container, spec.path);

    if (!spec.manager) {
      Object.keys(items).forEach(function (key) {
        var index = Number(key);
        if (!(index >= 0 && index < total)) return;
        var item = items[key];
        if (!item) return;
        ensurePosition(item);
        item.setAttribute("data-fe-item", "");
        markedItems.push(item);

        var corner = track(h("div", {
          class: "fe-corner fe-corner--" + (spec.corner || "in-tr") + (spec.card ? " fe-corner--card" : ""),
          "data-fe-ui": ""
        }));

        if (spec.card) {
          item.setAttribute("data-fe-card", spec.card);
          item.setAttribute("data-fe-index", String(index));
          var settings = track(h("button", {
            type: "button",
            class: "fe-ctl",
            "aria-label": "Atur kartu " + spec.singular + " " + (index + 1),
            title: "Atur kartu"
          }, "\u2026"));
          on(settings, "click", function (event) {
            event.preventDefault();
            event.stopPropagation();
            openCardPopover(spec.card, index, settings);
          });
          corner.appendChild(settings);
        }

        var remove = track(h("button", {
          type: "button",
          class: "fe-ctl",
          "aria-label": "Hapus " + spec.singular + " " + (index + 1),
          title: "Hapus"
        }, "\u00d7"));
        on(remove, "click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          removeItem(spec, index);
        });
        corner.appendChild(remove);

        var host = item;
        if (item.tagName === "A") {
          /* Never nest a button inside a link. Park the control on the list
             container at the row's top edge instead. */
          ensurePosition(container);
          corner.style.top = Math.max(0, item.offsetTop + 4) + "px";
          corner.style.right = "4px";
          host = container;
        }
        host.appendChild(corner);
      });
    }

    var anchor = container;
    var placement = spec.placement || "below";
    if (spec.anchorSelectors) {
      for (var i = 0; i < spec.anchorSelectors.length; i += 1) {
        var found = qs(spec.anchorSelectors[i]);
        if (found) {
          anchor = found;
          break;
        }
      }
    }
    if (anchor === container) {
      var css = window.getComputedStyle(container);
      if (container.classList.contains("is-slider")) {
        var sliderUi = container.nextElementSibling;
        if (sliderUi && sliderUi.classList.contains("slider-ui")) {
          anchor = sliderUi;
          placement = "slider";
        } else {
          anchor = container.parentElement || container;
          placement = "inside";
        }
      } else if (container.hidden || css.display === "none") {
        anchor = container.parentElement || container;
        placement = "inside";
      }
    }
    ensurePosition(anchor);

    var add = track(h("button", {
      type: "button",
      class: "fe-add fe-add--" + placement,
      "data-fe-ui": "",
      "aria-label": "Tambah " + spec.name,
      title: "Tambah " + spec.name
    }, "+ Tambah"));
    on(add, "click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (spec.manager) openSkillsManager(add.parentElement || add);
      else addItem(spec);
    });
    if (placement === "inside") {
      var padLeft = parseFloat(window.getComputedStyle(anchor).paddingLeft);
      add.style.left = (isFinite(padLeft) ? padLeft : 0) + "px";
      add.style.right = "auto";
    }
    anchor.appendChild(add);
  }

  /* ------------------------------------------------------------- popovers */

  function popStatus(pop, message, tone) {
    var status = pop.querySelector(".fe-pop-status");
    if (!status) return;
    status.textContent = message || "";
    status.hidden = !message;
    if (tone === "error") status.setAttribute("data-tone", "error");
    else status.removeAttribute("data-tone");
  }

  function popoverSafeBottom() {
    var bottom = window.innerHeight - 12;
    var bar = ui.bar;
    if (bar && bar.isConnected) {
      var barRect = bar.getBoundingClientRect();
      if (barRect.height > 0) bottom = Math.min(bottom, barRect.top - 12);
    }
    return bottom;
  }

  function positionPopover(pop, anchor) {
    if (!pop || !anchor || !anchor.isConnected) {
      closePopover();
      return;
    }
    var rect = anchor.getBoundingClientRect();
    var gap = 10;
    var pad = 12;
    if (rect.bottom < -scrollY || rect.top > window.innerHeight + 200) return;

    var bottomLimit = popoverSafeBottom();
    var width = pop.offsetWidth || 330;
    var height = pop.offsetHeight || 220;
    var room = bottomLimit - pad;
    if (height > room) {
      // Taller than the usable area: cap it once so it scrolls instead of
      // sliding under the toolbar.
      pop.style.maxHeight = Math.max(180, Math.floor(room)) + "px";
      height = pop.offsetHeight;
    }

    var left = clamp(rect.left + rect.width / 2 - width / 2, pad, Math.max(pad, window.innerWidth - width - pad));
    var top = rect.top - height - gap;
    if (top < pad) top = rect.bottom + gap;
    top = clamp(top, pad, Math.max(pad, bottomLimit - height));
    pop.style.left = Math.round(left) + "px";
    pop.style.top = Math.round(top) + "px";
  }

  function popoverOutside(pop) {
    var rect = pop.getBoundingClientRect();
    return rect.top < 11 ||
      rect.left < 11 ||
      rect.bottom > popoverSafeBottom() + 1 ||
      rect.right > window.innerWidth - 11;
  }

  function reclampPopover() {
    if (!ui.pop || !ui.popAnchor) return;
    if (!popoverOutside(ui.pop)) return;
    positionPopover(ui.pop, ui.popAnchor);
  }

  // Late layout (webfonts, a reflowing footer) can change the panel height
  // after it was placed, so re-check once the geometry settles.
  function watchPopover(pop) {
    if (!ui.pop || ui.pop !== pop) return;
    function check() {
      if (ui.pop === pop) reclampPopover();
    }
    if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(check);
    [140, 600].forEach(function (delay) {
      popSettleTimers.push(window.setTimeout(check, delay));
    });
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === "function") {
      document.fonts.ready.then(check).catch(function () {});
    }
    if (typeof window.ResizeObserver === "function") {
      if (popResizeObserver) popResizeObserver.disconnect();
      popResizeObserver = new window.ResizeObserver(function () {
        reclampPopover();
      });
      popResizeObserver.observe(pop);
    }
  }

  function closePopover(restoreFocus) {
    if (!ui.pop) return;
    var pop = ui.pop;
    popSettleTimers.forEach(function (id) {
      window.clearTimeout(id);
    });
    popSettleTimers = [];
    if (popResizeObserver) {
      popResizeObserver.disconnect();
      popResizeObserver = null;
    }
    ui.pop = null;
    ui.popAnchor = null;
    if (pop.parentNode) pop.parentNode.removeChild(pop);
    if (restoreFocus !== false && popLastFocus && popLastFocus.isConnected) {
      try {
        popLastFocus.focus({ preventScroll: true });
      } catch (err) {
        /* ignore */
      }
    }
    popLastFocus = null;
  }

  function openPopover(anchor, options) {
    closePopover(false);
    popLastFocus = document.activeElement;
    var pop = h("div", {
      class: "fe-pop" + (options.variant ? " fe-pop--" + options.variant : ""),
      "data-fe-ui": "",
      role: "dialog",
      "aria-label": options.title,
      tabindex: "-1"
    });
    shield(pop);

    var close = h("button", { type: "button", class: "fe-pop-close", "aria-label": "Tutup" }, "\u00d7");
    on(close, "click", function (event) {
      event.preventDefault();
      closePopover();
    });
    pop.appendChild(close);
    pop.appendChild(h("h2", { class: "fe-pop-title" }, options.title));
    if (options.subtitle) pop.appendChild(h("p", { class: "fe-pop-sub" }, options.subtitle));

    if (options.build) options.build(pop, { close: closePopover });

    document.body.appendChild(pop);
    ui.pop = pop;
    ui.popAnchor = anchor;
    positionPopover(pop, anchor);
    watchPopover(pop);

    var first = pop.querySelector("input:not([type='hidden']), select, textarea");
    if (!first) first = pop.querySelector(".fe-pop-actions .fe-btn--accent, .fe-pop-actions .fe-btn--ink");
    if (!first) first = pop.querySelector("button:not(.fe-pop-close)");
    if (first) {
      try {
        first.focus({ preventScroll: true });
      } catch (err) {
        first.focus();
      }
    } else {
      pop.focus();
    }
    return pop;
  }

  function shield(node) {
    ["pointerdown", "click", "submit"].forEach(function (type) {
      node.addEventListener(type, function (event) {
        event.stopPropagation();
      });
    });
  }

  function field(pop, labelText, control) {
    fieldSeq += 1;
    var id = "fe-field-" + fieldSeq;
    control.id = id;
    var wrap = h("div", { class: "fe-field" });
    var label = h("label", { for: id }, labelText);
    wrap.appendChild(label);
    wrap.appendChild(control);
    pop.appendChild(wrap);
    return control;
  }

  function actions(pop, buttons) {
    var row = h("div", { class: "fe-pop-actions" });
    buttons.forEach(function (item) {
      row.appendChild(item);
    });
    pop.appendChild(row);
    return row;
  }

  function makeButton(label, kind, onClick) {
    var btn = h("button", {
      type: onClick ? "button" : "submit",
      class: "fe-btn" + (kind ? " fe-btn--" + kind : "")
    }, label);
    if (onClick) on(btn, "click", onClick);
    return btn;
  }

  function addStatus(pop) {
    var status = h("p", { class: "fe-pop-status", hidden: "" });
    pop.appendChild(status);
    return status;
  }

  function openLinkPopover(anchor) {
    var hrefPath = anchor.getAttribute("data-cms-href");
    if (!hrefPath) return;
    var textNodes = qsa("[data-cms]", anchor).filter(function (node) {
      return !node.closest("[data-cms-src]");
    });
    var currentHref = getPath(state.draft, hrefPath);
    if (typeof currentHref !== "string") currentHref = anchor.getAttribute("href") || "";
    var attrFields = [];
    [
      { attr: "data-cms-aria", label: "Label aksesibel" },
      { attr: "data-cms-title", label: "Tooltip" }
    ].forEach(function (item) {
      var path = anchor.getAttribute(item.attr);
      if (!path) return;
      if (attrFields.some(function (field) { return field.path === path; })) return;
      attrFields.push({ path: path, label: item.label });
    });

    openPopover(anchor, {
      title: "Ubah tautan",
      subtitle: "Tautan aktif di halaman ini.",
      build: function (pop) {
        var form = h("form", { novalidate: "" });
        shield(form);
        pop.appendChild(form);

        var url = h("input", {
          class: "fe-input",
          type: "url",
          inputmode: "url",
          autocomplete: "off",
          placeholder: "https://",
          spellcheck: "false"
        });
        url.value = currentHref;
        field(form, "URL", url);
        form.appendChild(h("p", { class: "fe-hint" }, "Kosongkan isian untuk melepas tautan."));

        var textFields = textNodes.slice(0, 3).map(function (node) {
          var path = node.getAttribute("data-cms");
          var current = stripTags(getPath(state.draft, path));
          var input = h("input", { class: "fe-input", type: "text", autocomplete: "off" });
          input.value = current;
          field(form, labelForPath(path), input);
          return { path: path, input: input };
        });

        attrFields.forEach(function (item) {
          if (textFields.some(function (field) { return field.path === item.path; })) return;
          var current = stripTags(getPath(state.draft, item.path));
          var input = h("input", { class: "fe-input", type: "text", autocomplete: "off" });
          input.value = current;
          field(form, item.label, input);
          textFields.push({ path: item.path, input: input });
        });

        var status = addStatus(pop);
        actions(form, [
          makeButton("Batal", "quiet", function () { closePopover(); }),
          makeButton("Simpan tautan", "accent")
        ]);

        form.addEventListener("submit", function (event) {
          event.preventDefault();
          var next = url.value.trim();
          if (/^\s*javascript:/i.test(next)) {
            popStatus(pop, "URL javascript tidak diizinkan.", "error");
            url.focus();
            return;
          }
          setPath(state.draft, hrefPath, next);
          textFields.forEach(function (item) {
            setPath(state.draft, item.path, escapeText(item.input.value));
          });
          applyDraft();
          updateStatus();
          closePopover();
        });
        status.hidden = true;
      }
    });
  }

  function openPortraitPopover(imageEl, slot) {
    var srcPath = "images." + slot + ".src";
    var altPath = "images." + slot + ".alt";
    var current = getPath(state.draft, srcPath) || imageEl.getAttribute("src") || "";

    openPopover(imageEl, {
      title: "Ganti gambar",
      subtitle: slot === "hero" ? "Foto di bagian pembuka." : "Foto di bagian kenapa saya.",
      build: function (pop) {
        var form = h("form", { novalidate: "" });
        shield(form);
        pop.appendChild(form);

        var thumb = h("div", { class: "fe-thumb" });
        var img = h("img", { alt: "", decoding: "async" });
        img.src = current;
        thumb.appendChild(img);
        thumb.appendChild(h("span", {}, fileName(current) || "Belum ada gambar"));
        form.appendChild(thumb);

        var file = h("input", { class: "fe-file", type: "file", accept: "image/png,image/jpeg,image/webp" });
        field(form, "Gambar baru", file);
        form.appendChild(h("p", { class: "fe-hint" }, "png, jpeg, atau webp. Maks 2 MB."));

        var alt = h("input", { class: "fe-input", type: "text", autocomplete: "off" });
        alt.value = getPath(state.draft, altPath) || "";
        field(form, "Teks alternatif", alt);

        var status = addStatus(pop);

        on(file, "change", function () {
          var selected = file.files && file.files[0];
          if (!selected) return;
          uploadFile(selected, { slot: slot }, function (path) {
            var src = path + "?v=" + Date.now();
            setPath(state.draft, srcPath, src);
            img.src = src;
            qsa("[data-cms-src]").forEach(function (node) {
              if (node.getAttribute("data-cms-src") === srcPath) node.setAttribute("src", src);
            });
            window.__cmsContent = clone(state.draft);
            updateStatus();
            popStatus(pop, "Gambar terunggah. Simpan untuk menerbitkan teksnya.", "ok");
            file.value = "";
          }, function (message) {
            popStatus(pop, message, "error");
            file.value = "";
          });
        });

        actions(form, [
          makeButton("Batal", "quiet", function () { closePopover(); }),
          makeButton("Simpan", "accent")
        ]);

        form.addEventListener("submit", function (event) {
          event.preventDefault();
          var nextAlt = alt.value.trim();
          setPath(state.draft, altPath, nextAlt);
          qsa("[data-cms-alt]").forEach(function (node) {
            if (node.getAttribute("data-cms-alt") === altPath) node.setAttribute("alt", nextAlt);
          });
          window.__cmsContent = clone(state.draft);
          updateStatus();
          closePopover();
          toast("Teks alternatif disimpan ke draf.");
        });
        status.hidden = true;
      }
    });
  }

  function openImagePopover(imageEl) {
    var path = imageEl.getAttribute("data-cms-src") || "";
    var portrait = /^images\.(hero|why)\.src$/.exec(path);
    if (portrait) {
      openPortraitPopover(imageEl, portrait[1]);
      return;
    }
    var serviceImage = /^services\.items\.(\d+)\.image$/.exec(path);
    if (serviceImage) {
      openCardPopover("service", Number(serviceImage[1]), imageEl);
      return;
    }
    var projectImage = /^work\.projects\.(\d+)\.image$/.exec(path);
    if (projectImage) {
      openCardPopover("project", Number(projectImage[1]), imageEl);
    }
  }

  function openCardPopover(kind, index, anchor) {
    var isService = kind === "service";
    var listPath = isService ? "services.items" : "work.projects";
    var item = getPath(state.draft, listPath + "." + index);
    if (!item || typeof item !== "object") return;
    var imagePath = listPath + "." + index + ".image";
    var variantPath = isService ? listPath + "." + index + ".art" : listPath + "." + index + ".cover";
    var hrefPath = isService ? "" : listPath + "." + index + ".href";
    var currentImage = getPath(state.draft, imagePath) || "";
    var title = item.title || (isService ? "Kartu layanan" : "Kartu proyek");

    openPopover(anchor, {
      title: isService ? "Atur kartu layanan" : "Atur kartu proyek",
      subtitle: title,
      build: function (pop) {
        var form = h("form", { novalidate: "" });
        shield(form);
        pop.appendChild(form);

        var select = h("select", { class: "fe-select" });
        (isService ? ARTS : COVERS).forEach(function (value) {
          var option = h("option", { value: value }, isService ? ART_LABELS[value] : COVER_LABELS[value]);
          if (item[variantPath.split(".").pop()] === value) option.selected = true;
          select.appendChild(option);
        });
        field(form, isService ? "Ilustrasi" : "Sampul ilustrasi", select);
        form.appendChild(h("p", { class: "fe-hint" },
          isService
            ? "Dipakai saat kartu tidak punya gambar."
            : "Dipakai saat kartu tidak punya gambar sendiri."));

        var linkInput = null;
        if (hrefPath) {
          linkInput = h("input", {
            class: "fe-input",
            type: "url",
            inputmode: "url",
            autocomplete: "off",
            placeholder: "https://"
          });
          linkInput.value = typeof getPath(state.draft, hrefPath) === "string" ? getPath(state.draft, hrefPath) : "";
          field(form, "Tautan kartu", linkInput);
          form.appendChild(h("p", { class: "fe-hint" }, "Kosongkan untuk kartu tanpa tautan."));
        }

        var thumb = h("div", { class: "fe-thumb" });
        var preview = h("img", { alt: "", decoding: "async" });
        if (currentImage) {
          preview.src = currentImage;
        } else {
          preview.hidden = true;
        }
        thumb.appendChild(preview);
        thumb.appendChild(h("span", {}, currentImage ? fileName(currentImage) : "Ilustrasi CSS aktif"));
        form.appendChild(thumb);

        var file = h("input", { class: "fe-file", type: "file", accept: "image/png,image/jpeg,image/webp" });
        field(form, "Ganti gambar", file);
        form.appendChild(h("p", { class: "fe-hint" }, "png, jpeg, atau webp. Maks 2 MB."));

        var status = addStatus(pop);

        on(file, "change", function () {
          var selected = file.files && file.files[0];
          if (!selected) return;
          uploadFile(selected, { slot: kind, index: index }, function (path) {
            var src = path + "?v=" + Date.now();
            setPath(state.draft, imagePath, src);
            applyDraft();
            updateStatus();
            toast("Gambar kartu terunggah. Simpan untuk menerbitkan konten.");
            closePopover();
          }, function (message) {
            popStatus(pop, message, "error");
            file.value = "";
          });
        });

        var buttons = [];
        if (currentImage) {
          buttons.push(makeButton("Pakai ilustrasi", "quiet", function () {
            setPath(state.draft, imagePath, "");
            applyDraft();
            updateStatus();
            closePopover();
            toast("Ilustrasi CSS dipakai lagi. Simpan untuk menerbitkan.");
          }));
        }
        buttons.push(makeButton("Batal", "quiet", function () { closePopover(); }));
        buttons.push(makeButton("Simpan", "accent"));
        actions(form, buttons);

        form.addEventListener("submit", function (event) {
          event.preventDefault();
          setPath(state.draft, variantPath, select.value);
          if (linkInput && hrefPath) setPath(state.draft, hrefPath, linkInput.value.trim());
          applyDraft();
          updateStatus();
          closePopover();
        });
        status.hidden = true;
      }
    });
  }

  function openSkillsManager(anchor) {
    openPopover(anchor, {
      title: "Keahlian",
      subtitle: "Tambah atau hapus item di daftar keahlian.",
      build: function (pop) {
        var list = getPath(state.draft, "principles.skills");
        var rows = h("div", { class: "fe-skill-list" });
        pop.appendChild(rows);

        function paint() {
          rows.innerHTML = "";
          var skills = getPath(state.draft, "principles.skills");
          if (!Array.isArray(skills) || !skills.length) {
            rows.appendChild(h("p", { class: "fe-hint" }, "Belum ada keahlian."));
            return;
          }
          skills.forEach(function (skill, index) {
            var row = h("div", { class: "fe-skill-row" });
            row.appendChild(h("span", {}, String(skill)));
            var remove = h("button", {
              type: "button",
              "aria-label": "Hapus keahlian " + String(skill)
            }, "Hapus");
            on(remove, "click", function () {
              if (!window.confirm("Hapus item ini?")) return;
              skills.splice(index, 1);
              applyDraft();
              updateStatus();
              paint();
              var next = rows.querySelector("button");
              if (next) next.focus();
            });
            row.appendChild(remove);
            rows.appendChild(row);
          });
        }
        paint();

        var form = h("form", { novalidate: "" });
        shield(form);
        var input = h("input", { class: "fe-input", type: "text", autocomplete: "off", placeholder: "Nama keahlian" });
        field(form, "Keahlian baru", input);
        actions(form, [makeButton("Tambah", "accent")]);
        on(form, "submit", function (event) {
          event.preventDefault();
          var value = input.value.trim();
          if (!value) {
            input.focus();
            return;
          }
          var skills = getPath(state.draft, "principles.skills");
          if (!Array.isArray(skills)) {
            skills = [];
            setPath(state.draft, "principles.skills", skills);
          }
          skills.push(value);
          input.value = "";
          applyDraft();
          updateStatus();
          paint();
          input.focus();
        });
        pop.appendChild(form);
        paint();
      }
    });
  }

  /* ----------------------------------------------------------- typography */

  function typeRangeFill(pct) {
    var span = TYPE_MAX_PCT - TYPE_MIN_PCT;
    var pos = Math.round(((pct - TYPE_MIN_PCT) / span) * 1000) / 10;
    var mid = Math.round(((100 - TYPE_MIN_PCT) / span) * 1000) / 10;
    var from = Math.min(mid, pos);
    var to = Math.max(mid, pos);
    return "linear-gradient(90deg, transparent 0 " + from + "%, var(--fe-ink) " + from + "% " + to +
      "%, transparent " + to + "% 100%)";
  }

  function paintTypeRow(item, value) {
    var pct = Math.round(value * 100);
    item.range.value = String(pct);
    item.range.setAttribute("aria-valuetext", pct + " persen");
    item.range.style.setProperty("--fe-type-fill", typeRangeFill(pct));
    item.out.textContent = pct + "%";
    if (pct === 100) item.row.removeAttribute("data-changed");
    else item.row.setAttribute("data-changed", "");
  }

  function setTypeValue(key, value) {
    var map = draftTypography();
    if (!map) return;
    map[key] = value;
    document.documentElement.style.setProperty("--fs-" + key, String(value));
  }

  function resetTypeRows(items) {
    items.forEach(function (item) {
      setTypeValue(item.key, 1);
      paintTypeRow(item, 1);
    });
    updateStatus();
  }

  function openTypePopover(anchor) {
    if (!state.draft) return;
    draftTypography();
    openPopover(anchor, {
      title: "Tipografi",
      subtitle: "Ukuran teks per kelompok. 100% berarti ukuran asli.",
      variant: "type",
      build: function (pop) {
        var list = h("div", { class: "fe-type-list" });
        pop.appendChild(list);
        var items = [];

        TYPE_GROUPS.forEach(function (group) {
          fieldSeq += 1;
          var id = "fe-type-" + group.key + "-" + fieldSeq;
          var value = typeValue(group.key);
          var row = h("div", { class: "fe-type-row" });
          var head = h("div", { class: "fe-type-head" });
          var out = h("output", { class: "fe-type-value", for: id });
          head.appendChild(h("label", { class: "fe-type-label", for: id }, group.label));
          head.appendChild(out);
          row.appendChild(head);

          var slider = h("div", { class: "fe-type-slider" });
          var range = h("input", {
            class: "fe-type-range",
            type: "range",
            id: id,
            "data-type": group.key,
            min: String(TYPE_MIN_PCT),
            max: String(TYPE_MAX_PCT),
            step: "1",
            "aria-label": group.label
          });
          var item = { key: group.key, row: row, range: range, out: out };
          on(range, "input", function () {
            var pct = clamp(Math.round(Number(range.value) || 100), TYPE_MIN_PCT, TYPE_MAX_PCT);
            var next = Math.round((pct / 100) * 100) / 100;
            setTypeValue(group.key, next);
            paintTypeRow(item, next);
            updateStatus();
          });
          slider.appendChild(range);
          slider.appendChild(h("span", { class: "fe-type-mid", "aria-hidden": "true" }));
          row.appendChild(slider);
          row.appendChild(h("p", { class: "fe-type-hint" }, group.hint));
          list.appendChild(row);
          items.push(item);
          paintTypeRow(item, value);
        });

        var foot = h("div", { class: "fe-type-foot" });
        var reset = makeButton("Atur ulang semua", "quiet", function (event) {
          event.preventDefault();
          resetTypeRows(items);
        });
        reset.classList.add("fe-type-reset");
        foot.appendChild(reset);
        foot.appendChild(h("p", { class: "fe-type-note" },
          "Ikut tersimpan saat menekan Simpan; untuk semua pengunjung."));
        pop.appendChild(foot);
      }
    });
  }

  /* --------------------------------------------------------------- images */

  function validateImage(file) {
    if (!file) return "Pilih berkas gambar dulu.";
    if (!IMAGE_TYPES[file.type]) return "Format harus png, jpeg, atau webp.";
    if (file.size > MAX_IMAGE) return "Berkas lebih dari 2 MB.";
    return "";
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("Berkas tidak bisa dibaca.")); };
      reader.readAsDataURL(file);
    });
  }

  function uploadFile(file, target, onDone, onError) {
    var invalid = validateImage(file);
    if (invalid) {
      onError(invalid);
      return;
    }
    var pop = ui.pop;
    if (pop) popStatus(pop, "Mengunggah gambar\u2026", "ok");
    readFile(file)
      .then(function (dataUrl) {
        var body = { type: "image", slot: target.slot, dataUrl: dataUrl };
        if (target.index !== undefined) body.index = target.index;
        return fetch(SAVE_ENDPOINT, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-admin-password": state.password
          },
          body: JSON.stringify(body)
        });
      })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          return { response: response, data: data };
        });
      })
      .then(function (result) {
        var response = result.response;
        var data = result.data;
        if (response.status === 401) {
          lockWithError("Kata sandi salah. Coba lagi.");
          throw new Error("Kata sandi salah. Coba lagi.");
        }
        if (!response.ok || !data.ok || !data.path) {
          throw new Error(data.message || data.error || "Unggah gagal (HTTP " + response.status + ").");
        }
        onDone(data.path);
      })
      .catch(function (err) {
        onError(String(err && err.message ? err.message : "Unggah gagal. Coba lagi."));
      });
  }

  /* --------------------------------------------------------------- saving */

  function saveDraft() {
    if (!state.draft || state.saving || !state.dirty) return;
    var sent = clone(state.draft);
    state.saving = true;
    state.status = "saving";
    if (ui.bar) {
      if (ui.save) ui.save.disabled = true;
      if (ui.discard) ui.discard.disabled = true;
    }
    setStateText("Menyimpan\u2026", "is-saved");

    fetch(SAVE_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-admin-password": state.password
      },
      body: JSON.stringify({ type: "content", content: sent })
    })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          return { response: response, data: data };
        });
      })
      .then(function (result) {
        if (result.response.status === 401) {
          lockWithError("Kata sandi salah. Coba lagi.");
          return;
        }
        if (!result.response.ok || !result.data.ok) {
          throw new Error(result.data.message || result.data.error || "HTTP " + result.response.status);
        }
        state.baseline = clone(sent);
        window.__cmsContent = clone(sent);
        state.saving = false;
        state.status = ui.bar && isDesktop() ? "editing" : "idle";
        updateStatus();
        if (state.dirty) {
          setStateText("Belum disimpan", "is-dirty");
        } else {
          setStateSaved(result.data.commit);
        }
        toast("Tersimpan. Perubahan live dalam \u00b115 detik.");
      })
      .catch(function (err) {
        state.saving = false;
        state.status = ui.bar && isDesktop() ? "editing" : "idle";
        updateStatus();
        setStateText("Gagal menyimpan. Coba lagi.", "is-dirty");
        if (ui.stateText) ui.stateText.title = String(err && err.message ? err.message : err);
        toast("Gagal menyimpan. Periksa koneksi lalu coba lagi.");
      });
  }

  function discardDraft() {
    if (!state.baseline || !state.draft) return;
    state.draft = clone(state.baseline);
    applyDraft();
    updateStatus();
    setStateText("Tersimpan", "is-saved");
    closePopover();
    toast("Perubahan dibatalkan. Halaman kembali ke versi terakhir.");
  }

  /* ----------------------------------------------------------------- gate */

  function showGate(message) {
    hideNotice();
    if (ui.gate) return;
    state.status = "locked";

    var gate = h("div", { class: "fe-gate", "data-fe-ui": "" });
    var card = h("div", {
      class: "fe-gate-card",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "fe-gate-title"
    });
    var close = h("button", {
      type: "button",
      class: "fe-gate-close",
      "aria-label": "Tutup mode edit dan kembali ke situs"
    }, "\u00d7");
    on(close, "click", function (event) {
      event.preventDefault();
      leaveToPublic();
    });
    card.appendChild(close);
    var eyebrow = h("p", { class: "fe-eyebrow" });
    eyebrow.appendChild(document.createTextNode("Arif Setyaji"));
    eyebrow.appendChild(h("span", { "aria-hidden": "true" }, "/"));
    eyebrow.appendChild(document.createTextNode("Mode edit"));
    card.appendChild(eyebrow);
    card.appendChild(h("h2", { class: "fe-gate-title", id: "fe-gate-title" }, "Masuk mode edit"));
    card.appendChild(h("p", { class: "fe-gate-sub" },
      "Masukkan kata sandi admin untuk mengubah teks, tautan, dan gambar langsung di halaman."));

    var form = h("form", { novalidate: "" });
    var input = h("input", {
      class: "fe-input",
      type: "password",
      name: "password",
      autocomplete: "current-password",
      required: "",
      "aria-describedby": "fe-gate-hint fe-gate-error"
    });
    var wrap = h("div", { class: "fe-field" });
    var label = h("label", { for: "fe-gate-input" }, "Kata sandi");
    input.id = "fe-gate-input";
    wrap.appendChild(label);
    wrap.appendChild(input);
    form.appendChild(wrap);
    form.appendChild(h("p", { class: "fe-hint", id: "fe-gate-hint" },
      "Kata sandi diperiksa saat menyimpan. Disimpan di tab ini saja."));

    var error = h("p", { class: "fe-error", id: "fe-gate-error", role: "alert" });
    error.hidden = !message;
    error.textContent = message || "";
    form.appendChild(error);

    var submitWrap = h("div", { class: "fe-gate-actions" });
    var submit = h("button", { class: "fe-btn fe-btn--ink", type: "submit" }, "Masuk");
    submitWrap.appendChild(submit);
    form.appendChild(submitWrap);

    form.appendChild(h("noscript", {}, "Mode edit membutuhkan JavaScript."));
    card.appendChild(form);

    var links = h("p", { class: "fe-gate-links" });
    var admin = h("a", { href: "/admin" }, "Editor formulir");
    var publicSite = h("a", { href: "/" }, "Lihat situs publik");
    links.appendChild(admin);
    links.appendChild(publicSite);
    card.appendChild(links);
    gate.appendChild(card);
    document.body.appendChild(gate);
    ui.gate = gate;
    shield(gate);

    function fail(text) {
      error.hidden = false;
      error.textContent = text;
      focusNoScroll(input);
    }

    on(form, "submit", function (event) {
      event.preventDefault();
      var value = input.value;
      if (!value) {
        fail("Isi kata sandi dulu.");
        return;
      }
      state.password = value;
      storageSet(PASSWORD_KEY, value);
      ensureContent()
        .then(function () {
          if (!isDesktop()) return;
          hideGate();
          enableEditing();
          setStateText("Tersimpan", "is-saved");
        })
        .catch(function (err) {
          fail(String(err && err.message ? err.message : "Konten belum siap. Muat ulang."));
        });
    });

    on(gate, "keydown", function (event) {
      if (event.key !== "Tab") return;
      var focusables = qsa("a[href], button, input", card).filter(function (el) {
        return !el.disabled && el.offsetParent !== null;
      });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    window.setTimeout(function () { focusNoScroll(input); }, 30);
  }

  function hideGate() {
    if (!ui.gate) return;
    if (ui.gate.parentNode) ui.gate.parentNode.removeChild(ui.gate);
    ui.gate = null;
  }

  function leaveToPublic() {
    window.location.assign("/");
  }

  function lockWithError(message) {
    state.saving = false;
    state.password = "";
    storageRemove(PASSWORD_KEY);
    teardownChrome();
    showGate(message);
  }

  /* --------------------------------------------------------------- toolbar */

  function buildBar() {
    if (ui.bar) return;
    var bar = h("div", {
      class: "fe-bar",
      "data-fe-ui": "",
      role: "toolbar",
      "aria-label": "Alat mode edit"
    });
    shield(bar);

    bar.appendChild(h("span", { class: "fe-bar-mark" }, "Mode edit"));

    var status = h("div", { class: "fe-bar-state", "aria-live": "polite" });
    bar.appendChild(status);
    ui.stateText = status;

    var group = h("div", { class: "fe-bar-actions" });

    var publicLink = h("a", {
      class: "fe-bar-link",
      href: "/",
      target: "_blank",
      rel: "noopener noreferrer"
    }, "Lihat publik");
    group.appendChild(publicLink);

    var typeButton = h("button", {
      class: "fe-btn fe-btn--quiet fe-type-trigger",
      type: "button",
      title: "Atur ukuran teks per kelompok"
    }, "Tipografi");
    on(typeButton, "click", function (event) {
      event.preventDefault();
      openTypePopover(typeButton);
    });
    group.appendChild(typeButton);

    var discard = h("button", { class: "fe-btn fe-btn--quiet", type: "button" }, "Batalkan");
    on(discard, "click", function (event) {
      event.preventDefault();
      discardDraft();
    });
    ui.discard = discard;
    group.appendChild(discard);

    var save = h("button", {
      class: "fe-btn fe-btn--accent fe-save",
      type: "button",
      title: "Simpan (Cmd/Ctrl+S)",
      "aria-keyshortcuts": "Control+S Meta+S"
    }, "Simpan");
    on(save, "click", function (event) {
      event.preventDefault();
      saveDraft();
    });
    ui.save = save;
    group.appendChild(save);

    var exit = h("button", { class: "fe-btn fe-btn--quiet", type: "button" }, "Keluar");
    on(exit, "click", function (event) {
      event.preventDefault();
      if (state.dirty && !window.confirm("Keluar tanpa menyimpan? Perubahan di draf akan hilang.")) return;
      state.password = "";
      state.draft = null;
      state.baseline = null;
      state.dirty = false;
      contentPromise = null;
      storageRemove(PASSWORD_KEY);
      teardownChrome();
      showGate();
    });
    group.appendChild(exit);

    bar.appendChild(group);
    document.body.appendChild(bar);
    ui.bar = bar;
    updateStatus(true);
    setStateText("Tersimpan", "is-saved");
  }

  /* -------------------------------------------------------------- lifecycle */

  function hideNotice() {
    if (!ui.mobile) return;
    if (ui.mobile.parentNode) ui.mobile.parentNode.removeChild(ui.mobile);
    ui.mobile = null;
  }

  function showNotice() {
    if (ui.mobile) return;
    var notice = h("div", { class: "fe-mobile", "data-fe-ui": "", role: "dialog", "aria-modal": "true", "aria-labelledby": "fe-mobile-title" });
    var card = h("div", { class: "fe-mobile-card" });
    var eyebrow = h("p", { class: "fe-eyebrow" });
    eyebrow.appendChild(document.createTextNode("Arif Setyaji"));
    eyebrow.appendChild(h("span", { "aria-hidden": "true" }, "/"));
    eyebrow.appendChild(document.createTextNode("Mode edit"));
    card.appendChild(eyebrow);
    card.appendChild(h("h2", { class: "fe-mobile-title", id: "fe-mobile-title" }, "Mode edit hanya tersedia di desktop"));
    card.appendChild(h("p", { class: "fe-mobile-text" },
      "Layar ini terlalu sempit untuk menyunting langsung. Buka halaman yang sama di jendela 1024 px atau lebih lebar."));

    var buttons = h("div", { class: "fe-mobile-actions" });
    buttons.appendChild(h("a", { class: "fe-btn fe-btn--ink", href: "/admin" }, "Buka editor formulir"));
    buttons.appendChild(h("a", { class: "fe-btn", href: "/" }, "Lihat situs publik"));
    card.appendChild(buttons);
    card.appendChild(h("p", { class: "fe-mobile-note" }, "Halaman aslinya tidak berubah."));
    notice.appendChild(card);
    document.body.appendChild(notice);
    ui.mobile = notice;
  }

  function enableEditing() {
    if (!isDesktop() || !state.draft) return;
    hideGate();
    hideNotice();
    state.status = "editing";
    document.body.classList.add("fe-editing");
    decorateText();
    decorateAttributes();
    buildListControls();
    buildBar();
    startObserver();
    updateStatus(true);
  }

  function teardownChrome() {
    closePopover(false);
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    removeTracked();
    restorePositions();
    qsa("[contenteditable='true'][data-cms]").forEach(function (el) {
      el.removeAttribute("contenteditable");
      el.classList.remove("fe-edit");
    });
    qsa(".fe-media, .fe-link").forEach(function (el) {
      el.classList.remove("fe-media", "fe-link");
    });
    qsa(".fe-media-focus").forEach(function (el) {
      el.classList.remove("fe-media-focus");
    });
    qsa("[data-fe-tabindex]").forEach(function (el) {
      el.removeAttribute("tabindex");
      el.removeAttribute("data-fe-tabindex");
    });
    qsa(".fe-media-host").forEach(function (el) {
      el.classList.remove("fe-media-host");
    });
    mediaBits.forEach(function (node) {
      if (node && node.parentNode) node.parentNode.removeChild(node);
    });
    mediaBits = [];
    if (ui.bar && ui.bar.parentNode) ui.bar.parentNode.removeChild(ui.bar);
    ui.bar = null;
    ui.save = null;
    ui.discard = null;
    ui.stateText = null;
    if (ui.toast && ui.toast.parentNode) ui.toast.parentNode.removeChild(ui.toast);
    ui.toast = null;
    window.clearTimeout(toastTimer);
    document.body.classList.remove("fe-editing");
    if (state.status !== "locked") state.status = "idle";
  }

  function startObserver() {
    if (observer || typeof MutationObserver !== "function" || !document.body) return;
    observer = new MutationObserver(function (mutations) {
      if (state.status !== "editing") return;
      var relevant = false;
      mutations.forEach(function (mutation) {
        if (mutation.type !== "childList") return;
        Array.prototype.forEach.call(mutation.addedNodes, function (node) {
          if (node.nodeType !== 1) return;
          if (node.matches("[data-cms], [data-cms-src], [data-cms-href]")) relevant = true;
          else if (node.querySelector("[data-cms], [data-cms-src], [data-cms-href]")) relevant = true;
        });
      });
      if (relevant) refreshLayer();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function enterMobile() {
    viewportToken += 1;
    teardownChrome();
    hideGate();
    state.status = "mobile";
    showNotice();
  }

  function leaveMobile() {
    hideNotice();
    if (state.status === "mobile") state.status = "idle";
  }

  function applyViewport() {
    if (!isDesktop()) {
      enterMobile();
      return;
    }
    leaveMobile();
    if (state.status === "editing" || state.status === "saving" || ui.gate) return;

    var token = ++viewportToken;
    var stored = state.password || storageGet(PASSWORD_KEY);
    if (!stored) {
      showGate();
      return;
    }
    state.password = stored;
    ensureContent()
      .then(function () {
        if (token !== viewportToken || !isDesktop()) return;
        enableEditing();
        setStateText("Tersimpan", "is-saved");
      })
      .catch(function () {
        if (token !== viewportToken || !isDesktop()) return;
        state.password = "";
        storageRemove(PASSWORD_KEY);
        showGate("Konten belum siap. Muat ulang halaman.");
      });
  }

  /* ---------------------------------------------------------------- events */

  function onDocumentClick(event) {
    if (state.status !== "editing" && state.status !== "saving") return;
    var target = event.target;
    if (!target || !target.closest) return;
    if (target.closest("[data-fe-ui]")) return;

    var editNode = target.closest("[data-cms][contenteditable='true']");
    var hrefEl = target.closest("[data-cms-href]");
    var mediaEl = target.closest("[data-cms-src]");
    var linkish = target.closest("a[href], button, summary, [role='button']");

    if (hrefEl) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (mediaEl && hrefEl.contains(mediaEl)) {
        openImagePopover(mediaEl);
        return;
      }
      openLinkPopover(hrefEl);
      return;
    }

    if (mediaEl) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openImagePopover(mediaEl);
      return;
    }

    if (linkish) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (editNode) caretFromPoint(editNode, event);
      return;
    }

    if (!editNode) {
      var card = target.closest("[data-fe-card]");
      if (card) {
        event.preventDefault();
        event.stopImmediatePropagation();
        openCardPopover(card.getAttribute("data-fe-card"), Number(card.getAttribute("data-fe-index")), card);
      }
    }
  }

  function onDocumentPointerDown(event) {
    if (!ui.pop) return;
    var target = event.target;
    if (!target || !target.closest) return;
    if (ui.pop.contains(target)) return;
    if (ui.popAnchor && (ui.popAnchor === target || ui.popAnchor.contains(target))) return;
    closePopover(false);
  }

  function onDocumentKeydown(event) {
    if ((event.key === "Enter" || event.key === " ") && state.status === "editing") {
      var active = document.activeElement;
      var media = active && active.closest ? active.closest("[data-cms-src]") : null;
      if (media) {
        event.preventDefault();
        openImagePopover(media);
        return;
      }
    }
    if (event.key === "Escape") {
      if (ui.gate) {
        event.preventDefault();
        event.stopImmediatePropagation();
        leaveToPublic();
        return;
      }
      if (ui.pop) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closePopover();
        return;
      }
      return;
    }
    if (!(event.metaKey || event.ctrlKey)) return;
    if (String(event.key).toLowerCase() !== "s") return;
    if (state.status !== "editing") return;
    event.preventDefault();
    saveDraft();
  }

  function onWindowScroll() {
    if (!ui.pop) return;
    positionPopover(ui.pop, ui.popAnchor);
  }

  function onWindowResize() {
    if (!ui.pop) return;
    positionPopover(ui.pop, ui.popAnchor);
  }

  function onBeforeUnload(event) {
    if (!state.dirty || !state.draft) return;
    event.preventDefault();
    event.returnValue = "";
    return "";
  }

  function installListeners() {
    if (listenersInstalled) return;
    listenersInstalled = true;
    document.addEventListener("click", onDocumentClick, true);
    document.addEventListener("pointerdown", onDocumentPointerDown, true);
    document.addEventListener("keydown", onDocumentKeydown, true);
    document.addEventListener("keydown", onEditKeydown);
    document.addEventListener("input", onInput);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("paste", onPaste);
    document.addEventListener("cms:rendered", function () {
      if (state.status === "editing" || state.status === "saving") refreshLayer();
    });
    window.addEventListener("scroll", onWindowScroll, { passive: true });
    window.addEventListener("resize", onWindowResize);
    window.addEventListener("beforeunload", onBeforeUnload);
  }

  function boot() {
    var path = window.location.pathname;
    var isEditRoute = /\/admin-fastedit(?:\/work\/[^/]+)?\/?$/.test(path) || /(?:^|[?&])edit=1(?:&|$)/.test(window.location.search);
    if (!isEditRoute) return;

    installListeners();
    var mq = window.matchMedia(MOBILE_QUERY);
    applyViewport();
    if (mq.addEventListener) mq.addEventListener("change", applyViewport);
    else if (mq.addListener) mq.addListener(applyViewport);
  }

  window.__fastedit = {
    get status() { return state.status; },
    get draft() { return state.draft ? clone(state.draft) : null; },
    get dirty() { return state.dirty; },
    passwordMatches: function (value) { return String(value) === state.password; }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
