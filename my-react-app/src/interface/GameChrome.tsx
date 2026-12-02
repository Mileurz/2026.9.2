import { useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { BeaverModel, type BeaverVisual } from '../components/BeaverModel'
import { HOUSES, PLOTS } from '../simulation/Valley'
import { ArtBeaver, ArtDam, ArtNotebook, ArtRain, ArtStamp, ArtVillage, ArtWoods } from './art'
import { FieldGuide } from './GuideBook'
import type { LessonId } from './lessons'
import { GUIDE_STEPS, TOUR, type GameTab, type GuideId, type Phase } from './journey'
import './game.css'

export type RosterBeaver = {
  id: string
  name: string
  sex: string
  stage: string
  task: string
  carrying: string
  result: string
  age: string
  energy: number
  hunger: number
  health: number
  target: string
  pose: BeaverVisual['pose']
}

function Portrait({ pose, carrying }: { pose: BeaverVisual['pose']; carrying: boolean }) {
  const visual = useRef<BeaverVisual>({
    pose,
    wet: 0,
    moving: pose === 'walk' || pose === 'swim' || pose === 'carry',
    carrying,
    branchLength: 0.62,
  })
  visual.current.pose = pose
  visual.current.carrying = carrying
  visual.current.moving = pose === 'walk' || pose === 'swim' || pose === 'carry'
  return (
    <div className="bn-portrait" aria-hidden>
      <Canvas camera={{ position: [0.48, 0.16, 0.38], fov: 28 }} dpr={[1, 1.5]}>
        <color attach="background" args={['#f4efe6']} />
        <ambientLight intensity={0.85} />
        <directionalLight position={[1.2, 1.6, 1]} intensity={1.2} />
        <group position={[0, -0.02, 0]}>
          <BeaverModel visual={visual} />
        </group>
      </Canvas>
    </div>
  )
}

function Meter({ label, value, tip }: { label: string; value: number; tip: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div className="bn-meter" title={tip}>
      <span>{label}</span>
      <b>{pct}</b>
      <i className="bn-bar" aria-hidden>
        <i style={{ width: `${pct}%` }} />
      </i>
    </div>
  )
}

export type RainDraft = {
  intensity: number
  days: number
  u0: number
  u1: number
}

const TABS: { id: GameTab; label: string }[] = [
  { id: 'valley', label: 'Valley' },
  { id: 'colony', label: 'Colony' },
  { id: 'water', label: 'Water' },
  { id: 'village', label: 'Village' },
  { id: 'journal', label: 'Journal' },
  { id: 'guide', label: 'Field Guide' },
]

function TabArt({ id }: { id: GameTab }) {
  if (id === 'colony') return <ArtBeaver className="bn-art" />
  if (id === 'water') return <ArtRain className="bn-art" />
  if (id === 'village') return <ArtVillage className="bn-art" />
  if (id === 'journal') return <ArtNotebook className="bn-art" />
  if (id === 'guide') return <ArtWoods className="bn-art" />
  return <ArtDam className="bn-art" />
}

function Icon({ name }: { name: 'play' | 'pause' | 'reset' | 'menu' }) {
  const common = { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true as const }
  if (name === 'play') {
    return (
      <svg {...common}>
        <path d="M5 3.5v9l8-4.5-8-4.5z" fill="currentColor" />
      </svg>
    )
  }
  if (name === 'pause') {
    return (
      <svg {...common}>
        <path d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor" />
      </svg>
    )
  }
  if (name === 'reset') {
    return (
      <svg {...common}>
        <path d="M8 3a5 5 0 1 1-4.5 2.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M3 2.5v3.2h3.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <path d="M3 4.5h10M3 8h10M3 11.5h10" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

export function GameChrome(props: {
  phase: Phase
  tourIndex: number
  canContinue: boolean
  greet: string
  founderName: string
  founderSex: 'female' | 'male'
  placeNote: string
  tab: GameTab
  guideId: GuideId | null
  guideHidden: boolean
  guideDone: GuideId[]
  paused: boolean
  speed: number
  calendar: string
  season: string
  objectiveNote: string
  roster: RosterBeaver[]
  selectedId: string | null
  following: boolean
  rain: RainDraft
  stormActive: boolean
  stormDone: boolean
  waterLevel: string
  downstream: string
  upstreamDepth: string
  downstreamDepth: string
  surfaceChange: string
  pond: string
  storage: string
  storageNote: string
  experiment: string
  achieved: number
  damProgress: string
  damAllows: string
  flowLine: string
  townNote: string
  pathWet: boolean
  gardenWet: boolean
  meadowWet: boolean
  upstreamRaised: boolean
  observation: string
  events: { id: string; label: string; when: string; body: string }[]
  viewingLabel: string
  feedback: string
  hover: { label: string; x: number; y: number } | null
  settingsOpen: boolean
  muted: boolean
  dev: boolean
  onBegin: () => void
  onContinue: () => void
  onSkipTour: () => void
  onTourNext: () => void
  onName: (name: string) => void
  onSex: (sex: 'female' | 'male') => void
  onTab: (tab: GameTab) => void
  onLandmark: (id: 'headwaters' | 'habitat' | 'dam' | 'village') => void
  onSelectBeaver: (id: string) => void
  onFollow: () => void
  onLookTarget: () => void
  onCloseBeaver: () => void
  onRain: (patch: Partial<RainDraft>) => void
  onStartRain: () => void
  onCompare: (side: 'after' | 'nodam') => void
  onPlaceFocus: (id: string) => void
  onRevisit: (id: string) => void
  onLive: () => void
  onPlay: () => void
  onPause: () => void
  onSpeed: (speed: number) => void
  onResetView: () => void
  onToggleSettings: () => void
  onToggleMute: () => void
  onRestart: () => void
  onAccount: () => void
  onSkipGuide: () => void
  onRequestPlace: () => void
  onLookAround: () => void
  onShowGuide: () => void
  onDismissFeedback: () => void
  stamp: 'beaver' | 'dam' | 'rain' | 'journal' | null
  onGuideTry: (id: LessonId) => void
  onGuideBack: () => void
  onGuideAction: () => void
}) {
  const [more, setMore] = useState(false)
  const step = GUIDE_STEPS.find((item) => item.id === props.guideId) ?? null
  const showPlay = props.phase === 'live'
  const showPanel = props.phase === 'live'

  return (
    <div className="bn">
      {props.phase === 'cover' ? (
        <div className="bn-cover">
          <div className="bn-cover-card">
            <p className="bn-kicker">A river valley</p>
            <h1 className="bn-title">Beaver Noise</h1>
            <p className="bn-lede">
              A small beaver colony on a river that runs from the headwaters to a village. Watch what the dam and the rain do to the water.
            </p>
            <div className="bn-actions">
              <button type="button" className="bn-primary" onClick={props.onBegin}>
                Begin your valley
              </button>
              {props.canContinue ? (
                <button type="button" className="bn-ghost" onClick={props.onContinue}>
                  Continue
                </button>
              ) : null}
            </div>
            <p className="bn-hint">{props.greet || 'A beaver is on the near bank. Click them if you want a hello.'}</p>
          </div>
        </div>
      ) : null}

      {props.phase === 'tour' ? (
        <section className="bn-tour" aria-label="Valley introduction">
          <p className="bn-kicker">
            {props.tourIndex + 1} of {TOUR.length}
          </p>
          <p>{TOUR[props.tourIndex]?.caption}</p>
          <div className="bn-actions">
            <button type="button" className="bn-primary" onClick={props.onTourNext}>
              {props.tourIndex >= TOUR.length - 1 ? 'Enter the valley' : 'Next'}
            </button>
            <button type="button" className="bn-ghost" onClick={props.onSkipTour}>
              Skip
            </button>
          </div>
        </section>
      ) : null}

      {props.phase === 'place' ? (
        <section className="bn-place" aria-label="Place your beaver">
          <ArtBeaver className="bn-art bn-art-lg" />
          <p className="bn-kicker">Your beaver</p>
          <h2 className="bn-wordmark" style={{ margin: 0, fontSize: 28 }}>
            {props.founderName.trim() || 'Maple'}
          </h2>
          <label className="bn-field" htmlFor="founder-name">
            Name
            <input
              id="founder-name"
              value={props.founderName}
              maxLength={24}
              onChange={(event) => props.onName(event.target.value)}
            />
          </label>
          <p>Click dry ground beside the river. The ring on the bank is where they will stand.</p>
          {props.placeNote ? <p className="bn-note">{props.placeNote}</p> : null}
          <details className="bn-details" open={more} onToggle={(event) => setMore((event.target as HTMLDetailsElement).open)}>
            <summary>More about this beaver</summary>
            <p>Sex does not change where they can stand.</p>
            <div className="bn-actions">
              <button type="button" className={`bn-ghost ${props.founderSex === 'female' ? 'is-on' : ''}`} onClick={() => props.onSex('female')}>
                Female
              </button>
              <button type="button" className={`bn-ghost ${props.founderSex === 'male' ? 'is-on' : ''}`} onClick={() => props.onSex('male')}>
                Male
              </button>
            </div>
          </details>
          <div className="bn-actions">
            <button type="button" className="bn-ghost" onClick={props.onLookAround}>
              Look around first
            </button>
            <button type="button" className="bn-ghost" onClick={props.onSkipGuide}>
              Skip the guide
            </button>
          </div>
        </section>
      ) : null}

      {showPlay ? (
        <>
          <header className="bn-nav">
            <p className="bn-wordmark">Beaver Noise</p>
            <div className="bn-tabs" role="tablist" aria-label="Valley sections">
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={props.tab === item.id}
                  onClick={() => props.onTab(item.id)}
                >
                  <TabArt id={item.id} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <span className="bn-nav-spacer" />
            <button type="button" className="bn-utility" onClick={props.onResetView} aria-label="Reset view">
              <Icon name="reset" />
            </button>
            <button
              type="button"
              className="bn-utility"
              aria-expanded={props.settingsOpen}
              aria-label="Settings"
              onClick={props.onToggleSettings}
            >
              <Icon name="menu" />
            </button>
          </header>

          {props.settingsOpen ? (
            <div className="bn-menu" role="menu" aria-label="Settings">
              <button type="button" onClick={props.onToggleMute} aria-pressed={props.muted}>
                {props.muted ? 'Sound off' : 'Sound on'}
              </button>
              <p className="bn-hint" style={{ margin: '0 8px 6px' }}>
                {props.muted ? 'Sound is muted. Turn it on for a soft water tone.' : 'A soft water tone is playing. Mute stops it.'}
              </p>
              <button type="button" onClick={props.onAccount}>
                Account
              </button>
              <button type="button" onClick={props.onRestart}>
                Restart valley
              </button>
              {props.dev ? <p className="bn-hint">Developer tools stay in the account and diagnostics windows.</p> : null}
            </div>
          ) : null}

          {showPanel ? (
            <aside className={`bn-panel${props.tab === 'guide' ? ' is-guide' : ''}`} role="tabpanel" aria-label={TABS.find((item) => item.id === props.tab)?.label}>
              {step && !props.guideHidden && props.tab !== 'guide' ? (
                <section className="bn-objective" aria-label="Current objective">
                  <p className="bn-kicker">Now</p>
                  <h2>{step.title}</h2>
                  <p>{props.objectiveNote || step.body}</p>
                  <div className="bn-actions">
                    <button type="button" className="bn-primary" onClick={props.onGuideAction}>
                      {step.action}
                    </button>
                    <button type="button" className="bn-ghost" onClick={props.onSkipGuide}>
                      Skip the guide
                    </button>
                  </div>
                </section>
              ) : null}
              {props.tab !== 'guide' ? <p className="bn-hint">{props.experiment}</p> : null}
              {props.tab === 'valley' ? (
                <>
                  <p className="bn-kicker">Watershed</p>
                  <h2>The valley</h2>
                  <p>The river runs from the headwaters, past the beaver habitat, to the village. The bed falls that way, and the water follows it.</p>
                  <div className="bn-list">
                    {(
                      [
                        ['headwaters', 'Headwaters'],
                        ['habitat', 'Beaver habitat'],
                        ['dam', 'Dam'],
                        ['village', 'Village'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={props.guideId === 'river' && !props.guideHidden ? 'is-guide' : ''}
                        onClick={() => props.onLandmark(id)}
                      >
                        <span>{label}</span>
                        <span className="bn-dot" />
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              {props.tab === 'colony' ? (
                <>
                  <p className="bn-kicker">Colony</p>
                  <h2>Beavers</h2>
                  <p>Dam construction is {props.damProgress}. {props.damAllows}</p>
                  <div className="bn-list">
                    {props.roster.length === 0 ? (
                      <>
                        <p>No beaver has been placed.</p>
                        <button type="button" className="bn-primary" onClick={props.onRequestPlace}>
                          Place your beaver
                        </button>
                      </>
                    ) : null}
                    {props.roster.map((beaver) => (
                      <button
                        key={beaver.id}
                        type="button"
                        className={props.selectedId === beaver.id ? 'is-on' : ''}
                        onClick={() => props.onSelectBeaver(beaver.id)}
                      >
                        <span>
                          <strong>{beaver.name}</strong>
                          <br />
                          {beaver.task}
                        </span>
                        <span>{beaver.carrying}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              {props.tab === 'water' ? (
                <>
                  <p className="bn-kicker">Rainfall</p>
                  <h2>Water</h2>
                  <ArtRain className="bn-art bn-art-lg" heavy={props.rain.intensity >= 1} />
                  <p>
                    {Math.round(Math.abs(props.rain.u1 - props.rain.u0) * 120)} m of the 120 m valley, for {props.rain.days} days, at intensity {props.rain.intensity.toFixed(2)}.
                  </p>
                  <div className="bn-actions">
                    <button
                      type="button"
                      className={`bn-ghost ${props.rain.intensity === 0.7 && props.rain.days === 24 && props.rain.u0 === 0.02 && props.rain.u1 === 0.24 ? 'is-on' : ''}`}
                      onClick={() => props.onRain({ intensity: 0.7, days: 24, u0: 0.02, u1: 0.24 })}
                    >
                      Headwaters
                    </button>
                    <button
                      type="button"
                      className={`bn-ghost ${props.rain.intensity === 1 && props.rain.days === 36 && props.rain.u0 === 0.02 && props.rain.u1 === 0.42 ? 'is-on' : ''}`}
                      onClick={() => props.onRain({ intensity: 1, days: 36, u0: 0.02, u1: 0.42 })}
                    >
                      Valley storm
                    </button>
                    <button
                      type="button"
                      className={`bn-ghost ${props.rain.intensity === 1.15 && props.rain.days === 48 && props.rain.u0 === 0 && props.rain.u1 === 0.62 ? 'is-on' : ''}`}
                      onClick={() => props.onRain({ intensity: 1.15, days: 48, u0: 0, u1: 0.62 })}
                    >
                      Wide rain
                    </button>
                  </div>
                  <button type="button" className="bn-primary" style={{ marginTop: 12 }} disabled={props.stormActive} onClick={props.onStartRain}>
                    {props.stormActive ? 'Rainfall running' : 'Start rainfall'}
                  </button>
                  <label className="bn-field">
                    Intensity {props.rain.intensity.toFixed(2)}
                    <input
                      type="range"
                      min={0.2}
                      max={2}
                      step={0.05}
                      value={props.rain.intensity}
                      onChange={(event) => props.onRain({ intensity: Number(event.target.value) })}
                    />
                  </label>
                  <label className="bn-field">
                    Days {Math.round(props.rain.days)}
                    <input
                      type="range"
                      min={6}
                      max={90}
                      step={1}
                      value={props.rain.days}
                      onChange={(event) => props.onRain({ days: Number(event.target.value) })}
                    />
                  </label>
                  <p className="bn-hint">
                    Rain from {Math.round(Math.min(props.rain.u0, props.rain.u1) * 120)} m to {Math.round(Math.max(props.rain.u0, props.rain.u1) * 120)} m along the valley. 0 m is the headwaters and 120 m is the outlet.
                  </p>
                  <label className="bn-field">
                    From {Math.round(props.rain.u0 * 120)} m
                    <input
                      type="range"
                      min={0}
                      max={84}
                      step={2}
                      value={Math.round(props.rain.u0 * 120)}
                      onChange={(event) => props.onRain({ u0: Number(event.target.value) / 120 })}
                    />
                  </label>
                  <label className="bn-field">
                    To {Math.round(props.rain.u1 * 120)} m
                    <input
                      type="range"
                      min={10}
                      max={108}
                      step={2}
                      value={Math.round(props.rain.u1 * 120)}
                      onChange={(event) => props.onRain({ u1: Number(event.target.value) / 120 })}
                    />
                  </label>
                  <div className="bn-meter">
                    <span>Upstream depth</span>
                    <b>{props.upstreamDepth}</b>
                  </div>
                  <div className="bn-meter">
                    <span>Upstream surface</span>
                    <b>{props.waterLevel}</b>
                  </div>
                  <div className="bn-meter">
                    <span>Downstream depth</span>
                    <b>{props.downstreamDepth}</b>
                  </div>
                  <div className="bn-meter">
                    <span>Downstream surface</span>
                    <b>{props.downstream}</b>
                  </div>
                  <p className="bn-hint">{props.surfaceChange}</p>
                  <div className="bn-meter">
                    <span>Flow</span>
                    <b>{props.flowLine}</b>
                  </div>
                  <div className="bn-meter">
                    <span>Upstream pond</span>
                    <b>{props.pond}</b>
                  </div>
                  <div className="bn-meter">
                    <span>Stored-water change</span>
                    <b>{props.storage}</b>
                  </div>
                  <p className="bn-hint">{props.storageNote}</p>
                  <p>{props.damAllows}</p>
                  {props.stormDone ? (
                    <div className="bn-actions">
                      <button type="button" className="bn-ghost" onClick={() => props.onCompare('after')}>
                        With the dam
                      </button>
                      <button type="button" className="bn-ghost" onClick={() => props.onCompare('nodam')}>
                        Without the dam
                      </button>
                    </div>
                  ) : null}
                  <p className="bn-hint">These readings are model depths on this valley, not a survey.</p>
                </>
              ) : null}

              {props.tab === 'village' ? (
                <>
                  <p className="bn-kicker">Settlement</p>
                  <h2>Village</h2>
                  <p>{props.townNote || 'No flood is recorded at the village in the current model.'}</p>
                  <div className="bn-meter">
                    <span>
                      <i className={`bn-dot ${props.pathWet ? 'is-wet' : ''}`} />
                      Riverside path
                    </span>
                    <b>{props.pathWet ? 'Flooded' : 'Dry'}</b>
                  </div>
                  <div className="bn-meter">
                    <span>
                      <i className={`bn-dot ${props.gardenWet ? 'is-wet' : ''}`} />
                      Garden corner
                    </span>
                    <b>{props.gardenWet ? 'Under water' : 'Dry'}</b>
                  </div>
                  <div className="bn-meter">
                    <span>
                      <i className={`bn-dot ${props.meadowWet ? 'is-wet' : ''}`} />
                      Meadow
                    </span>
                    <b>{props.meadowWet ? 'Spreading' : 'Quiet'}</b>
                  </div>
                  {props.upstreamRaised && !props.pathWet && !props.gardenWet ? (
                    <p>The higher water is still upstream of the village.</p>
                  ) : null}
                  <div className="bn-list">
                    {HOUSES.map((house, index) => (
                      <button key={`${house.u}-${index}`} type="button" onClick={() => props.onPlaceFocus(`house-${index}`)}>
                        {house.kind === 'hall' ? 'Hall' : house.kind === 'chapel' ? 'Chapel' : `Cottage ${index + 1}`}
                      </button>
                    ))}
                    {PLOTS.map((plot) => (
                      <button key={plot.id} type="button" onClick={() => props.onPlaceFocus(plot.id)}>
                        {plot.orchard ? 'Orchard' : plot.flood ? 'Low field' : 'Upper field'}
                      </button>
                    ))}
                    <button type="button" onClick={() => props.onPlaceFocus('path')}>
                      Riverside path
                    </button>
                    <button type="button" onClick={() => props.onPlaceFocus('bridge')}>
                      Bridge
                    </button>
                  </div>
                  <p className="bn-hint">These readings are model depths on this valley, not a survey.</p>
                </>
              ) : null}

              {props.tab === 'guide' ? (
                <FieldGuide paused={props.paused} onTry={props.onGuideTry} onBack={props.onGuideBack} />
              ) : null}

              {props.tab === 'journal' ? (
                <>
                  <p className="bn-kicker">{props.viewingLabel ? 'Saved moment' : 'Live valley'}</p>
                  <h2>Journal</h2>
                  {props.viewingLabel ? (
                    <p>You are looking at {props.viewingLabel}. The live colony is waiting.</p>
                  ) : (
                    <p>Entries come from events this valley has recorded.</p>
                  )}
                  {props.observation ? <p>{props.observation}</p> : null}
                  <div className="bn-list">
                    {props.events.length === 0 ? (
                      <div>
                        <ArtNotebook className="bn-art bn-art-lg" />
                        <p>Nothing is recorded yet. A discovery is written here when this valley cuts a tree, places a dam, or grows a pond.</p>
                      </div>
                    ) : null}
                    {props.events.map((event) => (
                      <div key={event.id}>
                        <button type="button" onClick={() => props.onRevisit(event.id)}>
                          <span>
                            <strong>{event.label}</strong>
                            <br />
                            {event.when}
                          </span>
                          <span>Revisit</span>
                        </button>
                        <p className="bn-hint">{event.body}</p>
                      </div>
                    ))}
                  </div>
                  {props.viewingLabel ? (
                    <button type="button" className="bn-primary" style={{ marginTop: 12 }} onClick={props.onLive}>
                      Return to the live valley
                    </button>
                  ) : null}
                </>
              ) : null}
            </aside>
          ) : null}

          {props.guideHidden && props.guideId ? (
            <button type="button" className="bn-ghost" style={{ position: 'absolute', left: 344, bottom: 64, zIndex: 4 }} onClick={props.onShowGuide}>
              Guide
            </button>
          ) : null}

          {props.selectedId && props.roster.find((beaver) => beaver.id === props.selectedId) ? (
            <aside className="bn-inspect" aria-label="Beaver">
              {(() => {
                const beaver = props.roster.find((item) => item.id === props.selectedId)
                if (!beaver) return null
                return (
                  <>
                    <Portrait pose={beaver.pose} carrying={beaver.carrying !== 'None'} />
                    <h2>{beaver.name}</h2>
                    <p>
                      {beaver.sex} · {beaver.stage} · {beaver.age}
                    </p>
                    <p>{beaver.result}</p>
                    <div className="bn-meter">
                      <span>Doing</span>
                      <b>{beaver.task}</b>
                    </div>
                    <div className="bn-meter">
                      <span>Carrying</span>
                      <b>{beaver.carrying}</b>
                    </div>
                    <Meter
                      label="Health"
                      value={beaver.health}
                      tip="Health falls when hunger or energy stay low, and recovers while the beaver rests at the den."
                    />
                    <Meter
                      label="Energy"
                      value={beaver.energy}
                      tip="Energy is spent by travel and work. Rest brings it back."
                    />
                    <Meter
                      label="Hunger"
                      value={beaver.hunger}
                      tip="Hunger rises through the day and falls after the beaver feeds."
                    />
                    <div className="bn-actions">
                      <button type="button" className="bn-primary" onClick={props.onFollow}>
                        {props.following ? 'Stop following' : 'Follow'}
                      </button>
                      {beaver.target !== '—' ? (
                        <button type="button" className="bn-ghost" onClick={props.onLookTarget}>
                          Look at destination
                        </button>
                      ) : null}
                      <button type="button" className="bn-ghost" onClick={props.onCloseBeaver}>
                        Close
                      </button>
                    </div>
                  </>
                )
              })()}
            </aside>
          ) : null}

          {props.viewingLabel ? (
            <div className="bn-banner" role="status">
              <span>Saved moment: {props.viewingLabel}. This is not the live valley.</span>
              <button type="button" className="bn-ghost" onClick={props.onLive}>
                Live
              </button>
            </div>
          ) : null}

          {props.feedback ? (
            <div className={`bn-toast${props.tab === 'guide' ? ' is-aside' : ''}`} role="status">
              {props.stamp ? <ArtStamp kind={props.stamp} /> : null}
              <span>{props.feedback}</span>
              <button type="button" className="bn-ghost" onClick={props.onDismissFeedback}>
                Close
              </button>
            </div>
          ) : null}

          <div className="bn-strip" role="group" aria-label="Simulation">
            <button type="button" onClick={props.paused ? props.onPlay : props.onPause} aria-label={props.paused ? 'Play' : 'Pause'}>
              <Icon name={props.paused ? 'play' : 'pause'} />
            </button>
            {[1, 5, 20, 100].map((speed) => (
              <button
                key={speed}
                type="button"
                className={props.speed === speed ? 'is-on' : ''}
                title={speed === 1 ? 'One model day at a time' : `About ${speed} times faster. The beaver and the water use the same clock.`}
                onClick={() => props.onSpeed(speed)}
              >
                {speed}×
              </button>
            ))}
            <span className="bn-readout">
              {props.calendar} · {props.season}
              {' · '}
              {props.paused
                ? 'Paused'
                : Math.abs(props.achieved - props.speed) > Math.max(1, props.speed * 0.15)
                  ? `${props.speed}× selected, about ${Math.max(1, Math.round(props.achieved))}× reached`
                  : `${props.speed}×`}
            </span>
          </div>
        </>
      ) : null}

      {props.hover ? (
        <div className="bn-hover" style={{ left: props.hover.x + 12, top: props.hover.y + 12 }}>
          {props.hover.label}
        </div>
      ) : null}
    </div>
  )
}
