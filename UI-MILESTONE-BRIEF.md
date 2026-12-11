# Brief for the codebase agent: UI overhaul milestones

You have the repository and understand its architecture. The person writing
this does not. Treat this document as the request and `DESIGN.md` as the spec.

Revised 2026-12-10 against the current plans: frontend is at M49 and backend
is at M44. UI milestones therefore start at **M50** in the frontend plan.

## Scope

UI only, with one exception: Vision lab v2 (backend M45 and frontend M66) is
specified in `VISION-MILESTONES.md` and comes after the UI sign-off. In M61
restyle `/vision` and its two existing drills only. All other product features
exist, so do not plan new features. Backend work
is out of scope unless a UI defect is proven to originate there. Do not edit
`backend/docs/plan.md` for this stream unless that happens.

## Current state you must reconcile first

Frontend M40 ("Tournament hall at night, and the Arc-style foundation")
already changed tokens in `globals.css` and added primitives. The owner's
constraints were stated after or alongside it, so audit it before building on it:

1. **Colours.** The owner wants colour tokens unchanged. The locked values are
   the ones in the `DESIGN.md` front matter (both themes). Compare the live
   `globals.css` with those values and with the file as it was before M40
   (git history). Any token that differs from `DESIGN.md` is restored to the
   `DESIGN.md` value. Record every difference found and every restore in the
   M50 Notes. If a difference looks deliberate and the original is unclear,
   stop and ask the owner.
2. **Radii.** M40 set 20, 16 and 12px. `DESIGN.md` now specifies concentric
   radii: tight 3, control 6, panel 10, surface 14, board 0. `DESIGN.md` wins.
3. **Existing primitives.** `MetricCard`, `Sparkline`, `Gauge`,
   `ActivityHeatmap`, animated counter, `Toast`, tooltip, drawer, empty state,
   `Kbd` and `CommandPalette` already exist in `app/components/ui/`. Restyle and
   refactor them to `DESIGN.md`. Do not build parallel copies. `MetricCard`
   in a row of equal tiles is an anti-tell: keep the component only if it is
   reshaped into the `Figure` or leader row patterns, otherwise remove it.
4. **Unviewed pages.** M41 to M49 notes say several pages were never opened in
   a browser: `/endgames`, `/scouting`, `/guess`, `/session`, `/vision`,
   `/report`, `/lab`, and the heatmap, calibration and forecast panels. Treat
   their layouts as unverified. Open each in a browser during its milestone.
5. **Weekly image.** The weekly report PNG canvas uses system fonts and fixed
   coordinates. Keep it font-free (no font import). Make it read colours from
   the live tokens at draw time instead of hex literals.
6. **Font.** The product owner will supply the font. Do not add one. Route
   everything through `--font-sans` and `--font-mono`.

## Hard locks

1. **Colours do not change** (see above for the baseline). Derived tints via
   `color-mix` of existing tokens are allowed.
2. **No fonts are added, swapped or installed.**
3. **Chess pieces and board square colours are untouched.**
   `GLM-Piece-Icons-Default` stays. The `Chessboard` `heat` and `hidePieces`
   props from M41 and the bare boards in `/vision` must keep working.
4. **MDI only.** One `UiIcon` wrapper over `@mdi/react`. No `lucide-react`.
5. **No Arc Pro.** Free Arc items only, copied as source and converted.
6. Routes, auth rules and public paths are unchanged.

## Read first, in order

1. `AGENTS.md` (root, rules 9 to 11 and the Design gate)
2. `DESIGN.md` (the visual spec)
3. `PRODUCT.md`
4. `frontend/AGENTS.md`, `frontend/docs/instructions.md`, `frontend/docs/plan.md`
   (especially M23 icons, M29 board clarity, M36 route bar, M37 polish, M40)

## What to produce

Append new milestones to `frontend/docs/plan.md` after M49, starting at
**M50**, in the file's existing format: `## Milestone N: Title`, a task
checklist, a **Approach** paragraph, **Acceptance**, a Notes section, `[x]` on
completion, strike-through for wrong items. Git: work on the current branch,
create no branches, and do not commit or push unless the user asks. Refine,
merge or split the suggestions below against the real code, but keep the order.

Every milestone states: goal, prerequisites, checklist, files likely touched,
verification, screenshot requirement.

## Suggested milestones

**M50: Reconcile M40 and lay the design foundation.** Run the audit above.
Restore colour tokens to `DESIGN.md` values, replace the 20/16/12 radii with the
concentric scale, add elevation (`--lift-0..2`, `--float`, `--mount`), spacing
rhythm, motion tokens, plate sheen, lamplight and grain, in both themes. Wire
font slots without changing families. Add a test that snapshots all colour
tokens in both themes and fails on any change, and a check that fails on hex
literals in `app/components` and `app/(app)` (allow the piece font and board
tones where they already live). Do not start any page work here.

**M51: Primitive layer.** Initialise shadcn/ui against Tailwind v4 and the
existing token names. Create `UiIcon`. Restyle Button, Card, Input, Textarea,
Select, Checkbox, Switch, Tabs (underline with sliding bar), Dialog, Sheet or
Drawer, Popover, DropdownMenu, Tooltip, Badge, Table, Skeleton, Toast,
CommandPalette, Kbd, EmptyState. Replace any lucide import. Add a kit page
inside `app/(app)` that exists only when `NODE_ENV !== "production"` (no new
public route) showing every primitive in both themes. Record licences and
dependency sizes in Notes.

