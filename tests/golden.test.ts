import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { addShelf, defaultIntent, frameProject, type Intent } from '../src/model'
import { profiles, type Profiles } from '../src/catalogue'
import { autoBays, ceilingFill, columnOptions, solve } from '../src/solver'

/**
 * Golden results for the solver. Each case is solved and compared, as serialised JSON, with the line
 * recorded for it in golden.json. Run `UPDATE_GOLDEN=1 npm test` to record new results after a
 * deliberate change in behaviour; a refactor must leave the file untouched.
 */
const file = fileURLToPath(new URL('./golden.json', import.meta.url))
const update = process.env.UPDATE_GOLDEN === '1'

type Case = { name: string; intent: Intent; profiles?: Profiles }

const wall = structuredClone(defaultIntent)
const boards = (count: number) => {
  let intent = wall
  for (let n = 1; n < count; n++) intent = addShelf(intent)
  return intent
}
const board = (id: string, y: number, width = 800, depth = 250) => ({ id, width, depth, y })
const rules = (patch: Partial<Intent['rules']>) => ({ ...wall.rules, ...patch })
const space = (patch: Partial<Intent['space']>) => ({ ...wall.space, ...patch })
const material = (patch: Partial<Intent['material']>) => ({ ...wall.material, ...patch })

/** An 800 × 1216 × 250 open case with three fixed shelves, as the app makes it from wall boards. */
const bookcase = frameProject(boards(3), 'none', false)
const hinged: Intent = { ...bookcase, doors: 'hinged' }
const sliding: Intent = { ...bookcase, doors: 'sliding', depth: 400 }
const loose = bookcase.shelves.map(s => ({ ...s, fixed: false }))

/** A slope that carries on rising into the room, and one that stops at a level ceiling. */
const rising: Intent['ceiling'] = { slope: 'back', height: 1000, from: 0, angle: 40, gap: 10, beyond: 'rising' }
const level: Intent['ceiling'] = { slope: 'back', height: 1900, from: 300, angle: 35, gap: 10, beyond: 'level' }

/** The hardware profiles the solver tests use: narrower hinged leaves and a simpler sliding kit. */
const fixture: Profiles = {
  ...profiles,
  hinge: { ...profiles.hinge, maxWidth: 500 },
  slide: { ...profiles.slide, minLeafWidth: 120, axesFollowThickness: false, end: 2, overlap: 30, drop: 10, setback: 60 }
}

