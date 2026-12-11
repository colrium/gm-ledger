---
name: GML, Grand Master Ledger
description: A dark analysis instrument finished like a well-made object. Same palette, new material.
colors:
  canvas: "#0b0d10"
  panel: "#12151a"
  raised: "#191d25"
  inset: "#08090c"
  seam: "#232a33"
  seam-strong: "#303845"
  ink: "#e7eaef"
  muted: "#9ba5b2"
  dim: "#848f9c"
  accent: "#4c8dff"
  accent-strong: "#6ba1ff"
  best: "#3fb27f"
  excellent: "#7cb342"
  good: "#b9a73b"
  inaccuracy: "#d99a2b"
  mistake: "#e2712e"
  blunder: "#dc4b41"
  board-light: "#c3c8d0"
  board-dark: "#8a93a1"
  light-canvas: "#eff1f4"
  light-panel: "#ffffff"
  light-raised: "#f6f7f9"
  light-inset: "#e7eaee"
  light-seam: "#d9dde3"
  light-seam-strong: "#c2c8d0"
  light-ink: "#14181d"
  light-muted: "#56606d"
  light-dim: "#6b7683"
  light-accent: "#1f63d6"
  light-best: "#1f7a55"
  light-excellent: "#4c7a1e"
  light-good: "#8a7a12"
  light-inaccuracy: "#a96708"
  light-mistake: "#b4521b"
  light-blunder: "#b32d26"
typography:
  note: "Font families are slots (--font-sans, --font-mono). Do not install, add or swap fonts. The owner supplies the final families. Until then the current families stay."
  page-title: { fontSize: "24px", fontWeight: 600, lineHeight: 1.2, letterSpacing: "-0.02em" }
  headline: { fontSize: "16px", fontWeight: 600, lineHeight: 1.4, letterSpacing: "-0.01em" }
  title: { fontSize: "13px", fontWeight: 500, lineHeight: 1.5 }
  body: { fontSize: "14px", fontWeight: 400, lineHeight: 1.55 }
  label: { fontSize: "11px", fontWeight: 600, lineHeight: 1.4, letterSpacing: "0.09em" }
  data: { fontSize: "13px", fontWeight: 400, lineHeight: 1.4, fontFeature: '"tnum" 1, "zero" 1' }
  figure-m: { fontSize: "32px", fontWeight: 500, lineHeight: 1, letterSpacing: "-0.03em", fontFeature: '"tnum" 1' }
  figure-l: { fontSize: "56px", fontWeight: 500, lineHeight: 1, letterSpacing: "-0.04em", fontFeature: '"tnum" 1' }
  figure-xl: { fontSize: "88px", fontWeight: 400, lineHeight: 0.95, letterSpacing: "-0.05em", fontFeature: '"tnum" 1' }
rounded:
  tight: "3px"
  control: "6px"
  panel: "10px"
  surface: "14px"
  board: "0px"
spacing:
  base: "4px"
  rhythm: "32px"
  gutter: "32px"
  panel-padding: "20px"
motion:
  ease-out: "cubic-bezier(0.2, 0, 0, 1)"
  ease-spring: "linear(0, 0.42 12%, 0.82 26%, 1.04 40%, 1.02 55%, 1 70%, 1)"
  fast: "120ms"
  base: "200ms"
  slow: "320ms"
  draw: "560ms"
---

# Design System: GML, Grand Master Ledger

## Overview

**Creative North Star: "The Night Scorebook"**

A tournament scorebook read under a desk lamp, after the room has emptied.
Heavy paper, ruled columns, a pen that never skips a number. The product is
still an instrument and the engine is still the referee, but the instrument is
now a made object: milled edges, ruled lines, lamplight falling across the
table, numerals set large enough to feel like decisions.

**What changes and what does not**

- **Locked, never touched:** every colour token in the front matter, both
  themes, the severity ramp, the board square colours, the chess piece icon
  font, MDI as the only icon set, the information architecture and routes.
- **Locked, owner decides:** font families. Typography here is defined by role,
  size, weight and tracking only. No font is added, swapped or imported by any
  milestone. Components read `--font-sans` and `--font-mono`.
- **Superseded from the previous "Analysis Bench" document:** the ban on
  shadows, gradients and glass, the 3 to 4px radii, the 15px type ceiling, the
  "category standard played straight" finish, the 24px rhythm and the 216px
  rail. Those are replaced by the rules below. The arrangement (board, eval
  rail, panel column) stays. Frontend M40 radii (20, 16, 12) are also
  superseded by the concentric scale below.

