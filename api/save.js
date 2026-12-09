"use strict";

const crypto = require("node:crypto");

const REPO = process.env.GITHUB_REPO || "your-personafolio/arif-setyaji-portfolio";
const BRANCH = process.env.GITHUB_BRANCH || "main";
const SITE_URL = (process.env.SITE_URL || "https://arif-setyaji-portfolio.vercel.app").replace(/\/+$/, "");
const API = "https://api.github.com";
const MAX_TEXT = 200 * 1024;
const MAX_IMAGE = 2 * 1024 * 1024;
const IMAGE_TYPES = { png: "png", jpeg: "jpg", webp: "webp" };

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

function passwordOk(given, expected) {
  if (!expected || !given) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function assertSafeContent(value, path) {
  if (typeof value === "string") {
    const bad = /<\s*script|javascript:|<[^>]+\son[a-z]+\s*=/i;
    if (bad.test(value)) {
      throw new Error(`${path} contains markup that is not allowed`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => assertSafeContent(item, `${path}[${i}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) assertSafeContent(value[key], `${path}.${key}`);
    return;
  }
  if (value !== null && typeof value !== "boolean" && typeof value !== "number") {
    throw new Error(`${path} is not a supported value`);
  }
}

function xmlEscape(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function sitemapFor(content, siteUrl) {
  const base = (siteUrl || SITE_URL).replace(/\/+$/, "");
  const today = new Date().toISOString().slice(0, 10);
  const projects = content && content.work && Array.isArray(content.work.projects)
    ? content.work.projects
    : [];
  const seen = new Set();
  const rows = [{ loc: `${base}/`, changefreq: "monthly", priority: "1.0" }];

  projects.forEach((project) => {
    const slug = slugify(project && (project.slug || project.cover || project.title));
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    rows.push({
      loc: `${base}/work/${slug}`,
      changefreq: "yearly",
      priority: seen.size === 1 ? "0.8" : "0.7",
    });
  });

  const urls = rows.map((row) => [
    "  <url>",
    `    <loc>${xmlEscape(row.loc)}</loc>`,
    `    <lastmod>${today}</lastmod>`,
    `    <changefreq>${row.changefreq}</changefreq>`,
    `    <priority>${row.priority}</priority>`,
    "  </url>",
  ].join("\n")).join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    "</urlset>",
    "",
  ].join("\n");
}

async function github(path, init) {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "arif-portfolio-admin",
      ...(init && init.headers),
    },
  });
  const text = await res.text();
  let body = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { message: text.slice(0, 300) };
    }
  }
  return { status: res.status, body };
}

async function putFile(repoPath, buffer, message) {
  const content = buffer.toString("base64");
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const current = await github(`/repos/${REPO}/contents/${repoPath}?ref=${encodeURIComponent(BRANCH)}`);
    let sha;
    if (current.status === 200 && current.body && current.body.sha) sha = current.body.sha;
    else if (current.status !== 404) throw new Error(`github read ${current.status}: ${current.body.message || "unknown"}`);

    const put = await github(`/repos/${REPO}/contents/${repoPath}`, {
      method: "PUT",
      body: JSON.stringify({ message, content, branch: BRANCH, ...(sha ? { sha } : {}) }),
    });
    if (put.status === 200 || put.status === 201) {
      return { sha: put.body.commit && put.body.commit.sha, url: put.body.commit && put.body.commit.html_url };
    }
    if (put.status === 409 && attempt === 0) continue;
    throw new Error(`github write ${put.status}: ${put.body.message || "unknown"}`);
  }
  throw new Error("github write conflicted twice");
}

async function saveContent(content) {
  if (!content || typeof content !== "object" || Array.isArray(content)) {
    throw Object.assign(new Error("content must be an object"), { status: 400 });
  }
  for (const key of ["meta", "sections", "images", "hero", "services", "experience", "why", "work", "principles", "contact", "footer"]) {
    if (!(key in content)) throw Object.assign(new Error(`content.${key} is missing`), { status: 400 });
  }
  assertSafeContent(content, "content");
  const buffer = Buffer.from(`${JSON.stringify(content, null, 2)}\n`, "utf8");
  if (buffer.length > MAX_TEXT) throw Object.assign(new Error("content is too large"), { status: 413 });

  const commit = await putFile("content.json", buffer, "Update site content via admin");
  let sitemap = null;
  try {
    const xml = Buffer.from(sitemapFor(content), "utf8");
    sitemap = await putFile("sitemap.xml", xml, "Update sitemap via admin");
  } catch (error) {
    sitemap = { error: String(error.message || error) };
  }
  return { commit, sitemap };
}

function imageName(body) {
  if (body.slot === "hero") return "portrait-hero";
  if (body.slot === "why") return "portrait-why";
  if (body.slot === "project" || body.slot === "service") {
    const index = Number(body.index);
    if (!Number.isInteger(index) || index < 0 || index > 49) return null;
    return `${body.slot}-${index}`;
  }
  return null;
}

async function saveImage(body) {
  const name = imageName(body);
  if (!name) throw Object.assign(new Error("unknown image slot"), { status: 400 });
  const dataUrl = body.dataUrl;
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!match) throw Object.assign(new Error("image must be png, jpeg or webp"), { status: 400 });
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length) throw Object.assign(new Error("image is empty"), { status: 400 });
  if (buffer.length > MAX_IMAGE) throw Object.assign(new Error("image is larger than 2 MB"), { status: 413 });
  const repoPath = `${name}.${IMAGE_TYPES[match[1]]}`;
  const commit = await putFile(repoPath, buffer, `Update ${name} image via admin`);
  return { path: repoPath, commit };
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    return typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : null;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("allow", "POST");
    return json(res, 405, { ok: false, error: "method_not_allowed" });
  }
  if (!passwordOk(req.headers["x-admin-password"], process.env.ADMIN_PASSWORD)) {
    return json(res, 401, { ok: false, error: "unauthorized" });
  }
  if (!process.env.GITHUB_TOKEN) {
    return json(res, 500, { ok: false, error: "missing_token", message: "GITHUB_TOKEN is not set" });
  }

  let body;
  try {
    body = await readBody(req);
  } catch {
    return json(res, 400, { ok: false, error: "invalid_json" });
  }
  if (!body || typeof body !== "object") {
    return json(res, 400, { ok: false, error: "invalid_body" });
  }

  try {
    if (body.type === "content") {
      const saved = await saveContent(body.content);
      return json(res, 200, {
        ok: true,
        path: "content.json",
        commit: saved.commit,
        sitemap: saved.sitemap,
      });
    }
    if (body.type === "image") {
      const result = await saveImage(body);
      return json(res, 200, { ok: true, path: result.path, commit: result.commit });
    }
    return json(res, 400, { ok: false, error: "unknown_type" });
  } catch (error) {
    const status = error.status || 502;
    return json(res, status, { ok: false, error: "save_failed", message: String(error.message || error) });
  }
};

module.exports.sitemapFor = sitemapFor;
module.exports.slugify = slugify;
module.exports.SITE_URL = SITE_URL;