const cases: Case[] = [
  // Wall shelves.
  { name: 'wall: one board', intent: wall },
  { name: 'wall: three boards', intent: boards(3) },
  { name: 'wall: ten boards', intent: boards(10) },
  { name: 'wall: long board with extra brackets', intent: { ...wall, shelves: [board('S01', 1200, 2000, 300)] } },
  {
    name: 'wall: boards of several depths on a timber wall',
    intent: {
      ...wall,
      rules: rules({ substrate: 'timber' }),
      shelves: [board('S01', 900, 600, 150), board('S02', 1300, 800, 250), board('S03', 1800, 1000, 350)]
    }
  },
  { name: 'wall: two boards collide', intent: { ...wall, shelves: [board('S01', 1200), board('S02', 1300)] } },
  {
    name: 'wall: several boards collide',
    intent: {
      ...wall,
      shelves: [board('S01', 1200), board('S02', 1300), board('S03', 1400), board('S04', 2200)]
    }
  },
  { name: 'wall: board over the available width', intent: { ...boards(2), space: space({ width: 600 }) } },
  {
    name: 'wall: board over the available width, width locked',
    intent: {
      ...boards(2),
      space: space({ width: 600 }),
      locks: ['width']
    }
  },
  { name: 'wall: board longer than a sheet', intent: { ...wall, shelves: [board('S01', 1200, 2600)] } },
  { name: 'wall: boards above a sloped ceiling', intent: { ...boards(3), ceiling: { ...rising, height: 1700 } } },
  { name: 'wall: board too shallow and too low', intent: { ...wall, shelves: [board('S01', 50, 800, 60)] } },
  { name: 'wall: load beyond the brackets', intent: { ...wall, rules: rules({ load: 2000 }) } },
  { name: 'wall: no boards', intent: { ...wall, shelves: [] } },

  // Open bookcases, 400 to 3000 wide.
  { name: 'open bookcase 400 wide', intent: { ...bookcase, width: 400 } },
  { name: 'open bookcase 800 wide', intent: bookcase },
  { name: 'open bookcase 1200 wide', intent: { ...bookcase, width: 1200 } },
  { name: 'open bookcase 1800 wide', intent: { ...bookcase, width: 1800 } },
  { name: 'open bookcase 2400 wide', intent: { ...bookcase, width: 2400 } },
  { name: 'open bookcase 3000 wide', intent: { ...bookcase, width: 3000 } },

  // Hinged fronts, 400 to 2400 wide.
  { name: 'hinged 400 wide', intent: { ...hinged, width: 400 } },
  { name: 'hinged 800 wide', intent: hinged },
  { name: 'hinged 1200 wide', intent: { ...hinged, width: 1200 } },
  { name: 'hinged 1800 wide', intent: { ...hinged, width: 1800 } },
  { name: 'hinged 2400 wide', intent: { ...hinged, width: 2400 } },
  { name: 'hinged pairs meeting on a divider', intent: { ...hinged, width: 1600, leaves: 2 } },
  { name: 'hinged single leaves hung on the right', intent: { ...hinged, width: 1000, leaves: 1, handing: 'right' } },
  { name: 'hinged with little swing room', intent: { ...hinged, width: 1200, space: space({ swing: 350 }) } },
  { name: 'hinged front on one bay of three', intent: { ...hinged, width: 2000, scope: 1 } },

  // Sliding fronts, 400 to 2400 wide.
  { name: 'sliding 400 wide', intent: { ...sliding, width: 400 } },
  { name: 'sliding 800 wide', intent: sliding },
  { name: 'sliding 1200 wide', intent: { ...sliding, width: 1200 } },
  { name: 'sliding 1800 wide', intent: { ...sliding, width: 1800 } },
  { name: 'sliding 2400 wide', intent: { ...sliding, width: 2400 } },
  { name: 'sliding 1800 wide on separate tracks', intent: { ...sliding, width: 1800, slidingMount: 'partitioned' } },
  { name: 'sliding 2400 wide on one track', intent: { ...sliding, width: 2400, slidingMount: 'continuous' } },
  { name: 'sliding front on one bay of two', intent: { ...sliding, width: 1700, scope: 0 } },
  { name: 'sliding leaves too heavy', intent: { ...sliding, width: 1900, height: 2400, bays: 2, bayMode: 'set' } },
  { name: 'sliding leaves parked over the opening', intent: { ...sliding, rules: rules({ access: 450 }) } },

  // Back panel on and off.
  { name: 'open bookcase with a back', intent: { ...bookcase, back: true } },
  { name: 'hinged 1200 wide with a back', intent: { ...hinged, width: 1200, back: true } },
  { name: 'back wider and taller than a sheet', intent: { ...bookcase, width: 1300, height: 2000, back: true } },
  { name: 'open back braced to the wall', intent: { ...bookcase, rules: rules({ brace: 'wall' }) } },

  // Sloped ceilings in both shapes.
  { name: 'rising slope: the whole top slopes', intent: { ...bookcase, depth: 400, height: 2000, ceiling: rising } },
  {
    name: 'rising slope: level strip, sloped panel and a back',
    intent: {
      ...bookcase,
      depth: 400,
      height: 1200,
      back: true,
      ceiling: rising
    }
  },
  {
    name: 'level ceiling beyond the slope, three bays',
    intent: {
      ...bookcase,
      width: 2000,
      depth: 400,
      height: 2200,
      ceiling: level
    }
  },
  {
    name: 'level ceiling lower than the case',
    intent: {
      ...bookcase,
      depth: 400,
      height: 2200,
      ceiling: { ...level, from: 0 }
    }
  },
  { name: 'ceiling clears the case', intent: { ...bookcase, ceiling: { ...rising, height: 2400 } } },
  {
    name: 'slope too low for the top shelf',
    intent: {
      ...bookcase,
      depth: 400,
      height: 2000,
      ceiling: { ...rising, height: 700 }
    }
  },
  { name: 'hinged under a rising slope', intent: { ...hinged, depth: 400, height: 2000, ceiling: rising } },
  { name: 'sliding under a rising slope', intent: { ...sliding, height: 2000, ceiling: rising } },
  {
    name: 'sliding under a level ceiling beyond the slope, two bays',
    intent: {
      ...sliding,
      width: 1700,
      height: 2200,
      ceiling: level
    }
  },

  // Locks and priorities.
  { name: 'too wide for the room', intent: { ...bookcase, width: 1200, space: space({ width: 1000 }) } },
  {
    name: 'too wide for the room, width locked',
    intent: {
      ...bookcase,
      width: 1200,
      space: space({ width: 1000 }),
      locks: ['width']
    }
  },
  {
    name: 'too tall for the room, height first',
    intent: {
      ...hinged,
      height: 2300,
      space: space({ height: 2000 }),
      priority: 'height'
    }
  },
  {
    name: 'sliding too wide for one track, bays locked',
    intent: {
      ...sliding,
      width: 2400,
      bays: 1,
      bayMode: 'set',
      locks: ['bays'],
      priority: 'doors'
    }
  },
  {
    name: 'sliding too wide for one track, width, bays and doors locked',
    intent: {
      ...sliding,
      width: 2400,
      slidingMount: 'continuous',
      locks: ['width', 'bays', 'doors']
    }
  },
  {
    name: 'too tall for a sheet, bays first, width and depth locked',
    intent: {
      ...hinged,
      width: 1200,
      height: 2600,
      locks: ['width', 'depth'],
      priority: 'bays'
    }
  },

  // Rules per bay.
  {
    name: 'bay rules: a shelf left out and shelves moved',
    intent: {
      ...bookcase,
      width: 1700,
      bayRules: { 0: { omit: ['S02'] }, 1: { positions: { S01: 400, S03: 1000 } } }
    }
  },
  {
    name: 'bay rules: target levels and automatic levels',
    intent: {
      ...bookcase,
      width: 1700,
      height: 1800,
      bayRules: { 0: { mode: 'target', levels: 4 }, 1: { mode: 'auto', itemHeight: 250 } }
    }
  },
  {
    name: 'bay rules: more target levels than fit',
    intent: {
      ...bookcase,
      width: 1700,
      rules: rules({ itemHeight: 200 }),
      bayRules: { 1: { mode: 'target', levels: 9 } }
    }
  },
  {
    name: 'target levels beyond the case',
    intent: {
      ...bookcase,
      mode: 'target',
      levels: 8,
      rules: rules({ itemHeight: 220, hand: 30 })
    }
  },

  // Pin grid.
  { name: 'pin grid: loose shelves off the grid', intent: { ...bookcase, shelves: loose, rules: rules({ grid: 32 }) } },
  {
    name: 'pin grid: automatic levels',
    intent: {
      ...bookcase,
      height: 1800,
      shelves: loose,
      mode: 'auto',
      rules: rules({ grid: 32, itemHeight: 250, hand: 30 })
    }
  },

  // Requests that need repairs.
  {
    name: 'shelf above the case',
    intent: {
      ...bookcase,
      shelves: [...bookcase.shelves, { id: 'S04', width: 800, depth: 250, y: 1500, fixed: true }]
    }
  },
  { name: 'short hinged case 240 high', intent: { ...hinged, height: 240, shelves: [] } },
  { name: 'door scope beyond the bay count', intent: { ...hinged, width: 1200, scope: 3 } },
  { name: 'bay count that is not whole', intent: { ...bookcase, width: 1700, bays: 2.5, bayMode: 'set' } },
  {
    name: 'usable depth and access rules',
    intent: {
      ...hinged,
      width: 500,
      rules: rules({ itemDepth: 240, access: 460 })
    }
  },
  { name: 'boards too thick for the fittings', intent: { ...hinged, material: material({ thickness: 28 }) } },
  { name: 'build settings out of range', intent: { ...bookcase, material: material({ thickness: 0 }) } },

  // Reused boards, edge banding and other hardware profiles.
  { name: 'reused wall boards behind hinged fronts', intent: frameProject(boards(2), 'hinged', true), profiles: fixture },
  { name: 'reused wall boards in a wider case', intent: { ...frameProject(boards(2), 'none', true), width: 900 } },
  {
    name: 'edge banded sliding case, other profiles',
    intent: {
      ...sliding,
      width: 1000,
      back: true,
      material: material({ edge: 2 })
    },
    profiles: fixture
  },
  {
    name: 'tall hinged case in board without grain',
    intent: {
      ...hinged,
      width: 1000,
      height: 2300,
      back: true,
      material: material({ grain: false, edge: 1 })
    }
  }
]

