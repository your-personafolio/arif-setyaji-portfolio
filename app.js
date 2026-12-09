(function () {
  "use strict";

  var FALLBACK_SKILLS = [
    "Next.js", "Laravel", "WordPress", "PHP", "JavaScript", "GitHub",
    "HTML/CSS", "Figma", "Canva", "DigitalOcean", "Google Sheets"
  ];

  var PATH_ATTRS = [
    "data-cms", "data-cms-href", "data-cms-src", "data-cms-alt",
    "data-cms-aria", "data-cms-title", "data-cms-suffix", "data-cms-content"
  ];
  var PATH_SELECTOR = PATH_ATTRS.map(function (attr) {
    return "[" + attr + "]";
  }).join(",");

  var TYPE_TOKENS = ["display", "h2", "h3", "body", "ui", "num"];

  var appliedOnce = false;
  var currentContent = {};
  var sliderBound = false;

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

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function zeroPad(value) {
    return value < 10 ? "0" + value : String(value);
  }

  function rewritePath(path, from, to) {
    if (path === from) return to;
    if (path.indexOf(from + ".") === 0) return to + path.slice(from.length);
    return path;
  }

  function stampNode(node, from, to) {
    var nodes = [];
    if (node.matches && node.matches(PATH_SELECTOR)) nodes.push(node);
    var found = node.querySelectorAll(PATH_SELECTOR);
    for (var i = 0; i < found.length; i++) nodes.push(found[i]);

    for (var n = 0; n < nodes.length; n++) {
      for (var a = 0; a < PATH_ATTRS.length; a++) {
        var attr = PATH_ATTRS[a];
        if (nodes[n].hasAttribute(attr)) {
          nodes[n].setAttribute(attr, rewritePath(nodes[n].getAttribute(attr), from, to));
        }
      }
    }
  }

  function stampItem(node, base, index) {
    stampNode(node, base + ".0", base + "." + index);
  }

  function setStagger(node, index) {
    if (node.style) node.style.setProperty("--i", String(index % 3));
  }

  function markRendered(node) {
    /* Later applies must not replay the entrance animation. */
    if (appliedOnce) node.classList.add("is-in");
  }

  function cloneFirst(templateId) {
    var tpl = document.getElementById(templateId);
    if (!tpl || !tpl.content || !tpl.content.firstElementChild) return null;
    return tpl.content.firstElementChild.cloneNode(true);
  }

  function mountList(selector, templateId, items, build) {
    var container = document.querySelector(selector);
    if (!container) return;
    container.innerHTML = "";

    var list = asArray(items);
    if (!list.length) {
      container.hidden = true;
      return;
    }
    container.hidden = false;

    var tpl = document.getElementById(templateId);
    if (!tpl) return;

    for (var i = 0; i < list.length; i++) {
      var node = tpl.content.firstElementChild.cloneNode(true);
      if (!node) continue;
      build(node, list[i], i);
      setStagger(node, i);
      markRendered(node);
      container.appendChild(node);
    }
  }

  function setPreservedText(el, value) {
    var node = el.firstChild;
    while (node && node.nodeType !== 3) node = node.nextSibling;
    if (node) node.nodeValue = value + " ";
    else el.insertBefore(document.createTextNode(value + " "), el.firstChild);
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

      if (el.hasAttribute("data-cms-preserve")) {
        setPreservedText(el, value);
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

  function renderStats(data) {
    mountList(".hero-stats", "tpl-hero-stat", getPath(data, "hero.stats"), function (node, item, i) {
      stampItem(node, "hero.stats", i);
    });

    mountList(".why-stats", "tpl-why-stat", getPath(data, "why.stats"), function (node, item, i) {
      stampItem(node, "why.stats", i);
    });
  }

  function sliderItems(track) {
    return track ? track.querySelectorAll(".svc") : [];
  }

  function sliderStep(track) {
    var items = sliderItems(track);
    if (items.length < 2) return 0;
    var first = items[0].getBoundingClientRect();
    var second = items[1].getBoundingClientRect();
    return second.left - first.left;
  }

  function sliderScrollTo(track, index) {
    var items = sliderItems(track);
    var item = items[index];
    if (!item) return;
    var trackRect = track.getBoundingClientRect();
    var target = track.scrollLeft + (item.getBoundingClientRect().left - trackRect.left);
    var max = Math.max(0, track.scrollWidth - track.clientWidth);
    if (target < 0) target = 0;
    if (target > max) target = max;
    track.scrollTo({ left: target, behavior: "smooth" });
  }

  function fitSliderDots() {
    var dots = document.getElementById("svc-dots");
    if (!dots) return;
    var wrap = dots.parentNode;
    dots.classList.remove("is-clipped");
    if (wrap && wrap.clientWidth > 0 && dots.scrollWidth > wrap.clientWidth + 1) {
      dots.classList.add("is-clipped");
    }
  }

  function updateSliderState() {
    var track = document.getElementById("services-track");
    var prev = document.getElementById("svc-prev");
    var next = document.getElementById("svc-next");
    var dots = document.getElementById("svc-dots");
    if (!track || !prev || !next || !dots) return;
    if (!track.classList.contains("is-slider")) return;

    var items = sliderItems(track);
    var max = Math.max(0, track.scrollWidth - track.clientWidth);
    var atStart = track.scrollLeft <= 8;
    var atEnd = max <= 1 || track.scrollLeft >= max - 12;

    prev.disabled = atStart;
    next.disabled = atEnd;

    var active = 0;
    if (items.length > 1 && max > 1) {
      active = Math.round((track.scrollLeft / max) * (items.length - 1));
      if (active < 0) active = 0;
      if (active > items.length - 1) active = items.length - 1;
    }

    var dotNodes = dots.querySelectorAll(".slider-dot");
    for (var j = 0; j < dotNodes.length; j++) {
      if (j === active) dotNodes[j].setAttribute("aria-current", "true");
      else dotNodes[j].removeAttribute("aria-current");
    }
  }

  function renderSliderDots(items) {
    var dots = document.getElementById("svc-dots");
    if (!dots) return;
    dots.innerHTML = "";
    dots.classList.remove("is-clipped");
    for (var i = 0; i < items.length; i++) {
      var dot = document.createElement("button");
      dot.type = "button";
      dot.className = "slider-dot";
      dot.setAttribute("data-index", String(i));
      dot.setAttribute("aria-label", "Ke layanan " + (i + 1));
      dots.appendChild(dot);
    }
  }

  function bindSlider() {
    var track = document.getElementById("services-track");
    var prev = document.getElementById("svc-prev");
    var next = document.getElementById("svc-next");
    var dots = document.getElementById("svc-dots");
    if (!track || !prev || !next || !dots || sliderBound) return;
    sliderBound = true;

    function step(direction) {
      var distance = sliderStep(track);
      if (!distance) return;
      track.scrollBy({ left: direction * distance, behavior: "smooth" });
    }

    prev.addEventListener("click", function () { step(-1); });
    next.addEventListener("click", function () { step(1); });

    dots.addEventListener("click", function (event) {
      var dot = event.target && event.target.closest ? event.target.closest(".slider-dot") : null;
      if (!dot || !dots.contains(dot)) return;
      sliderScrollTo(track, Number(dot.getAttribute("data-index")));
    });

    track.addEventListener("keydown", function (event) {
      if (!track.classList.contains("is-slider")) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      }
    });

    var ticking = false;
    track.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        updateSliderState();
      });
    }, { passive: true });

    window.addEventListener("resize", function () {
      if (!track.classList.contains("is-slider")) return;
      fitSliderDots();
      updateSliderState();
    });
  }

  function renderServices(data) {
    var items = asArray(getPath(data, "services.items"));
    var container = document.querySelector(".services");
    var isSlider = items.length > 3;

    bindSlider();

    if (container) {
      container.classList.toggle("is-slider", isSlider);
      if (isSlider) {
        container.setAttribute("tabindex", "0");
        container.setAttribute("aria-label", "Daftar layanan");
      } else {
        container.removeAttribute("tabindex");
        container.removeAttribute("aria-label");
        container.scrollLeft = 0;
      }
    }

    mountList(".services", "tpl-service", items, function (node, item, i) {
      node.classList.toggle("svc--main", i === 0);
      stampItem(node, "services.items", i);

      var art = node.querySelector(".svc-art");
      if (!art) return;
      art.innerHTML = "";

      var image = typeof item.image === "string" ? item.image : "";
      if (image) {
        var img = document.createElement("img");
        img.setAttribute("src", image);
        img.setAttribute("alt", "");
        img.setAttribute("loading", "lazy");
        img.setAttribute("decoding", "async");
        img.setAttribute("data-cms-src", "services.items." + i + ".image");
        art.appendChild(img);
        return;
      }

      var artType = typeof item.art === "string" && item.art ? item.art : "braces";
      var artTpl = document.getElementById("tpl-svc-art-" + artType) ||
        document.getElementById("tpl-svc-art-braces");
      if (artTpl) art.appendChild(artTpl.content.cloneNode(true));
    });

    if (isSlider) {
      if (container) container.scrollLeft = 0;
      renderSliderDots(items);
      updateSliderState();
      fitSliderDots();
      requestAnimationFrame(function () {
        updateSliderState();
        fitSliderDots();
      });
    } else {
      var dots = document.getElementById("svc-dots");
      if (dots) {
        dots.innerHTML = "";
        dots.classList.remove("is-clipped");
      }
    }
  }

  function renderExperience(data) {
    mountList(".xp", "tpl-xp-row", getPath(data, "experience.jobs"), function (node, job, i) {
      stampItem(node, "experience.jobs", i);

      var list = node.querySelector(".xp-list");
      if (!list) return;
      list.innerHTML = "";

      var points = asArray(job.points);
      for (var j = 0; j < points.length; j++) {
        var point = cloneFirst("tpl-xp-point");
        if (!point) continue;
        stampNode(
          point,
          "experience.jobs.0.points.0",
          "experience.jobs." + i + ".points." + j
        );
        list.appendChild(point);
      }
    });
  }

  function projectIds(projects) {
    var used = {};
    return projects.map(function (project, i) {
      var slug = project && typeof project.cover === "string" ? project.cover : "";
      slug = slug.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
      var base = "project-" + (slug || String(i + 1));
      var id = base;
      var n = 2;
      while (used[id]) {
        id = base + "-" + n;
        n++;
      }
      used[id] = true;
      return id;
    });
  }

  function renderWork(data) {
    var projects = asArray(getPath(data, "work.projects"));
    var ids = projectIds(projects);

    var count = document.getElementById("work-count");
    if (count) count.textContent = "(" + projects.length + ")";

    mountList(".work-grid", "tpl-project", projects, function (node, project, i) {
      node.id = ids[i];
      stampItem(node, "work.projects", i);

      var slug = projectSlug(project);
      var coverLink = node.querySelector(".project-cover");
      if (coverLink && slug) {
        var label = typeof project.title === "string"
          ? project.title.replace(/<[^>]+>/g, " ").trim()
          : "proyek ini";
        coverLink.setAttribute("href", "/work/" + slug);
        coverLink.setAttribute("aria-label", "Buka studi kasus " + label);
        coverLink.setAttribute("title", "Buka studi kasus " + label);
        coverLink.removeAttribute("target");
        coverLink.removeAttribute("rel");
      }

      var inner = node.querySelector(".cover-inner");
      if (!inner) return;
      inner.innerHTML = "";

      var image = typeof project.image === "string" ? project.image : "";
      if (image) {
        var img = document.createElement("img");
        img.setAttribute("src", image);
        img.setAttribute("alt", "");
        img.setAttribute("loading", "lazy");
        img.setAttribute("decoding", "async");
        img.setAttribute("data-cms-src", "work.projects." + i + ".image");
        inner.appendChild(img);
        return;
      }

      var cover = typeof project.cover === "string" ? project.cover : "";
      var coverTpl = document.getElementById("tpl-cover-" + cover) ||
        document.getElementById("tpl-cover-jerman");
      if (coverTpl) inner.appendChild(coverTpl.content.cloneNode(true));
    });

    mountList(".index-list", "tpl-index-row", projects, function (node, project, i) {
      node.setAttribute("href", "/work/" + projectSlug(project));
      var number = node.querySelector(".n");
      if (number) number.textContent = zeroPad(i + 1);
      stampItem(node, "work.projects", i);
    });
  }

  function renderPrinciples(data) {
    mountList(".principles-list", "tpl-principle", getPath(data, "principles.items"), function (node, item, i) {
      var number = node.querySelector(".num");
      if (number) number.textContent = zeroPad(i + 1);
      stampItem(node, "principles.items", i);
    });
  }

  function renderContact(data) {
    mountList(".contact-actions", "tpl-contact-action", getPath(data, "contact.actions"), function (node, action, i) {
      node.className = "btn " + (i === 0 ? "btn-primary" : "btn-outline");
      stampItem(node, "contact.actions", i);

      var href = typeof action.href === "string" ? action.href : "";
      if (/^https?:/i.test(href)) {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      } else {
        node.removeAttribute("target");
        node.removeAttribute("rel");
      }
    });

    mountList(".contact-card", "tpl-contact-row", getPath(data, "contact.rows"), function (node, row, i) {
      stampItem(node, "contact.rows", i);

      var href = typeof row.href === "string" ? row.href : "";
      if (/^https?:/i.test(href)) {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      } else {
        node.removeAttribute("target");
        node.removeAttribute("rel");
      }
    });
  }

  function renderSkills(skills) {
    var names = [];
    for (var i = 0; i < skills.length; i++) {
      if (typeof skills[i] === "string") names.push(skills[i]);
    }

    var star = '<svg class="star" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"/></svg>';
    var items = names.map(function (name, index) {
      return '<span class="marquee-item"><span data-cms="principles.skills.' + index + '">' +
        escapeText(name) + "</span>" + star + "</span>";
    }).join("");

    var groups = "";
    for (var g = 0; g < 4; g++) {
      groups += '<div class="marquee-group"' + (g === 0 ? "" : ' aria-hidden="true"') + ">" + items + "</div>";
    }

    var track = document.querySelector(".marquee-track");
    if (track) track.innerHTML = groups;

    var chips = document.querySelector(".skills-chips");
    if (chips) {
      chips.innerHTML = names.map(function (name, index) {
        return '<li data-cms="principles.skills.' + index + '">' + escapeText(name) + "</li>";
      }).join("");
    }

    var marquee = document.getElementById("skills-marquee");
    if (marquee) marquee.setAttribute("aria-label", "Keahlian: " + names.join(", "));
  }

  /* ---------- project case study view (/work/<slug>) ---------- */

  function slugify(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function projectSlug(project) {
    if (!project) return "";
    return slugify(project.slug || project.cover || project.title);
  }

  function caseRoute() {
    var path = location.pathname.replace(/^\/admin-fastedit/, "");
    var match = /^\/work\/([^/]+)\/?$/.exec(path);
    return match ? decodeURIComponent(match[1]).toLowerCase() : "";
  }

  function absoluteUrl(value) {
    try {
      return new URL(String(value || ""), location.origin + "/").href;
    } catch (err) {
      return "";
    }
  }

  function caseMeta(name, value, attr) {
    var selector = attr === "property"
      ? 'meta[property="' + name + '"]'
      : 'meta[name="' + name + '"]';
    var node = document.querySelector(selector);
    if (!node) return;
    if (value) node.setAttribute("content", value);
  }

  function setCanonical(href) {
    var node = document.querySelector('link[rel="canonical"]');
    if (!node) {
      node = document.createElement("link");
      node.setAttribute("rel", "canonical");
      document.head.appendChild(node);
    }
    node.setAttribute("href", href);
  }

  function renderCase(data) {
    var host = document.getElementById("case");
    if (!host) return;

    var route = caseRoute();
    if (!route) {
      document.body.classList.remove("is-case");
      host.hidden = true;
      host.innerHTML = "";
      setCanonical(location.origin + "/");
      return;
    }

    var projects = asArray(getPath(data, "work.projects"));
    var index = -1;
    for (var i = 0; i < projects.length; i += 1) {
      if (projectSlug(projects[i]) === route) { index = i; break; }
    }
    if (index === -1) {
      location.replace("/#karya");
      return;
    }

    var project = projects[index] || {};
    var info = project.case && typeof project.case === "object" ? project.case : {};
    var base = "work.projects." + index + ".case.";
    var item = "work.projects." + index + ".";
    var editMode = location.pathname.indexOf("/admin-fastedit") === 0;
    var next = projects[(index + 1) % projects.length] || {};
    var star = '<svg class="star" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"/></svg>';

    var metaRows = [];
    if (info.role || editMode) {
      metaRows.push('<div class="case-meta-item"><dt>Peran</dt><dd data-cms="' + base + 'role">' + (info.role || "") + "</dd></div>");
    }
    if (info.year || editMode) {
      metaRows.push('<div class="case-meta-item"><dt>Tahun</dt><dd data-cms="' + base + 'year">' + (info.year || "") + "</dd></div>");
    }
    var stack = asArray(info.stack).filter(function (s) { return typeof s === "string" && s; });
    if (stack.length) {
      metaRows.push('<div class="case-meta-item"><dt>Stack</dt><dd class="case-stack">' +
        stack.map(function (name, si) {
          return '<span data-cms="' + base + "stack." + si + '">' + name + "</span>";
        }).join("") + "</dd></div>");
    }

    function block(label, key) {
      var value = typeof info[key] === "string" ? info[key] : "";
      if (!value && !editMode) return "";
      return '<section class="case-block"><p class="case-label">' + label + '</p>' +
        '<div class="case-copy"><p class="case-text" data-cms="' + base + key + '">' + (value || "") + "</p></div></section>";
    }

    var metrics = asArray(info.metrics).filter(function (m) {
      return m && typeof m === "object" && (m.value || m.label);
    });
    var metricsHtml = "";
    if (metrics.length) {
      metricsHtml = '<section class="case-block case-block--metrics"><p class="case-label">Hasil</p>' +
        '<div class="case-metrics">' + metrics.map(function (m, mi) {
          return '<div class="case-metric"><strong data-cms="' + base + "metrics." + mi + '.value">' +
            (m.value || "") + '</strong><span data-cms="' + base + "metrics." + mi + '.label">' +
            (m.label || "") + "</span></div>";
        }).join("") + "</div></section>";
    }

    var image = typeof project.image === "string" ? project.image : "";
    var cover = image
      ? '<div class="case-cover"><img src="' + absoluteUrl(image) + '" alt="" width="1600" height="900" decoding="async"></div>'
      : "";

    var external = typeof project.href === "string" && project.href
      ? '<a class="btn btn-ink" href="' + project.href + '" target="_blank" rel="noopener noreferrer" data-cms-href="' + item + 'href">Kunjungi situs</a>'
      : "";

    var nextSlug = projectSlug(next);
    var nextTitle = next && typeof next.title === "string" ? next.title : "";
    var nextHtml = nextSlug && nextTitle
      ? '<a class="case-next" href="/work/' + nextSlug + '"><span class="case-next-label">Proyek berikutnya</span>' +
        '<span class="case-next-title">' + nextTitle + "</span>" +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>'
      : "";

    host.innerHTML =
      '<div class="wrap case-wrap">' +
        '<a class="case-back" href="/#karya"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M19 12H5M11 18l-6-6 6-6"/></svg><span>Semua karya</span></a>' +
        '<div class="case-head">' +
          '<p class="kicker">' + star + '<span data-cms="' + item + 'category">' + (project.category || "") + "</span></p>" +
          '<h1 class="case-title" id="case-title" data-cms="' + item + 'title">' + (project.title || "") + "</h1>" +
          '<p class="case-lead" data-cms="' + item + 'line">' + (project.line || "") + "</p>" +
        "</div>" +
        cover +
        (metaRows.length ? '<dl class="case-meta">' + metaRows.join("") + "</dl>" : "") +
        '<div class="case-body">' +
          block("Masalah", "problem") +
          block("Pendekatan", "approach") +
          block("Hasil", "outcome") +
          metricsHtml +
        "</div>" +
        '<div class="case-cta">' + external + '<a class="btn btn-outline" href="/#kontak">Diskusikan proyek serupa</a></div>' +
        nextHtml +
      "</div>";

    host.hidden = false;
    document.body.classList.add("is-case");

    each('.site-header a[href^="#"], .menu-sheet a[href^="#"], .footer a[href^="#"]', function (a) {
      a.setAttribute("href", "/" + a.getAttribute("href"));
    });
    each('.skip[href="#main"]', function (a) {
      a.setAttribute("href", "#case");
    });

    var title = (project.title || "Proyek") + " · Arif Setyaji";
    var summary = typeof project.line === "string" && project.line
      ? project.line.replace(/<[^>]+>/g, " ")
      : "Studi kasus proyek dari portofolio Arif Setyaji.";
    var coverUrl = image ? absoluteUrl(image) : "";

    document.title = title;
    setCanonical(location.origin + "/work/" + route);
    caseMeta("description", summary);
    caseMeta("og:title", title, "property");
    caseMeta("twitter:title", title);
    caseMeta("og:description", summary, "property");
    caseMeta("twitter:description", summary);
    if (coverUrl) {
      caseMeta("og:image", coverUrl, "property");
      caseMeta("twitter:image", coverUrl);
      caseMeta("og:image:alt", summary);
      ["og:image:width", "og:image:height"].forEach(function (name) {
        var node = document.querySelector('meta[property="' + name + '"]');
        if (node && node.parentNode) node.parentNode.removeChild(node);
      });
    }
  }

  function applyTypography(data) {
    var source = data && data.typography;
    TYPE_TOKENS.forEach(function (key) {
      var value = source && Number(source[key]);
      if (!isFinite(value) || value <= 0) value = 1;
      value = Math.max(0.8, Math.min(1.3, value));
      document.documentElement.style.setProperty("--fs-" + key, String(Math.round(value * 1000) / 1000));
    });
  }

  function applyContent(data) {
    currentContent = data || {};
    window.__cmsContent = currentContent;

    applyTypography(currentContent);

    var title = getPath(currentContent, "meta.title");
    if (typeof title === "string") document.title = title;

    renderStats(currentContent);
    renderServices(currentContent);
    renderExperience(currentContent);
    renderWork(currentContent);
    renderPrinciples(currentContent);
    renderContact(currentContent);
    renderCase(currentContent);

    var skills = getPath(currentContent, "principles.skills");
    renderSkills(Array.isArray(skills) && skills.length ? skills : FALLBACK_SKILLS);

    applyText(currentContent);
    applyAttributes(currentContent);

    appliedOnce = true;
  }

  function dispatchRendered() {
    if (!document.querySelector('script[data-cms-fastedit], link[data-cms-fastedit], script[src="/fastedit.js"], link[href="/fastedit.css"]')) {
      return;
    }
    document.dispatchEvent(new CustomEvent("cms:rendered"));
  }

  function safeApply(data) {
    try {
      applyContent(data || {});
    } catch (err) {
      /* keep the last good render in place */
    }
    dispatchRendered();
  }

  function loadThemeLayer() {
    if (document.querySelector('script[src="/theme.js"], script[data-cms-theme]')) return;

    var script = document.createElement("script");
    script.setAttribute("src", "/theme.js");
    script.setAttribute("defer", "");
    script.setAttribute("data-cms-theme", "");
    document.body.appendChild(script);
  }

  function loadFastEditLayer() {
    if (location.pathname.indexOf("/admin-fastedit") !== 0) return;

    document.documentElement.dataset.cmsMode = "edit";

    var robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.setAttribute("name", "robots");
      document.head.appendChild(robots);
    }
    robots.setAttribute("content", "noindex");

    if (document.querySelector('script[data-cms-fastedit], script[src="/fastedit.js"]')) return;

    var link = document.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", "/fastedit.css");
    link.setAttribute("data-cms-fastedit", "");
    document.head.appendChild(link);

    var script = document.createElement("script");
    script.setAttribute("src", "/fastedit.js");
    script.setAttribute("defer", "");
    script.setAttribute("data-cms-fastedit", "");
    document.body.appendChild(script);
  }

  function cmsApply(data) {
    safeApply(data && typeof data === "object" ? data : {});
    return Promise.resolve(window.__cmsContent);
  }

  window.__cmsApply = cmsApply;
  window.__cmsContent = currentContent;

  var ready;
  try {
    ready = fetch("/content.json", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (data) {
        safeApply(data);
      })
      .catch(function () {
        safeApply({});
      });
  } catch (err) {
    ready = Promise.resolve().then(function () {
      safeApply({});
    });
  }

  window.__cmsReady = ready.then(function () {
    loadThemeLayer();
    loadFastEditLayer();
  });
})();
