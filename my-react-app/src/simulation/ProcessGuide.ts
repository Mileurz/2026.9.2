import type { EcoEventKind } from './Timeline'

export type ProcessStageId = 'wood' | 'dam' | 'water' | 'flood' | 'habitat'

export type ProcessOverlays = {
  territory: boolean
  treeTargets: boolean
  resourceNodes: boolean
  waterChange: boolean
  ecologicalZones: boolean
  flow: boolean
}

export type ProcessStage = {
  id: ProcessStageId
  label: string
  explanation: string
  camera: 'ecology' | 'dam'
  overlays: ProcessOverlays
  damGuide: boolean
  event: EcoEventKind
  eventWhy: string
  limit: string | null
  metrics: { key: ProcessMetricKey; label: string; hint: string }[]
}

export type ProcessMetricKey =
  | 'treesCut'
  | 'treesCutPresent'
  | 'availableBranches'
  | 'constructionProgress'
  | 'damLength'
  | 'damHeight'
  | 'waterLevel'
  | 'downstreamLevel'
  | 'pondArea'
  | 'upstreamDelta'
  | 'addedStorage'
  | 'inundatedDelta'
  | 'bypassFlow'
  | 'floodedArea'
  | 'floodedForestArea'
  | 'deadTrees'
  | 'wetlandArea'
  | 'wetlandWildlife'
  | 'plantCount'

export const OVERLAY_HELP: {
  key: keyof ProcessOverlays
  label: string
  swatch: string
  text: string
}[] = [
  {
    key: 'territory',
    label: 'Territory',
    swatch: '#68805c',
    text: 'Beaver-use intensity from trails and occupancy. Not a legal boundary.',
  },
  {
    key: 'treeTargets',
    label: 'Tree targets',
    swatch: '#2a2a28',
    text: 'Trees a beaver is currently moving to or chewing. From the agent target list.',
  },
  {
    key: 'resourceNodes',
    label: 'Loose wood',
    swatch: '#5c4a38',
    text: 'Available branches on the ground, plus the food-cache site. Not standing trees.',
  },
  {
    key: 'waterChange',
    label: 'Inundation',
    swatch: '#5c707a',
    text: 'Water-depth overlay from the hydrology grid. Darker cells are deeper. Isolated dry hollows stay dry until they connect.',
  },
  {
    key: 'flow',
    label: 'Flow',
    swatch: '#7a8a96',
    text: 'Local flow direction and speed from the hydrology grid. Calm pond cells stay unmarked.',
  },
  {
    key: 'ecologicalZones',
    label: 'Marsh and old shore',
    swatch: '#66755c',
    text: 'Marsh cover from the succession grid, with former shoreline memory in warm gray. Not a habitat classification map.',
  },
]

