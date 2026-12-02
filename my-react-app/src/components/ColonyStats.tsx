import { type ReactNode } from 'react'
import { OverlayLegend } from './ProcessGuide'
import { type ColonyKnobs } from '../simulation/Colony'
import { modelDepthPhrase } from '../simulation/Town'
import type { LandscapeCard } from '../simulation/Timeline'

export type OverlayToggles = {
  territory: boolean
  treeTargets: boolean
  resourceNodes: boolean
  waterChange: boolean
  ecologicalZones: boolean
  flow: boolean
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: string
  onChange: (value: number) => void
}) {
  const id = `colony-${label.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <label className="slider" htmlFor={id}>
      <span className="slider-row">
        <span>{label}</span>
        <span className="slider-value">{display}</span>
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  )
}

function Row({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  const shown =
    typeof value === 'number' ? (Number.isFinite(value) ? value : 0) : value.includes('NaN') ? '0' : value
  return (
    <div title={hint}>
      <dt>{label}</dt>
      <dd>{shown}</dd>
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="observe-block">
      <h3>{title}</h3>
      <dl className="observe-list">{children}</dl>
    </section>
  )
}

function LayerToggle({
  label,
  on,
  onToggle,
}: {
  label: string
  on: boolean
  onToggle: () => void
}) {
  return (
    <button type="button" className={`layer-toggle ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={onToggle}>
      <span className="layer-mark" aria-hidden="true" />
      {label}
    </button>
  )
}

const OVERLAY_BAR: { key: keyof OverlayToggles; label: string }[] = [
  { key: 'territory', label: 'Territory' },
  { key: 'treeTargets', label: 'Tree targets' },
  { key: 'resourceNodes', label: 'Loose wood' },
  { key: 'waterChange', label: 'Water depth' },
  { key: 'flow', label: 'Flow' },
  { key: 'ecologicalZones', label: 'Marsh' },
]

