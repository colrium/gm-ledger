---
name: GML — Grand Master Ledger
description: A dark analysis instrument for reading your own games move by move.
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
  display:
    fontFamily: "Geist Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.55
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Geist Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.55
  body:
    fontFamily: "Geist Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Geist Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.09em"
  data:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "-0.01em"
    fontFeature: '"tnum" 1, "zero" 1'
rounded:
  control: "3px"
  panel: "4px"
  tight: "2px"
spacing:
  base: "4px"
  rhythm: "24px"
  gutter: "24px"
  panel-padding: "16px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.inset}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    typography: "13px 500"
  button-secondary:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  input:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
    typography: "13px 400"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "16px"
  nav-item-active:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
  badge-sample:
    backgroundColor: "transparent"
    textColor: "{colors.inaccuracy}"
    rounded: "{rounded.tight}"
    typography: "10px 600 0.08em"
---

# Design System: GML — Grand Master Ledger

## Overview

**Creative North Star: "The Analysis Bench"**

Where instruments are laid out and read. The bench metaphor fixes everything
else: tools have fixed places, each one answers a question, and the person at
the bench is reading an instrument rather than being performed to. GML's whole
product thesis is that the engine is the referee, so the interface never
adopts a voice of its own — it reports, ranks, and hands back the next thing to
work on.

Density is the load-bearing decision. A study session is long and mostly
reading, so screen time is treated as valuable: 14px body on a 4px rhythm, a
72px nav rail of six labelled routes, a 56px status bar, and a board stage that
takes 720px before any panel gets a share. Nothing is padded out to look
considered. Panels are flat rectangles divided by 1px seams; there is no
shadow anywhere in the product, and no gradient except the area fill under a
data line.

The world is deliberately the category standard, played straight rather than
costumed. This is a committed choice, not a failure of nerve: the arrangement —
board with eval rail hard against it, panel column to the right — is the one
every chess player already knows how to read, and the craft bar is Lichess's
analysis density, Chess.com's state care, and SCID's refusal to hide a number.
What is refused is the timid version of that arrangement: soft cards,
decorative headers, a board floating in whitespace, a kicker above every
heading.

**Key Characteristics:**

- Four-step near-black ground graded with 1px seams, never shadow.
- Exactly one cool accent, reserved for selection, focus, and the primary action.
- Severity is the only saturated colour, and it means the same thing everywhere.
- Every number is tabular monospace: evaluations, clocks, counts, coordinates.
- Section labels are small tracked caps standing alone at the top of a panel.
- Both themes are first-class; light is a designed second theme, not an inversion.
- Synthetic data is always labelled, never passed off as a player's record.

## Colors

A near-neutral, cool ground graded in four steps, with one accent and a
six-step severity ramp carrying all the chroma. Colour is never decorative
here: if a pixel is saturated, it is reporting something.

### Primary

- **Signal Blue** (`#4c8dff`, light `#1f63d6`): selection, focus rings, the
  single primary action per screen, the board's last-move highlight, the
  eval graph's line, and the active nav item. Its rarity is the point — on any
  screen it should occupy well under 10% of the area.
- **Signal Blue Hover** (`#6ba1ff`, light `#1a55bc`): hover state only.

### Tertiary — the severity ramp

This is the only other saturated colour in the product, and it is never
decorative. It is used identically in the eval rail's move marks, the move
list, the eval graph markers, pattern rows, and badges, so a "mistake" looks
the same everywhere it appears.

- **Best** (`#3fb27f`, light `#1f7a55`) — under 10cp lost.
- **Excellent** (`#7cb342`, light `#4c7a1e`) — under 25cp.
- **Good** (`#b9a73b`, light `#8a7a12`) — under 50cp.
- **Inaccuracy** (`#d99a2b`, light `#a96708`) — under 100cp.
- **Mistake** (`#e2712e`, light `#b4521b`) — under 250cp.
- **Blunder** (`#dc4b41`, light `#b32d26`) — 250cp or more.

Thresholds live in one place (`app/lib/severity.ts`) and both the move list and
the panel classify from it, so a verdict can never disagree with itself.

### Neutral

Dark is normative; light is a designed second theme with its own values, not a
filter.

- **Bench Dark** (`#0b0d10`) — the page canvas.
- **Panel** (`#12151a`) — every raised surface: nav rail, status bar, panels.
- **Raised** (`#191d25`) — hover fills, active nav, inset controls' ground.
- **Inset** (`#08090c`) — wells that hold data: the move list, textareas, inputs.
- **Seam** (`#232a33`) — the 1px divider doing all the separating.
- **Seam Strong** (`#303845`) — control borders, scrollbar thumbs, emphasis seams.
- **Ink** (`#e7eaef`) — primary text.
- **Muted** (`#9ba5b2`) — secondary prose.
- **Dim** (`#848f9c`) — labels, coordinates, disabled text.
- **Board Light / Dark** (`#c3c8d0` / `#8a93a1`, light `#edeff2` / `#9aa3af`) —
  near-monochrome squares so the pieces and the last-move mark read first.

