"use strict";

const fs = require("node:fs");
const path = require("node:path");

const SITE_URL = (process.env.SITE_URL || "https://arif-setyaji-portfolio.vercel.app").replace(/\/+$/, "");

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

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

function findProject(content, slug) {
  const projects = content && content.work && Array.isArray(content.work.projects)
    ? content.work.projects
    : [];
  const wanted = slugify(slug);
  for (let index = 0; index < projects.length; index += 1) {
    if (projectSlug(projects[index]) === wanted) {
      return { project: projects[index], index };
    }
  }
  return null;
}

function insertBeforeHeadEnd(html, snippet) {
  return /<\/head>/i.test(html)
    ? html.replace(/<\/head>/i, `${snippet}\n</head>`)
    : `${html}\n${snippet}`;
}

function replaceMeta(html, attr, key, content) {
  const pattern = new RegExp(`<meta\\s+${attr}="${escapeRegExp(key)}"[^>]*>`, "i");
  const tag = `<meta ${attr}="${key}" content="${escapeHtml(content)}">`;
  return pattern.test(html)
    ? html.replace(pattern, tag)
    : insertBeforeHeadEnd(html, tag);
}

function replaceCanonical(html, href) {
  const tag = `<link rel="canonical" href="${escapeHtml(href)}">`;
  const pattern = /<link\s+rel="canonical"[^>]*>/i;
  return pattern.test(html)
    ? html.replace(pattern, tag)
    : insertBeforeHeadEnd(html, tag);
}

function structuredData(project, info, url, image, base) {
  const data = {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: stripHtml(project.title),
    description: stripHtml(project.line),
    url,
    image,
    about: stripHtml(project.category),
    creator: {
      "@type": "Person",
      name: "Arif Setyaji",
      url: `${base}/`,
    },
  };
  const stack = Array.isArray(info.stack)
    ? info.stack.filter((item) => typeof item === "string" && item.trim())
    : [];
  if (stack.length) data.keywords = stack.join(", ");
  if (info.year) data.dateCreated = String(info.year);
  if (project.href) data.sameAs = project.href;

  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

function renderCaseHtml(html, content, slug, siteUrl) {
  const found = findProject(content, slug);
  if (!found) return null;

  const project = found.project || {};
  const info = project.case && typeof project.case === "object" ? project.case : {};
  const base = (siteUrl || SITE_URL).replace(/\/+$/, "");
  const route = projectSlug(project);
  const title = stripHtml(project.title) || "Proyek";
  const category = stripHtml(project.category);
  const summary = stripHtml(project.line) ||
    (category ? `${category} — studi kasus Arif Setyaji.` : "Studi kasus proyek dari portofolio Arif Setyaji.");
  const pageTitle = `${title} · Arif Setyaji`;
  const url = `${base}/work/${route}`;
  const image = `${base}/og/work/${route}.jpg`;
  const imageAlt = `${title}${category ? ` — ${category}` : ""}`;

  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(pageTitle)}</title>`);
  out = replaceMeta(out, "name", "description", summary);
  out = replaceMeta(out, "property", "og:title", pageTitle);
  out = replaceMeta(out, "property", "og:description", summary);
  out = replaceMeta(out, "property", "og:url", url);
  out = replaceMeta(out, "property", "og:image", image);
  out = replaceMeta(out, "property", "og:image:type", "image/jpeg");
  out = replaceMeta(out, "property", "og:image:width", "1200");
  out = replaceMeta(out, "property", "og:image:height", "630");
  out = replaceMeta(out, "property", "og:image:alt", imageAlt);
  out = replaceMeta(out, "name", "twitter:title", pageTitle);
  out = replaceMeta(out, "name", "twitter:description", summary);
  out = replaceMeta(out, "name", "twitter:image", image);
  out = replaceCanonical(out, url);
  out = insertBeforeHeadEnd(out, structuredData(project, info, url, image, base));
  return out;
}

function requestSlug(req) {
  if (req.query && req.query.slug) {
    return Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug;
  }
  try {
    return new URL(req.url, "http://localhost").searchParams.get("slug") || "";
  } catch {
    return "";
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("allow", "GET, HEAD");
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }

  const slug = requestSlug(req);
  if (!slug) {
    res.statusCode = 302;
    res.setHeader("location", "/#karya");
    res.end();
    return;
  }

  let content;
  let html;
  try {
    content = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content.json"), "utf8"));
    html = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  } catch (error) {
    res.statusCode = 500;
    res.setHeader("content-type", "text/plain; charset=utf-8");
    res.end(`Case study renderer failed: ${error.message}`);
    return;
  }

  const page = renderCaseHtml(html, content, slug, SITE_URL);
  if (!page) {
    res.statusCode = 302;
    res.setHeader("location", "/#karya");
    res.end();
    return;
  }

  res.statusCode = 200;
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.setHeader("cache-control", "public, max-age=0, s-maxage=300, stale-while-revalidate=86400");
  res.end(req.method === "HEAD" ? undefined : page);
};

module.exports.renderCaseHtml = renderCaseHtml;
module.exports.findProject = findProject;
module.exports.projectSlug = projectSlug;
module.exports.stripHtml = stripHtml;
module.exports.SITE_URL = SITE_URL;
