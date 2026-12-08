# Boardform

A client-side shelf and cabinet configurator for cutting and assembling rectangular furniture at home. It opens with one 800 × 250 × 18 mm shelf and two wall brackets. On a first visit a short welcome offers five examples to start from (wall shelf, bookcase, cabinet with hinged doors, sliding-door sideboard, bookcase under an attic slope); **Examples** in the Configure column brings them back, and starting from one is a single undo step. After one visit the app also opens offline (a small service worker keeps the last copy).

## Run locally

Requires Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 4173
```

Open http://127.0.0.1:4173/. To make a static build, run `npm run build` and serve the contents of `dist/`. The build uses relative URLs and requires no API, account or database.

## Deploy

Merge a pull request to `main` to release to [cutlist.deletecookies.dev](https://cutlist.deletecookies.dev/). GitHub Actions runs the checks and browser tests against the production build, then uploads that build to the `cabinetscutlist` Cloudflare Worker. Each Worker version is tagged with the commit SHA. To revert a release immediately, select an earlier version in Cloudflare's Deployments tab, then revert the offending change in GitHub.

The GitHub `production` environment holds the `CLOUDFLARE_ACCOUNT_ID` variable and the Worker-scoped `CLOUDFLARE_API_TOKEN` secret. The hostname is managed under the Worker's Custom Domains in Cloudflare. Run `BOARDFORM_TEST_URL=https://cutlist.deletecookies.dev npm run test:browser` to check the live release.

## Edit and take to the workshop

- Add shelves and edit their dimensions, elevations and the spacing above the shelf below. Drag a shelf in the front or side view, or focus it and use the arrow keys (Shift for 10 mm); a whole drag is one undo step. Preview a bookcase or cabinet before applying the conversion: the preview lists the panels, supports and door fittings it adds, the brackets and wall fixings it replaces, and each board's new size and relative elevation. Existing boards can be reused at their original dimensions.
- **Bays** default to Auto: the solver picks the fewest bays that keep each clear shelf span, sliding run and hinged opening within its limits, and explains every added partition. Typing a count, using the divider buttons or locking the count makes it an explicit request; a conflict then becomes a **Closest option**.
- **Split into columns**: when a column is wide enough to become two of at least 350 mm, or when paired doors would meet on a shared divider, a card lists column counts, each solved in full with its column width, doors and shelves. The suggestion is the fewest columns of 350–650 mm whose doors do not meet. Choosing one sets the bay count (undoable).
- **Doors across columns**: single leaves hinge on the outer side of their half of the case by default (Mirrored), so neighbouring doors open apart. Leaves hinged on both faces of one divider are checked in plan, pulls included: the note gives the angle at which they meet when opened together, and the open drawings stop them there.
- **Sloped ceiling** (Configure → Sloped ceiling): a ceiling that comes down toward the wall behind the furniture, in one of two room shapes. **Level, then slope**: the ceiling is level at a height you give and starts to slope a given distance out from the wall, at a given angle; a tall case keeps its height and loses only its upper back corner. **Slope from the wall**: the wall behind stands to a given height and the ceiling rises from its top at a given angle; the case front is as tall as the slope allows. Switching the setting on starts from a slope that takes the back corner off the furniture as drawn, and a small section diagram shows what each number means. Case sides are cut to the slope and a sloped top follows it behind any level strip (which sliding tracks always get); shelves are cut back to clear the slope, inset hinged leaves clear it at their back face, the back and rear rails sit under the low end, and **Fill up to the ceiling** sets the tallest front the ceiling allows. Wall boards stay below the line where the slope meets the wall. Angled cuts and bevels appear in the cut list and CSV. The 3D view shows the room as a cutaway (floor, wall, slope, level ceiling) with the case's height at the front and at the back; the side section shows the same room hatched, and the front elevation the ceiling height at the case front.
- A framed project supports fixed and adjustable shelves, per-bay layouts, dividers, an applied back or rear bracing, inset hinged doors and paired sliding doors. Use **Build settings** for stock, joinery, item sizes, repairs, measurements and the optional Room label.
- **Closest option** shows a buildable proposal with its own cuts, hardware and assembly plan. Select an alternative to inspect it and **Use this option** to commit it. Conditional options require the indicated locks to be released.
- Drawings: an interactive 3D view, a dimensioned front elevation (overall size, bay widths, clear opening heights, bracket centres), a side section (shelf depth and front setback) and a plan cut at mid-height showing hinge swing arcs and reach, sliding lanes and travel, clear access per bay and the measured swing room. Fronts can be shown closed, open or hidden.
- The 3D view is rendered with three.js (loaded on first use). Drag to turn it, scroll or pinch to zoom, double-click or use the button in its corner to reset. Panels show birch grain on their faces and plies on their edges, the model casts shadows on a floor and wall gridded every 100 mm, hinged leaves swing and sliding leaves travel when the fronts are opened, and clicking a part selects it (its outline shows through closed doors). Parts can also be reached with the keyboard: Tab to the view, arrow keys between parts, Enter to select. Where WebGL is not available, and in print and the build steps, a drawn isometric view is used instead (fixed camera 30° right and 18° above, panels ordered by the plane that separates them).
- Typing in a field is one undo step. The project is saved in the browser after every change; a saved project that cannot be read (damaged, or from a newer version) is set aside under a backup key and left untouched until you make a change.
- The project label (Wall shelves, Open bookcase, Cabinet) is read from the resolved parts. Room is only a label.
- Select a board in the drawing or cut list to inspect it. The shopping tab includes sheet placement diagrams and the quantity rule behind every accessory. Export cut and shopping CSVs or print the A4 plan. Project JSON saves versioned editable intent, including locks (version 2; version 1 files are upgraded on import; version 2 files saved before the ceiling setting read as a flat ceiling, and a slope saved before the level-ceiling option reads as one rising from the wall). Autosave is local to the browser.
- Build steps machine the panels flat, pre-fit hinge plates and track profiles before the case is closed, then assemble the frame, back or rails, wall restraint, shelves and finally hang the fronts. Every fitting appears in exactly one step.