### Named Rules

**The One Accent Rule.** Signal Blue is reserved for selection, focus, the one
primary action, and data marks. If a screen has two blue primary actions, one
of them is not primary.

**The Severity Means It Rule.** A severity colour never decorates. It appears
only where a centipawn loss is being reported, and it is the same hue for the
same threshold on every surface and in both themes.

**The Labelled Sample Rule.** Synthetic figures may be rendered at full
fidelity, but only behind a `SAMPLE` badge and honest copy saying what they
are. If a number could be mistaken for a real player's record, it must not ship
without the label.

## Typography

**Display Font:** Geist Sans (with `ui-sans-serif, system-ui, sans-serif`)
**Body Font:** Geist Sans (with `ui-sans-serif, system-ui, sans-serif`)
**Label/Mono Font:** Geist Mono (with `ui-monospace, monospace`)

**Character:** A workhorse sans carries every word; a monospace carries every
number. The split is functional, not stylistic — prose is read, data is
compared, and the two are never set in each other's voice. The scale is
deliberately narrow, topping out at 15px: this is an instrument read at a desk,
not a poster.

### Hierarchy

- **Display** (600, 15px, 1.55, -0.01em): page titles and the wordmark only.
- **Headline** (600, 14px, 1.55): the title inside a panel header.
- **Title** (500, 13px, 1.55): move labels, goal titles, table emphasis.
- **Body** (400, 14px, 1.55): all prose. Hold the measure at 65–75ch; empty
  states cap at 52ch.
- **Label** (600, 11px, 0.09em, uppercase): `.panel-label` — section labels that
  stand alone at the top of a panel. Never a kicker above a heading.
- **Data** (400, 13px, -0.01em, `tnum`): every evaluation, clock, count, ply,
  date, and coordinate. Tabular figures are forced on `.font-mono`, `kbd`,
  `code`, and `time` so columns of numbers never jitter.

### Named Rules

**The Numbers Rule.** Any value a player might compare against another value is
set in tabular monospace, always. A rating in a sans face next to a graph in a
mono face is a bug.

**The Label Stands Alone Rule.** Small tracked caps label a region from inside
it, at the top of the panel. They are never an eyebrow above a heading — the
heading carries its own weight.

## Layout

A two-column instrument: a fixed 216px nav rail, then a working column that
owns the remaining width. The status bar (56px) sits above the content inside
that column, never beside the rail.

The analysis screen splits the working column into a 720px board stage — eval
rail flush left of the board, coordinates on both edges — and a panel column
that takes the rest (≈380–430px at 1440). Below the fold, coaching goals and
patterns run two-up under a hairline rule. The board always receives width
first; panels collapse beneath it rather than competing.

Content pages use one centred measure: 1180px for Dashboard, Library, and
Progress, 1320px for Analyze, 820px for Settings, with 24px gutters.

Breakpoints: `sm` 640px, `lg` 1024px, `xl` 1280px. Below `lg` the nav rail
becomes a fixed bottom tab bar (56px, six columns) so the board keeps the full
width; `main` reserves 80px of bottom padding for it. The eval rail becomes a
horizontal strip above the board between `sm` and `lg`.

Spacing is a 4px base with a 24px rhythm between panels and 16px inside them.
More space above a heading than below it.

**The Board Gets The Width Rule.** When width is scarce the board keeps it and
the panels stack. Never the reverse — the board is the product.

## Elevation & Depth

No shadows. This system uses tonal layering and 1px seams only. Depth is
conveyed by stepping the ground (`canvas` → `panel` → `raised` → `inset`) and by
a hairline seam at every boundary. The single exception is the area fill under
the progress and eval graph lines, which is a data encoding rather than
decoration.

The one soft treatment is `backdrop-blur-sm` on the sticky status bar and the
mobile tab bar, where content genuinely passes underneath and legibility
requires it.

### Named Rules

**The Seam Rule.** Separation is a 1px line in `--seam`, never a shadow. A
shadow means a surface is floating; nothing in this product floats.

**The Flat-By-Default Rule.** If a surface needs to read as raised at rest, it
takes a ground step, not a shadow. Shadows are not available.

## Shapes

Corners are barely rounded — 3px on controls, 4px on panels, 2px on tight
elements like badges and kbd. Nothing is pill-shaped, nothing is fully square.
The form is rectangular and instrument-like; the board itself is the only
perfectly square object in the product.

Borders are 1px and functional: `--seam` for structure, `--seam-strong` for
control edges. Dashed borders (`border-dashed border-seam`) are reserved for
exactly one meaning: a state with nothing in it — empty lists, empty
evaluations, unloaded archives.

Radii never scale with size. A 56px button and a 28px button share the same
3px.

