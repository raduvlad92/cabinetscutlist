# The walk: a simple test a cheap model can do

A walk is a first-time visitor's trip through the live site, done by a cheap AI model (or a person) instead of a script. The scripted tests in this folder prove that known flows still work; the walk finds what nobody thought to script: a button that does nothing, a word that makes no sense, a screen with no way back.

The tester never writes browser code. They write a short list of steps in plain words, `scripts/walk.mjs` runs them in headless Chrome with a fresh profile, and prints what happened after each step.

## Run it

```sh
node scripts/walk.mjs steps.txt out/            # desktop, 1440 × 900, against the live site
node scripts/walk.mjs steps.txt out/ --phone    # phone, 390 × 844
node scripts/walk.mjs steps.txt out/ --base http://127.0.0.1:4173   # a local build
```

On the owner's Mac, run it through the heavy-job slot: `~/.t3/projects/projectmanager/scripts/heavy_slot.sh "cabinetscutlist walk" -- node scripts/walk.mjs …`.

One step per line:

```
goto /
see Boardform home
click Vinyl records
fill Width you have = 1400
click Create this plan
see Room for
shot plan-created
click Next: cut list
click Start building
click Done, next
click Boardform home
list
```

- `goto /path` opens an address. `click Name` clicks the button, link or text with that name; when a full-screen page (dialog) is open it looks there first. `fill Label = value` types into a field. `press Escape` presses a key.
- `see Text` says whether something is on screen and how big it is, and scrolls to it, so a `shot` on the next line shows it. `list` prints every heading, button, link and field on screen: use it whenever you do not know what to click next. `shot name` saves a screenshot to look at.
- `back`, `reload` and `wait 500` do what they say.
- A step that fails does not stop the walk. The end of the output lists script errors, failed requests and sideways scrolling the browser saw.

## What to walk

Act as someone who has never built furniture and has never seen this site. Do each trip at desktop size and at phone size.

1. **Home screen.** Is it clear in five seconds what the site does and what to press first? Is the Boardform logo on screen? `list` the page and click every button on the start screen: the seven things to store, the three kinds of fronts, the six examples.
2. **A plan for a real need.** For example: a record shelf for a space 1400 mm wide and 1500 mm tall. Does the result say how many records fit? Does the plan open in step 1, Design, as a picture of a room? Is "Room for" shown beside "Next: cut list", and under the drawing in step 2?
3. **A wardrobe in your own room.** Pick Clothes, "Around a column", and create it. In step 1 open **Room**: add a radiator and a power outlet, and for each try both answers to "What should the furniture do?". Does the card say what will be built? Add a window or a room door where the wardrobe stands: does the red card offer buttons that solve it? Open the doors: do you see the clothes and the openings? Try the tabs Size, Inside, Look and Strength (pull it over). Then "Next: cut list": are the lift-out panel and the openings in the cut list and the build steps?
4. **Build pack.** Open it. Is there a time, a level, tools, shelf strength, cuts and a cost section? Click the logo: are you back on the start screen with no page stuck open?
5. **Build mode.** Start building, tick two steps, `reload`, start building again: is your place kept? Click the logo: are you home?
6. **Plan pages.** Open `/bookcase-plans/` and `/record-shelf-plans/`. Is there a drawing, a cut list and a button into the planner? Click one of the other sizes: does the planner open at that size? Go back to the page and click the logo: are you in the planner's home?
7. **A wrong address.** Open `/no-such-page`. Is there a way home? Does the logo take you there?
8. **Try to break it.** Sizes of 0, 99999 and letters; an empty field; Undo and Redo; the Export menu; the mm/cm switch; pressing Escape in a full-screen page.
9. **The editor's words.** Make a plan, go to step 2, Cut list and build, then `list` the Configure panel: sizes, Structure, Shelves, the fold-out for one bay, Doors with each style, and Build settings with every part open. Write down each label a first-timer would not understand and whether a plain line next to it explains it. Does the counter beside Shelves agree with the summary under the drawing? Type a width back to a round number (1400): are you offered a width where every board is a whole millimetre?

## What to report

Keep it under 40 lines:

- One line per trip: worked or not, and the exact step that failed with what the driver printed.
- Anything on a screenshot that is cut off, overlapping, too small to read or tap, or off the edge.
- Every word or number a first-timer would not understand.
- The browser problems listed at the end of each run.

Say what you saw, not what you expected. If a step failed because of how you wrote it (a wrong name), fix the step and run again before reporting.
