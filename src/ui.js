import { MORSE } from './morse-dictionary.js'
import { textToLetters, toDisplay } from './morse-translator.js'

export const $ = selector => document.querySelector(selector)

export const renderTape = (text, container) => {
  const words = textToLetters(text)
  let index = 0
  container.innerHTML = words.map(word => word.map(({ char, code }) => `
    <div class="letter" data-index="${index++}">
      <strong>${char}</strong>
      <small>${[...code].map(symbol => `<span>${toDisplay(symbol)}</span>`).join('')}</small>
    </div>
  `).join('')).join('<div class="space"></div>')
}

export const clearHighlight = () => {
  document.querySelectorAll('.tape .is-active').forEach(element => element.classList.remove('is-active'))
}

export const highlight = (letterIndex, symbolIndex) => {
  clearHighlight()
  const letter = $(`.tape [data-index="${letterIndex}"]`)
  if (!letter) return
  letter.classList.add('is-active')
  letter.querySelectorAll('small span')[symbolIndex]?.classList.add('is-active')
  letter.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

export const renderAlphabet = (container, onPlay) => {
  container.innerHTML = [...MORSE]
    .filter(([char]) => /[A-ZÑ0-9]/.test(char))
    .map(([char, code]) => `<button data-char="${char}">${char}<small>${toDisplay(code)}</small></button>`)
    .join('')
  container.addEventListener('click', event => {
    const button = event.target.closest('[data-char]')
    if (button) onPlay(button.dataset.char)
  })
}

export const renderSettings = els => {
  els.wpmValue.textContent = `${els.wpm.value} ppm`
  els.toneValue.textContent = `${els.tone.value} Hz`
  const keyUnit = 1.2 / Number(els.keyWpm.value) * 1000
  els.keyWpmValue.textContent = `${els.keyWpm.value} ppm · punto < ${Math.round(keyUnit * 2)} ms`
}

export const updateHoldBar = (bar, held, thresholdMs) => {
  const progress = Math.min(held / (thresholdMs * 2), 1)
  bar.style.width = `${progress * 100}%`
  bar.classList.toggle('is-dash', held >= thresholdMs)
}

export const resetHoldBar = bar => {
  bar.style.width = '0'
  bar.classList.remove('is-dash')
}
