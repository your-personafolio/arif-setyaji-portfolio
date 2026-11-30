(function () {
  "use strict";

  var FALLBACK_SKILLS = [
    "Next.js", "Laravel", "WordPress", "PHP", "JavaScript", "GitHub",
    "HTML/CSS", "Figma", "Canva", "DigitalOcean", "Google Sheets"
  ];

  function getPath(obj, path) {
    if (!path) return undefined;
    var parts = path.split(".");
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function each(selector, fn) {
    var nodes = document.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) fn(nodes[i]);
  }

  function escapeText(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function formatCount(value) {
    var numeric = Number(value);
    if (value !== "" && isFinite(numeric)) return numeric.toLocaleString("id-ID");
    return value;
  }

  function applyText(data) {
    each("[data-cms]", function (el) {
      var value = getPath(data, el.getAttribute("data-cms"));
      if (typeof value !== "string") return;

      if (el.hasAttribute("data-count")) {
        var suffixPath = el.getAttribute("data-cms-suffix");
        var suffix = typeof getPath(data, suffixPath) === "string" ? getPath(data, suffixPath) : "";
        el.setAttribute("data-count", value);
        el.setAttribute("data-suffix", suffix);
        el.textContent = formatCount(value) + suffix;
        return;
      }

      el.innerHTML = value;
    });
  }

  function applyProjectCover(el, index, data) {
    var project = getPath(data, "work.projects." + index) || {};
    var href = typeof project.href === "string" ? project.href : "";
    var title = typeof project.title === "string" ? project.title : "";

    if (href) {
      el.setAttribute("href", href);
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
      el.setAttribute("aria-label", "Buka situs " + title + " di tab baru");
      el.setAttribute("title", "Buka situs " + title);
    } else {
      el.removeAttribute("href");
      el.removeAttribute("target");
      el.removeAttribute("rel");
      el.removeAttribute("aria-label");
      el.removeAttribute("title");
    }
  }

  function applyAttributes(data) {
    each("[data-cms-href]", function (el) {
      var path = el.getAttribute("data-cms-href");
      var value = getPath(data, path);
      if (typeof value !== "string") return;

      var match = /^work\.projects\.(\d+)\.href$/.exec(path);
      if (match) {
        applyProjectCover(el, Number(match[1]), data);
        return;
      }

      if (value) el.setAttribute("href", value);
      else el.removeAttribute("href");
    });

    each("[data-cms-src]", function (el) {
      var value = getPath(data, el.getAttribute("data-cms-src"));
      if (typeof value === "string") el.setAttribute("src", value);
    });

    each("[data-cms-alt]", function (el) {
      var value = getPath(data, el.getAttribute("data-cms-alt"));
      if (typeof value === "string") el.setAttribute("alt", value);
    });

    each("[data-cms-content]", function (el) {
      var value = getPath(data, el.getAttribute("data-cms-content"));
      if (typeof value === "string") el.setAttribute("content", value);
    });

    each("[data-cms-aria]", function (el) {
      var value = getPath(data, el.getAttribute("data-cms-aria"));
      if (typeof value === "string") el.setAttribute("aria-label", value);
    });

    each("[data-cms-title]", function (el) {
      var value = getPath(data, el.getAttribute("data-cms-title"));
      if (typeof value === "string") el.setAttribute("title", value);
    });
  }

  function renderSkills(skills) {
    var names = [];
    for (var i = 0; i < skills.length; i++) {
      if (typeof skills[i] === "string") names.push(skills[i]);
    }

    var star = '<svg class="star" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"/></svg>';
    var items = names.map(function (name) {
      return '<span class="marquee-item">' + escapeText(name) + " " + star + "</span>";
    }).join("");

    var groups = "";
    for (var g = 0; g < 4; g++) {
      groups += '<div class="marquee-group"' + (g === 0 ? "" : ' aria-hidden="true"') + ">" + items + "</div>";
    }

    var track = document.querySelector(".marquee-track");
    if (track) track.innerHTML = groups;

    var chips = document.querySelector(".skills-chips");
    if (chips) {
      chips.innerHTML = names.map(function (name) {
        return "<li>" + escapeText(name) + "</li>";
      }).join("");
    }

    var marquee = document.getElementById("skills-marquee");
    if (marquee) marquee.setAttribute("aria-label", "Keahlian: " + names.join(", "));
  }

  function applyContent(data) {
    var title = getPath(data, "meta.title");
    if (typeof title === "string") document.title = title;

    applyText(data);
    applyAttributes(data);
    var skills = getPath(data, "principles.skills");
    renderSkills(Array.isArray(skills) && skills.length ? skills : FALLBACK_SKILLS);
  }

  function safeApply(data) {
    try {
      applyContent(data || {});
    } catch (err) {
      /* keep the hardcoded fallback in place */
    }
  }

  var ready;
  try {
    ready = fetch("content.json", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(safeApply)
      .catch(function () {
        safeApply({});
      });
  } catch (err) {
    ready = Promise.resolve().then(function () {
      safeApply({});
    });
  }

  window.__cmsReady = ready;
})();
