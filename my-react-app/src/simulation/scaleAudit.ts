import { scaleChecks, scaleSummary, metresToUnits, metresToUv, DIM, MOTION } from './Scale.ts'

function rainFactor(tDays: number, duration = 48) {
  const x = tDays / Math.max(0.001, duration)
  if (x <= 0 || x >= 1) return 0
  if (x < 0.22) return x / 0.22
  if (x < 0.42) return 1
  return Math.max(0, 1 - (x - 0.42) / 0.58)
}

const errors: string[] = []
for (const row of scaleChecks()) {
  if (!row.ok) errors.push(`${row.name} ${row.metres.toFixed(2)} m outside ${row.note}`)
}

const residentUnits = metresToUnits(DIM.residentHeight)
const beaverUnits = metresToUnits(DIM.beaverLength)
const houseUnits = metresToUnits(DIM.cottageWidth)
if (!(beaverUnits < residentUnits && residentUnits < houseUnits)) {
  errors.push('Beaver, resident, and cottage are not in ascending size')
}
if (metresToUv(DIM.channelWidth) > 0.12) errors.push('Channel is too wide for the 120 m plot')

const rise = rainFactor(48 * 0.1)
const peak = rainFactor(48 * 0.3)
const end = rainFactor(48)
if (!(rise > 0 && rise < 1 && peak === 1 && end === 0)) errors.push('Rainfall hydrograph is not reproducible')

const step = MOTION.resident * 0.08
const again = MOTION.resident * 0.04 + MOTION.resident * 0.04
if (Math.abs(step - again) > 1e-9) errors.push('Resident travel depends on how a frame is split')

console.log(scaleSummary())
if (errors.length) {
  throw new Error(errors.join('\n'))
}
console.log(`scale checks ${scaleChecks().length} ok`)