**The premium thesis.** Without new colours or new fonts, quality has to come
from five things the eye reads before it reads any word: material (how a
surface catches light), structure (rules, margins, proportion), scale contrast
(a few very large numerals against very quiet text), motion (physical, short,
purposeful) and restraint (empty space that is clearly chosen). Premium here
means fewer, better-made things. It never means more effects.

## Colors

No colour changes. Do not edit, add, rename or retune any value in the front
matter. Components never contain a hex literal, they read tokens.

- **Derived tints are allowed** and are the only new colour work: a token mixed
  with transparency or with another existing token, for example
  `color-mix(in oklab, var(--accent) 12%, transparent)`. No new hue enters.
- Black and white at low alpha are neutral light and shade, used only inside the
  elevation and grain tokens below.
- A CI test snapshots the colour tokens in both themes. A milestone that
  changes the snapshot fails its gate.

### Named Rules

**The One Accent Rule.** Signal Blue marks selection, focus, the one primary
action per screen and data marks. Unchanged.

**The Severity Means It Rule.** Severity colours report centipawn loss and
nothing else. Win/loss results, rating deltas, streaks and progress are never
severity coloured. Use ink, dim, fill and outline instead.

**The Labelled Sample Rule.** Unchanged. Synthetic data wears a `Sample` badge.

## Material (the new core)

Surfaces are plates, not boxes. A plate is flat: a hairline 1px seam edge, a
body that is slightly lit from above, and no shadow of its own. All of it is
tonal and uses the existing greys. (Owner revision, 2026-12-11: plates carry a
hairline border and no shadow. Popups and buttons keep their own elevation
below, because they are not resting plates.)

### Elevation tokens

Define once in `globals.css`, per theme. Never write ad hoc shadows.

| Token | Use | Dark value |
| --- | --- | --- |
| `--lift-0` | flat wells, inset data areas | `inset 0 1px 2px rgb(0 0 0 / 0.5)` |
| `--lift-1` | secondary buttons and raised controls (not resting plates) | `inset 0 1px 0 rgb(255 255 255 / 0.035), 0 0 0 1px var(--seam)` |
| `--lift-2` | primary button, hover and active controls, menu rows | `inset 0 1px 0 rgb(255 255 255 / 0.05), 0 1px 2px rgb(0 0 0 / 0.4), 0 0 0 1px var(--seam-strong)` |
| `--float` | popover, dialog, sheet, palette | `inset 0 1px 0 rgb(255 255 255 / 0.06), 0 16px 40px -12px rgb(0 0 0 / 0.65), 0 0 0 1px var(--seam-strong)` |

Resting plates use none of these tokens: a 1px hairline seam border and no
shadow. The board mount is a resting plate too, with a seam-strong hairline.

Light theme inverts the lighting model, it does not copy it: the top highlight
becomes `inset 0 1px 0 rgb(255 255 255 / 0.9)`, shadows use
`rgb(20 24 29 / 0.06 to 0.16)`, and seams carry more of the separation. Test
every plate in both themes side by side.

### Plate body

A plate body is the surface token with a barely visible vertical sheen:
`linear-gradient(180deg, color-mix(in oklab, var(--panel) 96%, white) , var(--panel) 38%)`
in dark, and the mirror with black in light. The sheen is at most 4% and must not
be noticeable as a gradient. If you can name the gradient, it is too strong.

### Lamplight

The canvas carries one broad, soft pool of light high on the page:
`radial-gradient(120% 55% at 50% -12%, color-mix(in oklab, var(--panel) 80%, white 6%), transparent 70%)`.
One lamp, fixed to the viewport top, never moving with the cursor and never
tinted. It is why the dark theme reads as a lit table and not a void.

### Grain

A static noise tile at 2.5% opacity (dark) and 3.5% (light), `mix-blend-mode:
overlay`, fixed, `pointer-events: none`, applied once on `body::after`. It
breaks the flat digital look and kills banding in the lamplight. The tile is a
generated data URI in CSS (it is a texture, not an icon). Hidden when
`prefers-contrast: more`.

### Shapes

Concentric radii. `tight` 3px (badges, kbd), `control` 6px (buttons, inputs,
tabs), `panel` 10px, `surface` 14px (dialogs, the page-level mount). Inner
radius equals outer radius minus the padding between them, never a repeated
value. The board is square, 0px, always. Nothing is a pill except the
segmented-ticks progress track. Avatars and dots are circles.