**M52: Signature components.** `Plate`, `LedgerRule`, `Figure` (odometer, built
on the existing counter), `LeaderRow`, `SectionLabel`, `ResultMark`,
`SeverityTick`, `SeveritySpine`, `ChartFrame` (header, readout strip, direct
labels, empty axes state), `SegmentedTicks`, `StackedQueue`. Fold the existing
`Sparkline`, `Gauge` and `ActivityHeatmap` into this set with restyling.
Unit tests plus kit page entries.

**M53: App shell.** 232px rail with collapsed 64px mode persisted, active edge,
double rule wordmark, sticky 56px status bar, bottom tab bar below `lg`, page
header component (title, ledger rule draw, meta in mono), lamplight and grain,
page enter stagger. Keep the M36 route bar, the M20 sticky nav behaviour and the
command palette. Nav rows now include `/session`, `/endgames`, `/scouting`,
`/guess`, `/vision`, `/report` and the `/lab` index: decide a grouping that
keeps the primary routes visible and moves practice labs into a labelled group.

**M54: Board stage.** The Mount around the existing `Chessboard` without
changing its rendering: mat, etched coordinates, eval rail as the mat edge,
transport controls, the Scoresheet move list with severity edge bars, captured
material for Play. Piece and square snapshots identical before and after. The
heat overlay and pieces-off mode keep working inside the Mount.

**M55: Analyze.** Mount, graph at mount width with severity ticks, index tabs
(Moves, Engine, Notes), key moments on the severity spine, pending and offline
states. Keyboard shortcuts unchanged.

**M56: Dashboard.** The Daybook layout. Remove rows of equal stat tiles. Lead
plate, side plate, goals as leader rows, recent games with result marks. Sample
labelling preserved. Surface today's daily session (M47) as the lead action if
it fits the layout.

**M57: Progress and chart system.** Move every chart and panel to `ChartFrame`:
rating timeline, accuracy by phase, clock usage, best hours, opening win rates,
puzzle trend, `HeatmapPanel`, `CalibrationPanel`, `ForecastPanel`, streak
calendar. Verify the Best Hours chart renders (earlier screenshots showed it
empty; the plan marks it done, so reproduce first, find the root cause, then
fix) and rebuild it as the 24 column strip. Verify the "Weakest theme: Short"
label shows a proper display name (find any place a raw theme slug is printed
and use one shared formatter). Add regression tests for both.

**M58: Library and tables.** Restyle `DataTable` and Library: dense rows,
sticky header shadow on scroll, result marks, selection bar, filter plate,
shared element transition into Analyze where supported. Keep the two known
DataTable lint warnings from getting worse.

**M59: Play, Puzzles, Guess.** Opponent plate, large clocks with the low-time
state, bot build progress (M18), index tab theme filters, confidence buttons
(M45) as a segmented control, small Figures for timer and streak, rating delta
in ink with an MDI arrow, Guess your move result naming three moves as leader
rows.

**M60: Review, Training, Repertoire, Endgames.** Stacked queue, answer reveal
transition, training review queue (M38, M39), ruled opening breadcrumb, leader
rows for stats, indented ledger tree with win rate bars, endgame lab win/draw
toggle and conversion strip.

**M61: Session, Scouting, Vision, Lab, Weekly report.** Daily session runner as
a ruled checklist with a large mono clock Figure, scouting form and prep sheet
as a ledger, vision drills on the bare board, `/lab` index as a ruled list (not
a card grid), `WeeklyReportCard` plus the PNG drawn from live tokens.

**M62: Settings, Admin, Auth.** Ruled settings sheet, admin density pass (users,
stats, invites, audit, 2FA), auth split layout with a decorative position on the
Mount (no claims or fake numbers).

**M63: Motion pass.** Implement the motion section of `DESIGN.md` consistently:
durations, spring only where allowed, odometer, ledger rule draw, shared
elements, reduced motion branches. Remove any animation not in the spec.

**M64: Light theme parity.** Review every surface in light with the inverted
lighting model. No new colours. Fix contrast by changing elevation and seams,
not tokens.

**M65: Hardening and sign-off.** Open every route in a real browser (22 at last
count) at 1440, 1024 and 390 in both themes. Axe scan on every route. Keyboard
walkthrough of board, tabs, menus, dialogs and the palette. Performance check
(no layout shift from motion, compositor only for the eval rail). Playwright
screenshot suite for every page, both themes, three widths. Walk the anti-tells
list from `DESIGN.md` over every screenshot and record results in Notes.

## Design gate (applies to M50 to M65)

A milestone is not done until:

- Screenshots at 1440, 1024 and 390 in both themes are in the Notes.
- No hex literal, ad hoc shadow or radius outside the token set.
- Colour token snapshot test passes unchanged (baseline set in M50).
- Piece and board snapshot test passes unchanged.
- `prefers-reduced-motion` was tested.
- The anti-tells list was walked and each item answered.
- Typecheck, lint, unit tests, Playwright and build pass.
- The pages it touches were opened in a browser, not only built.

## Ask the owner when

- The M40 audit finds colour differences that are not obviously accidental.
- A page needs a layout decision `DESIGN.md` does not cover.
- A free library item has an unclear licence.
- The chosen font arrives (then only change the two slot variables and retune
  tracking per size).

## Style rules for your output

No em dashes or en dashes anywhere, including plan text, code comments and UI
copy. Do not fabricate data. Keep milestone notes factual.
