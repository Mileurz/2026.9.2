export const SIM_TICK = 1 / 30
/** Cap work per display frame so 20×/100× cannot freeze the laptop. */
export const MAX_TICKS_PER_FRAME = 18
export const MAX_FRAME_DT = 0.05
export const MAX_MOTION_DT = 0.04
export const DAYS_PER_YEAR = 365
/** About 2.4 minutes per year at 1×, so seasons and gestation stay readable. */
export const SECONDS_PER_SIM_DAY = 0.4
export const YEAR_RATE = 1 / (SECONDS_PER_SIM_DAY * DAYS_PER_YEAR)

export const SIM_SPEEDS = [1, 5, 20, 100] as const
export type SimSpeed = (typeof SIM_SPEEDS)[number]

export const SPEED_HELP: Record<SimSpeed, string> = {
  1: '1× plays one simulation day every 0.4 seconds of playback, about 2.4 minutes per colony year.',
  5: '5× plays five times faster than 1× (five simulation days every 0.4 seconds).',
  20: '20× plays twenty times faster than 1×. Work, water, and movement share this clock.',
  100: '100× plays one hundred times faster than 1×. If the machine cannot keep up, the timeline shows the speed actually reached.',
}

export type SimClock = {
  paused: boolean
  speed: SimSpeed
  days: number
  acc: number
  /** Playback multiplier actually integrated this frame. Below `speed` when the step cap binds. */
  achievedSpeed?: number
  /** Simulation seconds consumed on the latest display frame. Zero while paused. */
  lastSimDt?: number
}

const MONTHS = [
  { name: 'January', days: 31 },
  { name: 'February', days: 28 },
  { name: 'March', days: 31 },
  { name: 'April', days: 30 },
  { name: 'May', days: 31 },
  { name: 'June', days: 30 },
  { name: 'July', days: 31 },
  { name: 'August', days: 31 },
  { name: 'September', days: 30 },
  { name: 'October', days: 31 },
  { name: 'November', days: 30 },
  { name: 'December', days: 31 },
] as const

/** Start in early autumn, when a founding pair would cut wood, raise a dam, and cache food. */
export const START_DAYS = 1 + 0.68 * DAYS_PER_YEAR

export function emptyClock(): SimClock {
  return { paused: false, speed: 5, days: START_DAYS, acc: 0 }
}

export function yearFromDays(days: number) {
  return Math.max(0, (days - 1) / DAYS_PER_YEAR)
}

export function ensureClock(clock: SimClock | undefined): SimClock {
  if (!clock) return emptyClock()
  if (clock.days === undefined) clock.days = 1
  if (clock.acc === undefined) clock.acc = 0
  if (clock.speed === undefined) clock.speed = 1
  if (clock.paused === undefined) clock.paused = false
  return clock
}

export function monthFromDayOfYear(dayOfYear: number) {
  let d = Math.min(DAYS_PER_YEAR, Math.max(1, Math.floor(dayOfYear)))
  for (const month of MONTHS) {
    if (d <= month.days) return month.name
    d -= month.days
  }
  return 'December'
}

export function calendarOf(clock: SimClock) {
  const elapsed = Math.max(1, clock.days)
  const year = Math.floor((elapsed - 1) / DAYS_PER_YEAR) + 1
  const dayOfYear = Math.floor((elapsed - 1) % DAYS_PER_YEAR) + 1
  let rest = dayOfYear
  let month = 'December'
  let dayOfMonth = 31
  for (const entry of MONTHS) {
    if (rest <= entry.days) {
      month = entry.name
      dayOfMonth = rest
      break
    }
    rest -= entry.days
  }
  return {
    year,
    month,
    day: dayOfMonth,
    dayOfMonth,
    dayOfYear,
  }
}

export function setSimSpeed(clock: SimClock, speed: SimSpeed) {
  clock.paused = false
  clock.speed = speed
}

export function pauseSim(clock: SimClock) {
  clock.paused = true
  clock.acc = 0
}

export function resumeSim(clock: SimClock) {
  clock.paused = false
}

/** Pull one simulation slice. Movement, work, and water all use `simDt`. */
export function consumeSimTime(clock: SimClock, realDt: number) {
  const space = ensureClock(clock)
  if (space.paused) {
    space.achievedSpeed = 0
    space.lastSimDt = 0
    return { simDt: 0, motionDt: 0, days: 0, achievedSpeed: 0 }
  }
  const frame = Math.min(0.1, Math.max(0, realDt))
  space.acc += frame * space.speed
  let simDt = 0
  let n = 0
  while (space.acc >= SIM_TICK && n < MAX_TICKS_PER_FRAME) {
    space.acc -= SIM_TICK
    simDt += SIM_TICK
    n += 1
  }
  if (n >= MAX_TICKS_PER_FRAME) space.acc = Math.min(space.acc, SIM_TICK)
  const days = simDt / SECONDS_PER_SIM_DAY
  space.days += days
  const achievedSpeed = frame > 1e-4 ? simDt / frame : space.speed
  space.achievedSpeed = achievedSpeed
  space.lastSimDt = simDt
  return { simDt, motionDt: simDt, days, achievedSpeed }
}
