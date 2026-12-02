import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { LESSONS, type LessonId } from './lessons'

const plateSrc = (file: string) => `${import.meta.env.BASE_URL}field-guide/${file}`

const PLATES: Record<LessonId, { file: string; alt: string; caption: string; labels?: string[] }> = {
  why: {
    file: '01-why-beavers-build-dams.png',
    alt: 'Line drawing of a beaver carrying a leafy branch beside a stick dam. A lodge stands in the pond, and a cut stump is on the bank.',
    caption:
      'A beaver carries a branch toward a dam of sticks. The lodge sits in the pond that dam holds. This is a drawing of that idea, not one of the animals in this valley.',
  },
  pass: {
    file: '02-water-through-and-over-a-dam.png',
    alt: 'Cross-section of a stick-and-mud dam. The upstream water is higher, threads pass through the dam, and water spills over the crest into a lower channel.',
    caption:
      'Upstream water stands higher than the water below. Some passes through the wood and mud, and some spills over the crest into the downstream channel. The drawing does not change the valley, and it is not a measured section.',
  },
  pond: {
    file: '03-pond-and-wetland-habitat.png',
    alt: 'A pond sitting in a basin, with rooted plants on the bank, wetland stems in the shallows, and a stick dam spilling on the right.',
    caption:
      'The pond sits in a basin. Plants are rooted in the bank, and a dam holds the water on the right. Plants and animals here are part of the illustration. This valley reports pond area, storage, and a wet meadow.',
  },
  rain: {
    file: '04-light-and-heavy-rainfall.png',
    alt: 'Two panels of the same valley. The left panel has light rain and a narrow channel. The right panel has heavier rain, a wider stream, and water over more of the banks.',
    caption:
      'The same kind of valley, drawn twice. Heavier rain is shown as more water in the channel and over the banks. These panels are a comparison, not a hydrograph from this valley.',
    labels: ['Light rain', 'Heavier rain'],
  },
  people: {
    file: '05-beavers-farms-and-village.png',
    alt: 'A beaver pond beside a flooded field, a path, and a bridge, with houses, an orchard, and a dry field on higher ground.',
    caption:
      'The pond that makes habitat also reaches a field and the ground by the bridge. Houses, the orchard, and the upper field sit on higher ground. The drawing shows that conflict. It is not a map of this village.',
  },
  time: {
    file: '06-trees-and-wetlands-over-time.png',
    alt: 'Four panels read left to right, then top to bottom: an open stream, a cut stump and a new dam, a wider pond, and wetland plants along the shore.',
    caption:
      'Read left to right, top row first. An open channel, then a cut tree and a dam, then a wider pond, then plants along the wet shore. This is one possible sequence, not a fixed timeline and not a record from the Journal.',
    labels: ['Open channel', 'Cut tree and dam', 'Wider pond', 'Wetland plants'],
  },
}

function Plate({ id }: { id: LessonId }) {
  const plate = PLATES[id]
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const src = plateSrc(plate.file)
  return (
    <figure className="bn-plate">
      <button type="button" className="bn-plate-open" onClick={() => setOpen(true)}>
        <img src={src} alt={plate.alt} width={1536} height={1024} />
      </button>
      {plate.labels ? (
        <ol className={`bn-plate-labels${plate.labels.length > 2 ? ' is-four' : ''}`}>
          {plate.labels.map((label, index) => (
            <li key={label}>
              <span>{index + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      ) : null}
      <figcaption>{plate.caption}</figcaption>
      <p className="bn-hint">Click the drawing to enlarge it. The picture stays the same while the valley runs.</p>
      {open
        ? createPortal(
            <div className="bn-plate-zoom" role="dialog" aria-modal="true" aria-label={plate.alt}>
              <button type="button" className="bn-plate-zoom-pic" onClick={() => setOpen(false)}>
                <img src={src} alt={plate.alt} width={1536} height={1024} />
              </button>
              <button type="button" className="bn-ghost" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>,
            document.body,
          )
        : null}
    </figure>
  )
}

const SHORT: Record<LessonId, string> = {
  why: 'Why dams',
  pass: 'Through a dam',
  pond: 'Pond habitat',
  rain: 'Heavier rain',
  people: 'Farms and roads',
  time: 'Over time',
}

export function FieldGuide({
  paused,
  onTry,
  onBack,
}: {
  paused: boolean
  onTry: (id: LessonId) => void
  onBack: () => void
}) {
  const [open, setOpen] = useState<LessonId>('why')
  const lesson = LESSONS.find((item) => item.id === open) ?? LESSONS[0]
  return (
    <div className="bn-guide">
      <nav className="bn-chapters" aria-label="Field Guide chapters">
        {LESSONS.map((item) => (
          <button key={item.id} type="button" className={item.id === open ? 'is-on' : ''} onClick={() => setOpen(item.id)}>
            {SHORT[item.id]}
          </button>
        ))}
      </nav>
      <div className="bn-guide-stage">
        <Plate key={lesson.id} id={lesson.id} />
      </div>
      <article className="bn-guide-copy" aria-label={lesson.question}>
        <p className="bn-kicker">Field notes</p>
        <h2>{lesson.question}</h2>
        <p>{lesson.explanation}</p>
        <p>
          <strong>Look for: </strong>
          {lesson.observe}
        </p>
        <button type="button" className="bn-primary" onClick={() => onTry(lesson.id)}>
          Try it in your valley
        </button>
        <details className="bn-details">
          <summary>More detail</summary>
          <p>{lesson.more}</p>
        </details>
        <p className="bn-hint">
          {paused ? 'The valley is paused. Press Play when you want it to move again.' : 'The valley keeps running while you read. Pause below if you want the scene to wait.'}
        </p>
        <p className="bn-hint">
          Source:{' '}
          <a href={lesson.href} target="_blank" rel="noreferrer">
            {lesson.source}
          </a>
        </p>
        <button type="button" className="bn-ghost" onClick={onBack}>
          Back to the valley
        </button>
      </article>
    </div>
  )
}