## Typography

Fonts are not part of this brief. Use `font-family: var(--font-sans)` and
`var(--font-mono)` everywhere and do not import, install or reference any font
package.

The system is a scale with a very wide gap between quiet and loud:

- **page-title** 24px, one per page, followed by a ledger rule.
- **headline** 16px, panel titles.
- **title** 13px/500, row emphasis. **body** 14px. **data** 13px, tabular.
- **label** 11px tracked caps, stands alone at the top of a region.
- **figure-m / l / xl** 32 / 56 / 88px, tabular, tight tracking, sans or mono
  according to the chosen font's numerals. Reserved for the one to three
  numbers that matter on a screen. Figures carry their unit in a smaller,
  `--dim` span at 40% of the figure size, baseline aligned.

### Named Rules

**The Numbers Rule.** Every comparable number is tabular. Unchanged.

**The Gap Rule.** On each screen, the largest figure is at least four times the
size of the body text and at most two figures exceed 32px. If everything is
big, nothing is.

**The Label Stands Alone Rule.** Unchanged. No kicker above a heading.

## Layout

- **Nav rail:** 232px, with a collapsed 64px icon rail that the user can toggle
  and that persists. Active item sits on a raised ground with an accent icon
  and no shadow or edge bar. Wordmark sits above a double rule.
- **Status bar:** 56px, sticky, the only place `backdrop-blur-sm` is allowed.
- **Rhythm:** 32px between regions, 20px inside plates, 12px between rows in a
  plate. Space above a heading exceeds the space below it.
- **Measures:** 1240px content pages, 1400px Analyze, 840px Settings.
- **Asymmetry is the default.** Lead region at 7 of 12 columns, supporting
  region at 5. Equal columns are used only for genuinely equal things.
- **Board gets the width first.** Unchanged. Below `lg` the rail becomes a
  bottom tab bar; below `sm` the plates go edge to edge with seams only.

## Signature Moves

These are what make GML recognisable. Each has a component, a single owner and
a test. Use them everywhere they apply and nowhere else.

1. **Ledger rule.** Under every page title: a 1px `--seam-strong` line, a 3px
   gap, a 1px `--seam` line. On page load the rule draws left to right in
   560ms. Section breaks inside a page use a single seam, never the double.
2. **Leader rows.** Label and value joined by a dotted leader in `--seam`, value
   right aligned in tabular type. Used for stat lists, goals, settings summaries
   and repertoire nodes. This is the ledger voice and replaces most small stat
   tiles.
3. **The Figure.** One hero numeral per region, large, with unit, a caption in
   label style and an optional sparkline beneath. Numbers roll like an
   odometer when they change (digit columns translate on the compositor).
4. **The Mount.** The board sits on a mounted plate: 14px surface radius,
   a seam-strong hairline border and no shadow, 20px of mat in `--panel`,
   coordinates inside the board squares (rank labels on the first file,
   file letters on the last rank), the eval rail forming the mat's left edge.
   The board squares stay exactly as they are. Pieces stay exactly as they are.
5. **Scoresheet.** The move list is a ruled sheet: move numbers in the margin
   column, white and black columns, a hairline under every row pair, the
   current half-move on an accent ground. Severity shows as a 2px bar on the
   left edge of the half-move cell, not a coloured dot.
6. **Index tabs.** Tabs are underline tabs with a 2px accent bar that slides
   between items (shared layout animation). No pill tabs, no segmented gloss.
7. **Severity spine.** In any chronological list (key moments, game history),
   a 1px vertical spine runs down the left with a severity tick per entry.
8. **Result notation.** Game results are small square notation marks, not
   coloured chips: win is a filled ink square with inset ink, draw is a half
   fill, loss is an outline. No red or green.
9. **Stacked queue.** Review shows due cards as a stack: up to two lower plates
   peek 6px and 12px beneath the current card with decreasing opacity.
10. **Direct labelling.** Charts label lines at their right end, not in legends.
    The readout for the hovered point lives in a fixed mono strip at the chart
    header, not a floating tooltip.

## Components

Built on shadcn/ui (Radix primitives) as source files in
`app/components/ui/`, fully restyled to this document. A component that still
looks like the shadcn default is not done.

### Buttons

