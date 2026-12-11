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

## Start from what it will hold

The start screen asks one question: **What will it hold?** Pick books, vinyl records, shoes, A4 files, jars and tins, or "something else" with the size of your largest item, then give the width and height you have and choose open shelves, hinged doors or sliding doors. Boardform sizes the case for it:

- **Levels fit the thing.** Each level is as tall as the item plus room for a hand (270 mm clear for books, 335 mm for LPs), and the case is as deep as the item plus the back and any doors.
- **Bays follow the weight.** Records weigh about 60 kg a metre, so no record shelf spans more than 650 mm; shoes weigh 10 kg a metre and may span 850 mm. The width is split into the fewest equal bays that keep every shelf under its span.
- **It counts what fits.** "3 levels in each of 2 bays, room for about 630 records" is shown before the plan is created, stays in the summary under the drawing ("Room for") and follows every later change of size.
- **Boards come out in whole millimetres.** A width that would divide into bays of 440.667 mm is made a millimetre or two narrower instead, and the start screen says so ("2 mm narrower than your space, so every board measures a whole millimetre").
- **It says when the plan will not fit.** An item taller than the room gives the smallest case that can be built, with a warning that it is larger than the space given. A size outside 300 to 2400 mm shows no plan at all.

The plan opens as an ordinary project, so everything below still applies. The needs, their sizes and weights are in `src/needs.ts`. A link such as `/#for=records` opens the start screen on that need, and `/#for=records&w=1400&h=1500` on that size too.

The logo in the top bar is the way home from anywhere: it closes the build pack or build mode and opens the start screen over the project, which is left as it is. The logo on the plan pages and on the not-found page leads to the same start screen (`/#home`).

A case made for records, shoes, files or jars is labelled Open shelving, not Open bookcase. The summary under the drawing counts levels per bay when the bays match ("3 levels, in each of 3 bays").

## Edit and take to the workshop

- **Whole millimetres.** When a width leaves boards at a fraction of a millimetre (three bays in 1400 mm give 442.667), the editor offers the nearest narrower width where every board is a whole number, in one click.
- Add shelves and edit their dimensions, elevations and the spacing above the shelf below. Drag a shelf in the front or side view, or focus it and use the arrow keys (Shift for 10 mm); a whole drag is one undo step. Preview a bookcase or cabinet before applying the conversion: the preview lists the panels, supports and door fittings it adds, the brackets and wall fixings it replaces, and each board's new size and relative elevation. Existing boards can be reused at their original dimensions.
- **Bays** default to Auto: the solver picks the fewest bays that keep each clear shelf span, sliding run and hinged opening within its limits, and explains every added partition. Typing a count, using the divider buttons or locking the count makes it an explicit request; a conflict then becomes a **Closest option**.
- **Split into columns**: when a column is wide enough to become two of at least 350 mm, or when paired doors would meet on a shared divider, a card lists column counts, each solved in full with its column width, doors and shelves. The suggestion is the fewest columns of 350–650 mm whose doors do not meet. Choosing one sets the bay count (undoable).
- **Doors across columns**: single leaves hinge on the outer side of their half of the case by default (Mirrored), so neighbouring doors open apart. Leaves hinged on both faces of one divider are checked in plan, pulls included: the note gives the angle at which they meet when opened together, and the open drawings stop them there.
- **What it stands on** (Configure → What it stands on): **Floor**, **Plinth** or **Legs**. Carpenters level a separate base first and set the case on it, because floors are seldom level and a case standing on a hump twists until its doors no longer line up. **Plinth** adds a ladder frame cut from the same sheet: a front rail set back for toes (25 mm by default, as on furniture), a back rail that stops 13 mm short of the case back so a wall that is not flat at the floor does not push the case out, and a cross rail under each side and divider so every upright bears straight down. The build steps have you screw it together, shim it level along both rails, across every cross rail and corner to corner, and only then lift the case on and screw down through its base. **Legs** puts adjustable cabinet legs under each side and divider, front and back, with a kick board 45 mm back that clips to the front legs and is scribed to the floor last. Either way the overall height includes the base (100 mm by default, 50–250 mm), the plinth height starts the chain of heights in the front and side drawings, and shelves placed by hand move up with the case so every level keeps its height. The shopping list adds shims and 40 mm screws, or legs and clips; the build pack adds the time to level it and the words plinth, shim, kick board and scribe.
- **Tilt-up check.** A case is assembled lying on its back, and standing it up sweeps its diagonal through the room. Where the room height is known (Build settings → Measured space, or a level ceiling), a case that would catch the ceiling says so and how tall a plinth would let it stand up, since the case itself is then shorter. Without a room height, a case more than 2250 mm corner to corner says in its build step what headroom it needs.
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