/** One case as the line recorded for it: the solved result and what the helper exports say about it. */
function record({ intent, profiles: custom }: Case): string {
  const solved = solve(intent, custom)
  const isCase = intent.form === 'case'
  return JSON.stringify({
    solve: solved,
    autoBays: isCase ? autoBays(intent, custom) : null,
    ceilingFill: isCase ? ceilingFill(intent, custom) : null,
    columnOptions: isCase ? columnOptions(intent, solved.requested, custom) : null
  })
}

/** Where two JSON values first differ, as a path with both values. */
function firstDifference(expected: unknown, actual: unknown, path = '$'): string | null {
  if (Object.is(expected, actual)) return null
  const nested = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
  if (!nested(expected) || !nested(actual) || Array.isArray(expected) !== Array.isArray(actual)) {
    return path + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)
  }
  const expectedKeys = Object.keys(expected),
    actualKeys = Object.keys(actual)
  for (const key of expectedKeys) {
    if (!(key in actual)) return path + '.' + key + ': missing, expected ' + JSON.stringify(expected[key])
    const difference = firstDifference(expected[key], actual[key], path + '.' + key)
    if (difference) return difference
  }
  const extra = actualKeys.find(key => !(key in expected))
  if (extra !== undefined) return path + '.' + extra + ': unexpected ' + JSON.stringify(actual[extra])
  if (expectedKeys.join() !== actualKeys.join()) return path + ': keys in a different order'
  return null
}

const golden: Record<string, unknown> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
const recorded = new Map<string, string>()

test('golden cases have distinct names and match the recorded list', () => {
  const names = cases.map(c => c.name)
  assert.equal(new Set(names).size, names.length)
  if (!update) assert.deepEqual(Object.keys(golden), names, 'Run UPDATE_GOLDEN=1 npm test to record the cases.')
})

for (const item of cases) {
  test('golden: ' + item.name, () => {
    const line = record(item)
    recorded.set(item.name, line)
    if (update) return
    assert.ok(item.name in golden, 'No golden result recorded. Run UPDATE_GOLDEN=1 npm test.')
    if (line === JSON.stringify(golden[item.name])) return
    assert.fail('Solver output changed. ' + firstDifference(golden[item.name], JSON.parse(line)))
  })
}

after(() => {
  if (!update || recorded.size !== cases.length) return
  // One case per line, so a change shows up as one changed line per affected case.
  const lines = cases.map(c => JSON.stringify(c.name) + ': ' + recorded.get(c.name))
  writeFileSync(file, '{\n' + lines.join(',\n') + '\n}\n')
})
