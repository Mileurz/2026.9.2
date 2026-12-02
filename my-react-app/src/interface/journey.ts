import type { CameraLook } from '../components/CameraRig'
import { valleyAxis } from '../simulation/Valley'

export type GameTab = 'valley' | 'colony' | 'water' | 'village' | 'journal' | 'guide'
export type GuideId = 'river' | 'beaver' | 'collect' | 'dam' | 'rain' | 'village' | 'journal'
export type Phase = 'cover' | 'tour' | 'place' | 'live'

export const GUIDE_STEPS: { id: GuideId; title: string; body: string; done: string; action: string }[] = [
  {
    id: 'river',
    title: 'Find the river',
    body: 'The bed falls from the headwaters toward the village. When you are ready, put a beaver on the bank.',
    done: 'You can see which way the river runs.',
    action: 'Meet a beaver',
  },
  {
    id: 'beaver',
    title: 'Introduce your first beaver',
    body: 'Click dry ground beside the river. The marker shows where they will stand.',
    done: 'Your beaver is on the bank. Time stays paused until you press Play.',
    action: 'Choose a bank',
  },
  {
    id: 'collect',
    title: 'Follow the first collection trip',
    body: 'Watch for a tree they chew, a branch in their teeth, and the path back toward the dam.',
    done: 'A branch is moving from the woods toward the building site.',
    action: 'Follow the collection',
  },
  {
    id: 'dam',
    title: 'Watch the dam develop',
    body: 'The construction site is the channel crossing. Wood placed there can raise the water upstream.',
    done: 'The dam is holding wood in the channel.',
    action: 'Watch the dam',
  },
  {
    id: 'rain',
    title: 'Bring rain',
    body: 'Choose a rainfall and start it. The band on the valley is the stretch that receives rain.',
    done: 'Rain is falling on the stretch you chose.',
    action: 'Choose rainfall',
  },
  {
    id: 'village',
    title: 'Visit the village',
    body: 'Check the path, garden, and fields after the rain has had time to travel.',
    done: 'You have checked the village against the current water.',
    action: 'Check downstream',
  },
  {
    id: 'journal',
    title: 'Open the Journal',
    body: 'The Journal keeps events this valley has recorded. Each entry can return you to that place.',
    done: 'The valley’s record is open.',
    action: 'Open the Journal',
  },
]

export function nextGuide(done: GuideId[]): GuideId | null {
  return GUIDE_STEPS.find((step) => !done.includes(step.id))?.id ?? null
}

export function riverLook(kind: 'headwaters' | 'habitat' | 'dam' | 'village', worldSize: number): CameraLook {
  const down = Math.PI * 0.5 + 0.18
  if (kind === 'headwaters') {
    const u = 0.1
    return { id: 'headwaters', u, v: valleyAxis(u), distance: 2.2, elevation: 0.62, azimuth: 0.25, fov: 32 }
  }
  if (kind === 'habitat') {
    const u = 0.42
    return { id: 'habitat', u, v: valleyAxis(u) + 0.04, distance: 3.2, elevation: 0.48, azimuth: down, fov: 32 }
  }
  if (kind === 'dam') {
    const u = 0.46
    return { id: 'dam', u, v: valleyAxis(u), distance: 2.8, elevation: 0.5, azimuth: down, fov: 30 }
  }
  const u = 0.82
  return { id: 'village', u, v: valleyAxis(u) + 0.06, distance: Math.min(6.6, worldSize), elevation: 0.4, azimuth: down, fov: 32 }
}

export function titleLook(worldSize: number): CameraLook {
  const u = 0.56
  return {
    id: 'title',
    u,
    v: valleyAxis(u) + 0.02,
    distance: Math.min(worldSize * 0.92, 6.4),
    elevation: 0.46,
    azimuth: Math.PI * 0.5 + 0.28,
    fov: 32,
    drift: true,
  }
}

export const TOUR: { id: string; caption: string; look: 'headwaters' | 'habitat' | 'village' }[] = [
  { id: 'tour-head', caption: 'Headwaters. The river begins at the high end of the valley.', look: 'headwaters' },
  { id: 'tour-home', caption: 'Beaver habitat. Dry ground beside the channel is where a beaver can start.', look: 'habitat' },
  { id: 'tour-town', caption: 'Downstream village. Homes, fields, and the bridge sit further down the river.', look: 'village' },
]
