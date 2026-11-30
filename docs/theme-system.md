# Design-system customizer

Status: implemented (phases 1-3). Per-visitor only; no site-wide default. Last updated 2026-11-30.

## Goal

A visitor can restyle the portfolio from the page itself: accent colour, paper/ink
tone, corner radius, and one of a small set of fonts. Changing a value updates the
whole page immediately and survives reloads.

## Non-goals

- No free-form CSS editor.
- No per-section overrides (one theme for the whole page).
- No arbitrary colours without a contrast check.
- No font-size controls: the type scale is site-wide content (`content.json` →
  `typography`, edited from the fast-edit **Tipografi** panel), not a visitor theme.
- No new framework or build step.

## Token model

The page stylesheet already centralises some values (`--accent`, `--paper`, `--ink`,
`--surface`, `--muted`, `--r-xl`, `--r-lg`, `--font`). The customizer only ever writes
CSS custom properties on `:root`; no component styles are edited at runtime.

| Token | Drives | Control |
| --- | --- | --- |
| `--accent` | links, marks, primary button, card art | 6 presets + custom hex |
| `--on-accent` | text on accent surfaces | auto from accent luminance |
| `--paper` | page background | 3 presets (warm, neutral, cool) |
| `--ink` | body text | derived from paper (light/dark pair) |
| `--r-card` | cards, panels, dialogs | scale: 0 / 8 / 16 / 24 px |
| `--r-btn` | buttons, chips, inputs | scale: 0 / 8 / 16 / 999 px |
| `--font` | body and headings | 5 choices |

Hardcoded `border-radius` values that belong to the card/button system must be
replaced by the tokens in a first, visually neutral pass. Pills (`999px`, avatars,
round icon buttons) stay fixed; the "pill" button radius option is what maps them.

## Font set

Limited to five, loaded on demand (one `<link>` per chosen font, `display=swap`):

1. Instrument Sans (current default)
2. Inter
3. Space Grotesk
4. DM Sans
5. IBM Plex Sans

Headings use the same family as body; no second display font.

## Concrete values

Accent presets: `#F4471D` (oranye, default), `#B0284A`, `#C97A00`, `#2F6B4F`,
`#1F5FA8`, `#7A3E9D`. Custom hex allowed only if it passes the contrast rule.

Paper presets (paper + ink are fixed pairs, never mixed):
`#F2F1EC` + `#1C1C1A` (warm, default), `#F5F5F3` + `#1B1B1B` (neutral),
`#EDF1F0` + `#15211F` (cool).

Radius scale: cards `0 | 8 | 16 | 24` px, buttons `0 | 8 | 16 | 999` px,
labelled Kotak / Sedikit / Bulat / Pil.

## Contrast rules

- Accent must reach 4.5:1 against `--ink` for text on accent, and 3:1 against
  `--paper` for shapes. The picker rejects values that fail and shows the nearest
  passing preset.
- `--on-accent` is chosen automatically: `--ink` if accent is light, `#F2F1EC` if dark.
- Paper presets are tested pairs (paper + ink), never independent.

## Customizer UI

- A floating, draggable 44 px button ("Atur tampilan") the visitor can move anywhere
  on the page; its position persists. Tap opens the panel, tap outside collapse it.
- Dragging uses pointer events with a 6 px threshold so a tap still opens the panel;
  the button is clamped inside the viewport on resize and scroll.
- The panel has a close button and a "Sembunyikan tombol" action. When hidden, the
  footer gains a "Tampilkan tombol tema" link so it can come back.
- Contents: colour swatches, custom accent (hex input), paper tone, radius scale
  (visual previews), font list with live preview text.
- "Reset" returns to the site default. Changes apply live and persist on change (no
  separate save step); persistence is debounced.
- Keyboard: focusable button, Enter/Space opens, Escape closes, arrow keys move it
  when focused.
- Panel is usable on mobile: bottom sheet under 720 px, controls stack in one column.

## Persistence

- Per visitor only: `localStorage` key `theme:v1`, plus `theme:pos` for the button
  position and `theme:hidden` for the hidden flag.
- No site-wide default is written from the browser; the stylesheet's current values
  stay the fallback for a first-time visitor.
- Optional share link: encode the theme in the URL (`?accent=f4471d&radius=16&font=inter`);
  the URL wins over storage for that load and is not persisted until changed.

## Files

| File | Change |
| --- | --- |
| `index.html` | replace hardcoded radius/font values with tokens; add the dialog markup once |
| `theme.js` (new) | read/apply/persist theme, contrast maths, font loading, dialog behaviour |
| `theme.css` (new) | dialog and swatch styles only; never component styles |
## Phases

1. **Tokenise** — inventory `border-radius` and font usages, introduce `--r-card` /
   `--r-btn`, replace usages. Verify pixel-identical screenshots at 360/768/1440.
2. **Theme engine** — `theme.js` applies tokens and font; presets, contrast guard,
   reset. Verify by scripted token changes and screenshots.
3. **Panel + floating button** — done: drag, pause-on-open launcher animation, persistence, URL params, keyboard.
## Verification

- Pixel diff before/after phase 1 must be zero (or list every intentional delta).
- Scripted: set accent to each preset, assert `--accent` and computed colour of the
  primary button; assert contrast of `--on-accent`.
- Radius: set 0 and 24, assert computed `border-radius` on a card and a button.
- Font: switch, assert `document.fonts.check()` for the chosen family.
- Reload keeps the theme; reset clears storage; shared URL applies.
- Mobile 390: dialog fits, no horizontal overflow.
