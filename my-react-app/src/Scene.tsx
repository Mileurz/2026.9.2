import { Environment, Grid } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BufferAttribute,
  DirectionalLight,
  HemisphereLight,
  BufferGeometry,
  Color,
  DataTexture,
  SRGBColorSpace,
  DoubleSide,
  LinearFilter,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PlaneGeometry,
  Points,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
  Vector3,
} from 'three'
import { getHeightField, sampleHeightField, type HeightField } from './heightField'
import { commitGlobe } from './globe'
import { type NoiseParams, noiseToColor } from './perlin'
import { BeaverField } from './components/BeaverField'
import { CameraRig, type CameraLook, type CameraMode } from './components/CameraRig'
import { TitleMascot } from './components/TitleMascot'
import { DamField } from './components/DamField'
import { LodgeField } from './components/LodgeField'
import { OverlayField } from './components/OverlayField'
import { TownField } from './components/TownField'
import { ScaleBench } from './components/ScaleBench'
import { TerritoryField } from './components/TerritoryField'
import { ForestField } from './components/ForestField'
import { RiparianEnvironment } from './components/RiparianEnvironment'
import { IceField } from './components/IceField'
import { WaterfallField } from './components/WaterfallField'
import { WetlandField } from './components/WetlandField'
import { WildlifeField } from './components/WildlifeField'
import type { ColonyState } from './simulation/Colony'
import type { TownPlaceId } from './simulation/Town'
import type { SeasonState } from './simulation/Season'
import { marshCoverAt, shoreMemoryAt, type SuccessionState } from './simulation/Succession'
import {
  carveRiver,
  defaultHydro,
  isInundated,
  updateRiverFromLand,
  riverDistance,
  riverDownstreamSign,
  riverHalfWidth,
  riparianColor,
  streamAlong,
  waterlineFoam,
  onFallsFace,
  sampleDepth,
  sampleFlow,
  waterSurfaceY,
  waterWetMask,
  type HydroState,
} from './simulation/Hydrology'
import { PLACE_DRAG_PX, samplePlacePoint } from './simulation/Placement'
import { TreeField, canGrowTree, type TreeSpot } from './TreeField'
import type { TreeKind } from './treeCatalog'
import { SkyField } from './SkyField'
import { buildRiparianLayout } from './simulation/RiparianBiome'
import {
  sampleSnow,
  sampleWater,
  sceneAtmosphere,
  shoreFoam,
  snowCutAt,
  snowHeight,
  stepSeasonCover,
  stepWeather,
  tintWithCover,
  visualSnow,
  type SnowCut,
  type WeatherCover,
  type WeatherKind,
} from './weather'

const idleFollow: MutableRefObject<Vector3> = { current: new Vector3() }

type Offset = { x: number; y: number }

type SceneProps = {
  params: NoiseParams
  applied: NoiseParams | null
  running: boolean
  showTerrain: boolean
  offsetRef: MutableRefObject<Offset>
  weather: WeatherKind
  intensity: number
  speed: number
  coverRef: MutableRefObject<WeatherCover>
  plantMode?: boolean
  placeBeaverMode?: boolean
  onPlaceBeaver?: (u: number, v: number) => void
  onPlaceReject?: () => void
  pinBeaverId?: string | null
  allowOrbit?: boolean
  hudShift?: number
  frameKey?: number
  deleteMode?: boolean
  treeKind?: TreeKind
  trees?: TreeSpot[]
  onPlant?: (spot: TreeSpot) => void
  onRemove?: (id: string) => void
  riparian?: boolean
  wetlandLook?: boolean
  colonyRef?: MutableRefObject<ColonyState>
  selectedBeaverId?: string | null
  onSelectBeaver?: (id: string) => void
  followPos?: MutableRefObject<Vector3>
  followCamera?: boolean
  cameraMode?: CameraMode
  showTerritory?: boolean
  showTreeTargets?: boolean
  showResourceNodes?: boolean
  showWaterChange?: boolean
  showEcologicalZones?: boolean
  showDamGuide?: boolean
  showFlow?: boolean
  selectedTownPlace?: TownPlaceId | null
  onSelectTownPlace?: (id: TownPlaceId) => void
  showBench?: boolean
  onInspect?: (u: number, v: number) => void
  rainU0?: number
  rainU1?: number
  cameraLook?: CameraLook | null
  reduceMotion?: boolean
  showTitleBeaver?: boolean
  onTitleBeaver?: () => void
  onHoverLabel?: (label: string | null, x: number, y: number) => void
  showRainBand?: boolean
}


function applyHeightField(
  geo: PlaneGeometry,
  field: HeightField | null,
  worldSize: number,
  heightScale: number,
  cover: WeatherCover | null,
  shoreTex?: DataTexture | null,
  riparian = false,
  seaLevel = 0.1,
  hydro: HydroState = defaultHydro,
  succession?: SuccessionState | null,
  season?: SeasonState | null,
  snowCuts?: SnowCut[] | null,
) {
  const pos = geo.attributes.position
  const colors = geo.attributes.color
  if (!geo.attributes.foam) {
    geo.setAttribute('foam', new BufferAttribute(new Float32Array(pos.count), 1))
  }
  const foamAttr = geo.attributes.foam
  const color = new Color()
  if (field && riparian) updateRiverFromLand(field, { seaLevel })

  const sampleH = (u: number, v: number) =>
    field ? sampleHeightField(field, u, v) : 0
  const samplePond = (u: number, v: number) => (cover ? sampleWater(cover, u, v) : 0)

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const u = x / worldSize + 0.5
    const v = z / worldSize + 0.5
    if (field) {
      const raw = sampleHeightField(field, u, v)
      const n = riparian ? carveRiver(raw, u, v, seaLevel) : raw
      const piled = cover ? sampleSnow(cover, u, v) : 0
      const flooded = riparian && isInundated(n, u, v, hydro, seaLevel)
      let snow = flooded ? 0 : visualSnow(piled, u, v, n) * snowCutAt(u, v, snowCuts)
      if (!flooded && riparian && snow > 0) {
        const bank = riverDistance(u, v) / Math.max(0.001, riverHalfWidth(seaLevel) * 1.4)
        if (bank < 1) snow *= 0.06 + 0.94 * bank
      }
      const pond = flooded ? 0 : samplePond(u, v)
      const foam = flooded
        ? 0
        : riparian
          ? waterlineFoam(n, u, v, hydro, seaLevel) * 0.28
          : shoreFoam(sampleH, samplePond, u, v)
      pos.setY(i, n * heightScale)
      let [r, g, b] = tintWithCover(noiseToColor(n), snow, pond)
      if (riparian) {
        const tint = {
          marsh: succession ? marshCoverAt(succession, u, v) : 0,
          shore: succession ? shoreMemoryAt(succession, u, v) : 0,
          green: season?.green ?? 0,
          warmth: season?.warmth ?? 0,
          winter: season?.winter ?? 0,
        }
        const land = riparianColor(n, u, v, hydro, seaLevel, tint)
        const [rr, rg, rb] = tintWithCover(land, snow * 0.5, flooded ? 0 : pond)
        r = rr
        g = rg
        b = rb
      }
      if (foam > 0.06 && riparian && !flooded) {
        const k = Math.min(0.38, foam)
        r = Math.round(r * (1 - k * 0.38))
        g = Math.round(g * (1 - k * 0.32))
        b = Math.round(b * (1 - k * 0.28))
      } else if (foam > 0.04 && !riparian) {
        r = 255
        g = 255
        b = 255
      }
      color.setRGB(r / 255, g / 255, b / 255, SRGBColorSpace)
      foamAttr.setX(i, foam)
    } else {
      pos.setY(i, 0)
      color.set('#c5c5c5')
      foamAttr.setX(i, 0)
    }
    colors.setXYZ(i, color.r, color.g, color.b)
  }

  if (shoreTex && field) {
    const size = shoreTex.image.width
    const data = shoreTex.image.data as Uint8Array
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = size <= 1 ? 0 : x / (size - 1)
        const v = size <= 1 ? 0 : y / (size - 1)
        const raw = sampleHeightField(field, u, v)
        const n = riparian ? carveRiver(raw, u, v, seaLevel) : raw
        const pond = samplePond(u, v)
        const p = (y * size + x) * 4
        data[p] = Math.round(((n + 1) * 0.5) * 255)
        const wet = riparian && isInundated(n, u, v, hydro, seaLevel)
        data[p + 1] = riparian
          ? wet
            ? streamAlong(u, hydro) < 0.012
              ? 255
              : 90
            : 0
          : Math.round(Math.min(1, pond) * 255)
        data[p + 2] = riparian ? Math.round(waterlineFoam(n, u, v, hydro, seaLevel) * 255) : 0
        data[p + 3] = 255
      }
    }
    shoreTex.needsUpdate = true
  }

  pos.needsUpdate = true
  colors.needsUpdate = true
  foamAttr.needsUpdate = true
  geo.computeVertexNormals()
}

