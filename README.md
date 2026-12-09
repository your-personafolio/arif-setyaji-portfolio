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
| `portrait-hero.png` | Photo used in the hero |
| `portrait-why.png` | Photo used in the "Kenapa saya" section |

## Editing content

1. Open `https://arif-setyaji-portfolio.vercel.app/admin`.
2. Enter the admin password.
3. Edit, then **Simpan**. The function commits to `main`, Vercel redeploys, the site
   is live in about 15 seconds.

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
it. `vercel.json` rewrites `/work/:slug` (and `/admin-fastedit/work/:slug`) to
`/index.html`, and `/work` redirects to the work section on the home page.
`project.href` becomes the "Kunjungi situs" button instead of the card link.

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

Optional: `GITHUB_REPO`, `GITHUB_BRANCH` (default `main`).

After changing any of them, redeploy.

## Local

```sh
vercel dev          # site + /api/save on http://localhost:3000
```

`python3 -m http.server` serves the page but not the save API.

## Sharing, SEO and analytics

- `og-card.jpg` (1200×630) is the link preview card. Re-export it if the name,
  role, or portrait changes; `og:image` points at the deployed URL.
- `favicon.svg` and `apple-touch-icon.png` are the 8-point asterisk brand mark.
- `sitemap.xml` and `robots.txt` are static. Update `lastmod` when the page
  meaningfully changes; `/admin`, `/admin-fastedit` and `/api/` stay disallowed.
- `vercel.json` sets long-lived caching for images/fonts and revalidate for the
  app's JS/CSS, plus `nosniff`/`Referrer-Policy`/`X-Frame-Options`.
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