The cut list uses length × width, with the length following the specified grain axis. Uprights, backs and doors use their height as length. Track cuts are listed with the shopping items. Sheet layouts use a deterministic row-packing method with kerf, trims and allowed rotation.

## What's missing

Honest gaps a woodworker may hit today, roughly in order of how often:

- **Millimetres and centimetres only.** No inches or fractions.
- **No prices.** The shopping list gives quantities and packs, not costs.
- **One sheet material at a time** (birch plywood by default; thickness, sheet size and name are editable in Build settings). No solid timber, MDF/melamine pricing, or edge-banding length.
- **No drawers, overlay doors, face frames or plinths.** Fronts are inset hinged doors (Blum) or paired sliding doors (Hettich SlideLine 12); wall shelves use Element System Ina brackets only.
- **Equal-width bays and full-height fronts only.** Bays can differ in shelf layout but not in width; a door always covers the whole height of its bay.
- **Sloped ceilings come down toward the wall behind the furniture only.** A ceiling sloping across the width (along a gable wall) is not modelled.
- **Cases wider than one sheet** (about 2.43 m) are offered at the sheet length; build longer runs as separate cases.
- **The sheet layout is simple row packing**, good enough to count sheets but not an optimised nesting.
- **No accounts or sharing links.** Projects live in this browser; move them between devices with Export → Save project JSON and Import project JSON.
- **Not checked by a physical build.** Confirm hinge, track and bracket templates against the real fittings, and choose wall anchors for your wall.

## Construction data

