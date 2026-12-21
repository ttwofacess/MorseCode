import { MORSE } from './morse-dictionary.js'
import { textToMorse, morseToText, textToLetters } from './morse-translator.js'
import { unitFor, buildTimeline } from './timeline.js'
import { play, stop, isPlaying, startKeyTone, stopKeyTone } from './audio.js'
import { vibrateFor, stopVibration } from './vibration.js'
import { createTelegraph } from './telegraph.js'
import { initPwa } from './pwa.js'
import { initTheme } from './theme.js'
import { $, renderTape, highlight, clearHighlight, renderAlphabet, renderSettings, updateHoldBar, resetHoldBar } from './ui.js'

initTheme()

const els = {
  text: $('#text'), morse: $('#morse'), tape: $('#tape'),
  wpm: $('#wpm'), tone: $('#tone'), keyWpm: $('#key-wpm'),
  wpmValue: $('#wpm-value'), toneValue: $('#tone-value'), keyWpmValue: $('#key-wpm-value'),
  lamp: $('#lamp'), playBtn: $('#play'), stopBtn: $('#stop'),
  key: $('#key'), hold: $('#hold'), code: $('#code'), decoded: $('#decoded'),
  vibrate: $('#vibrate'), examples: $('#examples'), alphabet: $('#alphabet'),
  clear: $('#clear'), toTranslator: $('#to-translator')
}

const vibrateEnabled = () => els.vibrate.checked

const refresh = () => {
  els.morse.value = textToMorse(els.text.value)
  renderTape(els.text.value, els.tape)
}

const resetPlaybackUI = () => {
  els.lamp.classList.remove('is-on')
  clearHighlight()
  els.playBtn.disabled = false
  els.stopBtn.disabled = true
}

const playMessage = words => {
  if (words.length === 0) return
  const timeline = buildTimeline(words, unitFor(Number(els.wpm.value)))
  play({
    timeline,
    tone: Number(els.tone.value),
    vibrateEnabled: vibrateEnabled(),
    onTick: current => {
      els.lamp.classList.toggle('is-on', Boolean(current))
      if (current) highlight(current.letterIndex, current.symbolIndex)
    },
    onEnd: resetPlaybackUI
  })
  els.playBtn.disabled = true
  els.stopBtn.disabled = false
}

els.text.addEventListener('input', refresh)
els.morse.addEventListener('input', () => {
  els.text.value = morseToText(els.morse.value)
  renderTape(els.text.value, els.tape)
})

els.playBtn.addEventListener('click', () => playMessage(textToLetters(els.text.value)))

els.stopBtn.addEventListener('click', () => {
  stop()
  resetPlaybackUI()
})

// ---------- Telégrafo ----------
const telegraph = createTelegraph({
  getWpm: () => Number(els.keyWpm.value),
  onLetter: ch => {
    els.decoded.textContent += ch
    resetHoldBar(els.hold)
  },
  onWord: () => {
    if (!els.decoded.textContent.endsWith(' ')) els.decoded.textContent += ' '
  },
  onCodeChange: code => { els.code.textContent = code }
})

let holdFrame = 0

const tickHoldBar = () => {
  if (!telegraph.state.isDown) return
  const held = performance.now() - telegraph.state.downAt
  updateHoldBar(els.hold, held, telegraph.keyUnit())
  holdFrame = requestAnimationFrame(tickHoldBar)
}

const keyDown = () => {
  if (telegraph.state.isDown) return
  stop()
  resetPlaybackUI()
  telegraph.down()
  startKeyTone(Number(els.tone.value))
  vibrateFor(5000, vibrateEnabled())
  els.key.classList.add('is-down')
  els.lamp.classList.add('is-on')
  resetHoldBar(els.hold)
  holdFrame = requestAnimationFrame(tickHoldBar)
}

const keyUp = () => {
  if (!telegraph.state.isDown) return
  telegraph.up()
  stopKeyTone()
  stopVibration()
  cancelAnimationFrame(holdFrame)
  els.key.classList.remove('is-down')
  els.lamp.classList.remove('is-on')
}

els.key.addEventListener('pointerdown', event => {
  els.key.setPointerCapture(event.pointerId)
  keyDown()
})
els.key.addEventListener('pointerup', keyUp)
els.key.addEventListener('pointercancel', keyUp)
els.key.addEventListener('contextmenu', event => event.preventDefault())

const isInteractive = target =>
  target instanceof Element &&
  Boolean(target.closest('button, input, textarea, select, a[href], summary, [contenteditable], [role="button"], [role="switch"]'))

document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || isInteractive(event.target)) return
  event.preventDefault()
  if (!event.repeat) keyDown()
})

document.addEventListener('keyup', event => {
  if (event.code !== 'Space' || !telegraph.state.isDown) return
  event.preventDefault()
  keyUp()
})

window.addEventListener('blur', keyUp)

els.clear.addEventListener('click', () => {
  telegraph.clear()
  resetHoldBar(els.hold)
  els.decoded.textContent = ''
})

els.toTranslator.addEventListener('click', () => {
  const message = els.decoded.textContent.trim()
  if (!message) return
  els.text.value = message
  els.text.dispatchEvent(new Event('input'))
})

// ---------- Ejemplos ----------
els.examples.addEventListener('click', event => {
  const chip = event.target.closest('.chip')
  if (!chip) return
  els.text.value = chip.textContent
  els.text.dispatchEvent(new Event('input'))
  playMessage(textToLetters(els.text.value))
})

// ---------- Alfabeto ----------
renderAlphabet(els.alphabet, char => playMessage(textToLetters(char)))

// ---------- Ajustes ----------
document.querySelectorAll('input[type="range"]').forEach(input =>
  input.addEventListener('input', () => renderSettings(els))
)

if (!('vibrate' in navigator)) {
  els.vibrate.checked = false
  els.vibrate.disabled = true
}

renderSettings(els)
refresh()

const getPwaState = () => ({
  text: els.text.value,
  morse: els.morse.value,
  decoded: els.decoded.textContent,
  wpm: els.wpm.value,
  tone: els.tone.value,
  vibrate: els.vibrate.checked,
  keyWpm: els.keyWpm.value
})

const restorePwaState = state => {
  if (typeof state.text === 'string') els.text.value = state.text
  if (typeof state.morse === 'string') els.morse.value = state.morse
  if (typeof state.decoded === 'string') els.decoded.textContent = state.decoded
  if (state.wpm != null) els.wpm.value = state.wpm
  if (state.tone != null) els.tone.value = state.tone
  if (state.keyWpm != null) els.keyWpm.value = state.keyWpm
  const canVibrate = 'vibrate' in navigator
  els.vibrate.disabled = !canVibrate
  if (!canVibrate) els.vibrate.checked = false
  else if (typeof state.vibrate === 'boolean') els.vibrate.checked = state.vibrate
  renderTape(els.text.value, els.tape)
  renderSettings(els)
}

const preparePwaUpdate = () => {
  stop()
  stopKeyTone()
  stopVibration()
  cancelAnimationFrame(holdFrame)
  telegraph.state.isDown = false
  telegraph.clear()
  resetHoldBar(els.hold)
  els.key.classList.remove('is-down')
  resetPlaybackUI()
}

initPwa({
  getState: getPwaState,
  restoreState: restorePwaState,
  isBusy: () => isPlaying() || telegraph.state.isDown,
  prepareForUpdate: preparePwaUpdate
})
