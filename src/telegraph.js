import { REVERSE_MORSE } from './morse-dictionary.js'
import { toDisplay } from './morse-translator.js'
import { unitFor } from './timeline.js'

export const createTelegraph = ({ getWpm, onLetter, onWord, onCodeChange }) => {
  const state = {
    downAt: 0,
    isDown: false,
    code: '',
    letterTimeout: null,
    wordTimeout: null
  }

  const keyUnit = () => unitFor(getWpm()) * 1000

  const commitLetter = () => {
    onLetter(REVERSE_MORSE.get(state.code) ?? '�')
    state.code = ''
    onCodeChange('')
    state.wordTimeout = setTimeout(() => onWord(), keyUnit() * 4)
  }

  return {
    state,
    keyUnit,
    down: () => {
      if (state.isDown) return
      state.isDown = true
      state.downAt = performance.now()
      clearTimeout(state.letterTimeout)
      clearTimeout(state.wordTimeout)
    },
    up: () => {
      if (!state.isDown) return
      state.isDown = false
      const held = performance.now() - state.downAt
      state.code += held < keyUnit() * 2 ? '.' : '-'
      onCodeChange(toDisplay(state.code))
      state.letterTimeout = setTimeout(commitLetter, keyUnit() * 3)
    },
    clear: () => {
      clearTimeout(state.letterTimeout)
      clearTimeout(state.wordTimeout)
      state.code = ''
      onCodeChange('')
    }
  }
}