export function OverlayBar({
  layers,
  onLayer,
}: {
  layers: OverlayToggles
  onLayer: (key: keyof OverlayToggles) => void
}) {
  return (
    <div className="present-group overlay-bar-wrap">
      <p className="present-kicker">Overlays</p>
      <div className="overlay-bar" role="group" aria-label="Ecological overlays">
        {OVERLAY_BAR.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`toolbar-btn ${layers[item.key] ? 'is-active' : ''}`}
            aria-pressed={layers[item.key]}
            onClick={() => onLayer(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function ColonyStats({
  year,
  month,
  day,
  dayOfYear,
  onRestart,
  onClose,
  knobs,
  onKnobs,
  onDayOfYear,
  availableBranches,
  woodCollected,
  treesCut,
  treesCutPresent,
  damLength,
  damHeight,
  damMaterial,
  constructionProgress,
  waterLevel,
  pondArea,
  floodedArea,
  upstreamDelta = 0,
  addedStorage = 0,
  inundatedDelta = 0,
  bypassFlow = 0,
  gapOpen = false,
  onGap,
  twinPondArea = 0,
  twinUpstream = 0,
  lodgeStage,
  lodgeMaterial,
  lodgeSize,
  population,
  adults,
  subadults,
  yearlings,
  kits,
  wetlandArea,
  treesRemaining,
  deadTrees,
  floodedForestArea,
  wetlandWildlife,
  season,
  headline,
  colonyAgeYears,
  viewing,
  viewingLabel,
  liveCard,
  layers,
  onLayer,
  calibrate,
  onCalibrate,
  stormActive = false,
  stormDone = false,
  townPeak = 0,
  twinTownPeak = 0,
  townPeakDay = 0,
  twinTownPeakDay = 0,
  pathFloodDays = 0,
  twinPathFloodDays = 0,
  storageHeld = 0,
  twinStorageHeld = 0,
  townNote = '',
  townMarker = 0,
  placeTitle = '',
  placeText = '',
  placeValue = '',
  onRain,
  onReplay,
}: {
  year: number
  month: string
  day: number
  dayOfYear: number
  onRestart: () => void
  onClose: () => void
  knobs: ColonyKnobs
  onKnobs: (patch: Partial<ColonyKnobs>) => void
  onDayOfYear: (dayOfYear: number) => void
  availableBranches: number
  woodCollected: number
  treesCut: number
  treesCutPresent: number
  damLength: number
  damHeight: number
  damMaterial: number
  constructionProgress: number
  waterLevel: number
  pondArea: number
  floodedArea: number
  upstreamDelta?: number
  addedStorage?: number
  inundatedDelta?: number
  bypassFlow?: number
  gapOpen?: boolean
  onGap?: (open: boolean) => void
  twinPondArea?: number
  twinUpstream?: number
  lodgeStage: string
  lodgeMaterial: number
  lodgeSize: number
  population: number
  adults: number
  subadults: number
  yearlings: number
  kits: number
  wetlandArea: number
  treesRemaining: number
  deadTrees: number
  floodedForestArea: number
  wetlandWildlife: string
  season: string
  headline: string
  colonyAgeYears: number
  viewing: boolean
  viewingLabel: string
  liveCard: LandscapeCard | null
  layers: OverlayToggles
  onLayer: (key: keyof OverlayToggles) => void
  calibrate: boolean
  onCalibrate: (open: boolean) => void
  stormActive?: boolean
  stormDone?: boolean
  townPeak?: number
  twinTownPeak?: number
  townPeakDay?: number
  twinTownPeakDay?: number
  pathFloodDays?: number
  twinPathFloodDays?: number
  storageHeld?: number
  twinStorageHeld?: number
  townNote?: string
  townMarker?: number
  placeTitle?: string
  placeText?: string
  placeValue?: string
  onRain?: () => void
  onReplay?: () => void
}) {
  return (
    <section className={`observe-panel ${viewing ? 'is-history' : ''}`} aria-label="Field record">
      <header className="observe-head">
        <div>
          <p className="observe-kicker">{viewing ? 'Historical snapshot' : 'Field record'}</p>
          <h2 className="observe-title">{viewing ? viewingLabel || 'Snapshot' : 'Observation'}</h2>
        </div>
        <button type="button" className="window-icon-btn" onClick={onClose}>
          Close
        </button>
      </header>
      {viewing ? (
        <p className="observe-banner">
          You are viewing a recorded landscape. Statistics below describe this snapshot, not the live colony.
          Playback is paused here. Use Return to live on the timeline.
        </p>
      ) : null}
      <p className="observe-lede">{headline}</p>

      <section className="observe-block">
        <h3>Layers</h3>
        <p className="observe-note">
          Overlays sit on the terrain. They mark modeled beaver use, inundation, or marsh cover. They are not a
          separate ecology.
        </p>
        <div className="layer-list">
          <LayerToggle label="Territory" on={layers.territory} onToggle={() => onLayer('territory')} />
          <LayerToggle label="Tree targets" on={layers.treeTargets} onToggle={() => onLayer('treeTargets')} />
          <LayerToggle label="Loose wood" on={layers.resourceNodes} onToggle={() => onLayer('resourceNodes')} />
          <LayerToggle label="Water depth" on={layers.waterChange} onToggle={() => onLayer('waterChange')} />
          <LayerToggle label="Flow" on={layers.flow} onToggle={() => onLayer('flow')} />
          <LayerToggle
            label="Marsh and old shore"
            on={layers.ecologicalZones}
            onToggle={() => onLayer('ecologicalZones')}
          />
        </div>
        <OverlayLegend active={layers} />
      </section>

      <Block title={viewing ? 'Snapshot colony' : 'Live colony'}>
        <Row label="Population" value={population} />
        <Row label="Adults" value={adults} />
        <Row label="Subadults" value={subadults} />
        <Row label="Yearlings" value={yearlings} />
        <Row label="Kits" value={kits} />
      </Block>

      <Block title="Dam">
        <Row
          label="Length"
          value={`${damLength.toFixed(2)} sim. units`}
          hint="Dam span in world units. Not metres."
        />
        <Row
          label="Height"
          value={modelDepthPhrase(damHeight)}
          hint="Dam crest in terrain height units, the same n scale as water level."
        />
        <Row label="Material" value={`${damMaterial.toFixed(1)} sim. units`} hint="Wood and sediment in the dam, in simulation units." />
        <Row label="Construction progress" value={`${Math.round(constructionProgress * 100)}%`} />
      </Block>

      <Block title="Water">
        <Row
          label="Water level"
          value={modelDepthPhrase(waterLevel)}
          hint="Upstream pond surface in terrain height units (n). An unimpounded stream sits at 0.02. This is not a real-world elevation."
        />
        <Row
          label="Upstream level change"
          value={
            modelDepthPhrase(Math.abs(upstreamDelta)) === 'dry'
              ? 'unchanged'
              : `${modelDepthPhrase(Math.abs(upstreamDelta))} ${upstreamDelta >= 0 ? 'higher' : 'lower'}`
          }
          hint="Change from the water surface at the start of this visit. Model depth, not a survey."
        />
        <Row
          label="Added storage"
          value={`${addedStorage >= 0 ? '+' : ''}${addedStorage.toFixed(0)} m³`}
          hint="Extra water volume on the grid since the initial state."
        />
        <Row
          label="Newly inundated"
          value={`${inundatedDelta >= 0 ? '+' : ''}${inundatedDelta.toFixed(2)} sim. area`}
          hint="Change in pond area since the initial state."
        />
        <Row label="Pond area" value={`${pondArea.toFixed(2)} sim. area`} hint="Inundated still water, in world-area simulation units." />
        <Row label="Flooded area" value={`${floodedArea.toFixed(2)} sim. area`} hint="Inundated floodplain outside the channel, in world-area simulation units." />
        <Row
          label="Bypass flow"
          value={bypassFlow.toFixed(2)}
          hint="Flow on the low-bank route around the dam, from the hydrology grid."
        />
        <Row
          label="No-dam water level"
          value={modelDepthPhrase(twinUpstream)}
          hint="Upstream surface on the parallel grid with the same inflow and no dam."
        />
        <Row
          label="No-dam pond area"
          value={`${twinPondArea.toFixed(2)} sim. area`}
          hint="Inundated area on the parallel no-dam grid at the same elapsed time."
        />
      </Block>
      <Block title="Town">
        <Row
          label="Town water marker"
          value={modelDepthPhrase(townMarker)}
          hint="Local water depth at the riverside marker, from the hydrology grid."
        />
        {townNote ? <p className="observe-note">{townNote}</p> : null}
      </Block>

      <section className="observe-block">
        <h3>Rainfall</h3>
        <p className="observe-note">
          One rainfall on this valley. Both grids start from the same water, and the dam segments stay as they were when the rain began.
        </p>
        {onRain ? (
          <button type="button" className="observe-restart" onClick={onRain} disabled={stormActive}>
            {stormActive ? 'Rainfall in progress' : 'Run rainfall event'}
          </button>
        ) : null}
        {stormActive || stormDone ? (
          <dl className="observe-list">
            <Row label="Peak with dam" value={modelDepthPhrase(townPeak)} />
            <Row label="Peak without dam" value={modelDepthPhrase(twinTownPeak)} />
            <Row label="Time to peak (with)" value={`${townPeakDay.toFixed(1)} sim. days`} />
            <Row label="Time to peak (without)" value={`${twinTownPeakDay.toFixed(1)} sim. days`} />
            <Row label="Path flooded (with)" value={`${pathFloodDays.toFixed(1)} sim. days`} />
            <Row label="Path flooded (without)" value={`${twinPathFloodDays.toFixed(1)} sim. days`} />
            <Row label="Extra storage (with)" value={`${storageHeld.toFixed(0)} m³`} />
            <Row label="Extra storage (without)" value={`${twinStorageHeld.toFixed(0)} m³`} />
          </dl>
        ) : null}
        {stormDone && onReplay ? (
          <button type="button" className="observe-restart" onClick={onReplay}>
            Replay comparison
          </button>
        ) : null}
      </section>

      {placeTitle ? (
        <section className="observe-block">
          <h3>{placeTitle}</h3>
          <p className="observe-note">{placeText}</p>
          {placeValue ? <p className="observe-lede">{placeValue}</p> : null}
        </section>
      ) : null}

      {onGap ? (
        <section className="observe-block">
          <h3>Inspection</h3>
          <p className="observe-note">
            Open a slot in the dam to watch upstream storage drain. Close it to restore obstruction.
          </p>
          <button type="button" className="observe-restart" onClick={() => onGap(!gapOpen)}>
            {gapOpen ? 'Close dam gap' : 'Open dam gap'}
          </button>
        </section>
      ) : null}

      <Block title="Forest">
        <Row label="Standing trees" value={treesRemaining} />
        <Row
          label="Trees cut"
          value={treesCut}
          hint="Cumulative beaver cuts this run. Does not decrease when stumps resprout."
        />
        <Row
          label="Cut trees present"
          value={treesCutPresent}
          hint="Stumps and fallen trunks still on the stand, including trees that have not yet resprouted."
        />
        <Row label="Dead trees" value={deadTrees} hint="Flood-killed or standing dead trees, not beaver cuts." />
      </Block>

      <Block title="Wetland">
        <Row label="Wetland area" value={`${wetlandArea.toFixed(2)} sim. area`} hint="Marsh and inundated vegetation cover, in world-area simulation units." />
        <Row
          label="Flooded forest"
          value={`${floodedForestArea.toFixed(2)} sim. area`}
          hint="Approximate canopy footprint of trees standing in pond or flood water."
        />
      </Block>

      <Block title="Lodge">
        <Row label="Lodge stage" value={lodgeStage} />
        <Row label="Lodge size" value={`${lodgeSize.toFixed(2)} sim. units`} hint="Lodge footprint in world units. Not metres." />
      </Block>

      {viewing && liveCard ? (
        <Block title="Live colony (not this snapshot)">
          <Row label="Years since founding" value={liveCard.ageYears.toFixed(2)} />
          <Row label="Population" value={liveCard.population} />
          <Row label="Trees cut" value={liveCard.treesCut} />
          <Row label="Pond area" value={`${liveCard.pondArea.toFixed(2)} sim. area`} />
        </Block>
      ) : null}

      <section className="observe-block">
        <h3>Time</h3>
        <dl className="observe-list">
          <Row
            label="Years since founding"
            value={colonyAgeYears.toFixed(2)}
            hint="Elapsed colony time from the founding pair. This is not the calendar year."
          />
          <Row
            label="Calendar year"
            value={year}
            hint="In-world calendar year. The founding pair arrives in September of calendar year 1."
          />
          <Row label="Calendar date" value={`${month} ${day}`} />
          <Row label="Day of year" value={dayOfYear} />
          <Row label="Season" value={season} />
        </dl>
        <p className="observe-note">Play, pause, and speed sit on the timeline below so they stay visible without scrolling this record.</p>
        <button type="button" className="observe-restart" onClick={onRestart}>
          Restart colony
        </button>
      </section>

      {calibrate ? (
      <section className="observe-block">
        <button
          type="button"
          className="observe-calibrate"
          aria-expanded={calibrate}
          onClick={() => onCalibrate(false)}
        >
          Hide calibration
        </button>
          <div className="observe-debug">
            <p className="observe-note">Model coefficients. Not field measurements.</p>
            <dl className="observe-list">
              <Row label="Season" value={season} />
              <Row label="Wetland Wildlife" value={wetlandWildlife} />
              <Row label="Available Branches" value={availableBranches} />
              <Row label="Wood Collected" value={woodCollected.toFixed(1)} />
              <Row label="Lodge Material" value={lodgeMaterial.toFixed(1)} />
            </dl>
            <Slider
              label="Day of year"
              value={dayOfYear}
              min={1}
              max={365}
              step={1}
              display={String(dayOfYear)}
              onChange={onDayOfYear}
            />
            <Slider
              label="Activity"
              value={knobs.activity}
              min={0.2}
              max={1.8}
              step={0.05}
              display={`${knobs.activity.toFixed(2)}×`}
              onChange={(value) => onKnobs({ activity: value })}
            />
            <Slider
              label="Breeding"
              value={knobs.breed}
              min={0}
              max={1.8}
              step={0.05}
              display={`${knobs.breed.toFixed(2)}×`}
              onChange={(value) => onKnobs({ breed: value })}
            />
            <Slider
              label="Pond rise"
              value={knobs.water}
              min={0}
              max={0.08}
              step={0.002}
              display={`${Math.round((knobs.water / 0.08) * 100)}%`}
              onChange={(value) => onKnobs({ water: value })}
            />
            <Slider
              label="Flow"
              value={knobs.flow}
              min={0.2}
              max={1.8}
              step={0.05}
              display={`${knobs.flow.toFixed(2)}×`}
              onChange={(value) => onKnobs({ flow: value })}
            />
            <Slider
              label="Tree regrowth"
              value={knobs.regen}
              min={0.2}
              max={2}
              step={0.05}
              display={`${knobs.regen.toFixed(2)}×`}
              onChange={(value) => onKnobs({ regen: value })}
            />
            <Slider
              label="Flood stress"
              value={knobs.flood}
              min={0.2}
              max={2}
              step={0.05}
              display={`${knobs.flood.toFixed(2)}×`}
              onChange={(value) => onKnobs({ flood: value })}
            />
            <Slider
              label="Vegetation"
              value={knobs.vegetation}
              min={0.2}
              max={1.8}
              step={0.05}
              display={`${knobs.vegetation.toFixed(2)}×`}
              onChange={(value) => onKnobs({ vegetation: value })}
            />
            <Slider
              label="Snow"
              value={knobs.snow}
              min={0}
              max={2}
              step={0.05}
              display={`${knobs.snow.toFixed(2)}×`}
              onChange={(value) => onKnobs({ snow: value })}
            />
            <Slider
              label="Wildlife"
              value={knobs.wildlife}
              min={0.2}
              max={1.8}
              step={0.05}
              display={`${knobs.wildlife.toFixed(2)}×`}
              onChange={(value) => onKnobs({ wildlife: value })}
            />
          </div>
      </section>
      ) : null}
    </section>
  )
}