- **Primary:** `--accent` ground, `--inset` ink, `--lift-2`, 6px radius, 13px/500.
  Pressed state drops 1px and loses the highlight (it physically depresses).
  One per screen.
- **Secondary:** `--raised` plate with `--lift-1`. **Ghost:** transparent, `--muted`.
- **Icon button:** 32px square, 6px radius, MDI icon at `0.9375rem`.
- **Focus:** 2px accent outline, 2px offset, always visible.
- **Loading:** the label stays, a 2px indeterminate rule runs along the bottom
  edge. No spinners inside buttons.

### Plates (panels)

`--panel` body (solid, opaque), plate sheen over it, a hairline 1px seam
border, no shadow, 10px radius, 20px padding. Header row
holds a label or headline on the left and at most two controls on the right,
above a single seam. A plate holds rows, not plates. Nesting is limited to one
inset well (`--lift-0`) for data such as the move list.

### Inputs

`--inset` ground, `--lift-0`, 6px radius, 36px high. Placeholder `--dim`.
Focus brings a 2px accent ring and the ground lifts one step. Mono for PGN,
FEN and any numeric field.

### Badges

3px radius, 10px tracked caps, 1px border in the token they name. `Sample`
stays `--inaccuracy`.

### Menus, dialogs, sheets, palette

`--float`, 10px radius (dialog 14px), 8px inner padding, 160ms scale from 0.98
and opacity from 0. Popup surfaces are solid and opaque (`--panel` under the
sheen, never a translucent fill). A dialog dims the page with a solid black
scrim at 60% and no blur, so the page behind never competes with the dialog.

### Tables

Dense, 40px rows, seam under each row, sticky header that gains a seam shadow
on scroll, row hover is `--raised`, selected row has a 2px accent left edge.
Numeric columns right aligned and tabular. Empty tables show the skeleton of
the table with an honest message in the first row.

### Skeletons

Skeletons copy the final layout exactly, in `--raised` at 60%, with a 1.6s
opacity breathing animation. No travelling shimmer gradient.

### Empty, offline and failed states

A dashed `--seam` outline plate that names the state, the cause and the one
action. Dashed borders stay reserved for this.

### Icons

MDI only via one wrapper component `UiIcon` (`@mdi/react`). Stroke-free filled
glyphs, one size per context: 14px in dense rows, 16px in controls, 20px in nav.
shadcn or Arc sources that import `lucide-react` are converted to `UiIcon` on
import. `lucide-react` is never a dependency.

## Motion

Motion is physical, short and has a reason. It explains a change of state or a
change of place, never decorates.

- **Tokens:** 120ms hover and press, 200ms state, 320ms layout, 560ms the
  single ledger-rule draw. Standard curve `cubic-bezier(0.2, 0, 0, 1)`; the
  spring curve only for the tab bar and the eval rail.
- **Page enter:** plates fade up 6px with a 40ms stagger, six items at most,
  total under 400ms. Never replay on tab focus or data refresh.
- **Shared elements:** opening a game from Library carries the row into the
  Analyze header with the View Transitions API where supported. Fallback is no
  animation.
- **Numbers:** odometer roll on change, 600ms, once per change.
- **Eval rail:** spring settle on each ply, compositor only (scale transforms).
- **Route progress bar** from M36 stays.
- **Forbidden:** parallax, scroll-jacking, looping decorative animation,
  cursor-following glows, confetti, bounce on anything that is not a button
  press, skeleton shimmer sweeps.
- **Reduced motion:** every animation has a `prefers-reduced-motion` branch that
  swaps movement for an instant or opacity-only change. Numbers do not roll.

## Page Compositions

Each page has one lead element and one primary action.

- **Dashboard ("The Daybook").** Page title with date in mono and ledger rule.
  Lead plate (7 cols): today's plan with one primary action and the due-review
  Figure. Side plate (5 cols): rating by time class as leader rows with a
  sparkline each. Below: active goals as leader rows with segmented tick
  progress, and recent games as a scoresheet strip with result notation. No row
  of four identical stat tiles.
- **Progress ("The Ledger").** One chart frame component for every chart: header
  with title, unit, range control and the mono readout strip, then plot, then a
  one-line honest caption. Direct line labels. Best Hours becomes a 24 column
  heat strip with hour labels in mono. Charts with no data render their axes and
  the message, never a blank plate.
