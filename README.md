# arif-setyaji-portfolio

Single-page portfolio for Arif Setyaji — plain HTML/CSS/JS, no framework, no build step.
All copy and both photos are editable from `/admin`.

## Structure

| Path | Purpose |
| --- | --- |
| `index.html` | Page markup and styles |
| `content.json` | Source of truth for every editable string, link, photo and the grouped type scale |
| `app.js` | Renders `content.json` into the page (`data-cms` hooks), builds every list from templates |
| `theme.js` / `theme.css` | Visitor theme customizer: accent, paper, card/button radius, font |
| `admin/` | Password-gated field editor |
| `fastedit.js` / `fastedit.css` | In-place editor on the real page (`/admin-fastedit`, desktop only) |
| `api/save.js` | Commits `content.json` / photos to GitHub (Vercel function) |
| `api/case.js` | Serves `/work/<slug>` with server-rendered title, meta, canonical and JSON-LD |
| `og/work/` | 1200×630 share card per project (`scripts/make-og.py`) |
| `scripts/` | OG card generator, sitemap sync, smoke checks |
| `portrait-hero.webp` | Photo used in the hero |
| `portrait-why.webp` | Photo used in the "Kenapa saya" section |

## Editing content

1. Open `https://arif-setyaji-portfolio.vercel.app/admin`.
2. Enter the admin password.
3. Edit, then **Simpan**. The function commits `content.json` and refreshes
   `sitemap.xml`, Vercel redeploys, the site is live in about 15 seconds.

To regenerate the sitemap without saving content:

```sh
node scripts/sync-sitemap.js
```

Photos upload separately (png/jpeg/webp, max 2 MB) and are stored as
`portrait-hero.<ext>` / `portrait-why.<ext>`.

Every save is a git commit, so `git log content.json` is the version history and
`git revert` is the rollback.

## Inline editor (desktop)

`/admin-fastedit` renders the real page with a password gate. Text is edited in
place, links and images get a small popover, and lists accept new items:

- navbar labels and their section kicker share one value, so editing "Layanan"
  changes both;
- `+ Tambah` on services, jobs (with points), projects, principles, contact rows and
  stats; per-card image upload and illustration variants for services and projects;
- **Tipografi** in the toolbar opens six grouped size controls — Judul utama, Judul
  bagian, Judul kartu, Teks isi, Label & navigasi, Angka. Values are percentages of
  the stylesheet size (80–130%, 100% = unchanged), saved as `typography` in
  `content.json` and applied to every visitor. Decorative cover art stays fixed;
- `Simpan` commits `content.json`; the public site follows in about 15 seconds.

Mobile shows a notice instead of the editor. The field editor at `/admin` stays the
faster place for editing a lot of text at once.

## Project case studies

Every project card opens `/work/<slug>`, a case-study page rendered from the same
`content.json` (one document, no second HTML file). The slug is `projects[].slug`,
falling back to `projects[].cover`.

Each project may carry an optional `case` object:

```json
"case": {
  "role": "Desain & pengembangan",
  "year": "2025",
  "stack": ["WordPress"],
  "problem": "…",
  "approach": "…",
  "outcome": "…",
  "metrics": [{ "value": "40%", "label": "pendaftaran naik" }]
}
```

Missing fields are skipped, so a project with only `stack` still renders a clean
page. Edit it in place at `/admin-fastedit/work/<slug>`; the same **Simpan** writes
it. `project.href` becomes the "Kunjungi situs" button instead of the card link.

`/work/:slug` is served by `api/case.js`, which injects the project title,
description, canonical URL, Open Graph/Twitter tags and `CreativeWork` JSON-LD into
the HTML before JavaScript runs. Share cards live in `og/work/<slug>.jpg`; after
changing a title or summary, regenerate them:

```sh
python3 scripts/make-og.py
```

The editor still runs on the same `/index.html` shell via
`/admin-fastedit/work/:slug`, and `/work` redirects to the work section on the home
page.

## Theme customizer

A floating button (bottom right, draggable) opens a panel for accent colour, paper
tone, card/button radius and one of five fonts. The choice is stored per visitor in
`localStorage` (`theme:v1`) and never changes the site for anyone else. Reset returns
to the stylesheet defaults; `?accent=2f6b4f&font=inter` style URLs win for that load.

Tokens: `--accent`, `--on-accent`, `--paper`, `--ink`, `--r-scale` (cards),
`--r-btn` (buttons), `--font`. See `docs/theme-system.md`.

Type sizes are not part of the visitor theme. They are site-wide content: six
multipliers (`--fs-display`, `--fs-h2`, `--fs-h3`, `--fs-body`, `--fs-ui`,
`--fs-num`) stored under `typography` in `content.json` and edited from the
fast-edit **Tipografi** panel.

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Value |
| --- | --- |
| `ADMIN_PASSWORD` | Password used by `/admin` |
| `GITHUB_TOKEN` | Fine-grained token, repository `your-personafolio/arif-setyaji-portfolio`, permission **Contents: Read and write** |

Optional: `GITHUB_REPO`, `GITHUB_BRANCH` (default `main`), `SITE_URL` (canonical
and share-card base URL, default `https://arif-setyaji-portfolio.vercel.app`).

After changing any of them, redeploy.

## Local

```sh
vercel dev          # site + /api/save on http://localhost:3000
```

`python3 -m http.server` serves the page but not the save API or `/work` meta.

## Checks

```sh
node scripts/check.js
```

Validates `content.json`, every case study's server-rendered meta, the share cards,
sitemap entries and the `/work/:slug` rewrite. No dependencies, no build step.

## Sharing, SEO and analytics

- `og-card.jpg` (1200×630) is the link preview card. Re-export it if the name,
  role, or portrait changes; `og:image` points at the deployed URL.
- `favicon.svg` and `apple-touch-icon.png` are the 8-point asterisk brand mark.
- `sitemap.xml` is regenerated from `content.json` on every admin save (or with
  `node scripts/sync-sitemap.js`); `robots.txt` stays static. `/admin`,
  `/admin-fastedit` and `/api/` stay disallowed.
- `vercel.json` sets long-lived caching for images/fonts and revalidate for the
  app's JS/CSS, plus `nosniff`, `Referrer-Policy`, `X-Frame-Options`, HSTS,
  `Permissions-Policy` and `noindex` headers for admin/API routes.
- Analytics uses Vercel Web Analytics (`/_vercel/insights/script.js`). Enable
  **Web Analytics** once in Vercel → Project → Analytics; the snippet queues
  events harmlessly until then. Contact clicks are sent as the custom events
  `contact_whatsapp` and `contact_email`.

## Notes

- Lists are data-driven now: items are added and removed from either editor, and
  services switch to a tilted slider above three items.
- The inline editor is desktop-only; the site itself is responsive everywhere.
- Values allow simple inline HTML (`<strong>`, `<br>`). `<script>`, inline event
  handlers and `javascript:` URLs are rejected by the save function.