## Build pack

The cut list answers "what do I cut?". The build pack answers what a first-timer asks next: how long will this take, can I do it, what do I need, will it hold, what will it cost, and what if I own no saw. A summary card under the drawing (time, level, weight, cuts) opens it as a full-screen page; **Build pack** in the cut list and shopping column opens it too.

- **Time and level.** A time for a careful first build, split into phases (cutting, edges, drilling, assembly, levelling the base, wall, fronts), and a level from First project to Advanced with the reasons behind it. The hardest job in the build sets the level.
- **Who cuts the boards?** Choose **I cut them** or **The store does**. With the store cutting, the saw leaves the tool list, the time drops, and a plain-text cutting order (boards merged by size, with grain and saw sizes) is ready to copy or print for the counter. Angled edges are listed as cuts to finish at home.
- **Cuts in order.** Each sheet is drawn with every cut numbered in the order it is made: trim two edges square, rip the strips, crosscut each strip into boards, then narrow any board that shares a wider strip. The steps under each sheet say the same in words. Offcuts worth keeping are drawn with their sizes, and the pack says how many more shelves they would make.
- **Tools.** A checklist worked out from the hardware in the design (a 35 mm Forstner bit only when there are cup hinges, a hacksaw only for sliding tracks, and so on). Tick what you own and the rest is the list to borrow or buy; ticks are remembered in this browser.
- **Shelf strength.** For each shelf, the evenly spread load it carries with sag kept to 1 mm in 300 mm after years of use, set against a full row of what the project is for (records at 60 kg per metre, files at 35, jars at 40, shoes at 10; books at 30 kg per metre when the project does not say). A shelf that would sag under books gets the longest span that would not. Wall shelves are also checked for overhang beyond the brackets and against the bracket rating.
- **Cost.** Type the price of one sheet, pack or piece once; prices and the currency symbol are kept in this browser and reused in every project.
- **Labels.** One printable label per board with its ID, name, finished size, the sheet and strip it comes from, and a small drawing with that board picked out. **Print labels** and **Print cutting sheet** make A4 pages.
- **Workshop words.** The terms this plan uses (rip, crosscut, kerf, confirmat, shelf pin, leaf, sag and the board names), each in one plain sentence. Only the words that apply to the design are listed.
- **Share link.** **Copy share link** (also under Export) puts the whole project in a link; nothing is uploaded. Opening one replaces the open project as a single undo step and saves it in that browser.

The times, the stiffness of each board material and the book load are planning values, written out in `src/buildpack.ts` (`pace`, `stockFor`, `BOOKS`, `SAG`). They are estimates to plan with, not measurements of a real build.

## Build mode

**Start building** (on the build pack card, in the pack and above the build steps) turns the plan into one screen per job, made for a phone propped up on the bench:

