import { CROWN, LIMB, TRUNK } from '../src/components/crownShape.ts'

function boundaryCount(geo) {
  const index = geo.getIndex().array
  const edges = new Map()
  const key = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`)
  for (let i = 0; i < index.length; i += 3) {
    const tri = [index[i], index[i + 1], index[i + 2]]
    for (let e = 0; e < 3; e += 1) {
      const k = key(tri[e], tri[(e + 1) % 3])
      edges.set(k, (edges.get(k) ?? 0) + 1)
    }
  }
  let boundary = 0
  let over = 0
  for (const count of edges.values()) {
    if (count === 1) boundary += 1
    if (count > 2) over += 1
  }
  return { boundary, over, faces: index.length / 3 }
}

function outward(geo) {
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  let agree = 0
  let checked = 0
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (Math.hypot(x, z) < 0.05) continue
    const dot = nor.getX(i) * x + nor.getZ(i) * z + nor.getY(i) * y * 0.15
    if (dot > 0) agree += 1
    checked += 1
  }
  return { agree, checked }
}

for (const habit of ['broad', 'riparian', 'slender']) {
  CROWN[habit].forEach((asset, index) => {
    const closed = boundaryCount(asset.geo)
    const normal = outward(asset.geo)
    console.log(habit, index, {
      closed: closed.boundary === 0 && closed.over === 0,
      faces: closed.faces,
      y: [asset.yMin.toFixed(2), asset.yMax.toFixed(2)],
      radius: asset.radius.toFixed(2),
      supports: asset.supports.length,
      outward: `${normal.agree}/${normal.checked}`,
    })
  })
  console.log('trunk', habit, boundaryCount(TRUNK[habit]), 'outward', outward(TRUNK[habit]))
}
console.log('limb', boundaryCount(LIMB), 'outward', outward(LIMB))
