export const vibrate = (tones, enabled = true) => {
  if (!enabled || !('vibrate' in navigator)) return
  const pattern = []
  tones.forEach((tone, index) => {
    pattern.push(Math.round(tone.duration * 1000))
    const next = tones[index + 1]
    if (next) pattern.push(Math.round((next.start - tone.start - tone.duration) * 1000))
  })
  navigator.vibrate(pattern)
}

export const vibrateFor = (ms, enabled = true) => {
  if (!enabled || !('vibrate' in navigator)) return
  navigator.vibrate(ms)
}

export const stopVibration = () => {
  if ('vibrate' in navigator) navigator.vibrate(0)
}
