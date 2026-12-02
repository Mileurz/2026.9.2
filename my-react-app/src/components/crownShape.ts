import { BufferGeometry, Float32BufferAttribute, MeshLambertMaterial } from 'three'

export type Habit = 'broad' | 'riparian' | 'slender'

export type CrownSupport = {
  yaw: number
  along: number
  lift: number
  twig?: boolean
}

export type CrownAsset = {
  geo: BufferGeometry
  yMin: number
  yMax: number
  radius: number
  supports: CrownSupport[]
}

export const leafMat = new MeshLambertMaterial({ color: '#ffffff', vertexColors: true })

export function crownWidthMetres(habit: Habit) {
  if (habit === 'slender') return 2.55
  if (habit === 'riparian') return 6.1
  return 5.5
}

export const SUPPORT_COUNT = 4

type Blob = { x: number; y: number; z: number; rx: number; ry: number; rz: number }

function turnBlob(blob: Blob, turn: number): Blob {
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  return { ...blob, x: blob.x * c - blob.z * s, z: blob.x * s + blob.z * c }
}

function blobsFor(habit: Habit, seed: number): Blob[] {
  const turn = (seed - 1) * 0.55
  const lobes: Blob[] =
    habit === 'slender'
      ? [
          { x: 0, y: 0.08, z: 0, rx: 0.24, ry: 0.42, rz: 0.2 },
          { x: 0.08, y: 0.16, z: 0.03, rx: 0.12, ry: 0.2, rz: 0.1 },
          { x: -0.05, y: 0.02, z: 0.04, rx: 0.1, ry: 0.16, rz: 0.08 },
          { x: 0.02, y: 0.32, z: -0.02, rx: 0.1, ry: 0.14, rz: 0.08 },
        ]
      : habit === 'riparian'
        ? [
            { x: 0.02, y: 0.02, z: 0, rx: 0.46, ry: 0.32, rz: 0.38 },
            { x: 0.46, y: -0.08, z: 0.12, rx: 0.42, ry: 0.28, rz: 0.36 },
            { x: -0.18, y: 0.06, z: 0.28, rx: 0.3, ry: 0.24, rz: 0.34 },
            { x: 0.08, y: 0.04, z: -0.4, rx: 0.28, ry: 0.22, rz: 0.36 },
            { x: -0.08, y: 0.2, z: 0.02, rx: 0.26, ry: 0.16, rz: 0.2 },
          ]
        : [
            { x: 0, y: 0.04, z: 0, rx: 0.4, ry: 0.34, rz: 0.36 },
            { x: 0.4, y: -0.06, z: 0.1, rx: 0.46, ry: 0.32, rz: 0.38 },
            { x: -0.34, y: 0.1, z: 0.08, rx: 0.32, ry: 0.28, rz: 0.3 },
            { x: 0.04, y: 0.02, z: -0.38, rx: 0.3, ry: 0.26, rz: 0.36 },
            { x: 0.06, y: 0.22, z: -0.04, rx: 0.28, ry: 0.18, rz: 0.22 },
          ]
  return lobes.map((blob) => turnBlob(blob, turn))
}

function smoothMax(a: number, b: number, k: number) {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k))
  return a * (1 - h) + b * h + k * h * (1 - h)
}

function rayRadius(dx: number, dy: number, dz: number, blobs: Blob[]) {
  let best = 0.08
  for (const blob of blobs) {
    const a = (dx * dx) / (blob.rx * blob.rx) + (dy * dy) / (blob.ry * blob.ry) + (dz * dz) / (blob.rz * blob.rz)
    const b = -2 * ((dx * blob.x) / (blob.rx * blob.rx) + (dy * blob.y) / (blob.ry * blob.ry) + (dz * blob.z) / (blob.rz * blob.rz))
    const c = (blob.x * blob.x) / (blob.rx * blob.rx) + (blob.y * blob.y) / (blob.ry * blob.ry) + (blob.z * blob.z) / (blob.rz * blob.rz) - 1
    const disc = b * b - 4 * a * c
    if (disc <= 0 || a === 0) continue
    const hit = (-b + Math.sqrt(disc)) / (2 * a)
    if (hit > 0) best = smoothMax(best, hit, 0.22)
  }
  return best
}

