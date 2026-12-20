    // ---------- El código Morse en un Map ----------
    // Un Map es ideal para diccionarios: búsquedas rápidas por clave y
    // cualquier tipo de clave. Creamos también el Map inverso (código → letra)
    const MORSE = new Map([
      ['A', '.-'], ['B', '-...'], ['C', '-.-.'], ['D', '-..'], ['E', '.'], ['F', '..-.'],
      ['G', '--.'], ['H', '....'], ['I', '..'], ['J', '.---'], ['K', '-.-'], ['L', '.-..'],
      ['M', '--'], ['N', '-.'], ['Ñ', '--.--'], ['O', '---'], ['P', '.--.'], ['Q', '--.-'],
      ['R', '.-.'], ['S', '...'], ['T', '-'], ['U', '..-'], ['V', '...-'], ['W', '.--'],
      ['X', '-..-'], ['Y', '-.--'], ['Z', '--..'],
      ['0', '-----'], ['1', '.----'], ['2', '..---'], ['3', '...--'], ['4', '....-'],
      ['5', '.....'], ['6', '-....'], ['7', '--...'], ['8', '---..'], ['9', '----.'],
      ['.', '.-.-.-'], [',', '--..--'], ['?', '..--..'], ['¿', '..-.-'], ['!', '-.-.--'], ['¡', '--...-'],
      ['/', '-..-.'], ['(', '-.--.'], [')', '-.--.-'], [':', '---...'], [';', '-.-.-.'],
      ['=', '-...-'], ['+', '.-.-.'], ['-', '-....-'], ['"', '.-..-.'], ['@', '.--.-.'], ["'", '.----.']
    ])

    const REVERSE_MORSE = new Map([...MORSE].map(([char, code]) => [code, char]))

    const RAMP = 0.005
    const VOLUME = 0.25

    const $ = selector => document.querySelector(selector)
    const textInput = $('#text')
    const morseInput = $('#morse')

    // ---------- Traducción ----------
    // Quitamos tildes (á → A) pero conservamos la Ñ, que tiene código propio
    function normalizeText(text) {
      return [...text.toUpperCase()]
        .map(char => char === 'Ñ' ? char : char.normalize('NFD').replace(/[̀-ͯ]/g, ''))
        .join('')
    }

    // Aceptamos varios símbolos para punto y raya al escribir Morse a mano
    function normalizeMorse(morse) {
      return morse.replace(/[·•∙]/g, '.').replace(/[−–—_]/g, '-')
    }

    function toDisplay(code) {
      return code.replaceAll('.', '·').replaceAll('-', '−')
    }

    // Devuelve las palabras como arrays de { char, code }
    function textToLetters(text) {
      return normalizeText(text)
        .split(/\s+/)
        .map(word => [...word].filter(char => MORSE.has(char)).map(char => ({ char, code: MORSE.get(char) })))
        .filter(word => word.length > 0)
    }

    function textToMorse(text) {
      return textToLetters(text)
        .map(word => word.map(({ code }) => toDisplay(code)).join(' '))
        .join(' / ')
    }

    function morseToText(morse) {
      return normalizeMorse(morse)
        .trim()
        .split(/\s*\/\s*|\s{3,}/)
        .map(word => word.split(/\s+/).filter(Boolean).map(code => REVERSE_MORSE.get(code) ?? '�').join(''))
        .join(' ')
    }

    textInput.addEventListener('input', () => {
      morseInput.value = textToMorse(textInput.value)
      renderTape()
    })

    morseInput.addEventListener('input', () => {
      textInput.value = morseToText(morseInput.value)
      renderTape()
    })

    // ---------- Cinta de reproducción ----------
    function renderTape() {
      const words = textToLetters(textInput.value)
      let index = 0
      $('#tape').innerHTML = words.map(word => word.map(({ char, code }) => `
        <div class="letter" data-index="${index++}">
          <strong>${char}</strong>
          <small>${[...code].map(symbol => `<span>${toDisplay(symbol)}</span>`).join('')}</small>
        </div>
      `).join('')).join('<div class="space"></div>')
    }

    function highlight(letterIndex, symbolIndex) {
      document.querySelectorAll('.tape .is-active').forEach(element => element.classList.remove('is-active'))
      const letter = $(`.tape [data-index="${letterIndex}"]`)
      if (!letter) return
      letter.classList.add('is-active')
      letter.querySelectorAll('small span')[symbolIndex]?.classList.add('is-active')
      letter.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }

    // ---------- Temporización ----------
    // Todo en Morse se mide en "unidades": punto = 1, raya = 3,
    // hueco entre símbolos = 1, entre letras = 3 y entre palabras = 7.
    // Con la palabra de referencia "PARIS" (50 unidades) se obtiene que
    // una unidad dura 1.2 / WPM segundos (WPM = palabras por minuto)
    const unitFor = wpm => 1.2 / wpm

    function buildTimeline(words, unit) {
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

    // ---------- Web Audio ----------
    let audioContext = null

    function getAudioContext() {
      // El navegador solo permite crear/activar audio tras una interacción
      audioContext ??= new AudioContext()
      if (audioContext.state === 'suspended') audioContext.resume()
      return audioContext
    }

    let playback = null

    function play(words = textToLetters(textInput.value)) {
      stop()
      if (words.length === 0) return

      const context = getAudioContext()
      const unit = unitFor(Number($('#wpm').value))
      const { tones, total } = buildTimeline(words, unit)

      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = Number($('#tone').value)
      gain.gain.value = 0
      oscillator.connect(gain).connect(context.destination)

      // En lugar de encender y apagar el sonido con setTimeout (impreciso),
      // programamos todos los pitidos por adelantado en el reloj del
      // AudioContext, que tiene precisión de muestra de audio
      const startAt = context.currentTime + 0.1
      for (const { start, duration } of tones) {
        const on = startAt + start
        const off = on + duration
        // Pequeñas rampas para evitar "clics" al abrir y cerrar el sonido
        gain.gain.setValueAtTime(0, on)
        gain.gain.linearRampToValueAtTime(VOLUME, on + RAMP)
        gain.gain.setValueAtTime(VOLUME, off - RAMP)
        gain.gain.linearRampToValueAtTime(0, off)
      }
      oscillator.start(startAt)
      oscillator.stop(startAt + total + 0.1)

      vibrate(tones)

      playback = { oscillator, gain, tones, startAt, total, frame: 0 }
      $('#play').disabled = true
      $('#stop').disabled = false
      playback.frame = window.requestAnimationFrame(syncLight)
    }

    // La luz lee el reloj del audio en cada frame y se enciende si en ese
    // instante está sonando un pitido: así va siempre sincronizada con el sonido
    function syncLight() {
      if (!playback) return
      const elapsed = audioContext.currentTime - playback.startAt
      const current = playback.tones.find(({ start, duration }) => elapsed >= start && elapsed < start + duration)

      $('#lamp').classList.toggle('is-on', Boolean(current))
      if (current) highlight(current.letterIndex, current.symbolIndex)

      if (elapsed > playback.total) return stop()
      playback.frame = window.requestAnimationFrame(syncLight)
    }

    // navigator.vibrate recibe un patrón [vibra, pausa, vibra, pausa…] en ms
    function vibrate(tones) {
      if (!$('#vibrate').checked || !('vibrate' in navigator)) return
      const pattern = []
      tones.forEach((tone, index) => {
        pattern.push(Math.round(tone.duration * 1000))
        const next = tones[index + 1]
        if (next) pattern.push(Math.round((next.start - tone.start - tone.duration) * 1000))
      })
      navigator.vibrate(pattern)
    }

    function stop() {
      if (playback) {
        const now = audioContext.currentTime
        playback.gain.gain.cancelScheduledValues(now)
        playback.gain.gain.setValueAtTime(0, now)
        try {
          playback.oscillator.stop()
        } catch { }
        window.cancelAnimationFrame(playback.frame)
        playback = null
      }
      if ('vibrate' in navigator) navigator.vibrate(0)
      $('#lamp').classList.remove('is-on')
      document.querySelectorAll('.tape .is-active').forEach(element => element.classList.remove('is-active'))
      $('#play').disabled = false
      $('#stop').disabled = true
    }

    $('#examples').addEventListener('click', event => {
      const chip = event.target.closest('.chip')
      if (!chip) return
      textInput.value = chip.textContent
      textInput.dispatchEvent(new Event('input'))
      play()
    })

    $('#play').addEventListener('click', () => play())
    $('#stop').addEventListener('click', stop)

    // ---------- Telégrafo ----------
    // Medimos cuánto tiempo se mantiene pulsado: menos de 2 unidades es un
    // punto, más es una raya. Los silencios deciden cuándo termina la letra
    // (3 unidades) o la palabra (7 unidades)
    const telegraph = {
      downAt: 0,
      isDown: false,
      code: '',
      letterTimeout: null,
      wordTimeout: null,
      oscillator: null,
      gain: null,
      holdFrame: 0
    }

    const keyUnit = () => unitFor(Number($('#key-wpm').value)) * 1000

    function startTone() {
      const context = getAudioContext()
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.frequency.value = Number($('#tone').value)
      gain.gain.setValueAtTime(0, context.currentTime)
      gain.gain.linearRampToValueAtTime(VOLUME, context.currentTime + RAMP)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start()
      telegraph.oscillator = oscillator
      telegraph.gain = gain
    }

    function stopTone() {
      if (!telegraph.oscillator) return
      const now = audioContext.currentTime
      telegraph.gain.gain.cancelScheduledValues(now)
      telegraph.gain.gain.setValueAtTime(telegraph.gain.gain.value, now)
      telegraph.gain.gain.linearRampToValueAtTime(0, now + RAMP)
      telegraph.oscillator.stop(now + RAMP * 2)
      telegraph.oscillator = null
    }

    function updateHoldBar() {
      if (!telegraph.isDown) return
      const held = performance.now() - telegraph.downAt
      const threshold = keyUnit() * 2
      // La barra se llena hasta la mitad en el umbral punto/raya
      const progress = Math.min(held / (threshold * 2), 1)
      const bar = $('#hold')
      bar.style.width = `${progress * 100}%`
      bar.classList.toggle('is-dash', held >= threshold)
      telegraph.holdFrame = window.requestAnimationFrame(updateHoldBar)
    }

    function keyDown() {
      if (telegraph.isDown) return
      stop()
      telegraph.isDown = true
      telegraph.downAt = performance.now()
      clearTimeout(telegraph.letterTimeout)
      clearTimeout(telegraph.wordTimeout)

      startTone()
      if ('vibrate' in navigator && $('#vibrate').checked) navigator.vibrate(5000)
      $('#key').classList.add('is-down')
      $('#lamp').classList.add('is-on')
      updateHoldBar()
    }

    function keyUp() {
      if (!telegraph.isDown) return
      telegraph.isDown = false
      const held = performance.now() - telegraph.downAt
      const unit = keyUnit()

      stopTone()
      if ('vibrate' in navigator) navigator.vibrate(0)
      window.cancelAnimationFrame(telegraph.holdFrame)
      $('#key').classList.remove('is-down')
      $('#lamp').classList.remove('is-on')

      telegraph.code += held < unit * 2 ? '.' : '-'
      $('#code').textContent = toDisplay(telegraph.code)

      telegraph.letterTimeout = setTimeout(commitLetter, unit * 3)
    }

    function commitLetter() {
      const decoded = $('#decoded')
      decoded.textContent += REVERSE_MORSE.get(telegraph.code) ?? '�'
      telegraph.code = ''
      $('#code').textContent = ''
      $('#hold').style.width = '0'

      // Si el silencio llega a 7 unidades, es una palabra nueva
      telegraph.wordTimeout = setTimeout(() => {
        if (!decoded.textContent.endsWith(' ')) decoded.textContent += ' '
      }, keyUnit() * 4)
    }

    const keyButton = $('#key')
    keyButton.addEventListener('pointerdown', event => {
      keyButton.setPointerCapture(event.pointerId)
      keyDown()
    })
    keyButton.addEventListener('pointerup', keyUp)
    keyButton.addEventListener('pointercancel', keyUp)
    keyButton.addEventListener('contextmenu', event => event.preventDefault())

    const isTyping = element => element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement

    document.addEventListener('keydown', event => {
      if (event.code !== 'Space' || isTyping(event.target)) return
      event.preventDefault()
      if (!event.repeat) keyDown()
    })

    document.addEventListener('keyup', event => {
      if (event.code !== 'Space' || isTyping(event.target)) return
      event.preventDefault()
      keyUp()
    })

    $('#clear').addEventListener('click', () => {
      clearTimeout(telegraph.letterTimeout)
      clearTimeout(telegraph.wordTimeout)
      telegraph.code = ''
      $('#code').textContent = ''
      $('#decoded').textContent = ''
    })

    $('#to-translator').addEventListener('click', () => {
      const message = $('#decoded').textContent.trim()
      if (!message) return
      textInput.value = message
      textInput.dispatchEvent(new Event('input'))
    })

    // ---------- Alfabeto ----------
    $('#alphabet').innerHTML = [...MORSE]
      .filter(([char]) => /[A-ZÑ0-9]/.test(char))
      .map(([char, code]) => `<button data-char="${char}">${char}<small>${toDisplay(code)}</small></button>`)
      .join('')

    $('#alphabet').addEventListener('click', event => {
      const button = event.target.closest('[data-char]')
      if (button) play(textToLetters(button.dataset.char))
    })

    // ---------- Ajustes ----------
    function renderSettings() {
      $('#wpm-value').textContent = `${$('#wpm').value} ppm`
      $('#tone-value').textContent = `${$('#tone').value} Hz`
      $('#key-wpm-value').textContent = `${$('#key-wpm').value} ppm · punto < ${Math.round(keyUnit() * 2)} ms`
    }

    document.querySelectorAll('input[type="range"]').forEach(input => {
      input.addEventListener('input', renderSettings)
    })

    if (!('vibrate' in navigator)) {
      $('#vibrate').checked = false
      $('#vibrate').disabled = true
    }

    renderSettings()
    morseInput.value = textToMorse(textInput.value)
    renderTape()