- **One job per screen, in the order the work is done.** Before you start (tools on the bench, things bought), one screen per sheet with its numbered cuts (or one to collect and check the boards when the store cuts them), any angled edges, then each build step with its drawing, the boards and the fittings it uses, and a last screen when it is built.
- **Big buttons.** "Done, next" ticks the job and moves on; the list of all steps jumps anywhere.
- **Your place is kept.** Ticks are saved in the browser against the boards of this design, so closing the page or locking the phone loses nothing, and a changed design starts a new list. A reload in the same tab comes straight back into build mode.
- **Keep screen on** holds the screen awake while you work, where the browser allows it.
- **Continue on your phone.** On a wide screen the first step shows a QR code. Scanning it opens the same plan on the phone, straight in build mode. The plan travels inside the code (a share link ending in `&build`); nothing is uploaded. The code carries a short form of the link (`#p=c…`: only what differs from a fixed starting project), which keeps it to about 65 squares a side so a phone reads it from further away.

## Plan pages

The build writes five static pages for people searching for plans: `/bookcase-plans/`, `/record-shelf-plans/`, `/shoe-rack-plans/`, `/file-shelf-plans/` and `/pantry-shelf-plans/`, with `sitemap.xml` and `robots.txt`. Each shows a worked example (drawing, cut list, shopping list, build steps, weight, time, what a shelf carries), the reasons for its sizes, and the same piece in three other sizes that open in the planner at that size. Every figure is worked out by the solver at build time (`src/site/pages.ts`, written into `dist` by `scripts/pages.ts`), so a page cannot promise a board the planner would not draw. The app's footer links to them.

## What's missing

Honest gaps a woodworker may hit today, roughly in order of how often:

- **Millimetres and centimetres only.** No inches or fractions.
- **No price catalogue.** The build pack totals the prices you type in; it does not look up shop prices.
- **One sheet material at a time** (birch plywood by default; thickness, sheet size and name are editable in Build settings). No solid timber. The build pack reads the stiffness for the strength check from the material's name, and falls back to chipboard, the weakest, for a name it does not know.
- **Time, level, shelf strength and the counts of what fits are estimates** from planning values (a book 28 mm wide, an LP 4.5 mm, a pair of shoes 230 mm), not from timed or loaded builds.
- **A plan from the start screen can be larger than the room you gave** at the smallest sizes: a case is never lower than one level of the item, and narrow sliding doors need a minimum width. The start screen says when the plan was resized.
- **Build mode progress stays on one device.** The phone code carries the plan, not the ticks.
- **No drawers, overlay doors or face frames.** A plinth's ends are flush with the case sides: on a free-standing case some makers recess them too, which is not offered. Scribe strips against an uneven wall are not drawn. Fronts are inset hinged doors (Blum) or paired sliding doors (Hettich SlideLine 12); wall shelves use Element System Ina brackets only.
- **Equal-width bays and full-height fronts only.** Bays can differ in shelf layout but not in width; a door always covers the whole height of its bay.
- **Sloped ceilings come down toward the wall behind the furniture only.** A ceiling sloping across the width (along a gable wall) is not modelled.
- **Cases wider than one sheet** (about 2.43 m) are offered at the sheet length; build longer runs as separate cases.
- **The sheet layout is simple row packing**, good enough to count sheets but not an optimised nesting.
- **No accounts.** Projects live in this browser; move one to another device or person with a share link or Export → Save project file.
- **Not checked by a physical build.** Confirm hinge, track and bracket templates against the real fittings, and choose wall anchors for your wall.

## Construction data

