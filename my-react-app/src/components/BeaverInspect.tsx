import { useState } from 'react'
import {
  ageLabel,
  carriedLabel,
  kinLabel,
  lifeStageLabel,
  offspringLabel,
  sexLabel,
  statusLabel,
  targetLabel,
  taskLabel,
  taskResult,
  type BeaverAgent,
} from '../simulation/Beaver'

export function BeaverInspect({
  beaver,
  following,
  onFollow,
  onClose,
}: {
  beaver: BeaverAgent
  following: boolean
  onFollow: () => void
  onClose: () => void
}) {
  const [open, setOpen] = useState(false)
  const who = beaver.name?.trim() || 'This beaver'
  return (
    <section className="inspect-window" aria-label={`${who} inspector`}>
      <header className="noise-window-bar">
        <p className="noise-window-title">{who}</p>
        <button type="button" className={`window-icon-btn ${following ? 'is-active' : ''}`} onClick={onFollow}>
          {following ? 'Stop following' : 'Follow'}
        </button>
        <button type="button" className="window-icon-btn" onClick={onClose}>
          Close
        </button>
      </header>
      <p className="observe-note">{taskResult(beaver)}</p>
      <dl className="inspect-list inspect-brief">
        <div>
          <dt>Doing</dt>
          <dd>{taskLabel(beaver.currentTask)}</dd>
        </div>
        <div>
          <dt>Carrying</dt>
          <dd>{carriedLabel(beaver)}</dd>
        </div>
        <div>
          <dt>Age</dt>
          <dd>{ageLabel(beaver.age)}</dd>
        </div>
      </dl>
      <button type="button" className="inspect-more" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {open ? 'Hide details' : 'Details'}
      </button>
      {open ? (
        <dl className="inspect-list">
          <div>
            <dt>Sex</dt>
            <dd>{sexLabel(beaver.sex)}</dd>
          </div>
          <div>
            <dt>Stage</dt>
            <dd>{lifeStageLabel(beaver.lifeStage)}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{statusLabel(beaver.status)}</dd>
          </div>
          <div>
            <dt>Energy</dt>
            <dd>{Math.round(beaver.energy * 100)}%</dd>
          </div>
          <div>
            <dt>Target</dt>
            <dd>{targetLabel(beaver)}</dd>
          </div>
          <div>
            <dt>Family</dt>
            <dd>
              {kinLabel(beaver.partner)} · {offspringLabel(beaver.offspring)}
            </dd>
          </div>
        </dl>
      ) : null}
    </section>
  )
}
