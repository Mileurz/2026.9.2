import type { ColonyState } from '../simulation/Colony'
import { ensureHistory } from '../simulation/Timeline'
import type { GameTab, GuideId } from './journey'

const KEY = 'beaver-noise-valley-session'
const MUTE_KEY = 'beaver-noise-mute'

export type ValleySession = {
  version: 1
  savedAt: number
  guideDone: GuideId[]
  guideHidden: boolean
  tab: GameTab
  rainIntensity: number
  rainDays: number
  rainU0: number
  rainU1: number
  colony: ColonyState
}

function replacer(_key: string, value: unknown) {
  if (value instanceof Float32Array) return { __f32: Array.from(value) }
  return value
}

function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive)
  if (!value || typeof value !== 'object') return value
  if ('__f32' in value && Array.isArray((value as { __f32: unknown }).__f32)) {
    return Float32Array.from((value as { __f32: number[] }).__f32)
  }
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) out[key] = revive(item)
  return out
}

export function readMute() {
  try {
    return localStorage.getItem(MUTE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function writeMute(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'on' : 'off')
  } catch {
    /* private mode */
  }
}

export function loadSession(): ValleySession | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const data = revive(JSON.parse(raw)) as ValleySession
    if (data.version !== 1 || !data.colony?.beavers?.length) return null
    if (data.colony.history) {
      data.colony.history.live = null
      data.colony.history.viewingId = null
    }
    ensureHistory(data.colony)
    return data
  } catch {
    return null
  }
}

export function saveSession(session: ValleySession) {
  const colony = structuredClone(session.colony)
  if (colony.history) {
    colony.history.live = null
    colony.history.viewingId = null
    for (const snap of colony.history.snapshots) snap.colony.history = undefined
  }
  const payload: ValleySession = { ...session, colony, savedAt: Date.now(), version: 1 }
  localStorage.setItem(KEY, JSON.stringify(payload, replacer))
}

export function clearSession() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