export const PROCESS_STAGES: ProcessStage[] = [
  {
    id: 'wood',
    label: 'Wood collection',
    explanation:
      'Beavers chew selected trees and pick up branches. A tree that reaches full chew progress falls and is counted as a cut tree. Loose branches become dam wood, lodge wood, or a food cache.',
    camera: 'ecology',
    overlays: {
      territory: false,
      treeTargets: true,
      resourceNodes: true,
      waterChange: false,
      ecologicalZones: false,
      flow: false,
    },
    damGuide: false,
    event: 'first-tree',
    eventWhy: 'Marks the first tree that reached full chew progress.',
    limit: null,
    metrics: [
      {
        key: 'treesCut',
        label: 'Trees cut',
        hint: 'Cumulative beaver cuts this run. Does not fall when stumps resprout.',
      },
      {
        key: 'treesCutPresent',
        label: 'Cut trees present',
        hint: 'Stumps and fallen trunks still on the stand.',
      },
      {
        key: 'availableBranches',
        label: 'Available branches',
        hint: 'Loose branches not yet carried into the dam, lodge, or cache.',
      },
    ],
  },
  {
    id: 'dam',
    label: 'Dam construction',
    explanation:
      'Carried wood is placed across the channel. A small dam can finish in days. Growing it larger takes weeks of placed wood. The dam is one structure spanning both banks. Its length, height, and completion set how effectively it can hold water. Secondary Dam on the timeline is later growth of this same dam, not a second hydrology node.',
    camera: 'dam',
    overlays: {
      territory: false,
      treeTargets: false,
      resourceNodes: false,
      waterChange: false,
      ecologicalZones: false,
      flow: false,
    },
    damGuide: true,
    event: 'first-dam',
    eventWhy: 'Marks the first placed dam material.',
    limit: null,
    metrics: [
      {
        key: 'constructionProgress',
        label: 'Construction progress',
        hint: 'Share of the modeled dam that is complete.',
      },
      {
        key: 'damLength',
        label: 'Length',
        hint: 'Span across the channel, in world simulation units. Not metres.',
      },
      {
        key: 'damHeight',
        label: 'Height',
        hint: 'Dam crest in terrain height units (n).',
      },
    ],
  },
  {
    id: 'water',
    label: 'Upstream water retention',
    explanation:
      'Wood in the dam obstructs the channel. Water backs up into connected low ground, can overtop the crest, and may take a shallow bypass around a low bank. Depth, storage, and flow come from the same grid used to draw the water.',
    camera: 'dam',
    overlays: {
      territory: false,
      treeTargets: false,
      resourceNodes: false,
      waterChange: true,
      ecologicalZones: false,
      flow: true,
    },
    damGuide: true,
    event: 'pond-connected',
    eventWhy: 'Marks when the upstream pond or floodplain water has expanded.',
    limit: null,
    metrics: [
      {
        key: 'waterLevel',
        label: 'Upstream water level',
        hint: 'Pond surface in terrain n. Unimpounded stream sits at 0.02 n.',
      },
      {
        key: 'downstreamLevel',
        label: 'Downstream water level',
        hint: 'Channel surface below the dam, in terrain n.',
      },
      {
        key: 'pondArea',
        label: 'Pond area',
        hint: 'Inundated still water sampled from the hydrology grid, in simulation area.',
      },
      {
        key: 'upstreamDelta',
        label: 'Upstream level change',
        hint: 'Change in upstream water surface since the initial state, in terrain n.',
      },
      {
        key: 'addedStorage',
        label: 'Added storage',
        hint: 'Extra water volume on the grid since the initial state, in simulation units.',
      },
      {
        key: 'inundatedDelta',
        label: 'Newly inundated',
        hint: 'Change in pond area since the initial state, in simulation area.',
      },
    ],
  },
  {
    id: 'flood',
    label: 'Flooding changes',
    explanation:
      'When upstream water spreads beyond the carved channel, inundated floodplain cells are counted as flooded area. Trees standing in that water accumulate flood stress and may die. This is pond-driven inundation, not a storm or river-flood pulse.',
    camera: 'ecology',
    overlays: {
      territory: false,
      treeTargets: false,
      resourceNodes: false,
      waterChange: true,
      ecologicalZones: false,
      flow: false,
    },
    damGuide: false,
    event: 'major-pond',
    eventWhy: 'The same pond-expansion event also records floodplain inundation.',
    limit: 'No separate flood hydrograph is modeled. Flooded area is inundation from the dam pond.',
    metrics: [
      {
        key: 'floodedArea',
        label: 'Flooded area',
        hint: 'Inundated floodplain outside the channel, in simulation area.',
      },
      {
        key: 'floodedForestArea',
        label: 'Flooded forest',
        hint: 'Approximate canopy footprint of trees standing in pond or flood water.',
      },
      {
        key: 'deadTrees',
        label: 'Dead trees',
        hint: 'Flood-killed or standing dead trees, not beaver cuts.',
      },
    ],
  },
  {
    id: 'habitat',
    label: 'Vegetation and habitat',
    explanation:
      'Marsh plants colonize wet ground around the pond. Wildlife markers follow a richness score from pond area, wetland area, dam effectiveness, and season. Lodge building, kits, and dispersal are modeled on their own timeline events; they are not vegetation processes.',
    camera: 'ecology',
    overlays: {
      territory: false,
      treeTargets: false,
      resourceNodes: false,
      waterChange: false,
      ecologicalZones: true,
      flow: false,
    },
    damGuide: false,
    event: 'wetland',
    eventWhy: 'Marks wetland expansion after the dam pond is established.',
    limit:
      'Visible ducks, frogs, fish, insects, and birds are occupancy markers from that richness score. They are not independent populations or a food web.',
    metrics: [
      {
        key: 'wetlandArea',
        label: 'Wetland area',
        hint: 'Marsh and inundated vegetation cover, in simulation area.',
      },
      {
        key: 'plantCount',
        label: 'Marsh stems',
        hint: 'Wetland plant stems currently in the succession model.',
      },
      {
        key: 'wetlandWildlife',
        label: 'Wildlife occupancy',
        hint: 'Richness label from pond, wetland, and season. Not species counts.',
      },
    ],
  },
]
