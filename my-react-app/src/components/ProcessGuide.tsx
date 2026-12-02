import {
  OVERLAY_HELP,
  PROCESS_STAGES,
  type ProcessMetricKey,
  type ProcessStageId,
} from '../simulation/ProcessGuide'
import { EVENT_LABELS, type EcoEvent } from '../simulation/Timeline'

function fmt(key: string, value: number | string) {
  if (typeof value === 'string') return value
  const n = Number.isFinite(value) ? value : 0
  const count = Math.abs(n - Math.round(n)) < 1e-6 ? String(Math.round(n)) : n.toFixed(2)
  if (key === 'damLength') return `${n.toFixed(2)} sim. units`
  if (key === 'damHeight' || key === 'waterLevel' || key === 'downstreamLevel') return `${n.toFixed(3)} terrain n`
  if (key === 'pondArea' || key === 'floodedArea' || key === 'floodedForestArea' || key === 'wetlandArea' || key === 'inundatedDelta') {
    return `${n.toFixed(2)} sim. area`
  }
  if (key === 'upstreamDelta') return `${n.toFixed(3)} terrain n`
  if (key === 'addedStorage') return `${n.toFixed(2)} sim. units`
  if (key === 'bypassFlow') return n.toFixed(2)
  return count
}

export function OverlayLegend({ active }: { active: Partial<Record<string, boolean>> }) {
  const rows = OVERLAY_HELP.filter((item) => active[item.key])
  if (rows.length === 0) return null
  return (
    <ul className="overlay-legend">
      {rows.map((item) => (
        <li key={item.key}>
          <span className="overlay-swatch" style={{ background: item.swatch }} aria-hidden="true" />
          <span>
            <strong>{item.label}</strong> {item.text}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function ProcessGuide({
  stageId,
  metrics,
  events,
  overlays,
  onStage,
  onEvent,
}: {
  stageId: ProcessStageId | null
  metrics: Record<ProcessMetricKey, string | number>
  events: EcoEvent[]
  overlays: Partial<Record<string, boolean>>
  onStage: (id: ProcessStageId | null) => void
  onEvent: (snapshotId: string) => void
}) {
  const stage = PROCESS_STAGES.find((item) => item.id === stageId) ?? null
  const hit = stage ? events.find((event) => event.kind === stage.event) : null

  return (
    <section className="process-guide" aria-label="Landscape process">
      <div className="process-rail">
        <p className="process-kicker">Ecological stage</p>
        <div className="process-steps" role="group" aria-label="Process stages">
          {PROCESS_STAGES.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className={stageId === item.id ? 'is-active' : ''}
              aria-pressed={stageId === item.id}
              onClick={() => onStage(stageId === item.id ? null : item.id)}
            >
              <span className="process-index">{index + 1}</span>
              {item.label}
            </button>
          ))}
        </div>
        {stage ? null : (
          <p className="process-hint">
            Choose a stage to see the modeled cause, a matching view, and the timeline event that records it.
          </p>
        )}
      </div>
      {stage ? (
        <div className="process-card">
          <p className="process-card-kicker">Modeled process</p>
          <h2>{stage.label}</h2>
          <p className="process-copy">{stage.explanation}</p>
          <dl className="process-metrics">
            {stage.metrics.map((row) => (
              <div key={row.key} title={row.hint}>
                <dt>{row.label}</dt>
                <dd>{fmt(row.key, metrics[row.key])}</dd>
              </div>
            ))}
          </dl>
          <OverlayLegend active={overlays} />
          {stage.damGuide ? (
            <p className="process-note">
              Bank labels mark the dam span. Upstream is the pond side; downstream is the free channel.
            </p>
          ) : null}
          {stage.limit ? <p className="process-limit">{stage.limit}</p> : null}
          <p className="process-event-why">{stage.eventWhy}</p>
          <button
            type="button"
            className="process-event"
            disabled={!hit}
            title={hit ? `Open ${EVENT_LABELS[stage.event]} on the timeline` : 'Not yet recorded'}
            onClick={() => {
              if (hit) onEvent(hit.snapshotId)
            }}
          >
            {hit ? `Open ${EVENT_LABELS[stage.event]}` : `${EVENT_LABELS[stage.event]} not yet recorded`}
          </button>
        </div>
      ) : null}
    </section>
  )
}