function applySnowCover(snowGeo: PlaneGeometry, landGeo: PlaneGeometry, cover: WeatherCover, worldSize: number) {
  const src = landGeo.attributes.position
  const dst = snowGeo.attributes.position
  if (!snowGeo.attributes.cover) {
    snowGeo.setAttribute('cover', new BufferAttribute(new Float32Array(src.count), 1))
  }
  const coverAttr = snowGeo.attributes.cover
  let max = 0
  for (let i = 0; i < src.count; i += 1) {
    const x = src.getX(i)
    const z = src.getZ(i)
    const u = x / worldSize + 0.5
    const v = z / worldSize + 0.5
    const lift = snowHeight(visualSnow(sampleSnow(cover, u, v), u, v))
    if (lift > max) max = lift
    dst.setXYZ(i, x, src.getY(i) + lift + 0.006, z)
    coverAttr.setX(i, Math.min(1, lift / 0.08))
  }
  dst.needsUpdate = true
  coverAttr.needsUpdate = true
  snowGeo.computeVertexNormals()
  return max
}

function bindSnowShader(material: MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
attribute float cover;
varying float vCover;`,
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vCover = cover;`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying float vCover;`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
if (vCover < 0.08) discard;`,
    )
  }
  material.customProgramCacheKey = () => 'snow-cover-v1'
}

function publishTerrain(geo: BufferGeometry, storage: number) {
  const pos = geo.attributes.position
  const host = window as Window & { __terrainY?: Float32Array; __storage?: number }
  if (!host.__terrainY || host.__terrainY.length !== pos.count) host.__terrainY = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i += 1) {
    host.__terrainY[i] = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i))
  }
  host.__storage = storage
}

function waterAttr(geo: PlaneGeometry, name: string) {
  const count = geo.attributes.position.count
  const existing = geo.attributes[name]
  if (!existing || existing.count !== count) {
    geo.setAttribute(name, new BufferAttribute(new Float32Array(count), 1))
  }
  return geo.attributes[name]
}

function applyWaterSurface(
  geo: PlaneGeometry,
  field: HeightField | null,
  params: NoiseParams,
  hydro: HydroState,
  riparian: boolean,
) {
  const pos = geo.attributes.position
  const wetAttr = waterAttr(geo, 'wet')
  const depthAttr = waterAttr(geo, 'depthN')
  const liftAttr = waterAttr(geo, 'lift')
  const foamAttr = waterAttr(geo, 'foamA')
  const flowUAttr = waterAttr(geo, 'flowU')
  const flowVAttr = waterAttr(geo, 'flowV')
  const sea = params.seaLevel
  for (let i = 0; i < pos.count; i += 1) {
    if (!field) {
      pos.setY(i, 0)
      wetAttr.setX(i, 0)
      depthAttr.setX(i, 0)
      liftAttr.setX(i, 0)
      foamAttr.setX(i, 0)
      flowUAttr.setX(i, 0)
      flowVAttr.setX(i, 0)
      continue
    }
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const u = x / params.worldSize + 0.5
    const v = z / params.worldSize + 0.5
    const raw = sampleHeightField(field, u, v)
    const n = riparian ? carveRiver(raw, u, v, sea) : raw
    const surface = waterSurfaceY(n, raw, u, v, hydro, sea, params.height, riparian)
    const bed = n * params.height
    const lift = Math.max(0, surface - bed)
    const depth = sampleDepth(hydro, u, v)
    const flow = sampleFlow(hydro, u, v)
    const falls = onFallsFace(u, v) ? 1 : 0
    const dam = Math.abs(u - 0.46) < 0.018 && depth > 0.003 ? 0.85 : 0
    const fast = flow.speed > 0.045 ? Math.min(1, flow.speed * 6) : 0
    pos.setY(i, surface)
    wetAttr.setX(i, waterWetMask(n, u, v, hydro, sea, riparian))
    depthAttr.setX(i, Math.min(1, depth / 0.035))
    liftAttr.setX(i, lift)
    foamAttr.setX(i, Math.max(falls, dam, fast))
    flowUAttr.setX(i, flow.u)
    flowVAttr.setX(i, flow.v)
  }
  pos.needsUpdate = true
  wetAttr.needsUpdate = true
  depthAttr.needsUpdate = true
  liftAttr.needsUpdate = true
  foamAttr.needsUpdate = true
  flowUAttr.needsUpdate = true
  flowVAttr.needsUpdate = true
  geo.computeBoundingSphere()
}

const FOAM_NOISE = `
float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float foamValue(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}
float foamLive(vec2 uv, float t) {
  vec2 along = uv * vec2(22.0, 48.0) + vec2(t * 0.42, t * -0.1);
  vec2 chop = uv * vec2(36.0, 64.0) + vec2(t * -0.55, t * 0.22);
  float n = 0.64 * foamValue(along) + 0.36 * foamValue(chop);
  float drift = 0.5 + 0.5 * sin(uv.x * 14.0 - t * 0.7);
  n = mix(n, n * drift, 0.22);
  return smoothstep(0.58, 0.9, n);
}
`