- **Analyze.** Mount in the centre-left, graph under it at the mount width with
  severity ticks along the baseline. Right column holds index tabs (Moves,
  Engine, Notes), the scoresheet in an inset well, and key moments on the
  severity spine.
- **Play.** Opponent plate with the bot rating as a Figure, big mono clocks on
  plates with a low-time state (ink to `--blunder` only under 10s, since it
  reports danger on the clock), captured material beside the mount using the
  piece font.
- **Puzzles.** Single focus: the mount and one slim side plate. Theme filters as
  index tabs. Timer and streak as small Figures. Rating change in ink with an
  MDI arrow, never green or red.
- **Review.** Stacked queue centred on the mount, engine line revealed under the
  card with a 200ms height transition after answering, due count as a Figure.
- **Training.** Opening path as a ruled breadcrumb in mono with the current ply
  marked, practice stats as leader rows, progress as segmented ticks.
- **Repertoire.** Indented ledger of nodes, win rate as a thin bar on a dim
  track with the number in mono, repeated deviations flagged by severity spine
  entries with the replacement move on the right.
- **Library.** Dense table, filter row above as one plate, result notation,
  sticky header, selection bar that slides up from the bottom.
- **Settings.** Left sub-nav and a single ruled sheet of sections; each setting
  is a leader row with its control on the right.
- **Admin.** Same primitives, denser, no decorative moves except the rule.
- **Auth.** Two columns: a quiet real position on the Mount with coordinates
  inside the board (decorative, no claims, no testimonials, no fake numbers), and the
  form plate. Mobile shows the form only.

## Anti-tells (reject on sight)

A reviewer fails a milestone for any of these.

1. Gradient text, or any purple, indigo or teal glow.
2. A row of four identical stat tiles with a tiny sparkline and a green "+12%".
3. A grid of equal icon, title and blurb cards.
4. Pill chips and `rounded-2xl` on everything.
5. Glass cards with backdrop blur. Blur lives only on the status and tab bars.
6. Border beams, shimmer buttons, aurora, meteors, sparkles, magnetic buttons,
   spotlight cursor effects, marquee logos.
7. Emoji, lucide icons, or mixed icon weights.
8. Centred everything, hero-style headings inside the app.
9. Stock shadcn look: default zinc greys, default radius, default focus ring.
10. Copy such as "Unlock", "Supercharge", "Seamless", "Elevate", or any
    exclamation mark. Tone stays precise, adult, a little severe.
11. Loading shimmer sweeps and bouncing dots.
12. Colour used for decoration, or severity colours on non-severity data.
13. Fabricated numbers, testimonials or logos.
14. A new font, a changed colour token or a touched piece.
15. Nested cards, kickers above headings, dashes in UI copy.

## Library Policy

- **Base:** shadcn/ui (MIT) copied into `app/components/ui/`, then restyled.
- **Allowed extras, free tier only:** individual free Arc UI items, and
  individual Magic UI or Motion Primitives items, copied as source, converted to
  Tailwind v4 tokens and `UiIcon`, with the licence checked and recorded in the
  milestone Notes. Arc Pro is excluded.
- **Animation:** the `motion` package for layout, shared and spring animation.
- **Charts:** keep the existing charting approach; any new chart goes through
  the shared chart frame. Add no second chart library unless a milestone shows
  the existing one cannot do the job.
- **Never:** lucide-react, a second icon set, a UI kit that ships its own theme
  tokens, a font package, anything that renders chess pieces.
- Every new dependency is justified in the milestone Notes with size and
  licence.

## Accessibility

Both themes meet WCAG AA for text and 3:1 for UI edges, measured against the
locked tokens. Elevation never carries meaning alone. Focus rings are always
visible. Board, move list, tabs, menus, dialogs and the palette are fully
keyboard operable. Every animation honours `prefers-reduced-motion`. Targets
are at least 32px on desktop and 44px on touch.

## Do's and Don'ts

### Do

- Build every surface from the elevation, radius and motion tokens.
- Let one number per region be loud and everything else quiet.
- Use leader rows, ledger rules and scoresheet structure as the voice.
- Craft pending, offline, empty and failed states to the same standard as
  success.
- Check both themes side by side on every change.

### Don't

- Don't change a colour token, add a font, or touch the piece icon font.
- Don't use severity colours outside centipawn loss.
- Don't add decoration that carries no information.
- Don't fabricate data, and don't verdict a position the engine did not
  evaluate.
- Don't let a scroll helper move the page.