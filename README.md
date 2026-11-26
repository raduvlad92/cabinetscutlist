# Boardform

A client-side shelf and cabinet configurator for cutting and assembling rectangular furniture at home. It opens with one 800 × 250 × 18 mm shelf and two wall brackets.

## Run locally

Requires Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 4173
```

Open http://127.0.0.1:4173/. To make a static build, run `npm run build` and serve the contents of `dist/`. The build uses relative URLs and requires no API, account or database.

## Edit and take to the workshop

- Add shelves and edit their dimensions and elevations. Preview a bookcase or cabinet before applying the conversion. Existing boards can be reused at their original dimensions.
- A framed project supports fixed and adjustable shelves, per-bay layouts, dividers, an applied back or rear bracing, inset hinged doors and paired sliding doors. Use **Build settings** for stock, joinery, item sizes, repairs, measurements and the optional Room label.
- **Closest option** shows a buildable proposal with its own cuts, hardware and assembly plan. Select an alternative to inspect it and **Use this option** to commit it. Conditional options require the indicated locks to be released.
- Select a board in the drawing or cut list to inspect it. The shopping tab includes sheet placement diagrams. Export cut and shopping CSVs or print the A4 plan. Project JSON saves versioned editable intent, including locks. Autosave is local to the browser.

The cut list uses length × width, with the length following the specified grain axis. Uprights, backs and doors use their height as length. Track cuts are listed with the shopping items. Sheet layouts use a deterministic row-packing method with kerf, trims and allowed rotation.

## Construction data

- Element System Ina white variants 10928-00000/04/08/12/16/19 supply the size and rated load. Wall span, uniform design load, fixing count and permitted board overhang are planning inputs. Transfer holes from the exact bracket. [Bracket drawings](https://www.element-system.com/fileadmin/media/kataloge_flyer/31500-1246_Konsolen_EN.pdf) · [Variants and loads](https://element-system.com/en/product-overview/shelf-cantilever-brackets/wall-fasteners/cantilever-brackets/cantilever-bracket-ina.html)
- The hinged setup uses Blum 71B3750 with a 173H7100 zero-height cruciform plate. The width preference, full-width shelf setback and clear-access allowances are planning values. Cup and plate coordinates reference the finished parts and the manufacturer's template. [Variants](https://publications.blum.com/2022/catalogue/en/74/) · [Inset geometry](https://publications.blum.com/2026/catalogue/en/71/) · [Plate](https://publications.blum.com/2026/catalogue/en/146/) · [Hinge quantities](https://publications.blum.com/2022/catalogue/en/706/)
- SlideLine 12 set 9111010 supplies the profiles and fittings for one pair. The profile follows the dimensioned width graphic's 20 mm overlap and the 10 mm height deduction. For 18 mm leaves, track axes are 24.5 and 61.5 mm from the front. The 71 mm shelf setback includes a planning allowance behind the second lane. Runs rely on fitted side panels or mounting dividers as end stops. [Installation drawings](https://hta-diy.hettich.com/en-de/sliding-folding/slideline-bottom-running/slideline-12) · [Kit contents](https://web.hettich.com/fileadmin/media/DIY/FL_916122300_Tipp_STB_SlideLine12_Web_it.pdf)
- The default case uses full-height sides, confirmat-joined top/base and dividers, a screwed applied back or rear rails, and upper wall restraints. Fixed shelves use four corner angles and adjustable shelves use four pins. Unknown substrate fixings are listed as points to select. Confirm the substrate and fitting templates before installation.

The editor supports equal-width bays and full-height fronts. Sliding arrangements use two-lane pairs, covering one opening, running continuously across compatible dividers, or separated by mounting partitions. Candidate search is bounded to the supported construction and shop increments. Fine adjustment, fastener template holes and anchor choice depend on the physical fittings and wall. No physical assembly was performed.

## Checks

```sh
npm test
npm run build
npm run test:browser
```

The browser suite uses installed Google Chrome. It exercises the editor at 1440 × 900 and a 390 × 844 phone viewport, checks real CSV and JSON downloads, and writes screenshots and an A4 PDF to `test-results/`. Solver fixtures use their specified gaps, loads, span caps and setbacks independently of the production catalogue.