## Components

### Buttons

- **Shape:** barely rounded (3px), medium weight, 13px.
- **Primary:** Signal Blue ground with near-black ink (`#08090c`) — one per
  screen, the single next action.
- **Secondary:** `--raised` ground, `--ink` text, 1px `--seam` border.
- **Ghost:** transparent ground, `--muted` text, no border.
- **Hover / Focus:** 160ms colour transition on
  `cubic-bezier(0.2, 0, 0, 1)`; hover lifts to `--raised` or
  `--accent-strong`. Focus is always a 2px Signal Blue outline at 2px offset,
  never removed.

### Chips / Badges

Small tracked caps (10px, 0.08em) on a `--seam` border, tinted to the severity
they name. The `Sample` badge is always `--inaccuracy`, always present wherever
synthetic data renders.

### Cards / Panels

- **Corner Style:** 4px.
- **Background:** `--panel`, with `--raised` for hover fills and `--inset` for
  wells holding data.
- **Shadow Strategy:** none (see Elevation).
- **Border:** 1px `--seam`; internal structure divided by `divide-seam`.
- **Internal Padding:** 16px; 0 where a table or list runs edge to edge.

Nested cards are not a component. A panel holds rows, not more panels.

### Inputs / Fields

1px `--seam` border on `--inset` ground, 3px radius, 13px. Placeholder text is
`--dim`. The caret is Signal Blue. Focus is the standard 2px accent outline.
Textareas are mono, because they hold PGN.

### Navigation

216px rail on desktop: wordmark above a hairline, six labelled routes at
13px/500 with a 17px line-icon, then the theme toggle pinned to the bottom
behind a seam. The active route takes `--raised` ground with an accent icon.
Below `lg` the rail becomes a fixed six-column bottom tab bar, icon over 10px
label.

Icons are authored SVG at one stroke weight (1.5–1.75) and one size per
context. No icon font, no Unicode glyph standing in for an icon.

### Eval Rail

An 18px vertical bar flush against the board's left edge, split by
`--eval-white-scale`, with the number set in tabular mono riding the division.
Clamped to ±8 pawns for display. Below `lg` the same markup becomes a 6px
horizontal strip above the board.

The two shares are full-bleed layers **scaled from their own edge** rather than
sized to a percentage, so the division animates on the compositor. The height of
this bar is the data encoding; redrawing it must not cost a layout pass on every
ply. White's share is therefore white's share — `--eval-white-scale` scales the
white layer up from the top, and black's is its complement from the bottom.

Its travel runs on the shared 160ms easing, so the marker moves with the move —
this is the product's one authored motion moment, not a decorative effect.

### Chessboard

The sacred object. Near-monochrome squares, pieces from the
`GLM-Piece-Icons-Default` icon font (a project rule: no SVG, PNG, or sprite
piece sets), coordinates in `--dim` at the edges, last move marked in
`--board-mark` at 30% with the arrow drawn in `--best`.

### Move List

A real table of cells inside an `--inset` well capped at 288px tall: move
number, white, black. Every measured move carries a severity dot. The current
cell takes Signal Blue ground and ink text. Transport buttons above it are
32px squares; keyboard stepping (`←` `→` `Home` `End`) and `F` to flip are
bound at the window so study never leaves the keyboard.

### Empty States

A dashed `--seam` box that names the state, says why, and gives the one action
that resolves it. Pending, offline, empty, and failed states get the same craft
as success — "Working beats broken" is a product principle here.

## Do's and Don'ts

### Do:

- **Do** grade the ground in four steps and separate with 1px seams.
- **Do** set every number in tabular monospace.
- **Do** use Signal Blue only for selection, focus, the one primary action, and
  data marks.
- **Do** keep severity colour identical across rail, move list, graph, and cards.
- **Do** label synthetic data with the `Sample` badge and honest copy, every
  time and in both themes.
- **Do** keep one primary action per screen.
- **Do** give the board the width first and stack panels beneath it.
- **Do** craft pending, offline, empty, and failed states to the same standard
  as success.
- **Do** treat keyboard operability of the board, move list, and dialogs as
  required, not optional.

### Don't:

- **Don't** use shadows, glow, glass, or gradients as decoration. The area fill
  under a data line is the only permitted gradient.
- **Don't** put a kicker or eyebrow above a heading.
- **Don't** use colour outside the accent and the severity ramp.
- **Don't** nest cards, or build a screen out of same-size icon-plus-heading
  tiles.
- **Don't** use a dashed border for anything other than a genuinely empty state.
- **Don't** fabricate ratings, accuracy figures, benchmarks, or player records.
  A sample number must announce itself as one.
- **Don't** put a verdict on a position the engine did not evaluate. The engine
  is the referee; a half-measured loss is a made-up number.
- **Don't** let a scroll helper move the page. Scrolling a list scrolls the list.