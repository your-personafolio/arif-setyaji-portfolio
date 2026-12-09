#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { renderCaseHtml, projectSlug, stripHtml } = require("../api/case");
const { sitemapFor, slugify } = require("../api/save");

const ROOT = path.join(__dirname, "..");
const SITE = "https://arif-setyaji-portfolio.vercel.app";
const content = JSON.parse(fs.readFileSync(path.join(ROOT, "content.json"), "utf8"));
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const projects = content.work.projects;

let checks = 0;
function ok(name, fn) {
  fn();
  checks += 1;
  console.log(`ok  ${name}`);
}

ok("content.json has six projects", () => {
  assert.equal(projects.length, 6);
});

const slugs = new Set();
projects.forEach((project) => {
  const slug = projectSlug(project);
  const title = stripHtml(project.title);
  const url = `${SITE}/work/${slug}`;
  const ogImage = `${SITE}/og/work/${slug}.jpg`;

  ok(`${slug}: unique slug`, () => {
    assert(slug, "missing slug");
    assert(!slugs.has(slug), `duplicate slug: ${slug}`);
    slugs.add(slug);
  });

  ok(`${slug}: server-rendered case meta`, () => {
    const page = renderCaseHtml(html, content, slug, SITE);
    assert(page, "renderCaseHtml returned null");
    assert(page.includes(`<title>${title} · Arif Setyaji</title>`), "title not injected");
    assert(page.includes(`property="og:url" content="${url}"`), "og:url not injected");
    assert(page.includes(`property="og:image" content="${ogImage}"`), "og:image not injected");
    assert(page.includes(`rel="canonical" href="${url}"`), "canonical not injected");
    assert(page.includes('"@type":"CreativeWork"'), "CreativeWork JSON-LD missing");
    assert(!page.includes("data-cms-content=\"meta.description\""), "home description still present");
  });

  ok(`${slug}: share card exists`, () => {
    const card = path.join(ROOT, "og", "work", `${slug}.jpg`);
    assert(fs.existsSync(card), `missing ${card}`);
    assert(fs.statSync(card).size > 10 * 1024, "share card looks too small");
  });

  ok(`${slug}: sitemap entry`, () => {
    assert(sitemapFor(content, SITE).includes(`<loc>${url}</loc>`), "sitemap is missing the case URL");
  });
});

ok("unknown slug is not rendered", () => {
  assert.equal(renderCaseHtml(html, content, "tidak-ada", SITE), null);
});

ok("slug helper matches content slugs", () => {
  projects.forEach((project) => {
    assert.equal(projectSlug(project), slugify(project.slug || project.cover || project.title));
  });
});

ok("vercel routes /work/:slug to the case renderer", () => {
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  assert(config.rewrites.some((rule) => rule.source === "/work/:slug" && rule.destination === "/api/case?slug=:slug"));
  assert(config.functions["api/case.js"], "api/case.js includeFiles missing");
  assert(!config.headers.some((rule) => rule.source === "/api/:path*"), "broad API noindex would cover /work");
});

console.log(`\nPASS ${checks} checks across ${projects.length} case studies`);
