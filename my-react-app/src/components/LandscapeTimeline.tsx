import { useState } from 'react'
import {
  EVENT_KINDS,
  EVENT_LABELS,
  timelineSpan,
  timelineTicks,
  type EcoEvent,
  type LandscapeCard,
} from '../simulation/Timeline'
import { SIM_SPEEDS, SPEED_HELP, type SimSpeed } from '../simulation/SimulationEngine'

function fmt(value: number, digits = 1) {
  const n = Number.isFinite(value) ? value : 0
  return n.toFixed(digits)
}

function cardLine(card: LandscapeCard) {
  return `pond ${fmt(card.pondArea)} sim. area · wetland ${fmt(card.wetlandArea)} sim. area · ${card.population} beavers · ${card.treesCut} trees cut`
}

function ageLabel(years: number) {
  const y = Math.max(0, years)
  const days = Math.max(0, Math.round(y * 365))
  if (days < 14) return `${days} days since founding`
  if (days < 56) return `${Math.round(days / 7)} weeks since founding`
  if (y < 1) {
    const months = Math.floor(y * 12)
    return `${months} month${months === 1 ? '' : 's'} since founding`
  }
  return `${fmt(y, 2)} years since founding`
}

export function LandscapeTimeline({
  ageYears,
  liveAgeYears,
  viewing,
  viewingLabel,
  events,
  yearReady,
  liveCard,
  viewCard,
  paused,
  simSpeed,
  achievedSpeed = simSpeed,
  season,
  calendarLabel,
  liveWillResume,
  expanded = false,
  compareActive = false,
  onToggleHistory,
  onScrub,
  onEvent,
  onYear,
  onLive,
  onPause,
  onPlay,
  onSpeed,
}: {
  ageYears: number
  liveAgeYears: number
  viewing: boolean
  viewingLabel: string
  events: EcoEvent[]
  yearReady: number[]
  liveCard: LandscapeCard
  viewCard: LandscapeCard | null
  paused: boolean
  simSpeed: SimSpeed
  achievedSpeed?: number
  season: string
  calendarLabel: string
  liveWillResume: boolean
  expanded?: boolean
  compareActive?: boolean
  onToggleHistory?: () => void
  onScrub: (ageYears: number) => void
  onEvent: (snapshotId: string) => void
  onYear: (year: number) => void
  onLive: () => void
  onPause: () => void
  onPlay: () => void
  onSpeed: (speed: SimSpeed) => void
}) {
  const [range, setRange] = useState<'auto' | 'early' | 'full'>('auto')
  const autoSpan = timelineSpan(liveAgeYears, viewing ? ageYears : 0)
  const span = range === 'early' ? 2 : range === 'full' ? 20 : autoSpan
  const ticks = timelineTicks(span)
  const playhead = Math.min(span, Math.max(0, ageYears))
  const liveCap = Math.min(span, Math.max(0, liveAgeYears))
  const livePct = Math.min(100, (liveCap / span) * 100)

  return (
    <section className={`landscape-timeline ${expanded ? 'is-expanded' : 'is-compact'}`} aria-label="Landscape history">
      <div className="playback-bar">
        <div className="playback-cluster" role="group" aria-label="Playback">
          <button
            type="button"
            className="play-toggle"
            aria-pressed={!paused && !viewing}
            title={paused || viewing ? 'Play the colony' : 'Pause the colony'}
            onClick={() => (paused || viewing ? onPlay() : onPause())}
          >
            {paused || viewing ? 'Play' : 'Pause'}
          </button>
          <label className="speed-select">
            <span>Speed</span>
            <select
              value={simSpeed}
              aria-label="Playback speed"
              onChange={(event) => onSpeed(Number(event.target.value) as SimSpeed)}
            >
              {SIM_SPEEDS.map((speed) => (
                <option key={speed} value={speed} title={SPEED_HELP[speed]}>
                  {speed}×
                </option>
              ))}
            </select>
          </label>
          {!paused && !viewing && achievedSpeed < simSpeed * 0.75 ? (
            <p className="playback-season">At {Math.max(1, Math.round(achievedSpeed))}×</p>
          ) : null}
        </div>
        <p
          className="playback-time"
          title="Elapsed time since the beaver was placed. The calendar starts in September of year 1."
        >
          {season} · {ageLabel(ageYears)}
          <span className="playback-cal">{calendarLabel}</span>
        </p>
        {viewing || compareActive ? (
          <button
            type="button"
            className="timeline-live"
            title={
              liveWillResume
                ? 'Restore the live colony. Playback will resume because it was running when you opened this snapshot.'
                : 'Restore the live colony. Playback stays paused because the live colony was paused.'
            }
            onClick={onLive}
          >
            Return to live · {liveWillResume ? 'will play' : 'stays paused'}
          </button>
        ) : (
          <p className="timeline-hint">Drag the track to compare earlier landscape states</p>
        )}
        {onToggleHistory ? (
          <button type="button" className={`timeline-toggle ${expanded ? 'is-active' : ''}`} onClick={onToggleHistory}>
            History
          </button>
        ) : null}
      </div>

      <div className="timeline-head">
        <div>
          <p className="timeline-kicker">Landscape history</p>
          <p className={`timeline-status ${viewing ? 'is-history' : ''}`}>
            {viewing
              ? `Viewing snapshot: ${viewingLabel} · ${ageLabel(ageYears)}`
              : `Live colony · ${ageLabel(ageYears)}`}
          </p>
        </div>
        {liveAgeYears > 2 ? (
          <div className="timeline-zoom" role="group" aria-label="Timeline range">
            <button
              type="button"
              className={range === 'auto' ? 'is-active' : ''}
              onClick={() => setRange('auto')}
            >
              Auto range
            </button>
            <button
              type="button"
              className={range === 'early' ? 'is-active' : ''}
              onClick={() => setRange('early')}
              title="Show the first two colony years so early events are readable"
            >
              Early years
            </button>
            <button
              type="button"
              className={range === 'full' ? 'is-active' : ''}
              onClick={() => setRange('full')}
            >
              20 years
            </button>
          </div>
        ) : null}
      </div>
      <div className="timeline-compare">
        <p>
          <span>Live</span> {ageLabel(liveAgeYears)} · {cardLine(liveCard)}
        </p>
        {viewing && viewCard ? (
          <p>
            <span>Snapshot</span> {ageLabel(viewCard.ageYears)} · {cardLine(viewCard)}
          </p>
        ) : null}
      </div>
      <div className="timeline-event-list">
        {EVENT_KINDS.map((kind) => {
          const hit = events.find((event) => event.kind === kind)
          return (
            <button
              key={kind}
              type="button"
              className={hit ? '' : 'is-wait'}
              disabled={!hit}
              title={hit ? `${hit.label} · ${ageLabel(hit.ageYears)}` : 'Not yet recorded'}
              onClick={() => {
                if (hit) onEvent(hit.snapshotId)
              }}
            >
              {EVENT_LABELS[kind]}
            </button>
          )
        })}
      </div>
      <div className="timeline-track-wrap">
        <div className="timeline-future" style={{ left: `${livePct}%` }} aria-hidden="true" />
        <div className="timeline-events">
          {events.map((event) => {
            if (event.ageYears > span + 1e-6) return null
            const left = Math.min(100, (event.ageYears / span) * 100)
            return (
              <button
                key={event.kind}
                type="button"
                className="timeline-event"
                style={{ left: `${left}%` }}
                title={`${event.label} · ${ageLabel(event.ageYears)}`}
                onClick={() => onEvent(event.snapshotId)}
              />
            )
          })}
        </div>
        <label className="timeline-scrub">
          <span className="sr-only">Scrub years since founding</span>
          <input
            type="range"
            min={0}
            max={span}
            step={span <= 2 ? 0.01 : 0.05}
            value={playhead}
            onChange={(event) => onScrub(Number(event.target.value))}
          />
        </label>
        <div className="timeline-years">
          {ticks.map((year) => {
            const ready = yearReady.includes(year) || year === 0 || year <= liveCap + 0.04
            return (
              <button
                key={year}
                type="button"
                className={`timeline-year ${year <= playhead + 0.04 ? 'is-reached' : ''} ${ready ? '' : 'is-wait'}`}
                style={{ left: `${(year / span) * 100}%` }}
                disabled={!ready}
                onClick={() => onYear(year)}
              >
                {year}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
