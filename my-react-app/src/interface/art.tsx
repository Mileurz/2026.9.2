import type { ReactNode } from 'react'

type ArtProps = { className?: string }

const ink = '#3a2c22'
const forest = '#2f4a32'
const river = '#5c7384'
const clay = '#c45c4a'
const paper = '#f4eadc'
const leaf = '#6d8a48'

function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      {children}
    </svg>
  )
}

export function ArtBeaver({ className }: ArtProps) {
  return (
    <Frame className={className}>
      <ellipse cx="30" cy="38" rx="18" ry="11" fill={paper} stroke={ink} strokeWidth="1.6" />
      <ellipse cx="46" cy="34" rx="8" ry="6" fill={paper} stroke={ink} strokeWidth="1.6" />
      <path d="M50 36 h8" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M14 42c-6 2-8 8-4 10 6 2 10-2 10-6" fill="#4a3428" stroke={ink} strokeWidth="1.4" />
      <circle cx="48" cy="32" r="1.2" fill={ink} />
      <path d="M22 30c2-8 10-8 12 0" fill="none" stroke={forest} strokeWidth="1.6" strokeLinecap="round" />
    </Frame>
  )
}

export function ArtWoods({ className }: ArtProps) {
  return (
    <Frame className={className}>
      <path d="M18 46 V28" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M14 34c4-2 8 2 8 2M22 30c4-3 8 1 8 1" stroke={ink} strokeWidth="1.3" fill="none" />
      <circle cx="16" cy="22" r="8" fill={leaf} stroke={ink} strokeWidth="1.4" />
      <circle cx="26" cy="18" r="7" fill={forest} stroke={ink} strokeWidth="1.4" />
      <path d="M8 48h48" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M40 48c0-10 6-16 8-16s6 8 6 16" fill={river} stroke={ink} strokeWidth="1.3" />
    </Frame>
  )
}

export function ArtRain({ className, heavy = false }: ArtProps & { heavy?: boolean }) {
  const drops = heavy ? [22, 30, 38, 46] : [26, 36, 46]
  return (
    <Frame className={className}>
      <path d="M14 28c0-8 8-12 14-8 2-6 12-6 14 2 6 0 10 6 6 12H16c-4-2-4-6-2-6z" fill={paper} stroke={ink} strokeWidth="1.5" />
      {drops.map((x) => (
        <path key={x} className="bn-drop" d={`M${x} 38 v10`} stroke={river} strokeWidth="1.6" strokeLinecap="round" />
      ))}
      <path d="M12 54c8 3 14-2 22 0s12 3 18-1" fill="none" stroke={river} strokeWidth="1.6" strokeLinecap="round" />
    </Frame>
  )
}

export function ArtDam({ className }: ArtProps) {
  return (
    <Frame className={className}>
      <path d="M8 46h48" stroke={ink} strokeWidth="1.4" />
      <path d="M22 46 V28 h8 l6 18" fill="#7a5840" stroke={ink} strokeWidth="1.5" />
      <path d="M10 34c8 2 10 6 12 8h8c2-6 8-10 16-8v8H10z" fill={river} stroke={ink} strokeWidth="1.3" />
      <path d="M36 30c6 2 10 6 14 8" fill="none" stroke={river} strokeWidth="1.4" />
    </Frame>
  )
}

export function ArtVillage({ className }: ArtProps) {
  return (
    <Frame className={className}>
      <path d="M18 40 L32 26 L46 40 V50 H18z" fill={paper} stroke={ink} strokeWidth="1.5" />
      <path d="M18 40 L32 26 L46 40" fill={clay} stroke={ink} strokeWidth="1.5" />
      <rect x="28" y="42" width="8" height="8" fill="#8a7358" stroke={ink} strokeWidth="1.2" />
      <path d="M8 52h48" stroke={ink} strokeWidth="1.3" />
      <path d="M10 50c4-6 8-2 12 0" fill={leaf} stroke={ink} strokeWidth="1.2" />
    </Frame>
  )
}

export function ArtNotebook({ className }: ArtProps) {
  return (
    <Frame className={className}>
      <rect x="16" y="12" width="32" height="40" rx="2" fill={paper} stroke={ink} strokeWidth="1.6" />
      <path d="M24 22h16M24 30h16M24 38h10" stroke={forest} strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="44" cy="44" r="7" fill={clay} stroke={ink} strokeWidth="1.3" />
    </Frame>
  )
}

export function ArtStamp({ className, kind = 'dam' }: ArtProps & { kind?: 'beaver' | 'dam' | 'rain' | 'journal' }) {
  const mark = kind === 'beaver' ? ArtBeaver : kind === 'rain' ? ArtRain : kind === 'journal' ? ArtNotebook : ArtDam
  const Mark = mark
  return (
    <span className={`bn-stamp ${className ?? ''}`} aria-hidden="true">
      <Mark />
    </span>
  )
}
