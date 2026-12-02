let ctx: AudioContext | null = null
let source: AudioBufferSourceNode | null = null
let gain: GainNode | null = null

/** A looping filtered noise, started only after the player turns sound on. */
export function setAmbience(on: boolean) {
  if (typeof window === 'undefined') return
  if (!on) {
    if (ctx && gain) gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
    return
  }
  const Ctx = window.AudioContext
  ctx = ctx ?? new Ctx()
  void ctx.resume()
  if (!source || !gain) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let brown = 0
    for (let i = 0; i < data.length; i += 1) {
      const white = Math.random() * 2 - 1
      brown = brown * 0.985 + white * 0.015
      data[i] = brown
    }
    source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 640
    gain = ctx.createGain()
    gain.gain.value = 0
    source.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    source.start()
  }
  gain.gain.setTargetAtTime(0.045, ctx.currentTime, 0.08)
}
