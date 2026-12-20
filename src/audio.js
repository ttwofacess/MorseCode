import { RAMP, VOLUME } from './morse-dictionary.js'
import { vibrate, stopVibration } from './vibration.js'

let audioContext = null

export const getAudioContext = () => {
  audioContext ??= new AudioContext()
  if (audioContext.state === 'suspended') audioContext.resume()
  return audioContext
}

let playback = null

export const play = ({ timeline, tone, vibrateEnabled = true, onTick, onEnd }) => {
  stop()
  if (timeline.tones.length === 0) return

  const context = getAudioContext()
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = tone
  gain.gain.value = 0
  oscillator.connect(gain).connect(context.destination)

  const startAt = context.currentTime + 0.1
  for (const { start, duration } of timeline.tones) {
    const on = startAt + start
    const off = on + duration
    gain.gain.setValueAtTime(0, on)
    gain.gain.linearRampToValueAtTime(VOLUME, on + RAMP)
    gain.gain.setValueAtTime(VOLUME, off - RAMP)
    gain.gain.linearRampToValueAtTime(0, off)
  }
  oscillator.start(startAt)
  oscillator.stop(startAt + timeline.total + 0.1)

  vibrate(timeline.tones, vibrateEnabled)

  playback = { oscillator, gain, tones: timeline.tones, startAt, total: timeline.total, onTick, onEnd }
  playback.frame = requestAnimationFrame(syncTick)
}

const syncTick = () => {
  if (!playback) return
  const elapsed = audioContext.currentTime - playback.startAt
  const current = playback.tones.find(
    ({ start, duration }) => elapsed >= start && elapsed < start + duration
  )
  playback.onTick?.(current)
  if (elapsed > playback.total) return stop()
  playback.frame = requestAnimationFrame(syncTick)
}

export const stop = () => {
  if (!playback) return
  const now = audioContext.currentTime
  playback.gain.gain.cancelScheduledValues(now)
  playback.gain.gain.setValueAtTime(0, now)
  try { playback.oscillator.stop() } catch { }
  cancelAnimationFrame(playback.frame)
  const { onEnd } = playback
  playback = null
  stopVibration()
  onEnd?.()
}

export const isPlaying = () => playback !== null

let keyTone = null

export const startKeyTone = tone => {
  stopKeyTone()
  const context = getAudioContext()
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.frequency.value = tone
  gain.gain.setValueAtTime(0, context.currentTime)
  gain.gain.linearRampToValueAtTime(VOLUME, context.currentTime + RAMP)
  oscillator.connect(gain).connect(context.destination)
  oscillator.start()
  keyTone = { oscillator, gain }
}

export const stopKeyTone = () => {
  if (!keyTone) return
  const now = audioContext.currentTime
  keyTone.gain.gain.cancelScheduledValues(now)
  keyTone.gain.gain.setValueAtTime(keyTone.gain.gain.value, now)
  keyTone.gain.gain.linearRampToValueAtTime(0, now + RAMP)
  keyTone.oscillator.stop(now + RAMP * 2)
  keyTone = null
}
