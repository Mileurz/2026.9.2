import type { CameraMode } from './CameraRig'

const VIEWS: { id: CameraMode; label: string }[] = [
  { id: 'colony', label: 'Overview' },
  { id: 'dam', label: 'Beavers' },
  { id: 'town', label: 'Village' },
]

export function CameraModes({
  mode,
  onMode,
  onReset,
}: {
  mode: CameraMode
  onMode: (mode: CameraMode) => void
  onReset: () => void
}) {
  const framed = mode === 'follow' ? 'dam' : mode === 'compare' || mode === 'ecology' || mode === 'free' ? 'colony' : mode
  return (
    <div className="view-switch" role="group" aria-label="View">
      {VIEWS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={framed === item.id && mode !== 'free' ? 'is-active' : ''}
          onClick={() => onMode(item.id)}
        >
          {item.label}
        </button>
      ))}
      <button type="button" className="view-reset" onClick={onReset}>
        Reset view
      </button>
    </div>
  )
}