function bindLandShader(material: MeshStandardMaterial, shoreTex: DataTexture, riparian = false) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 }
    shader.uniforms.uShore = { value: shoreTex }
    shader.uniforms.uRiparian = { value: riparian ? 1 : 0 }
    shader.uniforms.uWinter = { value: 0 }
    material.userData.uTime = shader.uniforms.uTime
    material.userData.uWinter = shader.uniforms.uWinter
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
attribute float foam;
varying float vFoam;
varying vec2 vFoamUv;`,
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vFoam = foam;
vFoamUv = uv;`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
uniform float uTime;
uniform float uRiparian;
uniform float uWinter;
uniform sampler2D uShore;
varying float vFoam;
varying vec2 vFoamUv;
${FOAM_NOISE}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
vec4 landShore = texture2D(uShore, vFoamUv);
float landWet = landShore.g * uRiparian;
roughnessFactor = mix(roughnessFactor, 0.42, clamp(landWet * 0.7, 0.0, 0.55));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
vec4 wetShore = texture2D(uShore, vFoamUv);
float wet = wetShore.g * uRiparian;
float foam = wetShore.b * step(0.08, wet);
gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.32, 0.40, 0.34), clamp(wet * 0.22, 0.0, 0.22));
gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.72, 0.74, 0.68), clamp(uWinter * 0.16, 0.0, 0.16));
gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.62, 0.60, 0.50), clamp(foam * 0.22, 0.0, 0.16));`,
    )
  }
  material.customProgramCacheKey = () => `land-goose-flat-v8-${riparian ? 1 : 0}`
}

function bindWaterShader(material: MeshPhysicalMaterial, shoreTex: DataTexture, riparian = false) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 }
    shader.uniforms.uShore = { value: shoreTex }
    shader.uniforms.uFlow = { value: 1 }
    shader.uniforms.uRiparian = { value: riparian ? 1 : 0 }
    material.userData.uTime = shader.uniforms.uTime
    material.userData.uFlow = shader.uniforms.uFlow
    material.userData.uRiparian = shader.uniforms.uRiparian
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
attribute float wet;
attribute float depthN;
attribute float lift;
attribute float foamA;
attribute float flowU;
attribute float flowV;
varying float vWet;
varying float vDepth;
varying float vFoam;
varying vec2 vFlow;
varying vec2 vShoreUv;
uniform float uTime;
uniform float uFlow;`,
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vWet = wet;
vDepth = depthN;
vFoam = foamA;
vFlow = vec2(flowU, flowV);
vShoreUv = uv;
float speed = length(vFlow);
vec2 flowDir = speed > 0.0002 ? vFlow / speed : vec2(uFlow, 0.0);
float along = dot(uv, flowDir) * 16.0 - uTime * 0.45;
float amp = min(lift * 0.42, 0.0012);
float chop = sin(along) * amp;
transformed.y += chop;`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
uniform float uTime;
uniform float uFlow;
uniform float uRiparian;
varying float vWet;
varying float vDepth;
varying float vFoam;
varying vec2 vFlow;
varying vec2 vShoreUv;
${FOAM_NOISE}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
float shore = smoothstep(0.16, 0.55, vWet);
if (shore < 0.03) discard;`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
float depth = clamp(vDepth, 0.0, 1.0);
vec3 shallow = vec3(0.22, 0.40, 0.38);
vec3 deep = vec3(0.08, 0.22, 0.26);
gl_FragColor.rgb = mix(shallow, deep, smoothstep(0.02, 0.72, depth));
float margin = 1.0 - smoothstep(0.04, 0.28, depth);
gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.36, 0.50, 0.44), margin * 0.42);
vec2 dir = length(vFlow) > 0.0002 ? normalize(vFlow) : vec2(uFlow, 0.0);
float ripple = 0.5 + 0.5 * sin(dot(vShoreUv, dir) * 10.0 - uTime * 0.4);
gl_FragColor.rgb += vec3(0.008) * ripple * (1.0 - margin * 0.65);
float live = foamLive(vShoreUv, uTime);
gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.78, 0.84, 0.80), clamp(vFoam * live * 0.7, 0.0, 0.42));
gl_FragColor.a = mix(0.9, 0.78, margin) * shore;`,
    )
  }
  material.customProgramCacheKey = () => `water-goose-flat-v12-${riparian ? 1 : 0}`
}

function createSkirtGeometry(segments: number) {
  const cols = segments + 1
  const topBottom = cols * 2 * 4
  const positions = new Float32Array((topBottom + 4) * 3)
  const indices: number[] = []

  for (let side = 0; side < 4; side += 1) {
    const base = side * cols * 2
    for (let i = 0; i < cols - 1; i += 1) {
      const t0 = base + i * 2
      const b0 = t0 + 1
      const t1 = t0 + 2
      const b1 = t0 + 3
      indices.push(t0, b0, t1, b0, b1, t1)
    }
  }

  const b = topBottom
  indices.push(b, b + 1, b + 2, b, b + 2, b + 3)

  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return geo
}

function updateSkirt(
  skirt: BufferGeometry,
  top: PlaneGeometry,
  segments: number,
  yBottom: number,
) {
  const cols = segments + 1
  const src = top.attributes.position
  const dst = skirt.attributes.position
  const edgeAt = [
    (i: number) => i,
    (i: number) => i * cols + (cols - 1),
    (i: number) => segments * cols + (cols - 1 - i),
    (i: number) => (segments - i) * cols,
  ]

  let d = 0
  for (const indexAt of edgeAt) {
    for (let i = 0; i < cols; i += 1) {
      const si = indexAt(i)
      const x = src.getX(si)
      const y = src.getY(si)
      const z = src.getZ(si)
      dst.setXYZ(d, x, y, z)
      dst.setXYZ(d + 1, x, yBottom, z)
      d += 2
    }
  }

  const half = Math.abs(src.getX(0))
  dst.setXYZ(d, -half, yBottom, half)
  dst.setXYZ(d + 1, half, yBottom, half)
  dst.setXYZ(d + 2, half, yBottom, -half)
  dst.setXYZ(d + 3, -half, yBottom, -half)

  dst.needsUpdate = true
  skirt.computeVertexNormals()
}

function RainFootprint({
  u0,
  u1,
  params,
  offsetRef,
}: {
  u0: number
  u1: number
  params: NoiseParams
  offsetRef: MutableRefObject<Offset>
}) {
  const geo = useMemo(() => {
    const cols = 16
    const rows = 8
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array((cols + 1) * (rows + 1) * 3), 3))
    const idx: number[] = []
    const w = cols + 1
    for (let j = 0; j < rows; j += 1) {
      for (let i = 0; i < cols; i += 1) {
        const a = j * w + i
        idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
      }
    }
    g.setIndex(idx)
    return g
  }, [])
  useFrame(() => {
    const pos = geo.attributes.position
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    const cols = 16
    const rows = 8
    let k = 0
    for (let j = 0; j <= rows; j += 1) {
      const v = 0.12 + (j / rows) * 0.76
      for (let i = 0; i <= cols; i += 1) {
        const u = u0 + (i / cols) * Math.max(0.04, u1 - u0)
        const cu = Math.min(1, Math.max(0, u))
        const cv = Math.min(1, Math.max(0, v))
        const y = carveRiver(sampleHeightField(field, cu, cv), cu, cv, params.seaLevel) * params.height + 0.05
        pos.setXYZ(k, (cu - 0.5) * params.worldSize, y, (cv - 0.5) * params.worldSize)
        k += 1
      }
    }
    pos.needsUpdate = true
    geo.computeBoundingSphere()
  })
  return (
    <mesh geometry={geo} frustumCulled={false} raycast={() => {}}>
      <meshBasicMaterial color="#7eb4c8" transparent opacity={0.3} depthWrite={false} side={DoubleSide} />
    </mesh>
  )
}

function Precipitation({
  weather,
  params,
  offsetRef,
  colonyRef,
}: {
  weather: WeatherKind
  params: NoiseParams
  offsetRef: MutableRefObject<Offset>
  colonyRef?: MutableRefObject<ColonyState>
}) {
  const pointsRef = useRef<Points>(null)
  const count = 640

  const { geometry, fall, dropU, dropV, dropH } = useMemo(() => {
    const positions = new Float32Array(count * 3)
    const speeds = new Float32Array(count)
    const u = new Float32Array(count)
    const v = new Float32Array(count)
    const h = new Float32Array(count)
    for (let i = 0; i < count; i += 1) {
      u[i] = 0.02 + Math.random() * 0.26
      v[i] = 0.2 + Math.random() * 0.6
      h[i] = 1.2 + Math.random() * 2.4
      speeds[i] = 0.35 + Math.random() * 0.45
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(positions, 3))
    return { geometry: geo, fall: speeds, dropU: u, dropV: v, dropH: h }
  }, [count])

  useEffect(
    () => () => {
      geometry.dispose()
    },
    [geometry],
  )

  useFrame((_, dt) => {
    const storm = colonyRef?.current.storm
    const paused = Boolean(colonyRef?.current.clock?.paused || colonyRef?.current.history?.viewingId)
    const seasonSnow = colonyRef?.current.season?.snow ?? 0
    const snowing = weather === 'snow' || seasonSnow > 0.78
    const raining = weather === 'rain' && (!storm || (storm.active && !storm.rainEnded))
    const points = pointsRef.current
    if (points) points.visible = (snowing || raining) && !paused
    if (paused || (!snowing && !raining)) return
    const attr = points?.geometry.attributes.position
    if (!attr) return
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    const vy = snowing ? 0.42 : 2.1
    const mat = points.material as { color?: Color; size?: number; opacity?: number }
    if (mat.color) mat.color.set(snowing ? '#e8ece8' : '#9fd4ea')
    if (mat.size !== undefined) mat.size = snowing ? 0.045 : 0.035
    if (mat.opacity !== undefined) mat.opacity = snowing ? 0.32 + seasonSnow * 0.12 : 0.7
    const u0 = snowing ? 0.04 : (storm?.rainU0 ?? 0.02)
    const u1 = snowing ? 0.96 : (storm?.rainU1 ?? 0.28)
    for (let i = 0; i < count; i += 1) {
      dropH[i] -= fall[i] * vy * dt
      const cu = Math.min(1, Math.max(0, dropU[i]))
      const cv = Math.min(1, Math.max(0, dropV[i]))
      const ground = sampleHeightField(field, cu, cv) * params.height
      if (dropH[i] < 0.12) {
        dropU[i] = u0 + Math.random() * Math.max(0.04, u1 - u0)
        dropV[i] = 0.16 + Math.random() * 0.68
        dropH[i] = 1.4 + Math.random() * 2.2
      }
      attr.setXYZ(i, (dropU[i] - 0.5) * params.worldSize, ground + dropH[i], (dropV[i] - 0.5) * params.worldSize)
    }
    attr.needsUpdate = true
  })

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false} raycast={() => {}} visible={false}>
      <pointsMaterial
        color="#f4f7fa"
        size={0.07}
        sizeAttenuation
        transparent
        opacity={0.72}
        depthWrite={false}
      />
    </points>
  )
}

function PlaceMarker({
  preview,
  worldSize,
}: {
  preview: { u: number; v: number; dry: boolean; y: number } | null
  worldSize: number
}) {
  const ref = useRef<Group>(null)
  useLayoutEffect(() => {
    const group = ref.current
    if (!group || !preview) return
    group.position.set((preview.u - 0.5) * worldSize, preview.y, (preview.v - 0.5) * worldSize)
    group.rotation.set(0, 0, 0)
    commitGlobe(group, worldSize)
  }, [preview, worldSize])
  if (!preview) return null
  return (
    <group ref={ref}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}}>
        <ringGeometry args={[0.07, 0.11, 28]} />
        <meshBasicMaterial color={preview.dry ? '#6b4a32' : '#a04840'} transparent opacity={0.88} depthWrite={false} />
      </mesh>
    </group>
  )
}

function TerrainPlane({
  params,
  applied,
  running,
  showTerrain,
  offsetRef,
  weather,
  intensity,
  speed,
  coverRef,
  plantMode = false,
  placeBeaverMode = false,
  onPlaceBeaver,
  onPlaceReject,
  onInspect,
  treeKind,
  onPlant,
  riparian = false,
  colonyRef,
  rainU0 = 0.02,
  rainU1 = 0.28,
  showRainBand = false,
}: SceneProps) {
  const meshRef = useRef<Mesh>(null)
  const { camera, gl, raycaster } = useThree()
  const [preview, setPreview] = useState<{ u: number; v: number; dry: boolean; y: number } | null>(null)
  const skirtRef = useRef<Mesh>(null)
  const waterMeshRef = useRef<Mesh>(null)
  const landMatRef = useRef<MeshStandardMaterial>(null)
  const waterMatRef = useRef<MeshPhysicalMaterial>(null)
  const landKey = useRef('')
  const landTick = useRef(0)
  const rainCleared = useRef(false)
  const simVis = useRef(0)
  const snowMeshRef = useRef<Mesh>(null)
  const source = applied ?? (showTerrain ? params : null)
  const yBottom = -Math.max(0.7, params.height * 0.48)

  const shoreTex = useMemo(() => {
    const size = 64
    const tex = new DataTexture(new Uint8Array(size * size * 4), size, size, RGBAFormat, UnsignedByteType)
    tex.needsUpdate = true
    tex.minFilter = LinearFilter
    tex.magFilter = LinearFilter
    return tex
  }, [])

  const { geometry, skirt, water, snow } = useMemo(() => {
    const map = applied ?? (showTerrain ? params : null)
    const field = map ? getHeightField(map, offsetRef.current.x, offsetRef.current.y) : null
    const geo = new PlaneGeometry(
      params.worldSize,
      params.worldSize,
      params.planeSegments,
      params.planeSegments,
    )
    geo.rotateX(-Math.PI / 2)
    geo.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3),
    )
    geo.setAttribute(
      'foam',
      new BufferAttribute(new Float32Array(geo.attributes.position.count), 1),
    )
    applyHeightField(
      geo,
      field,
      params.worldSize,
      params.height,
      coverRef.current,
      shoreTex,
      riparian,
      params.seaLevel,
    )
    const waterSeg = 144
    const waterGeo = new PlaneGeometry(params.worldSize, params.worldSize, waterSeg, waterSeg)
    waterGeo.rotateX(-Math.PI / 2)
    applyWaterSurface(waterGeo, field, params, defaultHydro, riparian)
    const skirtGeo = createSkirtGeometry(params.planeSegments)
    updateSkirt(skirtGeo, geo, params.planeSegments, yBottom)
    const snowGeo = geo.clone()
    snowGeo.setAttribute('cover', new BufferAttribute(new Float32Array(geo.attributes.position.count), 1))
    return { geometry: geo, skirt: skirtGeo, water: waterGeo, snow: snowGeo }
  }, [params, applied, showTerrain, offsetRef, yBottom, coverRef, shoreTex, riparian])

  useEffect(
    () => () => {
      geometry.dispose()
      skirt.dispose()
      water.dispose()
      snow.dispose()
    },
    [geometry, skirt, water, snow],
  )

  useEffect(
    () => () => {
      shoreTex.dispose()
    },
    [shoreTex],
  )

  useEffect(() => {
    const land = landMatRef.current
    if (land && land.userData.landBound !== riparian) {
      bindLandShader(land, shoreTex, riparian)
      land.userData.landBound = riparian
      land.needsUpdate = true
    }
    const waterMat = waterMatRef.current
    const waterKey = `v12-${riparian ? 1 : 0}`
    if (waterMat && waterMat.userData.foamBound !== waterKey) {
      bindWaterShader(waterMat, shoreTex, riparian)
      waterMat.userData.foamBound = waterKey
      waterMat.needsUpdate = true
    }
  }, [geometry, shoreTex, source, riparian])

  useEffect(() => {
    if (!placeBeaverMode && !onInspect) {
      setPreview(null)
      return
    }
    const canvas = gl.domElement
    const pointer = new Vector2()
    const down = { x: 0, y: 0, active: false }
    const pick = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const land = meshRef.current
      const water = waterMeshRef.current
      const hits = raycaster.intersectObjects([land, water].filter(Boolean) as Mesh[], false)
      const hit = hits[0]
      if (!hit) return null
      const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
      const hydro = colonyRef?.current.hydro ?? defaultHydro
      const sample = samplePlacePoint(params, field, hit.point, hydro)
      if (!sample) return null
      return { ...sample, y: hit.point.y }
    }
    const onMove = (event: PointerEvent) => {
      if (!placeBeaverMode) return
      setPreview(pick(event.clientX, event.clientY))
    }
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      down.x = event.clientX
      down.y = event.clientY
      down.active = true
    }
    const onUp = (event: PointerEvent) => {
      if (!down.active || event.button !== 0) return
      down.active = false
      const dragged = Math.hypot(event.clientX - down.x, event.clientY - down.y) > PLACE_DRAG_PX
      if (dragged) return
      const next = pick(event.clientX, event.clientY)
      if (!next) return
      if (placeBeaverMode) {
        if (!next.dry) {
          onPlaceReject?.()
          return
        }
        onPlaceBeaver?.(next.u, next.v)
        return
      }
      onInspect?.(next.u, next.v)
    }
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointerup', onUp)
    return () => {
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
    }
  }, [placeBeaverMode, gl, camera, raycaster, params, offsetRef, colonyRef, onPlaceBeaver, onPlaceReject, onInspect])

  useFrame((_, dt) => {
    const simClock = colonyRef?.current.clock
    const paused = Boolean(simClock?.paused || colonyRef?.current.history?.viewingId)
    if (!paused) simVis.current += Math.min(0.033, Math.max(0, simClock?.lastSimDt ?? 0))
    const t = simVis.current
    if (landMatRef.current?.userData.uTime) landMatRef.current.userData.uTime.value = t
    if (landMatRef.current?.userData.uWinter) {
      landMatRef.current.userData.uWinter.value = colonyRef?.current.season?.winter ?? 0
    }
    if (waterMatRef.current?.userData.uTime) waterMatRef.current.userData.uTime.value = t
    const hydro = colonyRef?.current.hydro ?? defaultHydro
    if (waterMatRef.current?.userData.uFlow) {
      waterMatRef.current.userData.uFlow.value = riverDownstreamSign() * (hydro.flow ?? 1)
    }
    if (waterMatRef.current?.userData.uRiparian) waterMatRef.current.userData.uRiparian.value = riparian ? 1 : 0

    const geo = meshRef.current?.geometry
    const skirtGeo = skirtRef.current?.geometry
    if (!(geo instanceof PlaneGeometry) || !skirtGeo) return

    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    const sampleH = (u: number, v: number) => sampleHeightField(field, u, v)
    const simDt = paused ? 0 : (simClock?.lastSimDt ?? 0)
    const storm = colonyRef?.current.storm
    const rainLive = weather === 'rain' && (!riparian || (Boolean(storm?.active) && !storm?.rainEnded))
    if (riparian && storm?.rainEnded && !rainCleared.current) {
      coverRef.current.water.fill(0)
      rainCleared.current = true
    } else if (rainLive) {
      rainCleared.current = false
    }
    if (!riparian && running && (weather === 'rain' || weather === 'snow')) {
      stepWeather(coverRef.current, sampleH, weather, Math.min(0.05, dt), speed, intensity, params.height)
    } else if (riparian && weather === 'snow' && simDt > 0) {
      stepWeather(coverRef.current, sampleH, 'snow', simDt, simClock?.speed ?? 1, intensity, params.height)
    }

    if (!running && !rainLive && weather !== 'snow' && !riparian) return
    const season = colonyRef?.current.season
    if (riparian && season && weather !== 'snow' && simDt > 0) {
      stepSeasonCover(coverRef.current, sampleH, season.snow, simDt)
    }
    const ice = season?.ice ?? 0
    const snow = season?.snow ?? 0
    const ox = offsetRef.current.x
    const oy = offsetRef.current.y
    const last = landKey.current.split('|').map(Number)
    landTick.current += 1
    const landDirty =
      landKey.current === '' ||
      Math.hypot(ox - (last[0] || 0), oy - (last[1] || 0)) > 0.0008 ||
      Math.abs(hydro.upstreamLevel - (last[2] || 0)) > 0.002 ||
      Math.abs(hydro.pondArea - (last[3] || 0)) > 0.045 ||
      Math.abs(ice - (last[4] || 0)) > 0.05 ||
      Math.abs(snow - (last[5] || 0)) > 0.05 ||
      (riparian && landTick.current % 16 === 0)
    if (landDirty) {
      landKey.current = `${ox}|${oy}|${hydro.upstreamLevel}|${hydro.pondArea}|${ice}|${snow}`
      const colony = colonyRef?.current
      const rocks = riparian ? buildRiparianLayout(field, params).rocks : []
      const snowCuts: SnowCut[] = []
      if (colony) {
        for (const tree of colony.forest.trees) {
          snowCuts.push({ u: tree.position.u, v: tree.position.v, r: 0.02 })
        }
        for (const trail of colony.territory.trails) {
          snowCuts.push({ u: trail.u, v: trail.v, r: 0.015 })
        }
      }
      for (const rock of rocks) {
        snowCuts.push({ u: rock.u, v: rock.v, r: 0.016 * Math.max(0.7, rock.scale) })
      }
      applyHeightField(
        geo,
        field,
        params.worldSize,
        params.height,
        coverRef.current,
        shoreTex,
        riparian,
        params.seaLevel,
        hydro,
        colony?.succession,
        season,
        snowCuts,
      )
      updateSkirt(skirtGeo, geo, params.planeSegments, yBottom)
      const snowGeo = snowMeshRef.current?.geometry
      if (snowGeo instanceof PlaneGeometry) {
        const depth = applySnowCover(snowGeo, geo, coverRef.current, params.worldSize)
        if (snowMeshRef.current) snowMeshRef.current.visible = (season?.snow ?? 0) > 0.35 && depth > 0.004
      }
      if (import.meta.env.DEV) publishTerrain(geo, hydro.storage ?? 0)
      const waterGeo = waterMeshRef.current?.geometry
      if (waterGeo instanceof PlaneGeometry) {
        applyWaterSurface(waterGeo, field, params, hydro, riparian)
      }
    }
    const waterMat = waterMatRef.current
    if (waterMat && riparian) {
      const autumn = season?.autumn ?? 0
      const summer = season?.summer ?? 0
      waterMat.color.setRGB(
        0.16 + autumn * 0.02,
        0.32 + summer * 0.02,
        0.3 - autumn * 0.02,
        SRGBColorSpace,
      )
      waterMat.opacity = 0.94
      waterMat.roughness = 0.62 + ice * 0.08
      waterMat.transmission = 0
      waterMat.envMapIntensity = 0.2
    }
  })

  return (
    <group>
      <mesh
        ref={meshRef}
        geometry={geometry}
        receiveShadow={riparian}
        onPointerDown={(event) => {
          if (placeBeaverMode) return
          const u = event.point.x / params.worldSize + 0.5
          const v = event.point.z / params.worldSize + 0.5
          if (u < 0 || u > 1 || v < 0 || v > 1) return
          if (!plantMode || !onPlant || !source) return
          event.stopPropagation()
          const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
          if (!canGrowTree(params, field, coverRef.current, u, v, colonyRef?.current.hydro ?? defaultHydro)) return
          onPlant({
            id: `${Date.now()}-${Math.round(u * 1000)}-${Math.round(v * 1000)}`,
            kind: treeKind ?? 'facet',
            u,
            v,
            scale: 0.52 + Math.random() * 0.16,
            yaw: Math.random() * Math.PI * 2,
          })
        }}
      >
        <meshStandardMaterial
          ref={landMatRef}
          vertexColors={Boolean(source)}
          color={source ? '#ffffff' : '#c5c5c5'}
          roughness={riparian ? 1 : weather === 'snow' ? 0.94 : 0.86}
          metalness={0}
          envMapIntensity={riparian ? 0.06 : 0.12}
          wireframe={!source}
        />
      </mesh>
      {source ? (
        <mesh ref={snowMeshRef} geometry={snow} raycast={() => {}} visible={false}>
          <meshStandardMaterial
            color="#e4e7e2"
            roughness={1}
            metalness={0}
            transparent
            opacity={0.94}
            depthWrite={false}
            ref={(material) => {
              if (material && material.userData.snowBound !== true) {
                bindSnowShader(material)
                material.userData.snowBound = true
              }
            }}
          />
        </mesh>
      ) : null}
      {source ? (
        <>
          <mesh
            ref={waterMeshRef}
            geometry={water}
            renderOrder={1}
            raycast={placeBeaverMode || riparian ? Mesh.prototype.raycast : () => {}}
          >
            <meshPhysicalMaterial
              ref={waterMatRef}
              color={riparian ? '#5e8c84' : '#4ec8f0'}
              transparent
              opacity={riparian ? 0.94 : 0.38}
              roughness={riparian ? 0.62 : 0.08}
              metalness={0}
              transmission={riparian ? 0 : 0.35}
              thickness={riparian ? 0.2 : 0.4}
              ior={1.333}
              envMapIntensity={riparian ? 0.08 : 0.8}
              depthWrite={false}
            />
          </mesh>
          <mesh ref={skirtRef} geometry={skirt} raycast={() => {}} receiveShadow={riparian}>
            <meshStandardMaterial
              color={riparian ? '#8a8478' : '#f2f2f2'}
              roughness={0.96}
              metalness={0}
              side={DoubleSide}
            />
          </mesh>
        </>
      ) : null}
      {source ? (
        <Precipitation
          weather={weather}
          params={params}
          offsetRef={offsetRef}
          colonyRef={colonyRef}
        />
      ) : null}
      {source && riparian ? (
        <RiparianEnvironment params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {placeBeaverMode ? <PlaceMarker preview={preview} worldSize={params.worldSize} /> : null}
      {riparian && showRainBand ? (
        <RainFootprint u0={rainU0} u1={rainU1} params={params} offsetRef={offsetRef} />
      ) : null}
    </group>
  )
}

const CANVAS_GL = { alpha: false, antialias: true, powerPreference: 'high-performance' as const }
const CANVAS_DPR: [number, number] = [1, 1.75]
const SHADOW_MAP: [number, number] = [1536, 1536]
const SHADOWS = { enabled: true, type: PCFSoftShadowMap }

const SPRING_BG = new Color('#d6ddd4')
const SUMMER_BG = new Color('#c8d4b6')
const AUTUMN_BG = new Color('#d6c8b0')
const WINTER_BG = new Color('#cfd4ce')
const SPRING_FOG = new Color('#c6cec5')
const SUMMER_FOG = new Color('#c2ccb8')
const AUTUMN_FOG = new Color('#d0c4b0')
const WINTER_FOG = new Color('#b4bbb4')

function SeasonAtmosphere({
  colonyRef,
  riparian,
  weather,
}: {
  colonyRef?: MutableRefObject<ColonyState>
  riparian: boolean
  weather: WeatherKind
}) {
  const { scene } = useThree()
  const bg = useRef(new Color('#d6ddd4'))
  const fogC = useRef(new Color('#c6cec5'))
  const want = useRef(new Color())
  const sun = useRef<{ intensity: number; color: Color } | null>(null)
  useFrame((_, dt) => {
    if (!riparian || weather !== 'clear' || !colonyRef) return
    const s = colonyRef.current.season
    if (!s) return
    const k = 1 - Math.exp(-1.5 * dt)
    want.current.setRGB(
      SPRING_BG.r * s.spring + SUMMER_BG.r * s.summer + AUTUMN_BG.r * s.autumn + WINTER_BG.r * s.winter,
      SPRING_BG.g * s.spring + SUMMER_BG.g * s.summer + AUTUMN_BG.g * s.autumn + WINTER_BG.g * s.winter,
      SPRING_BG.b * s.spring + SUMMER_BG.b * s.summer + AUTUMN_BG.b * s.autumn + WINTER_BG.b * s.winter,
    )
    bg.current.lerp(want.current, k)
    if (scene.background instanceof Color) scene.background.copy(bg.current)
    want.current.setRGB(
      SPRING_FOG.r * s.spring + SUMMER_FOG.r * s.summer + AUTUMN_FOG.r * s.autumn + WINTER_FOG.r * s.winter,
      SPRING_FOG.g * s.spring + SUMMER_FOG.g * s.summer + AUTUMN_FOG.g * s.autumn + WINTER_FOG.g * s.winter,
      SPRING_FOG.b * s.spring + SUMMER_FOG.b * s.summer + AUTUMN_FOG.b * s.autumn + WINTER_FOG.b * s.winter,
    )
    fogC.current.lerp(want.current, k)
    const fog = scene.fog
    if (fog) {
      fog.color.copy(fogC.current)
      if ('density' in fog) {
        fog.density = 0.012 + s.winter * 0.004 + s.autumn * 0.002
      }
    }
    if (!sun.current) {
      scene.traverse((obj) => {
        const light = obj as unknown as { isDirectionalLight?: boolean; castShadow?: boolean; intensity: number; color: Color }
        if (light.isDirectionalLight && light.castShadow) sun.current = light
      })
    }
    if (sun.current) {
      sun.current.intensity = 0.58 + s.summer * 0.06 - s.winter * 0.08
      sun.current.color.setRGB(1, 0.96 - s.winter * 0.08 + s.autumn * 0.02, 0.86 - s.winter * 0.1 + s.autumn * 0.05)
    }
  })
  return null
}

const skyColor = new Color()
const groundColor = new Color()
const bgColor = new Color()
const fogColor = new Color()

function SettleLights({
  look,
  reduceMotion,
}: {
  look: {
    bg: string
    ambient: number
    hemi: number
    hemiSky: string
    hemiGround: string
    sun: number
    fill: number
    fog: [string, number] | [string, number, number]
  }
  reduceMotion: boolean
}) {
  const { gl, scene } = useThree()
  const amb = useRef(look.ambient)
  const hemi = useRef(look.hemi)
  const sun = useRef(look.sun)
  const fill = useRef(look.fill)
  const bg = useRef(new Color(look.bg))
  const sky = useRef(new Color(look.hemiSky))
  const ground = useRef(new Color(look.hemiGround))
  const fog = useRef(new Color(look.fog[0]))
  useFrame((_, dt) => {
    const k = reduceMotion ? 1 : 1 - Math.exp(-Math.min(0.05, dt) * 1.6)
    amb.current += (look.ambient - amb.current) * k
    hemi.current += (look.hemi - hemi.current) * k
    sun.current += (look.sun - sun.current) * k
    fill.current += (look.fill - fill.current) * k
    bgColor.set(look.bg)
    skyColor.set(look.hemiSky)
    groundColor.set(look.hemiGround)
    fogColor.set(look.fog[0])
    bg.current.lerp(bgColor, k)
    sky.current.lerp(skyColor, k)
    ground.current.lerp(groundColor, k)
    fog.current.lerp(fogColor, k)
    gl.setClearColor(bg.current, 1)
    if (scene.background instanceof Color) scene.background.copy(bg.current)
    if (scene.fog && 'color' in scene.fog) scene.fog.color.copy(fog.current)
    const ambient = scene.getObjectByName('ease-ambient') as AmbientLight | undefined
    const skyLight = scene.getObjectByName('ease-hemi') as HemisphereLight | undefined
    const sunLight = scene.getObjectByName('ease-sun') as DirectionalLight | undefined
    const fillLight = scene.getObjectByName('ease-fill') as DirectionalLight | undefined
    if (ambient) ambient.intensity = amb.current
    if (skyLight) {
      skyLight.intensity = hemi.current
      skyLight.color.copy(sky.current)
      skyLight.groundColor.copy(ground.current)
    }
    if (sunLight) sunLight.intensity = sun.current
    if (fillLight) fillLight.intensity = fill.current
  })
  return null
}

function SceneView({
  params,
  applied,
  running,
  showTerrain,
  offsetRef,
  weather,
  intensity,
  speed,
  coverRef,
  plantMode = false,
  placeBeaverMode = false,
  onPlaceBeaver,
  onPlaceReject,
  pinBeaverId = null,
  allowOrbit = false,
  hudShift = 0,
  frameKey = 0,
  deleteMode = false,
  treeKind,
  trees = [],
  onPlant,
  onRemove,
  riparian = false,
  wetlandLook = false,
  colonyRef,
  selectedBeaverId = null,
  onSelectBeaver,
  followPos,
  followCamera = false,
  cameraMode = 'free',
  showTerritory = false,
  showTreeTargets = false,
  showResourceNodes = false,
  showWaterChange = false,
  showEcologicalZones = false,
  showDamGuide = false,
  showFlow = false,
  selectedTownPlace = null,
  onSelectTownPlace,
  showBench = false,
  onInspect,
  rainU0 = 0.02,
  rainU1 = 0.28,
  showRainBand = false,
  cameraLook = null,
  reduceMotion = false,
  showTitleBeaver = false,
  onTitleBeaver,
  onHoverLabel,
}: SceneProps) {
  const hasLand = applied !== null || showTerrain
  const look = useMemo(
    () =>
      riparian && weather === 'clear'
        ? {
            bg: '#cdd8c4',
            fog: ['#c8d4c0', 0.008] as [string, number],
            ambient: 0.74,
            hemiSky: '#e7eef0',
            hemiGround: '#7d8a58',
            hemi: 0.52,
            sun: 0.42,
            fill: 0.18,
          }
        : sceneAtmosphere(weather),
    [riparian, weather],
  )
  const landscape = riparian || wetlandLook
  const clearColor = look.bg

  return (
    <Canvas
      className="scene-canvas"
      shadows={riparian ? SHADOWS : false}
      gl={CANVAS_GL}
      onCreated={({ gl, scene }) => {
        gl.setClearColor(clearColor, 1)
        gl.toneMapping = ACESFilmicToneMapping
        gl.toneMappingExposure = 0.98
        gl.shadowMap.type = PCFSoftShadowMap
        scene.background = new Color(clearColor)
      }}
      style={{
        position: 'absolute',
        inset: 0,
        background: clearColor,
        cursor: plantMode || placeBeaverMode ? 'crosshair' : deleteMode || riparian ? 'pointer' : 'auto',
      }}
      camera={{
        position: landscape
          ? [params.worldSize * 0.95, params.worldSize * 1.18, params.worldSize * 0.18]
          : [params.worldSize * 0.9, params.worldSize * 0.52, params.worldSize * 1.05],
        fov: landscape ? 36 : 42,
      }}
      dpr={CANVAS_DPR}
    >
      <color attach="background" args={[look.bg]} />
      {riparian && weather === 'clear' ? (
        <fogExp2 attach="fog" args={look.fog as [string, number]} />
      ) : (
        <fog attach="fog" args={look.fog as [string, number, number]} />
      )}
      <SettleLights look={look} reduceMotion={reduceMotion} />
      <ambientLight name="ease-ambient" intensity={look.ambient} />
      <hemisphereLight name="ease-hemi" color={look.hemiSky} groundColor={look.hemiGround} intensity={look.hemi} />
      <directionalLight
        name="ease-sun"
        position={[params.worldSize * 0.72, params.worldSize * 0.58, params.worldSize * 0.22]}
        intensity={look.sun}
        color="#fff4e4"
        castShadow={riparian}
        shadow-mapSize={SHADOW_MAP}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-radius={3.5}
        shadow-camera-near={0.4}
        shadow-camera-far={params.worldSize * 3.2}
        shadow-camera-left={-params.worldSize * 0.68}
        shadow-camera-right={params.worldSize * 0.68}
        shadow-camera-top={params.worldSize * 0.68}
        shadow-camera-bottom={-params.worldSize * 0.68}
      />
      <directionalLight name="ease-fill" position={[-5.2, 3.4, -4.2]} intensity={look.fill} color="#b8c4c8" />
      {riparian && weather === 'clear' ? (
        <Environment preset="forest" background={false} environmentIntensity={0.12} />
      ) : null}
      {riparian ? <SeasonAtmosphere colonyRef={colonyRef} riparian={riparian} weather={weather} /> : null}
      <SkyField
        weather={weather}
        worldSize={params.worldSize}
        intensity={intensity}
        speed={speed}
        reduceMotion={reduceMotion}
        colonyRef={colonyRef}
      />
      {!hasLand ? (
        <Grid
          infiniteGrid
          fadeDistance={36}
          fadeStrength={1.15}
          cellSize={1}
          cellThickness={0.55}
          cellColor={look.bg === '#070b16' ? '#2a3140' : '#d0d0d0'}
          sectionSize={4}
          sectionThickness={1.05}
          sectionColor={look.bg === '#070b16' ? '#3a4254' : '#c5c5c5'}
        />
      ) : null}
      <TerrainPlane
        params={params}
        applied={applied}
        running={running}
        showTerrain={showTerrain}
        offsetRef={offsetRef}
        weather={weather}
        intensity={intensity}
        speed={speed}
        coverRef={coverRef}
        plantMode={plantMode}
        placeBeaverMode={placeBeaverMode}
        onPlaceBeaver={onPlaceBeaver}
        onPlaceReject={onPlaceReject}
        onInspect={onInspect}
        treeKind={treeKind}
        onPlant={onPlant}
        riparian={riparian}
        colonyRef={colonyRef}
        rainU0={rainU0}
        rainU1={rainU1}
        showRainBand={showRainBand}
      />
      {hasLand ? (
        <TreeField
          trees={trees}
          params={params}
          offsetRef={offsetRef}
          coverRef={coverRef}
          weather={weather}
          intensity={intensity}
          speed={speed}
          running={running}
          pickable={deleteMode}
          onRemove={onRemove}
          colonyRef={colonyRef}
        />
      ) : null}
      {hasLand && riparian && colonyRef ? (
        <ForestField params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {hasLand && riparian && colonyRef ? (
        <WetlandField params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {hasLand && riparian && colonyRef ? (
        <WildlifeField params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {hasLand && riparian && colonyRef ? (
        <IceField params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {hasLand && riparian && colonyRef ? (
        <DamField params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {hasLand && riparian && colonyRef ? (
        <LodgeField params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {hasLand && riparian && colonyRef ? (
        <WaterfallField params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {hasLand && riparian && colonyRef ? (
        <TownField
          params={params}
          offsetRef={offsetRef}
          colonyRef={colonyRef}
          selected={selectedTownPlace ?? null}
          onSelect={(id) => onSelectTownPlace?.(id)}
          onHover={onHoverLabel}
        />
      ) : null}
      {hasLand && riparian && colonyRef && showTerritory ? (
        <TerritoryField params={params} offsetRef={offsetRef} colonyRef={colonyRef} />
      ) : null}
      {hasLand &&
      riparian &&
      colonyRef &&
      (showTreeTargets || showResourceNodes || showWaterChange || showEcologicalZones || showDamGuide || showFlow) ? (
        <OverlayField
          params={params}
          offsetRef={offsetRef}
          colonyRef={colonyRef}
          showTreeTargets={showTreeTargets}
          showResourceNodes={showResourceNodes}
          showWaterChange={showWaterChange}
          showEcologicalZones={showEcologicalZones}
          showDamGuide={showDamGuide}
          showFlow={showFlow}
        />
      ) : null}
      {hasLand && riparian && colonyRef && followPos ? (
        <BeaverField
          params={params}
          trees={trees}
          colonyRef={colonyRef}
          selectedId={selectedBeaverId}
          pinId={pinBeaverId}
          onSelect={(id) => onSelectBeaver?.(id)}
          onHover={onHoverLabel}
          followId={selectedBeaverId}
          followPos={followPos}
          offsetRef={offsetRef}
        />
      ) : null}
      {showBench ? <ScaleBench /> : null}
      {showTitleBeaver ? (
        <TitleMascot params={params} offsetRef={offsetRef} onGreet={() => onTitleBeaver?.()} />
      ) : null}
      <CameraRig
        mode={followCamera && cameraMode === 'free' ? 'follow' : cameraMode}
        params={params}
        offsetRef={offsetRef}
        colonyRef={colonyRef}
        followPos={followPos ?? idleFollow}
        selectedId={selectedBeaverId}
        allowOrbit={allowOrbit}
        hudShift={hudShift}
        frameKey={frameKey}
        bench={showBench}
        look={cameraLook}
        reduceMotion={reduceMotion}
      />
    </Canvas>
  )
}

export const Scene = memo(SceneView)
