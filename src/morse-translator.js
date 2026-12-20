import { MORSE, REVERSE_MORSE } from './morse-dictionary.js'

export const normalizeText = text =>
  [...text.toUpperCase()]
    .map(char => char === 'Ñ' ? char : char.normalize('NFD').replace(/[̀-ͯ]/g, ''))
    .join('')

export const normalizeMorse = morse =>
  morse.replace(/[·•∙]/g, '.').replace(/[−–—_]/g, '-')

export const toDisplay = code =>
  code.replaceAll('.', '·').replaceAll('-', '−')

export const textToLetters = text =>
  normalizeText(text)
    .split(/\s+/)
    .map(word =>
      [...word]
        .filter(char => MORSE.has(char))
        .map(char => ({ char, code: MORSE.get(char) }))
    )
    .filter(word => word.length > 0)

export const textToMorse = text =>
  textToLetters(text)
    .map(word => word.map(({ code }) => toDisplay(code)).join(' '))
    .join(' / ')

export const morseToText = morse =>
  normalizeMorse(morse).trim()
    .split(/\s*\/\s*|\s{3,}/)
    .map(word =>
      word.split(/\s+/).filter(Boolean)
        .map(code => REVERSE_MORSE.get(code) ?? '�').join('')
    )
    .join(' ')
