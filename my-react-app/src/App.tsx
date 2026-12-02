import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import { onAuthStateChanged } from 'firebase/auth'
import { Vector3 } from 'three'
import { AccountBar } from './AccountBar'
import type { CameraLook, CameraMode } from './components/CameraRig'
import type { OverlayToggles } from './components/ColonyStats'
import { GameChrome, type RosterBeaver } from './interface/GameChrome'
import { LESSONS, type LessonId } from './interface/lessons'
import { GUIDE_STEPS, nextGuide, riverLook, titleLook, TOUR, type GameTab, type GuideId, type Phase } from './interface/journey'
import { setAmbience } from './interface/ambience'
import { clearSession, loadSession, readMute, saveSession, writeMute } from './interface/session'
import { auth } from './firebase'
import { completeParams, defaultNoiseParams, type NoiseParams } from './perlin'
import { Scene } from './Scene'
import { ageLabel, carriedLabel, lifeStageLabel, poseForTask, sexLabel, targetLabel, taskLabel, taskResult, type BeaverAgent, type Sex } from './simulation/Beaver'
import {
  colonyHeadline,
  createFoundingColony,
  createWaitingColony,
  emptyKnobs,
  ensureKnobs,
} from './simulation/Colony'
import { lodgeStageLabel } from './simulation/Lodge'
import { colonyCensus } from './simulation/Population'
import { seasonLabel } from './simulation/Season'
import { successionStats } from './simulation/Succession'
import { wildlifeStats } from './simulation/Wildlife'
import {
  calendarOf,
  ensureClock,
  pauseSim,
  resumeSim,
  setSimSpeed,
  type SimSpeed,
} from './simulation/SimulationEngine'
import {
  colonyAgeYears,
  landscapeCard,
  liveAgeYears,
  restoreSnapshot,
  returnToLive,
  viewLiveClone,
  viewingSnapshot,
  type EcoEvent,
  type LandscapeCard,
} from './simulation/Timeline'
import { sampleDepth, sampleFlow, riverDownstreamSign } from './simulation/Hydrology'
import { heightToMetres } from './simulation/Scale'
import { modelDepthPhrase, placeCopy, startStorm, type TownPlaceId } from './simulation/Town'
import { BRIDGE_U, HOUSES, PLOTS, townV, valleyAxis } from './simulation/Valley'
import { forestStats } from './simulation/TreeResource'
import type { TreeSpot } from './TreeField'
import { DEFAULT_TREE_KIND, type TreeKind } from './treeCatalog'
import { loadUserSite, saveUserSite } from './userSite'
import { VoxelScene } from './VoxelScene'
import { clearWeatherCover, createWeatherCover, type WeatherKind } from './weather'
import './App.css'

type SideSection = 'metrics' | 'stages' | 'tools' | null

function waitingResourceStats() {
  return {
    availableBranches: 0,
    woodCollected: 0,
    treesCut: 0,
    treesCutPresent: 0,
    damLength: 0,
    damHeight: 0,
    damMaterial: 0,
    constructionProgress: 0,
    waterLevel: 0.02,
    downstreamLevel: 0.02,
    upstreamDepth: 0,
    downstreamDepth: 0,
    pondArea: 0,
    floodedArea: 0,
    upstreamDelta: 0,
    addedStorage: 0,
    inundatedDelta: 0,
    bypassFlow: 0,
    gapOpen: false,
    twinPondArea: 0,
    twinUpstream: 0.02,
    stormActive: false,
    stormDone: false,
    townPeak: 0,
    twinTownPeak: 0,
    townPeakDay: 0,
    twinTownPeakDay: 0,
    pathFloodDays: 0,
    twinPathFloodDays: 0,
    storageHeld: 0,
    twinStorageHeld: 0,
    townNote: '',
    townMarker: 0,
    pathWet: false,
    gardenWet: false,
    meadowWet: false,
    lodgeStage: 'Small branch pile',
    lodgeMaterial: 0,
    lodgeSize: 0,
    population: 0,
    adults: 0,
    subadults: 0,
    yearlings: 0,
    kits: 0,
    wetlandArea: 0,
    treesRemaining: 0,
    deadTrees: 0,
    floodedForestArea: 0,
    wetlandWildlife: 'Sparse',
    plantCount: 0,
    season: 'Autumn',
    colonyAgeYears: 0,
    clockYear: 1,
    clockMonth: 'September',
    clockDay: 6,
    clockPaused: true,
    clockSpeed: 5 as SimSpeed,
    achievedSpeed: 5,
    clockDayOfYear: 249,
    knobs: emptyKnobs(),
    headline: 'Place a beaver on the land. They will look along the river for a dam site.',
  }
}

function waitingTimelineView() {
  return {
    ageYears: 0,
    liveAgeYears: 0,
    viewing: false,
    viewingLabel: '',
    events: [] as EcoEvent[],
    yearReady: [0],
    liveCard: {
      ageYears: 0,
      pondArea: 0,
      wetlandArea: 0,
      treesCut: 0,
      population: 0,
      damCompletion: 0,
    } as LandscapeCard,
    viewCard: null as LandscapeCard | null,
    livePaused: true,
  }
}