- Element System Ina white variants 10928-00000/04/08/12/16/19 supply the size and rated load. Wall span, uniform design load, fixing count and permitted board overhang are planning inputs. Transfer holes from the exact bracket. Drawings show the bracket as the real part looks: a white pressed-steel strip bent to an L, tapering to rounded tips, with a stiffening rib and three holes per leg. Its drop and reach are exact; strip width and rib depth are drawing proportions only. [Bracket drawings](https://www.element-system.com/fileadmin/media/kataloge_flyer/31500-1246_Konsolen_EN.pdf) · [Variants and loads](https://element-system.com/en/product-overview/shelf-cantilever-brackets/wall-fasteners/cantilever-brackets/cantilever-bracket-ina.html)
- The hinged setup uses Blum 71B3750 with a 173H7100 zero-height cruciform plate. The width preference, full-width shelf setback and clear-access allowances are planning values. Cup and plate coordinates reference the finished parts and the manufacturer's template. [Variants](https://publications.blum.com/2022/catalogue/en/74/) · [Inset geometry](https://publications.blum.com/2026/catalogue/en/71/) · [Plate](https://publications.blum.com/2026/catalogue/en/146/) · [Hinge quantities](https://publications.blum.com/2022/catalogue/en/706/)
- SlideLine 12 set 9111010 supplies the profiles and fittings for one pair. The profile follows the dimensioned width graphic's 20 mm overlap and the 10 mm height deduction. For 18 mm leaves, track axes are 24.5 and 61.5 mm from the front. The 71 mm shelf setback includes a planning allowance behind the second lane. Runs rely on fitted side panels or mounting dividers as end stops. [Installation drawings](https://hta-diy.hettich.com/en-de/sliding-folding/slideline-bottom-running/slideline-12) · [Kit contents](https://web.hettich.com/fileadmin/media/DIY/FL_916122300_Tipp_STB_SlideLine12_Web_it.pdf)
- The plinth is a ladder frame of 18 mm strips joined with two confirmats at each end of every cross rail, levelled with plastic shims (two under each cross rail) and fixed to the case with Ø4 × 40 screws through the base about every 300 mm. Legs are generic adjustable cabinet legs set to the base height, four plate screws each, one kick board clip per front leg. Sources for the practice: a separate levelled base, its height and setbacks ([WOODWEB, building separate kicks](https://woodweb.com/knowledge_base/Building_Separate_Kicks.html); [This Old House, built-in on a shimmed base](https://www.thisoldhouse.com/furniture/how-to-make-a-built-in-bookcase-with-ikea-shelves); [This Old House, bookcase with a recessed kickplate](https://www.thisoldhouse.com/furniture/how-to-build-a-bookcase)); a base shallower than the case ([Fine Woodworking, Built-ins That Fit Like a Glove](https://www.finewoodworking.com/2012/09/27/built-ins-that-fit-like-a-glove)); legs and a clip-on plinth about 45 mm back ([DIY Kitchens](https://advice.diy-kitchens.com/customer-questions/adjust-unit-legs-attach-plinth/)); tilt-up clearance ([WOODWEB, tall cabinet calculations](https://woodweb.com/knowledge_base/Tall_Cabinet_Calculations_For_Ceiling_Clearance.html)); scribing a kick to the floor ([Fine Homebuilding, Perfect Scribing](https://finehomebuilding.com/?p=495311)); circular saw good face down ([Bob Vila, cutting plywood](https://www.bobvila.com/articles/cutting-plywood/)); finishing before installation ([Fine Woodworking, Built-In Basics](https://www.finewoodworking.com/2003/12/01/built-in-basics)).
- The default case uses full-height sides, confirmat-joined top/base and dividers, a screwed applied back or rear rails, and upper wall restraints. Fixed shelves use four corner angles and adjustable shelves use four pins. Unknown substrate fixings are listed as points to select. Confirm the substrate and fitting templates before installation.

The editor supports equal-width bays and full-height fronts. The sloped ceiling comes down toward the wall behind the furniture; a ceiling sloping across the width (along a gable wall) is not modelled yet. A case wider than one sheet (top and base over about 2.43 m) is offered at the sheet length; build longer runs as separate cases. Sliding arrangements use two-lane pairs, covering one opening, running continuously across compatible dividers, or separated by mounting partitions. Candidate search is bounded to the supported construction and shop increments. Fine adjustment, fastener template holes and anchor choice depend on the physical fittings and wall. No physical assembly was performed.

## Checks

```sh
npm run check        # typecheck, lint, unit tests and build (the build also writes the plan pages)
npm run test:browser # the editor in Chrome, desktop and phone
```

- `npm test` runs the unit tests (node:test via tsx): solver fixtures, the drawn 3D scene, the sloped ceiling, the build pack, the needs (every size from 300 to 2400 mm can be built, measured and loaded), the plan pages, regression tests for fixed faults, and a snapshot of `solve()` for 75 intents (`tests/golden.json`; regenerate it with `UPDATE_GOLDEN=1 npm test` only when a change in output is intended).
- `npm run lint` and `npm run format` use Biome (`biome.json`). `npm run typecheck` covers `src` and `tests`.
- The browser suite uses installed Google Chrome. It exercises the editor at 1440 × 900 and a 390 × 844 phone viewport, checks real CSV and JSON downloads, and writes screenshots and an A4 PDF to `test-results/`. Solver fixtures use their specified gaps, loads, span caps and setbacks independently of the production catalogue.
- `tests/journey.spec.ts` is the first-time builder's way through: a plan from what it will hold, build mode with its place kept across a reload, the phone link, the logo leading home from the editor, the build pack, build mode, the plan pages and the not-found page, and a smoke test that presses every button on the start screen. The plan-page test needs the built site, so it runs with `CI=1` or against `BOARDFORM_TEST_URL`.
- **The walk** (`tests/WALK.md`) is a test for a cheap AI model or a person: act as a first-time visitor on the live site, write the steps in plain words (`click Vinyl records`, `see Room for`, `shot plan`), and `node scripts/walk.mjs steps.txt out/ [--phone]` runs them in headless Chrome and prints what happened after each one. It finds what nobody thought to script: a tag that calls a record shelf a bookcase, a plan larger than the room with no warning, a logo that does not lead home.
- `.github/workflows/ci.yml` runs all of the above on pushes to `main` and on pull requests.

## Code layout

- `src/solver/` — the pure solver. `evaluate.ts` builds one design in phases (`wall.ts`, `carcass.ts`, `hinged.ts`, `sliding.ts`, `shelves.ts`, `stock.ts`) over a shared build context (`context.ts`); `repair.ts` searches repairs for the closest buildable options, bounded by the number of designs built; `bays.ts` and `columns.ts` choose and offer bay counts.
- `src/model.ts`, `ceiling.ts`, `catalogue.ts`, `workshop.ts`, `project.ts` — types and defaults, ceiling geometry, hardware profiles, sheet layout / purchases / build steps, and saving, loading, share links and CSV.
- `src/buildpack.ts` — the pure build-pack engine, read from a solved design: cut sequence and offcuts, cutting order, tools, time, level, weights and shelf strength. `src/pack/` holds its page (`BuildPack.tsx`), build mode (`BuildMode.tsx`), the phone code (`PhoneLink.tsx`), the numbered sheets, labels and printouts (`sheets.tsx`) and the prices, tools and cutting choice kept in the browser (`prefs.ts`).
- `src/needs.ts` — what a case is for: the item sizes, weights and spans behind the start screen, the plan made for a need, and the count of what fits. `src/site/pages.ts` renders the plan pages from the same data; `scripts/pages.ts` writes them into the build, and `scripts/walk.mjs` is the browser driver for the walk.
- `src/app/` — the app shell: `App.tsx`, the start screen (`Welcome.tsx`), the logo that leads home (`Brand.tsx`), the undo history and autosave hook (`useProject.ts`), pure edit helpers (`edit.ts`), the cards under the drawing (`panels.tsx`) and an error boundary that keeps a fault in one panel from blanking the app.
- `src/view3d/` — the three.js view: geometry with real-size texture coordinates, procedural plywood materials, the scene builder and the viewport component.
- `src/Drawing.tsx`, `PlanView.tsx`, `IsoView.tsx`, `iso.ts`, `shapes.ts` — the drawn views. `Controls.tsx` and `Outputs.tsx` are the two side columns.
