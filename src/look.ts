import type { Look, Project } from './model'

/**
 * Colours and surfaces for the picture of the finished piece in its room. None of this changes a board:
 * the cut list and the shopping list stay the same whatever is picked here.
 */
export type Finish = {
  id: string
  name: string
  /** The colour itself, or the ground colour under the grain. */
  colour: string
  /** Wood shows its grain; paint is plain. `dark` and `light` are the streaks in it. */
  wood?: { dark: string; light: string; strength: number }
}
export const FINISHES: Finish[] = [
  { id: 'birch', name: 'Birch plywood', colour: '#e6c998', wood: { dark: '132,88,46', light: '255,246,222', strength: 1 } },
  { id: 'oak', name: 'Oak', colour: '#c89f6a', wood: { dark: '96,60,28', light: '240,210,160', strength: 1.5 } },
  { id: 'walnut', name: 'Walnut', colour: '#76513a', wood: { dark: '38,20,10', light: '190,140,100', strength: 1.7 } },
  { id: 'white', name: 'White', colour: '#f4f3ee' },
  { id: 'linen', name: 'Linen', colour: '#ddd3c2' },
  { id: 'sage', name: 'Sage green', colour: '#93a48d' },
  { id: 'blue', name: 'Smoke blue', colour: '#5d7486' },
  { id: 'forest', name: 'Forest green', colour: '#2f4a3e' },
  { id: 'clay', name: 'Clay', colour: '#b98268' },
  { id: 'graphite', name: 'Graphite', colour: '#3d4145' }
]
export type Paint = { id: string; name: string; colour: string }
export const WALLS: Paint[] = [
  { id: 'chalk', name: 'Chalk white', colour: '#f1eee6' },
  { id: 'sand', name: 'Sand', colour: '#e2d5bf' },
  { id: 'mist', name: 'Mist grey', colour: '#d3d7d6' },
  { id: 'green', name: 'Soft green', colour: '#c0cbb9' },
  { id: 'sky', name: 'Pale blue', colour: '#c3d1da' },
  { id: 'rose', name: 'Terracotta', colour: '#d3a892' },
  { id: 'night', name: 'Deep blue', colour: '#3c4d5f' }
]
export type Floor = Paint & { pattern: 'boards' | 'herringbone' | 'tiles' | 'concrete' | 'carpet' }
export const FLOORS: Floor[] = [
  { id: 'oak', name: 'Oak boards', colour: '#c29a6b', pattern: 'boards' },
  { id: 'herringbone', name: 'Oak herringbone', colour: '#b98e5e', pattern: 'herringbone' },
  { id: 'dark', name: 'Dark boards', colour: '#6d4b36', pattern: 'boards' },
  { id: 'tiles', name: 'Stone tiles', colour: '#cfcac0', pattern: 'tiles' },
  { id: 'concrete', name: 'Concrete', colour: '#aeadaa', pattern: 'concrete' },
  { id: 'carpet', name: 'Carpet', colour: '#b7ab9b', pattern: 'carpet' }
]
export const defaultLook: Look = { body: 'birch', front: 'birch', wall: 'chalk', floor: 'oak' }

const known = <T extends { id: string }>(list: T[], id: string | undefined, fallback: string) =>
  list.find(x => x.id === id) ?? list.find(x => x.id === fallback)!
export const finishOf = (id: string | undefined) => known(FINISHES, id, defaultLook.body)
export const wallOf = (id: string | undefined) => known(WALLS, id, defaultLook.wall)
export const floorOf = (id: string | undefined) => known(FLOORS, id, defaultLook.floor)
/** The project's look, with anything this version does not know replaced by the usual one. */
export const lookOf = (p: Pick<Project, 'look' | 'purpose'>): Look => {
  const look = { ...defaultLook, ...(p.purpose === 'clothes' && !p.look ? { front: 'linen' } : {}), ...p.look }
  return { body: finishOf(look.body).id, front: finishOf(look.front).id, wall: wallOf(look.wall).id, floor: floorOf(look.floor).id }
}