function App() {
  const [phase, setPhase] = useState<Phase>('cover')
  const [tourIndex, setTourIndex] = useState(0)
  const [gameTab, setGameTab] = useState<GameTab>('valley')
  const [guideDone, setGuideDone] = useState<GuideId[]>([])
  const [guideHidden, setGuideHidden] = useState(false)
  const [savedSession, setSavedSession] = useState(() => loadSession())
  const [muted, setMuted] = useState(() => readMute())
  const [reduceMotion, setReduceMotion] = useState(false)
  const [greet, setGreet] = useState('')
  const [feedback, setFeedback] = useState('')
  const [stamp, setStamp] = useState<'beaver' | 'dam' | 'rain' | 'journal' | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [hover, setHover] = useState<{ label: string; x: number; y: number } | null>(null)
  const [roster, setRoster] = useState<RosterBeaver[]>([])
  const [cameraLook, setCameraLook] = useState<CameraLook | null>(null)
  const guideDoneRef = useRef<GuideId[]>([])
  const phaseRef = useRef<Phase>('cover')
  const villageSeenRef = useRef(false)
  const journalSeenRef = useRef(false)
  const gameTabRef = useRef<GameTab>('valley')
  const rosterFinger = useRef('')
  const doneCount = useRef(0)
  const [founderName, setFounderName] = useState('Maple')
  const [founderSex, setFounderSex] = useState<Sex | null>('female')
  const [frameKey, setFrameKey] = useState(0)
  const [, setMenu] = useState<'water' | 'settings' | null>(null)
  const [params, setParams] = useState(defaultNoiseParams)
  const [applied, setApplied] = useState<NoiseParams | null>({ ...defaultNoiseParams })
  const [mapOpen, setMapOpen] = useState(false)
  const [simOpen, setSimOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [, setSideSection] = useState<SideSection>(null)
  const [placeNote, setPlaceNote] = useState('')
  const [notice, setNotice] = useState('')
  const noticeShown = useRef('')
  const [pinBeaverId, setPinBeaverId] = useState<string | null>(null)
  const [calibrate, setCalibrate] = useState(false)
  const [running] = useState(false)
  const [hasSim] = useState(false)
  const [tab, setTab] = useState<'model' | 'voxel' | 'tree' | 'colony'>('colony')
  const [treeTool] = useState<'place' | 'delete'>('place')
  const [treeKind] = useState<TreeKind>(DEFAULT_TREE_KIND)
  const [speed, setSpeed] = useState(1)
  const [weather, setWeather] = useState<WeatherKind>('clear')
  const [weatherRate, setWeatherRate] = useState(1)
  const [note, setNote] = useState('')
  const [trees, setTrees] = useState<TreeSpot[]>([])
  const [cloudStatus, setCloudStatus] = useState('Not signed in')
  const [user, setUser] = useState<User | null>(null)
  const readyToSave = useRef(false)
  const offsetRef = useRef({ x: 0, y: 0 })
  const coverRef = useRef(createWeatherCover())
  const colonyRef = useRef(createWaitingColony())
  const statsFinger = useRef('')
  const inspectFinger = useRef('')
  const followPos = useRef(new Vector3())
  const [selectedBeaverId, setSelectedBeaverId] = useState<string | null>(null)
  const [, setInspectBeaver] = useState<BeaverAgent | null>(null)
  const [followCamera, setFollowCamera] = useState(false)
  const [cameraMode, setCameraMode] = useState<CameraMode>('colony')
  const [, setCompareSide] = useState<'before' | 'after' | 'nodam' | null>(null)
  const [layers, setLayers] = useState<OverlayToggles>({
    territory: false,
    treeTargets: false,
    resourceNodes: false,
    waterChange: false,
    ecologicalZones: false,
    flow: false,
  })
  const [selectedTownPlace, setSelectedTownPlace] = useState<TownPlaceId | null>(null)
  const [, setHideStormCard] = useState(false)
  const [, setRainOpen] = useState(false)
  const [rainIntensity, setRainIntensity] = useState(1)
  const [rainDays, setRainDays] = useState(36)
  const [rainU0, setRainU0] = useState(0.02)
  const [rainU1, setRainU1] = useState(0.28)
  const probeRef = useRef<{ u: number; v: number } | null>(null)
  const [, setProbe] = useState<{
    u: number
    v: number
    depth: number
    flowU: number
    flowV: number
    history: number[]
    day: number
  } | null>(null)
  const [resourceStats, setResourceStats] = useState(waitingResourceStats)
  const [timelineView, setTimelineView] = useState(waitingTimelineView)

  useEffect(() => {
    if (!auth) return
    return onAuthStateChanged(auth, setUser)
  }, [])

  useEffect(() => {
    if (!user) {
      readyToSave.current = false
      setCloudStatus('Not signed in')
      return
    }

    readyToSave.current = false
    setCloudStatus('Loading…')
    loadUserSite(user)
      .then((site) => {
        if (site) {
          setParams(site.params)
          setApplied(site.params)
          setTab(site.tab)
          setMapOpen(site.mapOpen)
          setSimOpen(site.simOpen)
          setSpeed(site.speed)
          setNote(site.note)
          setCloudStatus('Loaded from your login')
        } else {
          setCloudStatus('New account — saving this studio')
        }
        readyToSave.current = true
      })
      .catch(() => {
        setCloudStatus('Could not load (enable Firestore + test rules)')
        readyToSave.current = true
      })
  }, [user])

  const liveParams = useMemo(() => completeParams(params), [params])
  const liveApplied = useMemo(() => (applied ? completeParams(applied) : null), [applied])
  const onPlant = useCallback((spot: TreeSpot) => {
    setTrees((list) => [...list, spot])
  }, [])
  const onRemove = useCallback((id: string) => {
    setTrees((list) => list.filter((spot) => spot.id !== id))
  }, [])
  const onPlaceBeaver = useCallback(
    (u: number, v: number) => {
      if (!founderSex) return
      const name = founderName.trim()
      if (!name) return
      const next = createFoundingColony({ name, sex: founderSex, u, v })
      colonyRef.current = next
      statsFinger.current = ''
      inspectFinger.current = ''
      setSelectedBeaverId(null)
      setInspectBeaver(null)
      setFollowCamera(false)
      setCameraMode('dam')
      setCameraLook(null)
      setGameTab('colony')
      setPhase('live')
      setGuideDone((done) => (done.includes('beaver') ? done : [...done, 'beaver']))
      const clock = ensureClock(next.clock)
      clock.speed = 1
      pauseSim(clock)
      next.clock = clock
      setFrameKey((key) => key + 1)
      setSelectedBeaverId('B-01')
      setPinBeaverId('B-01')
      setLayers({
        territory: false,
        treeTargets: false,
        resourceNodes: false,
        waterChange: false,
        ecologicalZones: false,
        flow: false,
      })
      setPlaceNote(`${name} is on dry ground, with a partner nearby. This view is the beaver habitat.`)
      window.setTimeout(() => setPlaceNote(''), 7000)
      setTimelineView({
        ageYears: 0,
        liveAgeYears: 0,
        viewing: false,
        viewingLabel: '',
        events: next.history?.events ?? [],
        yearReady: next.history?.yearMarksTaken ?? [0],
        liveCard: landscapeCard(next),
        viewCard: null,
        livePaused: true,
      })
      const date = calendarOf(clock)
      const people = colonyCensus(next.beavers)
      setResourceStats((stats) => ({
        ...stats,
        population: people.population,
        adults: people.adults,
        subadults: people.subadults,
        yearlings: people.yearlings,
        kits: people.kits,
        damLength: 0,
        damHeight: 0,
        damMaterial: 0,
        constructionProgress: 0,
        waterLevel: 0.02,
        downstreamLevel: 0.02,
        pondArea: 0,
        floodedArea: 0,
        lodgeStage: 'Small branch pile',
        lodgeMaterial: 0,
        lodgeSize: 0,
        woodCollected: 0,
        treesCut: 0,
        treesCutPresent: 0,
        plantCount: 0,
        colonyAgeYears: 0,
        clockYear: date.year,
        clockMonth: date.month,
        clockDay: date.day,
        clockDayOfYear: date.dayOfYear,
        clockPaused: true,
        clockSpeed: 1,
        season: next.season ? seasonLabel(next.season.name) : stats.season,
        headline: colonyHeadline(next),
        knobs: emptyKnobs(),
      }))
    },
    [founderName, founderSex],
  )

  useEffect(() => {
    if (!user || !readyToSave.current) return
    const id = window.setTimeout(() => {
      setCloudStatus('Saving…')
      saveUserSite(user, {
        params: liveParams,
        tab,
        mapOpen,
        simOpen,
        speed,
        note,
      })
        .then(() => setCloudStatus('Saved to your login'))
        .catch(() => setCloudStatus('Could not save (enable Firestore + test rules)'))
    }, 800)
    return () => window.clearTimeout(id)
  }, [user, liveParams, tab, mapOpen, simOpen, speed, note])

  useEffect(() => {
    const text = resourceStats.townNote.trim()
    if (!text || text === noticeShown.current) return
    noticeShown.current = text
    setNotice(text)
    const id = window.setTimeout(() => {
      setNotice((current) => (current === text ? '' : current))
    }, 8000)
    return () => window.clearTimeout(id)
  }, [resourceStats.townNote])

  useEffect(() => {
    if (tab === 'voxel') {
      setInspectBeaver(null)
      return
    }
    const id = window.setInterval(() => {
      const colony = colonyRef.current
      if (selectedBeaverId) {
        const found = colony.beavers.find((b) => b.id === selectedBeaverId)
        const next = found
          ? `${found.id}|${found.name ?? ''}|${found.currentTask}|${found.u.toFixed(3)}|${found.v.toFixed(3)}|${found.lifeStage}|${found.energy.toFixed(2)}|${found.carrying}|${found.carryGoal}|${found.targetTreeId}|${found.targetBranchId}|${found.age.toFixed(2)}`
          : 'none'
        if (next !== inspectFinger.current) {
          inspectFinger.current = next
          setInspectBeaver(
            found
              ? { ...found, offspring: found.offspring ? [...found.offspring] : [] }
              : null,
          )
        }
      } else if (inspectFinger.current) {
        inspectFinger.current = ''
        setInspectBeaver(null)
      }
      const cut = colony.forest
        ? forestStats(colony.forest)
        : { availableBranches: 0, treesCut: 0, treesCutPresent: 0, treesCutEver: 0 }
      const eco = colony.forest && colony.succession
        ? successionStats(colony.forest, colony.succession)
        : { wetlandArea: 0, treesRemaining: 0, treesCut: 0, deadTrees: 0, floodedForestArea: 0 }
      const dam = colony.dam
      const people = colonyCensus(colony.beavers)
      const clock = ensureClock(colony.clock)
      colony.clock = clock
      const date = calendarOf(clock)
      const headline = colonyHeadline(colony)
      const hist = colony.history
      const view = viewingSnapshot(colony)
      const liveYears = liveAgeYears(colony)
      const ageYears = view ? view.ageYears : liveYears
      const liveCard = hist?.live ? landscapeCard(hist.live) : landscapeCard(colony)
      const world = liveParams.worldSize
      const finite = (n: number) => (Number.isFinite(n) ? n : 0)
      const num = (n: number, d = 2) => finite(n).toFixed(d)
      const storm = colony.storm
      const upDepth = colony.hydro ? sampleDepth(colony.hydro, 0.4, valleyAxis(0.4)) : 0
      const downDepth = colony.hydro ? sampleDepth(colony.hydro, 0.58, valleyAxis(0.58)) : 0
      const finger = `${date.day}|${people.population}|${num(dam?.completion ?? 0)}|${num(colony.hydro?.pondArea ?? 0)}|${num(colony.hydro?.addedStorage ?? 0)}|${num(colony.hydro?.bypassFlow ?? 0)}|${colony.hydro?.gapOpen ? 1 : 0}|${headline}|${clock.paused}|${clock.speed}|${date.dayOfYear}|${hist?.viewingId ?? 'live'}|${hist?.events.length ?? 0}|${hist?.snapshots.length ?? 0}|${num(ageYears)}|${cut.treesCutEver}|${cut.treesCutPresent}|${storm?.active ? 1 : 0}|${num(storm?.tDays ?? 0)}|${colony.town?.note ?? ''}|${num(clock.achievedSpeed ?? clock.speed, 0)}|${colony.town?.pathFlooded ? 1 : 0}|${colony.town?.gardenFlooded ? 1 : 0}|${colony.town?.meadowWet ? 1 : 0}|${num(upDepth, 3)}|${num(downDepth, 3)}`
      const rosterKey = colony.beavers
        .map(
          (b) =>
            `${b.id}:${b.currentTask}:${b.carrying}:${b.carryGoal}:${b.energy.toFixed(2)}:${b.hunger.toFixed(2)}:${b.health.toFixed(2)}:${b.age.toFixed(2)}:${b.lifeStage}:${targetLabel(b)}`,
        )
        .join('|')
      if (rosterKey !== rosterFinger.current) {
        rosterFinger.current = rosterKey
        setRoster(
          colony.beavers.map((b) => ({
            id: b.id,
            name: b.name?.trim() || 'Beaver',
            sex: sexLabel(b.sex),
            stage: lifeStageLabel(b.lifeStage),
            task: taskLabel(b.currentTask),
            carrying: carriedLabel(b),
            result: taskResult(b),
            age: ageLabel(b.age),
            energy: b.energy,
            hunger: b.hunger,
            health: b.health,
            target: targetLabel(b),
            pose: poseForTask(b.currentTask, Math.abs(b.v - valleyAxis(b.u)) < 0.03, b.carrying),
          })),
        )
      }
      if (phaseRef.current === 'live') {
        setGuideDone((done) => {
          const current = nextGuide(done)
          if (!current || current === 'river' || current === 'beaver') return done
          const rainMoving = Boolean(storm?.active || storm?.done)
          if (gameTabRef.current === 'village' && rainMoving) villageSeenRef.current = true
          const reached =
            Boolean(colony.town?.pathFlooded || colony.town?.gardenFlooded || colony.town?.meadowWet) ||
            Boolean(storm?.done) ||
            (colony.hydro?.upstreamDelta ?? 0) > 0.002
          const met =
            (current === 'collect' && (colony.beavers.some((b) => b.carrying) || cut.treesCutEver > 0)) ||
            (current === 'dam' && ((dam?.completion ?? 0) > 0.02 || (dam?.materialAmount ?? 0) > 0)) ||
            (current === 'rain' && rainMoving) ||
            (current === 'village' && rainMoving && villageSeenRef.current && reached) ||
            (current === 'journal' && (journalSeenRef.current || gameTabRef.current === 'journal'))
          if (!met) return done
          return [...done, current]
        })
      }
      if (storm?.rainEnded) {
        setWeather((kind) => (kind === 'rain' ? 'clear' : kind))
        coverRef.current.water.fill(0)
      }
      const watched = probeRef.current
      if (watched && colony.hydro) {
        const depth = sampleDepth(colony.hydro, watched.u, watched.v)
        const flow = sampleFlow(colony.hydro, watched.u, watched.v)
        const day = Math.floor(clock.days)
        setProbe((prev) => {
          if (!prev || prev.u !== watched.u || prev.v !== watched.v) {
            return { u: watched.u, v: watched.v, depth, flowU: flow.u, flowV: flow.v, history: [depth], day }
          }
          if (prev.day === day) {
            if (Math.abs(prev.depth - depth) < 0.00004 && Math.abs(prev.flowU - flow.u) < 0.00004) return prev
            return { ...prev, depth, flowU: flow.u, flowV: flow.v }
          }
          return {
            ...prev,
            depth,
            flowU: flow.u,
            flowV: flow.v,
            day,
            history: [...prev.history, depth].slice(-16),
          }
        })
      }
      if (finger === statsFinger.current) return
      statsFinger.current = finger
      setResourceStats({
        availableBranches: finite(cut.availableBranches),
        woodCollected: finite(colony.woodCollected ?? 0),
        treesCut: finite(cut.treesCutEver),
        treesCutPresent: finite(cut.treesCutPresent),
        damLength: finite(dam ? dam.length * world : 0),
        damHeight: finite(dam ? dam.height : 0),
        damMaterial: finite(dam ? dam.materialAmount : 0),
        constructionProgress: finite(dam ? dam.completion : 0),
        waterLevel: finite(colony.hydro?.upstreamLevel ?? 0.02),
        downstreamLevel: finite(colony.hydro?.downstreamLevel ?? 0.02),
        upstreamDepth: finite(colony.hydro ? sampleDepth(colony.hydro, 0.4, valleyAxis(0.4)) : 0),
        downstreamDepth: finite(colony.hydro ? sampleDepth(colony.hydro, 0.58, valleyAxis(0.58)) : 0),
        pondArea: finite(colony.hydro?.pondArea ?? 0),
        floodedArea: finite(colony.hydro?.floodedArea ?? 0),
        upstreamDelta: finite(colony.hydro?.upstreamDelta ?? 0),
        addedStorage: finite(colony.hydro?.addedStorage ?? 0),
        inundatedDelta: finite(colony.hydro?.inundatedDelta ?? 0),
        bypassFlow: finite(colony.hydro?.bypassFlow ?? 0),
        gapOpen: Boolean(colony.hydro?.gapOpen),
        twinPondArea: finite(colony.hydro?.twinPondArea ?? 0),
        twinUpstream: finite(colony.hydro?.twinUpstream ?? 0.02),
        stormActive: Boolean(storm?.active),
        stormDone: Boolean(storm?.done),
        townPeak: finite(storm?.townPeak ?? 0),
        twinTownPeak: finite(storm?.twinTownPeak ?? 0),
        townPeakDay: finite(storm?.townPeakDay ?? 0),
        twinTownPeakDay: finite(storm?.twinTownPeakDay ?? 0),
        pathFloodDays: finite(storm?.pathFloodDays ?? 0),
        twinPathFloodDays: finite(storm?.twinPathFloodDays ?? 0),
        storageHeld: finite((storm?.peakStorage ?? 0) - (storm?.startStorage ?? 0)),
        twinStorageHeld: finite((storm?.twinPeakStorage ?? 0) - (storm?.twinStartStorage ?? 0)),
        townNote: colony.town?.note ?? '',
        townMarker: finite(colony.town?.markerDepth ?? 0),
        pathWet: Boolean(colony.town?.pathFlooded),
        gardenWet: Boolean(colony.town?.gardenFlooded),
        meadowWet: Boolean(colony.town?.meadowWet),
        lodgeStage: colony.lodge ? lodgeStageLabel(colony.lodge.stage) : 'Small branch pile',
        lodgeMaterial: finite(colony.lodge?.materialAmount ?? 0),
        lodgeSize: finite(colony.lodge ? colony.lodge.size * world : 0),
        population: people.population,
        adults: people.adults,
        subadults: people.subadults,
        yearlings: people.yearlings,
        kits: people.kits,
        wetlandArea: finite(eco.wetlandArea),
        treesRemaining: finite(eco.treesRemaining),
        deadTrees: finite(eco.deadTrees),
        floodedForestArea: finite(eco.floodedForestArea),
        wetlandWildlife: colony.wildlife ? wildlifeStats(colony.wildlife).wetlandWildlife : 'Sparse',
        plantCount: colony.succession?.plants.length ?? 0,
        season: colony.season ? seasonLabel(colony.season.name) : 'Spring',
        colonyAgeYears: finite(view ? view.ageYears : colonyAgeYears(colony)),
        clockYear: date.year,
        clockMonth: date.month,
        clockDay: date.day,
        clockPaused: clock.paused,
        clockSpeed: clock.speed,
        achievedSpeed: clock.achievedSpeed ?? clock.speed,
        clockDayOfYear: date.dayOfYear,
        knobs: { ...ensureKnobs(colony.knobs) },
        headline,
      })
      setTimelineView({
        ageYears,
        liveAgeYears: liveYears,
        viewing: Boolean(hist?.viewingId),
        viewingLabel: view?.label ?? (hist?.viewingId === 'current' ? 'Current landscape' : ''),
        events: hist?.events ?? [],
        yearReady: hist?.yearMarksTaken ?? [0],
        liveCard,
        viewCard: view?.card ?? null,
        livePaused: Boolean(hist?.live ? hist.live.clock?.paused : clock.paused),
      })
    }, 180)
    return () => window.clearInterval(id)
  }, [tab, selectedBeaverId, liveParams.worldSize])

  useEffect(() => {
    phaseRef.current = phase
    gameTabRef.current = gameTab
  }, [phase, gameTab])

  useEffect(() => {
    guideDoneRef.current = guideDone
    if (guideDone.length <= doneCount.current) {
      doneCount.current = guideDone.length
      return
    }
    doneCount.current = guideDone.length
    const id = guideDone[guideDone.length - 1]
    const step = GUIDE_STEPS.find((item) => item.id === id)
    if (!step || id === 'river' || id === 'beaver' || id === 'collect' || id === 'village') {
      setStamp(null)
      return
    }
    if (id === 'dam') {
      setFeedback('The dam is holding wood in the channel.')
      setStamp('dam')
    } else if (id === 'journal') {
      setFeedback('The Journal is open. Entries are events from this valley, separate from the guide.')
      setStamp('journal')
    } else if (id === 'rain') {
      setStamp('rain')
    }
  }, [guideDone])

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => setReduceMotion(media.matches)
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [])

  useEffect(() => {
    if (phase !== 'tour' || reduceMotion) return
    const id = window.setTimeout(() => {
      setTourIndex((index) => {
        if (index >= TOUR.length - 1) {
          setPhase('live')
          setGameTab('valley')
          setCameraMode('colony')
          setCameraLook(null)
          return index
        }
        return index + 1
      })
    }, 4200)
    return () => window.clearTimeout(id)
  }, [phase, tourIndex, reduceMotion])

  useEffect(() => {
    const rainMoving = resourceStats.stormActive || resourceStats.stormDone
    if (gameTab === 'village' && rainMoving) villageSeenRef.current = true
    if (gameTab === 'journal' && guideDoneRef.current.includes('village')) journalSeenRef.current = true
  }, [gameTab, guideDone, resourceStats.stormActive, resourceStats.stormDone])

  useEffect(() => {
    if (phase !== 'live') return
    const id = window.setTimeout(() => {
      const colony = colonyRef.current
      const source = colony.history?.viewingId && colony.history.live ? colony.history.live : colony
      if (!source.beavers.length) return
      try {
        saveSession({
          version: 1,
          savedAt: Date.now(),
          guideDone,
          guideHidden,
          tab: gameTab,
          rainIntensity,
          rainDays,
          rainU0,
          rainU1,
          colony: source,
        })
      } catch {
        /* quota or private mode */
      }
    }, 900)
    return () => window.clearTimeout(id)
  }, [phase, guideDone, guideHidden, gameTab, rainIntensity, rainDays, rainU0, rainU1, resourceStats.clockDay, resourceStats.constructionProgress, resourceStats.stormActive])

  useEffect(() => {
    setHover(null)
  }, [gameTab, selectedBeaverId, cameraMode, phase, settingsOpen, cameraLook?.id])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setSettingsOpen(false)
      setSelectedBeaverId(null)
      setFollowCamera(false)
      setSelectedTownPlace(null)
      setHover(null)
      if (colonyRef.current.history?.viewingId) {
        returnToLive(colonyRef.current)
        statsFinger.current = ''
        pullTimeline()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!pinBeaverId) return
    const id = window.setTimeout(() => setPinBeaverId(null), 8000)
    return () => window.clearTimeout(id)
  }, [pinBeaverId])

  useEffect(() => {
    if (phase !== 'place') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      event.preventDefault()
      setPlaceNote('')
      setGuideHidden(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase])

  useEffect(() => {
    if (!running) return

    let raf = 0
    let last = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (tab !== 'colony') {
        const t = now * 0.001
        offsetRef.current.x += speed * dt * (0.04 + 0.028 * Math.sin(t * 0.41 + 1.2))
        offsetRef.current.y += speed * dt * (0.03 + 0.032 * Math.cos(t * 0.27))
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, speed, tab])

  function pullTimeline() {
    const colony = colonyRef.current
    const hist = colony.history
    const view = viewingSnapshot(colony)
    const liveYears = liveAgeYears(colony)
    const clock = ensureClock(colony.clock)
    colony.clock = clock
    const date = calendarOf(clock)
    setTimelineView({
      ageYears: view ? view.ageYears : liveYears,
      liveAgeYears: liveYears,
      viewing: Boolean(view),
      viewingLabel: view?.label ?? '',
      events: hist?.events ?? [],
      yearReady: hist?.yearMarksTaken ?? [0],
      liveCard: hist?.live ? landscapeCard(hist.live) : landscapeCard(colony),
      viewCard: view?.card ?? null,
      livePaused: Boolean(hist?.live ? hist.live.clock?.paused : clock.paused),
    })
    setResourceStats((stats) => ({
      ...stats,
      clockYear: date.year,
      clockMonth: date.month,
      clockDay: date.day,
      clockDayOfYear: date.dayOfYear,
      clockPaused: clock.paused,
      clockSpeed: clock.speed,
      season: colony.season ? seasonLabel(colony.season.name) : stats.season,
      colonyAgeYears: view ? view.ageYears : colonyAgeYears(colony),
      headline: colonyHeadline(colony),
    }))
  }

  function beginRainfall(replay: boolean) {
    const colony = colonyRef.current
    if (!colony.hydro) return
    if (!colony.storm) return
    if (!replay) {
      colony.storm.intensity = rainIntensity
      colony.storm.rainDays = rainDays
      colony.storm.rainU0 = Math.min(rainU0, rainU1)
      colony.storm.rainU1 = Math.max(rainU0, rainU1)
    }
    startStorm(colony.hydro, colony.storm, replay, colony.dam?.segments)
    setRainOpen(false)
    clearWeatherCover(coverRef.current)
    setWeather('rain')
    setWeatherRate(1)
    setLayers((prev) => ({ ...prev, waterChange: true }))
    setHideStormCard(false)
    setFollowCamera(false)
    if (replay) {
      setCameraMode('compare')
      setCompareSide('after')
      viewLiveClone(colony)
      colony.hydro.viewTwin = false
    } else {
      setCompareSide(null)
      setFeedback('Rainfall has started on the stretch you chose.')
      setStamp('rain')
    }
    resumeSim(ensureClock(colony.clock))
    statsFinger.current = ''
  }

  const restartVisit = () => {
    statsFinger.current = ''
    inspectFinger.current = ''
    setSelectedBeaverId(null)
    setFollowCamera(false)
    setCameraMode('colony')
    setFrameKey((key) => key + 1)
    setCalibrate(false)
    setCompareSide(null)
    setInspectBeaver(null)
    setSideSection(null)
    setMenu(null)
    setFounderName('Maple')
    setFounderSex('female')
    setPhase('cover')
    setTourIndex(0)
    setGuideDone([])
    setGuideHidden(false)
    setGameTab('valley')
    setCameraLook(null)
    doneCount.current = 0
    setSavedSession(null)
    clearSession()
    setWeather('clear')
    setWeatherRate(1)
    setNotice('')
    noticeShown.current = ''
    probeRef.current = null
    setProbe(null)
    setRainOpen(false)
    clearWeatherCover(coverRef.current)
    setLayers({
      territory: false,
      treeTargets: false,
      resourceNodes: false,
      waterChange: false,
      ecologicalZones: false,
      flow: false,
    })
    colonyRef.current = createWaitingColony()
    setTimelineView(waitingTimelineView())
    setResourceStats(waitingResourceStats())
  }

  const showCompare = (side: 'after' | 'nodam') => {
    setCameraMode('compare')
    setFrameKey((key) => key + 1)
    setCompareSide(side)
    viewLiveClone(colonyRef.current)
    if (colonyRef.current.hydro) colonyRef.current.hydro.viewTwin = side === 'nodam'
    statsFinger.current = ''
    pullTimeline()
  }

  const townInspect =
    selectedTownPlace && colonyRef.current.hydro && colonyRef.current.town && colonyRef.current.storm
      ? placeCopy(selectedTownPlace, colonyRef.current.hydro, colonyRef.current.town, colonyRef.current.storm)
      : null
  const guideId = nextGuide(guideDone)
  const activeLook =
    phase === 'cover'
      ? titleLook(liveParams.worldSize)
      : phase === 'tour'
        ? riverLook(TOUR[Math.min(tourIndex, TOUR.length - 1)].look, liveParams.worldSize)
        : cameraLook
  const damAllows =
    resourceStats.constructionProgress < 0.04
      ? 'Little wood is in the channel, so water can still pass.'
      : resourceStats.upstreamDelta > 0.002
        ? 'The surface is higher on the upstream side of the dam.'
        : 'Wood is in the channel. The upstream surface has not risen yet.'
  let objectiveNote = ''
  if (guideId === 'collect' && resourceStats.clockPaused) {
    objectiveNote = 'Time is paused, so the beaver is waiting with you. Press Play. Faster speeds shorten the trip without changing what they do.'
  } else if (guideId === 'dam' && resourceStats.constructionProgress < 0.02) {
    objectiveNote = 'The dam site is the channel crossing. This step finishes when wood is placed there.'
  } else if (guideId === 'rain' && gameTab !== 'water') {
    objectiveNote = 'Open Water, choose a rainfall, and start it.'
  } else if (
    guideId === 'village' &&
    !resourceStats.pathWet &&
    !resourceStats.gardenWet &&
    !resourceStats.meadowWet &&
    !resourceStats.stormDone
  ) {
    objectiveNote = resourceStats.stormActive
      ? 'Rain is falling. The village response is still developing downstream.'
      : 'Start a rainfall, then give the water time to travel before the village changes.'
  } else if (guideId === 'journal') {
    objectiveNote = 'Open the Journal for the events this valley has recorded.'
  }
  const flowLine = riverDownstreamSign() >= 0 ? 'Toward the village' : 'Toward the headwaters'
  const metres = (n: number) => `${heightToMetres(n, liveParams.height).toFixed(2)} m above the height datum`
  const rainFromM = Math.round(Math.min(rainU0, rainU1) * 120)
  const rainToM = Math.round(Math.max(rainU0, rainU1) * 120)
  const experiment = resourceStats.stormActive
    ? `Rainfall running · ${rainIntensity.toFixed(2)} · ${rainDays} days · ${rainFromM}–${rainToM} m`
    : resourceStats.stormDone
      ? `Rainfall finished · ${rainIntensity.toFixed(2)} · ${rainDays} days · ${rainFromM}–${rainToM} m`
      : `Rainfall ready · ${rainIntensity.toFixed(2)} · ${rainDays} days · ${rainFromM}–${rainToM} m`
  const surfaceDelta = heightToMetres(resourceStats.upstreamDelta, liveParams.height)
  const surfaceChange =
    Math.abs(surfaceDelta) < 0.05
      ? 'Upstream surface is about the same as when the valley opened.'
      : surfaceDelta > 0
        ? `Upstream surface is about ${surfaceDelta.toFixed(2)} m higher than when the valley opened.`
        : `Upstream surface is about ${Math.abs(surfaceDelta).toFixed(2)} m lower than when the valley opened.`
  const storageSigned = resourceStats.addedStorage
  const storageText = `${storageSigned >= 0 ? '+' : '−'}${Math.abs(Math.round(storageSigned))} m³`

  const openTab = (next: GameTab) => {
    setGameTab(next)
    setSettingsOpen(false)
    if (next === 'guide') return
    setCameraLook(null)
    setFollowCamera(false)
    if (next !== 'colony') setSelectedBeaverId(null)
    if (next !== 'village') setSelectedTownPlace(null)
    if (next === 'valley') setCameraMode('colony')
    if (next === 'colony') setCameraMode('dam')
    if (next === 'water') {
      setCameraMode('dam')
      setLayers((prev) => ({ ...prev, waterChange: true, flow: true }))
    }
    if (next === 'village') setCameraMode('town')
    setFrameKey((key) => key + 1)
  }

  const chooseLandmark = (id: 'headwaters' | 'habitat' | 'dam' | 'village') => {
    setCameraLook(riverLook(id, liveParams.worldSize))
    setCameraMode('free')
    setFrameKey((key) => key + 1)
    if (phase === 'tour') return
    setGuideDone((done) => (done.includes('river') ? done : [...done, 'river']))
    if (!colonyRef.current.beavers.length) setPhase('place')
  }

  return (
    <div className={`app ${phase === 'live' ? 'is-live' : ''}`}>
      {tab === 'voxel' ? (
        <VoxelScene
          params={liveParams}
          running={running}
          offsetRef={offsetRef}
          weather={weather}
          intensity={weatherRate}
          speed={speed}
          coverRef={coverRef}
        />
      ) : (
        <Scene
          params={liveParams}
          applied={liveApplied}
          running={running}
          showTerrain={applied !== null || hasSim}
          offsetRef={offsetRef}
          weather={weather}
          intensity={weatherRate}
          speed={speed}
          coverRef={coverRef}
          plantMode={tab === 'tree' && treeTool === 'place'}
          placeBeaverMode={phase === 'place'}
          onPlaceBeaver={onPlaceBeaver}
          onPlaceReject={() => setPlaceNote('That spot is not dry ground beside the river.')}
          pinBeaverId={phase === 'live' ? pinBeaverId : null}
          allowOrbit={phase !== 'cover'}
          hudShift={phase === 'live' || phase === 'place' ? 1 : 0.65}
          frameKey={frameKey}
          deleteMode={tab === 'tree' && treeTool === 'delete'}
          treeKind={treeKind}
          trees={trees}
          onPlant={onPlant}
          onRemove={onRemove}
          riparian
          wetlandLook
          colonyRef={colonyRef}
          selectedBeaverId={selectedBeaverId}
          onSelectBeaver={(id) => {
            setSelectedBeaverId(id)
            setGameTab('colony')
          }}
          onHoverLabel={(label, x, y) => setHover(label ? { label, x, y } : null)}
          followPos={followPos}
          followCamera={followCamera}
          cameraMode={cameraMode}
          cameraLook={activeLook}
          reduceMotion={reduceMotion}
          showTitleBeaver={phase === 'cover'}
          onTitleBeaver={() => {
            setGreet('The beaver looks up.')
            window.setTimeout(() => setGreet(''), 1600)
          }}
          showTerritory={layers.territory}
          showTreeTargets={layers.treeTargets}
          showResourceNodes={layers.resourceNodes}
          showWaterChange={layers.waterChange || gameTab === 'water'}
          showEcologicalZones={layers.ecologicalZones}
          showDamGuide={phase === 'live' && guideId === 'dam'}
          showFlow={layers.flow || gameTab === 'water'}
          selectedTownPlace={selectedTownPlace}
          onSelectTownPlace={(id) => {
            setSelectedTownPlace(id)
            setSelectedBeaverId(null)
            setGameTab('village')
          }}
          showBench={calibrate}
          onInspect={(u, v) => {
            probeRef.current = { u, v }
            const hydro = colonyRef.current.hydro
            const depth = hydro ? sampleDepth(hydro, u, v) : 0
            const flow = hydro ? sampleFlow(hydro, u, v) : { u: 0, v: 0 }
            setProbe({ u, v, depth, flowU: flow.u, flowV: flow.v, history: [depth], day: Math.floor(colonyRef.current.clock?.days ?? 0) })
          }}
          rainU0={resourceStats.stormActive ? (colonyRef.current.storm?.rainU0 ?? rainU0) : Math.min(rainU0, rainU1)}
          rainU1={resourceStats.stormActive ? (colonyRef.current.storm?.rainU1 ?? rainU1) : Math.max(rainU0, rainU1)}
          showRainBand={gameTab === 'water' || resourceStats.stormActive}
        />
      )}
      <GameChrome
        phase={phase}
        tourIndex={tourIndex}
        canContinue={Boolean(savedSession)}
        greet={greet}
        founderName={founderName}
        founderSex={founderSex ?? 'female'}
        placeNote={placeNote}
        tab={gameTab}
        guideId={guideId}
        guideHidden={guideHidden}
        guideDone={guideDone}
        paused={resourceStats.clockPaused}
        speed={resourceStats.clockSpeed}
        calendar={`${resourceStats.clockMonth} ${resourceStats.clockDay}, year ${resourceStats.clockYear}`}
        season={resourceStats.season}
        objectiveNote={objectiveNote}
        roster={roster}
        selectedId={selectedBeaverId}
        following={cameraMode === 'follow'}
        rain={{ intensity: rainIntensity, days: rainDays, u0: rainU0, u1: rainU1 }}
        stormActive={resourceStats.stormActive}
        stormDone={resourceStats.stormDone}
        waterLevel={metres(resourceStats.waterLevel)}
        downstream={metres(resourceStats.downstreamLevel)}
        upstreamDepth={modelDepthPhrase(resourceStats.upstreamDepth, liveParams.height)}
        downstreamDepth={modelDepthPhrase(resourceStats.downstreamDepth, liveParams.height)}
        surfaceChange={surfaceChange}
        pond={`${Math.round(resourceStats.pondArea)} m²`}
        storage={storageText}
        storageNote="Change in stored water since the valley opened. A minus sign means less water is stored than at the start."
        experiment={experiment}
        achieved={resourceStats.achievedSpeed}
        damProgress={`${Math.round(resourceStats.constructionProgress * 100)}%`}
        damAllows={damAllows}
        flowLine={flowLine}
        townNote={resourceStats.townNote}
        pathWet={resourceStats.pathWet}
        gardenWet={resourceStats.gardenWet}
        meadowWet={resourceStats.meadowWet}
        upstreamRaised={
          resourceStats.upstreamDelta > 0.002 &&
          (resourceStats.constructionProgress > 0.02 || resourceStats.stormActive || resourceStats.stormDone)
        }
        observation={
          resourceStats.pathWet || resourceStats.gardenWet || resourceStats.meadowWet
            ? 'Rain has reached the village. The settlement panel marks what is wet.'
            : resourceStats.stormActive
              ? 'Rain is still falling. Downstream changes may still be on the way.'
              : resourceStats.stormDone
                ? resourceStats.upstreamDelta > 0.002
                  ? 'Rain has run. The higher water is still upstream of the village.'
                  : 'Rain has run. The village readings stayed dry in this model.'
                : ''
        }
        events={timelineView.events.map((event) => ({
          id: event.snapshotId,
          label: event.label,
          when: `Model year ${event.ageYears.toFixed(2)}`,
          body:
            {
              founding: 'The first pair is on the bank.',
              'first-tree': 'A tree in this valley was cut.',
              'first-dam': 'Wood was placed in the channel.',
              'first-lodge': 'A lodge was started.',
              'first-kits': 'Kits were born in the colony.',
              'major-pond': 'The upstream pond grew.',
              'pond-connected': 'The pond joined the channel.',
              overtopping: 'Water is passing over the dam.',
              'bypass-flow': 'Water is finding a way around the dam.',
              'first-dispersal': 'A beaver left the home territory.',
              'secondary-dam': 'A second dam was started.',
              wetland: 'Wet ground spread beside the channel.',
              rainfall: 'Rain started on the stretch chosen in Water.',
              flood: 'Water reached the village path or garden.',
              recession: 'The path and garden are dry again after the flood.',
            }[event.kind] ?? event.label,
        }))}
        viewingLabel={timelineView.viewing ? timelineView.viewingLabel : ''}
        feedback={feedback}
        hover={hover}
        settingsOpen={settingsOpen}
        muted={muted}
        dev={import.meta.env.DEV}
        onBegin={() => {
          setTab('colony')
          setPhase('tour')
          setTourIndex(0)
          setCameraMode('colony')
          setFrameKey((key) => key + 1)
        }}
        onContinue={() => {
          if (!savedSession) return
          colonyRef.current = savedSession.colony
          doneCount.current = savedSession.guideDone.length
          setGuideDone(savedSession.guideDone)
          setGuideHidden(savedSession.guideHidden)
          setGameTab(savedSession.tab)
          setRainIntensity(savedSession.rainIntensity)
          setRainDays(savedSession.rainDays)
          setRainU0(savedSession.rainU0)
          setRainU1(savedSession.rainU1)
          setPhase('live')
          setTab('colony')
          setCameraMode('colony')
          setCameraLook(null)
          statsFinger.current = ''
          rosterFinger.current = ''
          setFrameKey((key) => key + 1)
        }}
        onSkipTour={() => {
          setPhase('live')
          setGameTab('valley')
          setCameraMode('colony')
          setCameraLook(null)
          setFrameKey((key) => key + 1)
        }}
        onTourNext={() => {
          if (tourIndex >= TOUR.length - 1) {
            setPhase('live')
            setGameTab('valley')
            setCameraMode('colony')
            setCameraLook(null)
          } else {
            setTourIndex((index) => index + 1)
          }
          setFrameKey((key) => key + 1)
        }}
        onName={setFounderName}
        onSex={setFounderSex}
        onTab={openTab}
        onLandmark={chooseLandmark}
        onSelectBeaver={(id) => {
          setSelectedBeaverId(id)
          setCameraMode('dam')
        }}
        onFollow={() => {
          if (cameraMode === 'follow') {
            setFollowCamera(false)
            setCameraMode('dam')
            return
          }
          setFollowCamera(true)
          setCameraMode('follow')
          setCameraLook(null)
        }}
        onLookTarget={() => {
          const beaver = colonyRef.current.beavers.find((item) => item.id === selectedBeaverId)
          if (!beaver || targetLabel(beaver) === '—') return
          setFollowCamera(false)
          setCameraMode('free')
          setCameraLook({
            id: `target-${beaver.id}-${beaver.targetU.toFixed(3)}`,
            u: beaver.targetU,
            v: beaver.targetV,
            distance: 2.2,
            elevation: 0.4,
            azimuth: beaver.heading + 0.8,
            fov: 32,
          })
        }}
        onCloseBeaver={() => {
          setSelectedBeaverId(null)
          setFollowCamera(false)
        }}
        onRain={(patch) => {
          if (patch.intensity != null) setRainIntensity(patch.intensity)
          if (patch.days != null) setRainDays(patch.days)
          if (patch.u0 != null) setRainU0(patch.u0)
          if (patch.u1 != null) setRainU1(patch.u1)
        }}
        onStartRain={() => beginRainfall(false)}
        onCompare={showCompare}
        onPlaceFocus={(id) => {
          if (id.startsWith('house-')) {
            const house = HOUSES[Number(id.slice(6))]
            if (!house) return
            setCameraLook({
              id,
              u: house.u,
              v: townV(house.u, house.vOff),
              distance: 2.4,
              elevation: 0.36,
              azimuth: house.yaw,
              fov: 30,
            })
          } else if (id === 'bridge') {
            setSelectedTownPlace('bridge')
            const u = BRIDGE_U
            setCameraLook({ id, u, v: valleyAxis(u), distance: 3.1, elevation: 0.42, azimuth: Math.PI * 0.5, fov: 32 })
          } else if (id === 'path') {
            const u = 0.8
            setCameraLook({ id, u, v: townV(u, -0.03), distance: 3.4, elevation: 0.46, azimuth: Math.PI * 0.5 + 0.2, fov: 32 })
          } else {
            const plot = PLOTS.find((item) => item.id === id)
            if (!plot) return
            const u = (plot.u0 + plot.u1) * 0.5
            setCameraLook({
              id,
              u,
              v: townV(u, (plot.v0 + plot.v1) * 0.5),
              distance: 2.8,
              elevation: 0.5,
              azimuth: 0.6,
              fov: 32,
            })
          }
          setFrameKey((key) => key + 1)
        }}
        onRevisit={(id) => {
          restoreSnapshot(colonyRef.current, id)
          const kind = colonyRef.current.history?.events.find((event) => event.snapshotId === id)?.kind
          if (kind === 'flood' || kind === 'recession') setCameraLook(riverLook('village', liveParams.worldSize))
          else if (kind === 'rainfall' || kind === 'first-dam' || kind === 'overtopping' || kind === 'major-pond') {
            setCameraLook(riverLook('dam', liveParams.worldSize))
          } else if (kind === 'first-tree' || kind === 'wetland') setCameraLook(riverLook('habitat', liveParams.worldSize))
          setCameraMode('free')
          setFollowCamera(false)
          statsFinger.current = ''
          pullTimeline()
          setGameTab('journal')
          setFrameKey((key) => key + 1)
        }}
        onLive={() => {
          returnToLive(colonyRef.current)
          setCompareSide(null)
          if (colonyRef.current.hydro) colonyRef.current.hydro.viewTwin = false
          setCameraMode('colony')
          setFollowCamera(false)
          statsFinger.current = ''
          pullTimeline()
        }}
        onPlay={() => {
          const colony = colonyRef.current
          if (colony.history?.viewingId) {
            returnToLive(colony)
            setCompareSide(null)
          }
          const clock = ensureClock(colony.clock)
          resumeSim(clock)
          colony.clock = clock
          statsFinger.current = ''
          setFeedback('')
          setStamp(null)
          setResourceStats((stats) => ({ ...stats, clockPaused: false }))
          pullTimeline()
        }}
        onPause={() => {
          const colony = colonyRef.current
          const clock = ensureClock(colony.clock)
          pauseSim(clock)
          colony.clock = clock
          statsFinger.current = ''
          setResourceStats((stats) => ({ ...stats, clockPaused: true }))
          pullTimeline()
        }}
        onSpeed={(speed) => {
          const colony = colonyRef.current
          if (colony.history?.viewingId) {
            returnToLive(colony)
            setCompareSide(null)
          }
          const clock = ensureClock(colony.clock)
          setSimSpeed(clock, speed as 1 | 5 | 20 | 100)
          resumeSim(clock)
          colony.clock = clock
          statsFinger.current = ''
          setResourceStats((stats) => ({ ...stats, clockPaused: false, clockSpeed: speed as 1 | 5 | 20 | 100 }))
          pullTimeline()
        }}
        onResetView={() => {
          setCameraLook(null)
          setFollowCamera(false)
          setFrameKey((key) => key + 1)
        }}
        onToggleSettings={() => setSettingsOpen((open) => !open)}
        onToggleMute={() => {
          setMuted((value) => {
            const next = !value
            writeMute(next)
            setAmbience(!next)
            return next
          })
        }}
        onRestart={restartVisit}
        onAccount={() => setAccountOpen((open) => !open)}
        onSkipGuide={() => setGuideHidden(true)}
        onRequestPlace={() => {
          setPhase('place')
          setCameraMode('dam')
          setCameraLook(riverLook('habitat', liveParams.worldSize))
          setFrameKey((key) => key + 1)
        }}
        onLookAround={() => {
          setPhase('live')
          setGameTab('valley')
          setCameraMode('colony')
          setCameraLook(null)
          setFrameKey((key) => key + 1)
        }}
        onShowGuide={() => setGuideHidden(false)}
        onDismissFeedback={() => {
          setFeedback('')
          setStamp(null)
        }}
        stamp={stamp}
        onGuideTry={(id: LessonId) => {
          const lesson = LESSONS.find((item) => item.id === id)
          if (!lesson) return
          setGameTab(lesson.tab)
          setCameraLook(riverLook(lesson.look, liveParams.worldSize))
          setCameraMode('free')
          setFollowCamera(false)
          setSettingsOpen(false)
          setFrameKey((key) => key + 1)
          setFeedback(lesson.task)
          setStamp(null)
        }}
        onGuideBack={() => {
          setGameTab('valley')
          setFeedback('')
          setStamp(null)
        }}
        onGuideAction={() => {
          setFeedback('')
          setStamp(null)
          if (guideId === 'river' || guideId === 'beaver') {
            if (guideId === 'river') setGuideDone((done) => (done.includes('river') ? done : [...done, 'river']))
            setPhase('place')
            setCameraLook(riverLook('habitat', liveParams.worldSize))
            setCameraMode('free')
            setFrameKey((key) => key + 1)
            return
          }
          if (guideId === 'collect') {
            const clock = ensureClock(colonyRef.current.clock)
            resumeSim(clock)
            colonyRef.current.clock = clock
            setSelectedBeaverId(colonyRef.current.beavers[0]?.id ?? null)
            setFollowCamera(true)
            setCameraMode('follow')
            setCameraLook(null)
            setGameTab('colony')
            setFrameKey((key) => key + 1)
            return
          }
          if (guideId === 'dam') {
            const clock = ensureClock(colonyRef.current.clock)
            resumeSim(clock)
            colonyRef.current.clock = clock
            setFollowCamera(false)
            setGameTab('colony')
            setCameraMode('dam')
            setCameraLook(riverLook('dam', liveParams.worldSize))
            setFrameKey((key) => key + 1)
            return
          }
          if (guideId === 'rain') {
            openTab('water')
            return
          }
          if (guideId === 'village') {
            openTab('village')
            return
          }
          if (guideId === 'journal') openTab('journal')
        }}
      />
      {selectedTownPlace && phase === 'live' ? (
        <aside className="bn-inspect" style={{ top: 72, bottom: 'auto' }} aria-label="Place">
          <h2>{townInspect?.title}</h2>
          <p>{townInspect?.text}</p>
          <p>{townInspect?.value}</p>
          {townInspect && 'extra' in townInspect && townInspect.extra ? <p>{townInspect.extra}</p> : null}
          <button type="button" className="bn-ghost" onClick={() => setSelectedTownPlace(null)}>
            Close
          </button>
        </aside>
      ) : null}
      {accountOpen ? (
        <AccountBar cloudStatus={cloudStatus} note={note} onNote={setNote} onClose={() => setAccountOpen(false)} />
      ) : null}
      {notice ? (
        <div className={`bn-toast${gameTab === 'guide' ? ' is-aside' : ''}`} role="status">
          <span>{notice}</span>
          <button type="button" className="bn-ghost" onClick={() => setNotice('')}>
            Close
          </button>
        </div>
      ) : null}
    </div>
  )
}

export default App
