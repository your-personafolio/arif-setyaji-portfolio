#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { sitemapFor } = require("../api/save");

const root = path.join(__dirname, "..");
const content = JSON.parse(fs.readFileSync(path.join(root, "content.json"), "utf8"));
const target = path.join(root, "sitemap.xml");

fs.writeFileSync(target, sitemapFor(content));
console.log(`sitemap.xml updated (${Buffer.byteLength(fs.readFileSync(target))} bytes)`);
