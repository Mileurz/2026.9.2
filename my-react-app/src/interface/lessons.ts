import type { GameTab } from './journey'

export type LessonId = 'why' | 'pass' | 'pond' | 'rain' | 'people' | 'time'
export type LessonLook = 'headwaters' | 'habitat' | 'dam' | 'village'

export type Lesson = {
  id: LessonId
  question: string
  explanation: string
  more: string
  observe: string
  task: string
  tab: GameTab
  look: LessonLook
  diagram: 'beaver' | 'dam' | 'habitat' | 'rain' | 'village' | 'time'
  source: string
  href: string
}

export const LESSONS: Lesson[] = [
  {
    id: 'why',
    question: 'Why do beavers build dams?',
    explanation:
      'A dam holds a pond around the lodge. U.S. Fish & Wildlife Service staff describe that pond as protection: deep water stands between the lodge and animals that hunt on land. The same work uses trees and branches cut with the front teeth.',
    more: 'The Wenatchee Beaver Project notes that beavers are not especially fast. The pond is the defense. They prefer deciduous trees such as alder and cottonwood over resinous conifers. This valley’s beavers cut trees and carry branches. It does not model predators.',
    observe: 'A beaver with a branch, and wood gathering at the channel crossing.',
    task: 'Watch for a carried branch and the dam site. The colony list names what each beaver is doing.',
    tab: 'colony',
    look: 'dam',
    diagram: 'beaver',
    source: 'U.S. Fish & Wildlife Service, “Beavers Work to Improve Habitat.”',
    href: 'https://www.fws.gov/story/beavers-work-improve-habitat',
  },
  {
    id: 'pass',
    question: 'How does water pass through and over a dam?',
    explanation:
      'A beaver dam is a porous pile, not a wall. Water can seep through the wood, and a high enough surface can spill over the top. USGS models of two Oregon streams found dams hold extra water during storms, but that storage does not always lower the peak.',
    more: 'The USGS comparison used the same reaches and the same storms with the dams left in and with the dams removed. Results depended on the channel and the storm. In this valley, upstream and downstream readings are model depths. The Journal records overtopping only when the running model does.',
    observe: 'Upstream water standing higher than the water below the dam, or a Journal note that the dam is overtopping.',
    task: 'Open Water and compare the upstream and downstream readings on this valley.',
    tab: 'water',
    look: 'dam',
    diagram: 'dam',
    source: 'USGS Scientific Investigations Report 2025-5039-B.',
    href: 'https://pubs.usgs.gov/publication/sir20255039B/full',
  },
  {
    id: 'pond',
    question: 'How can a pond change the surrounding habitat?',
    explanation:
      'A pond slows the current and can push water onto the floodplain. USGS models of the same reaches with and without dams showed deeper, slower water and, in some settings, water reaching the floodplain. Fish & Wildlife describes ponds that support streamside plants.',
    more: 'Those plants, and any groundwater that later returns to the stream, are described in the Fish & Wildlife account of the Wenatchee Valley. This simulator does not move groundwater or sediment. It does report pond area, extra storage, and whether the meadow is wet.',
    observe: 'A larger upstream pond, or the meadow marked as spreading.',
    task: 'Look at the habitat and the upstream pond reading after wood is in the channel.',
    tab: 'valley',
    look: 'habitat',
    diagram: 'habitat',
    source: 'USGS SIR 2025-5039-B; U.S. Fish & Wildlife Service.',
    href: 'https://pubs.usgs.gov/publication/sir20255039B/full',
  },
  {
    id: 'rain',
    question: 'What happens during heavier rainfall?',
    explanation:
      'Heavier rain sends more water down the channel. On the two urban streams USGS modeled, beaver dams generally stored more storm water than the undammed channel. The timing was complicated, so the peak downstream was not always smaller.',
    more: 'The study compared three storm hydrographs on each reach, with and without the dams. A headwaters shower in this valley may never reach the village. Wide rain is more likely to. The Water tab can show the same storm with the dam and without it after the storm has run. Those are model depths, not a survey.',
    observe: 'The rain band on the valley, then the village path, garden, and meadow after the water has had time to travel.',
    task: 'Choose a rainfall, start it, and wait before you judge the village.',
    tab: 'water',
    look: 'dam',
    diagram: 'rain',
    source: 'USGS Scientific Investigations Report 2025-5039-B.',
    href: 'https://pubs.usgs.gov/publication/sir20255039B/full',
  },
  {
    id: 'people',
    question: 'How can beaver activity affect farms, roads, and settlements?',
    explanation:
      'The same pond that makes habitat can flood a road, a field, or a culvert. Fish & Wildlife describes that conflict in the Wenatchee Valley: chewed fruit trees, flooded ground, and damaged crossings. People and beavers often want the same flat valley bottom.',
    more: 'The Wenatchee Beaver Project uses tree cages, gritty paint, and a pipe through a dam, called a beaver deceiver, before relocating animals. This valley does not simulate those tools. It does mark the riverside path, the garden corner, and the fields when the model wets them.',
    observe: 'A flooded path or a wet low field, or a note that the higher water is still upstream.',
    task: 'Open the village and check the path, the garden, and the low fields against the current water.',
    tab: 'village',
    look: 'village',
    diagram: 'village',
    source: 'U.S. Fish & Wildlife Service, “Beavers Work to Improve Habitat.”',
    href: 'https://www.fws.gov/story/beavers-work-improve-habitat',
  },
  {
    id: 'time',
    question: 'How do trees and wetlands change over time?',
    explanation:
      'Beavers keep cutting deciduous trees and the pond edge can stay wet enough for a wider band of wetland plants. Fish & Wildlife saw alders cut back and new dams ponding a creek within a few months of a release.',
    more: 'Sediment trapped in ponds is studied in a separate USGS chapter, not in this one, and not in this simulator. Here the Journal records cuts, the dam, pond growth, and wetland expansion only when those events occur. Years on the clock are model years.',
    observe: 'A Journal entry for a cut tree, a larger pond, or wetland expansion, each with its model year.',
    task: 'Open the Journal and revisit a recorded moment. The banner tells you when you are looking at a saved moment instead of the live valley.',
    tab: 'journal',
    look: 'habitat',
    diagram: 'time',
    source: 'U.S. Fish & Wildlife Service; USGS notes sediment in a separate chapter (Doyle and others, 2025).',
    href: 'https://www.fws.gov/story/beavers-work-improve-habitat',
  },
]
