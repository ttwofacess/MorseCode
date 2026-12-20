export const unitFor = wpm => 1.2 / wpm

export const buildTimeline = (words, unit) => {
  const tones = []
  let time = 0
  let letterIndex = 0

  words.forEach((word, wordIndex) => {
    word.forEach(({ code }, charIndex) => {
      [...code].forEach((symbol, symbolIndex) => {
        const duration = symbol === '.' ? unit : unit * 3
        tones.push({ start: time, duration, letterIndex, symbolIndex })
        time += duration
        if (symbolIndex < code.length - 1) time += unit
      })
      letterIndex++
      if (charIndex < word.length - 1) time += unit * 3
    })
    if (wordIndex < words.length - 1) time += unit * 7
  })

  return { tones, total: time }
}