- Element System Ina white variants 10928-00000/04/08/12/16/19 supply the size and rated load. Wall span, uniform design load, fixing count and permitted board overhang are planning inputs. Transfer holes from the exact bracket. Drawings show the bracket as the real part looks: a white pressed-steel strip bent to an L, tapering to rounded tips, with a stiffening rib and three holes per leg. Its drop and reach are exact; strip width and rib depth are drawing proportions only. [Bracket drawings](https://www.element-system.com/fileadmin/media/kataloge_flyer/31500-1246_Konsolen_EN.pdf) · [Variants and loads](https://element-system.com/en/product-overview/shelf-cantilever-brackets/wall-fasteners/cantilever-brackets/cantilever-bracket-ina.html)
- The hinged setup uses Blum 71B3750 with a 173H7100 zero-height cruciform plate. The width preference, full-width shelf setback and clear-access allowances are planning values. Cup and plate coordinates reference the finished parts and the manufacturer's template. [Variants](https://publications.blum.com/2022/catalogue/en/74/) · [Inset geometry](https://publications.blum.com/2026/catalogue/en/71/) · [Plate](https://publications.blum.com/2026/catalogue/en/146/) · [Hinge quantities](https://publications.blum.com/2022/catalogue/en/706/)
- SlideLine 12 set 9111010 supplies the profiles and fittings for one pair. The profile follows the dimensioned width graphic's 20 mm overlap and the 10 mm height deduction. For 18 mm leaves, track axes are 24.5 and 61.5 mm from the front. The 71 mm shelf setback includes a planning allowance behind the second lane. Runs rely on fitted side panels or mounting dividers as end stops. [Installation drawings](https://hta-diy.hettich.com/en-de/sliding-folding/slideline-bottom-running/slideline-12) · [Kit contents](https://web.hettich.com/fileadmin/media/DIY/FL_916122300_Tipp_STB_SlideLine12_Web_it.pdf)
- The default case uses full-height sides, confirmat-joined top/base and dividers, a screwed applied back or rear rails, and upper wall restraints. Fixed shelves use four corner angles and adjustable shelves use four pins. Unknown substrate fixings are listed as points to select. Confirm the substrate and fitting templates before installation.

The editor supports equal-width bays and full-height fronts. The sloped ceiling comes down toward the wall behind the furniture; a ceiling sloping across the width (along a gable wall) is not modelled yet. A case wider than one sheet (top and base over about 2.43 m) is offered at the sheet length; build longer runs as separate cases. Sliding arrangements use two-lane pairs, covering one opening, running continuously across compatible dividers, or separated by mounting partitions. Candidate search is bounded to the supported construction and shop increments. Fine adjustment, fastener template holes and anchor choice depend on the physical fittings and wall. No physical assembly was performed.

## Checks

```sh
npm run check        # typecheck, lint, unit tests and build
npm run test:browser # the editor in Chrome, desktop and phone
```

- `npm test` runs the unit tests (node:test via tsx): solver fixtures, the drawn 3D scene, the sloped ceiling, regression tests for fixed faults, and a snapshot of `solve()` for 75 intents (`tests/golden.json`; regenerate it with `UPDATE_GOLDEN=1 npm test` only when a change in output is intended).
- `npm run lint` and `npm run format` use Biome (`biome.json`). `npm run typecheck` covers `src` and `tests`.
- The browser suite uses installed Google Chrome. It exercises the editor at 1440 × 900 and a 390 × 844 phone viewport, checks real CSV and JSON downloads, and writes screenshots and an A4 PDF to `test-results/`. Solver fixtures use their specified gaps, loads, span caps and setbacks independently of the production catalogue.
- `.github/workflows/ci.yml` runs all of the above on pushes to `main` and on pull requests.

## Code layout

- `src/solver/` — the pure solver. `evaluate.ts` builds one design in phases (`wall.ts`, `carcass.ts`, `hinged.ts`, `sliding.ts`, `shelves.ts`, `stock.ts`) over a shared build context (`context.ts`); `repair.ts` searches repairs for the closest buildable options, bounded by the number of designs built; `bays.ts` and `columns.ts` choose and offer bay counts.
- `src/model.ts`, `ceiling.ts`, `catalogue.ts`, `workshop.ts`, `project.ts` — types and defaults, ceiling geometry, hardware profiles, sheet layout / purchases / build steps, and saving, loading and CSV.
- `src/app/` — the app shell: `App.tsx`, the undo history and autosave hook (`useProject.ts`), pure edit helpers (`edit.ts`), the cards under the drawing (`panels.tsx`) and an error boundary that keeps a fault in one panel from blanking the app.
- `src/view3d/` — the three.js view: geometry with real-size texture coordinates, procedural plywood materials, the scene builder and the viewport component.
- `src/Drawing.tsx`, `PlanView.tsx`, `IsoView.tsx`, `iso.ts`, `shapes.ts` — the drawn views. `Controls.tsx` and `Outputs.tsx` are the two side columns.