function buildCrown(habit: Habit, seed: number): CrownAsset {
  const blobs = blobsFor(habit, seed)
  const nLon = 32
  const nLat = 16
  const positions: number[] = []
  const colors: number[] = []
  const index: number[] = []
  const place = (theta: number, phi: number) => {
    const dx = Math.sin(theta) * Math.cos(phi)
    const dy = Math.cos(theta)
    const dz = Math.sin(theta) * Math.sin(phi)
    const rad = rayRadius(dx, dy, dz, blobs)
    return [dx * rad, dy * rad, dz * rad]
  }
  const topPoint = place(0.02, 0)
  positions.push(topPoint[0], topPoint[1], topPoint[2])
  colors.push(0.98, 0.98, 0.95)
  const rings: number[][] = []
  let cursor = 1
  for (let i = 1; i < nLat; i += 1) {
    const theta = (i / nLat) * Math.PI
    const row: number[] = []
    for (let j = 0; j < nLon; j += 1) {
      const phi = (j / nLon) * Math.PI * 2
      const point = place(theta, phi)
      positions.push(point[0], point[1], point[2])
      const light = 0.9 + (1 - theta / Math.PI) * 0.1
      colors.push(light, light, light * 0.97)
      row.push(cursor)
      cursor += 1
    }
    rings.push(row)
  }
  const bottomPoint = place(Math.PI - 0.02, 0)
  const top = cursor
  positions.push(bottomPoint[0], bottomPoint[1], bottomPoint[2])
  colors.push(0.9, 0.91, 0.86)
  const first = rings[0]
  for (let j = 0; j < nLon; j += 1) index.push(0, first[(j + 1) % nLon], first[j])
  for (let i = 0; i < rings.length - 1; i += 1) {
    const a = rings[i]
    const b = rings[i + 1]
    for (let j = 0; j < nLon; j += 1) {
      const j2 = (j + 1) % nLon
      index.push(a[j], a[j2], b[j2], a[j], b[j2], b[j])
    }
  }
  const last = rings[rings.length - 1]
  for (let j = 0; j < nLon; j += 1) index.push(top, last[j], last[(j + 1) % nLon])
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const outward = geo.getAttribute('normal').getX(first[0])
  const px = geo.getAttribute('position').getX(first[0])
  if (outward * px < 0) {
    for (let i = 0; i < index.length; i += 3) {
      const swap = index[i + 1]
      index[i + 1] = index[i + 2]
      index[i + 2] = swap
    }
    geo.setIndex(index)
    geo.computeVertexNormals()
  }
  let yMin = Infinity
  let yMax = -Infinity
  let radius = 0
  for (let i = 0; i < positions.length; i += 3) {
    yMin = Math.min(yMin, positions[i + 1])
    yMax = Math.max(yMax, positions[i + 1])
    radius = Math.max(radius, Math.hypot(positions[i], positions[i + 2]))
  }
  geo.computeBoundingSphere()
  return {
    geo,
    yMin,
    yMax,
    radius,
    supports: (blobs.length > 4 ? blobs.slice(1, 5) : [...blobs.slice(1), blobs[0]]).slice(0, 4).map((blob, i) => ({
      yaw: Math.atan2(blob.x, blob.z),
      along: habit === 'slender' ? 0.34 : i === 3 ? 0.22 : 0.32,
      lift: 0.18 + i * 0.06,
      twig: i === 3,
    })),
  }
}

function buildLathe(samples: (t: number, ang: number) => { y: number; r: number }, sides: number, rings: number) {
  const positions: number[] = []
  const index: number[] = []
  const rows: number[][] = []
  let cursor = 0
  for (let i = 0; i <= rings; i += 1) {
    const t = i / rings
    const row: number[] = []
    for (let j = 0; j < sides; j += 1) {
      const ang = (j / sides) * Math.PI * 2
      const sample = samples(t, ang)
      positions.push(Math.cos(ang) * sample.r, sample.y, Math.sin(ang) * sample.r)
      row.push(cursor)
      cursor += 1
    }
    rows.push(row)
  }
  const bottom = cursor
  positions.push(0, samples(0, 0).y, 0)
  cursor += 1
  const top = cursor
  positions.push(0, samples(1, 0).y, 0)
  for (let j = 0; j < sides; j += 1) index.push(bottom, rows[0][j], rows[0][(j + 1) % sides])
  for (let i = 0; i < rings; i += 1) {
    for (let j = 0; j < sides; j += 1) {
      const j2 = (j + 1) % sides
      index.push(rows[i][j], rows[i + 1][j], rows[i][j2], rows[i][j2], rows[i + 1][j], rows[i + 1][j2])
    }
  }
  for (let j = 0; j < sides; j += 1) index.push(top, rows[rings][(j + 1) % sides], rows[rings][j])
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

function buildTrunk(flare: number, top: number) {
  return buildLathe((t, ang) => {
    const y = -0.5 + t
    const root = Math.max(0, 1 - t / 0.22)
    const r = top + (1.02 - top) * (1 - t) + flare * root * (0.72 + 0.28 * Math.cos(ang * 3))
    return { y, r }
  }, 10, 8)
}

/** Unit-height branch, thicker at the base (−Y) and narrower at the tip (+Y). */
function buildLimb() {
  return buildLathe((t) => ({ y: -0.5 + t, r: 1 - t * 0.68 }), 7, 1)
}

export const CROWN: Record<Habit, CrownAsset[]> = {
  broad: [1, 2, 3].map((seed) => buildCrown('broad', seed)),
  riparian: [1, 2, 3].map((seed) => buildCrown('riparian', seed)),
  slender: [1, 2, 3].map((seed) => buildCrown('slender', seed)),
}

export const TRUNK: Record<Habit, BufferGeometry> = {
  broad: buildTrunk(0.62, 0.4),
  riparian: buildTrunk(0.78, 0.46),
  slender: buildTrunk(0.28, 0.34),
}

export const LIMB = buildLimb()
