const UPDATE_CHECK_INTERVAL = 60_000
const UPDATE_STATE_KEY = 'morse-code:update-state'
const DISMISSED_KEY = 'morse-code:update-dismissed'
const ACTIVATION_TIMEOUT = 8000

const readStorage = key => {
  try { return sessionStorage.getItem(key) } catch { return null }
}

const writeStorage = (key, value) => {
  try {
    sessionStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

const removeStorage = key => {
  try { sessionStorage.removeItem(key) } catch { /* sin almacenamiento disponible */ }
}

const readRecord = () => {
  const raw = readStorage(UPDATE_STATE_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

const getWorkerVersion = worker => new Promise(resolve => {
  if (!worker) {
    resolve(null)
    return
  }
  const channel = new MessageChannel()
  let timer = 0
  const finish = version => {
    clearTimeout(timer)
    channel.port1.onmessage = null
    resolve(version)
  }
  timer = setTimeout(() => finish(null), 2000)
  channel.port1.onmessage = event => finish(event.data?.version ?? null)
  try {
    worker.postMessage({ type: 'GET_VERSION' }, [channel.port2])
  } catch {
    finish(null)
  }
})

export const initUpdates = (callbacks = {}) => {
  const banner = document.querySelector('#update-banner')
  const message = document.querySelector('#update-message')
  const primaryButton = document.querySelector('#update-primary')
  const laterButton = document.querySelector('#update-later')
  const pendingButton = document.querySelector('#update-pending')
  const status = document.querySelector('#pwa-status')
  const interruptDialog = document.querySelector('#update-interrupt')
  const interruptText = document.querySelector('#update-interrupt-text')
  const interruptWait = document.querySelector('#update-wait')
  const interruptConfirm = document.querySelector('#update-confirm')

  let registration = null
  let watchingRegistration = false
  let notifiedWorker = null
  let lastUpdateCheck = 0

  let savedRecord = readRecord()
  let restored = false
  if (savedRecord?.state && typeof callbacks.restoreState === 'function') {
    try {
      callbacks.restoreState(savedRecord.state)
      restored = true
    } catch (error) {
      console.warn('No se pudo restaurar el estado previo a la actualización:', error)
    }
  }

  let currentWorker = null
  let currentVersion = null
  let dismissedVersion = readStorage(DISMISSED_KEY) || null
  let dismissedWorker = null
  let bannerMode = null
  let pendingMode = null
  let interruptMode = null
  let retryMessage = ''
  let retryAction = null
  let updateRequested = false
  let updateAttemptActive = false
  let reloadRequested = false
  let externalUpdatePending = false
  let activationTimer = 0
  let waitTimer = 0
  let toastTimer = 0
  let hadController = Boolean(navigator.serviceWorker?.controller)

  const setStatus = text => {
    if (!status) return
    if (status.classList.contains('is-toast')) {
      status.classList.remove('is-toast')
      clearTimeout(toastTimer)
    }
    status.textContent = text
  }

  const showToast = text => {
    if (!status) return
    status.textContent = text
    status.classList.add('is-toast')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      status.classList.remove('is-toast')
      status.textContent = ''
    }, 5000)
  }

  const hidePending = () => {
    if (pendingButton) pendingButton.hidden = true
  }

  const showPending = (label, mode) => {
    pendingMode = mode
    if (!pendingButton) return
    pendingButton.textContent = label
    pendingButton.hidden = false
  }

  const hideBanner = () => {
    bannerMode = null
    if (banner) banner.hidden = true
  }

  const showBanner = mode => {
    if (!banner || !message || !primaryButton || !laterButton) return
    bannerMode = mode
    hidePending()
    if (mode === 'available') {
      message.textContent = 'Hay una nueva versión disponible.'
      primaryButton.textContent = 'Actualizar ahora'
    } else if (mode === 'external') {
      message.textContent = 'La aplicación se actualizó. Recargá para aplicar los cambios.'
      primaryButton.textContent = 'Recargar ahora'
    } else if (mode === 'retry') {
      message.textContent = retryMessage
      primaryButton.textContent = 'Reintentar'
    }
    laterButton.textContent = 'Más tarde'
    banner.hidden = false
  }

  const clearWaitTimer = () => {
    if (!waitTimer) return
    clearInterval(waitTimer)
    waitTimer = 0
  }

  const closeInterruptDialog = () => {
    if (!interruptDialog) return
    if (typeof interruptDialog.close === 'function') {
      if (interruptDialog.open) interruptDialog.close()
    } else {
      interruptDialog.removeAttribute('open')
    }
  }

  const openInterruptDialog = mode => {
    if (!interruptDialog || !interruptText || !interruptConfirm) return
    interruptMode = mode
    interruptConfirm.textContent = mode === 'external'
      ? 'Interrumpir y recargar'
      : 'Interrumpir y actualizar'
    interruptText.textContent = mode === 'external'
      ? 'Recargar ahora interrumpirá la reproducción o la pulsación en curso. Podés esperar a que termine o confirmar la interrupción.'
      : 'La actualización interrumpirá la reproducción o la pulsación en curso. Podés esperar a que termine o confirmar la interrupción.'
    if (typeof interruptDialog.showModal === 'function') {
      if (!interruptDialog.open) interruptDialog.showModal()
    } else {
      interruptDialog.setAttribute('open', '')
    }
  }

  const showRetryNotice = (text, action) => {
    retryMessage = text
    retryAction = action
    hideBanner()
    showBanner('retry')
    setStatus(text)
  }

  const reloadPageOnce = () => {
    if (reloadRequested) return
    reloadRequested = true
    clearInterval(waitTimer)
    waitTimer = 0
    clearTimeout(activationTimer)
    callbacks.prepareForUpdate?.()
    window.location.reload()
  }

  const completeActivation = () => {
    if (reloadRequested) return
    updateRequested = false
    updateAttemptActive = false
    reloadPageOnce()
  }

  const reloadAppliedUpdate = async () => {
    if (reloadRequested) return
    reloadRequested = true
    clearWaitTimer()
    const state = callbacks.getState?.()
    callbacks.prepareForUpdate?.()
    const active = registration?.active ?? navigator.serviceWorker.controller
    const activeVersion = await getWorkerVersion(active)
    if (state) {
      writeStorage(UPDATE_STATE_KEY, JSON.stringify({
        state,
        targetVersion: activeVersion,
        savedAt: Date.now()
      }))
    }
    callbacks.prepareForUpdate?.()
    window.location.reload()
  }

  const findWaitingWorker = () => {
    const waiting = registration?.waiting
    if (waiting && waiting.state === 'installed') return waiting
    if (currentWorker?.state === 'installed') return currentWorker
    return null
  }

  const failActivation = (text = 'No se pudo aplicar la actualización.') => {
    clearTimeout(activationTimer)
    updateRequested = false
    updateAttemptActive = false
    showRetryNotice(text, retryUpdate)
  }

  const startUpdate = async () => {
    if (updateRequested || updateAttemptActive || reloadRequested) return
    const worker = findWaitingWorker()
    if (!worker) {
      failActivation('No hay una actualización lista para aplicar.')
      return
    }
    updateRequested = true
    updateAttemptActive = true
    clearWaitTimer()
    hideBanner()
    hidePending()
    setStatus('Actualizando la aplicación.')

    const targetVersion = await getWorkerVersion(worker)
    const fromVersion = await getWorkerVersion(navigator.serviceWorker.controller)
    const state = callbacks.getState?.()
    if (state) {
      const saved = writeStorage(UPDATE_STATE_KEY, JSON.stringify({
        state,
        targetVersion,
        fromVersion,
        savedAt: Date.now()
      }))
      if (!saved) console.warn('No se pudo guardar el estado para la actualización.')
    }
    callbacks.prepareForUpdate?.()
    if (reloadRequested) return

    clearTimeout(activationTimer)
    activationTimer = setTimeout(() => {
      if (!updateRequested || reloadRequested) return
      failActivation('No se pudo aplicar la actualización.')
    }, ACTIVATION_TIMEOUT)

    try {
      worker.postMessage({ type: 'SKIP_WAITING' })
    } catch {
      failActivation('No se pudo aplicar la actualización.')
    }
  }

  const retryUpdate = async () => {
    const waiting = findWaitingWorker()
    if (waiting) {
      currentWorker = waiting
      await startUpdate()
      return
    }
    setStatus('Buscando actualización…')
    await checkForUpdate({ force: true })
    if (registration?.installing || registration?.waiting) return
    showRetryNotice('No se encontró una actualización disponible.', retryUpdate)
  }

  const waitForIdleThen = mode => {
    clearWaitTimer()
    const apply = () => {
      if (callbacks.isBusy?.()) return
      clearWaitTimer()
      if (mode === 'external') reloadAppliedUpdate()
      else startUpdate()
    }
    setStatus('La actualización se aplicará cuando termine la actividad.')
    showPending(
      mode === 'external' ? 'Recarga pendiente' : 'Actualización pendiente',
      mode === 'external' ? 'external' : 'available'
    )
    if (!callbacks.isBusy?.()) {
      apply()
      return
    }
    waitTimer = setInterval(apply, 150)
  }

  const dismissAvailable = () => {
    dismissedWorker = currentWorker
    if (currentVersion) {
      dismissedVersion = currentVersion
      writeStorage(DISMISSED_KEY, currentVersion)
    }
    hideBanner()
    showPending('Actualización pendiente', 'available')
    setStatus('Actualización pospuesta.')
  }

  const dismissExternal = () => {
    externalUpdatePending = true
    hideBanner()
    showPending('Recarga pendiente', 'external')
    setStatus('Recarga pospuesta.')
  }

  if (primaryButton) {
    primaryButton.addEventListener('click', () => {
      if (bannerMode === 'available') {
        if (callbacks.isBusy?.()) {
          openInterruptDialog('update')
          return
        }
        startUpdate()
        return
      }
      if (bannerMode === 'external') {
        if (callbacks.isBusy?.()) {
          openInterruptDialog('external')
          return
        }
        reloadAppliedUpdate()
        return
      }
      if (bannerMode === 'retry') {
        const action = retryAction
        hideBanner()
        if (typeof action === 'function') action()
      }
    })
  }

  if (laterButton) {
    laterButton.addEventListener('click', () => {
      if (bannerMode === 'available') {
        dismissAvailable()
      } else if (bannerMode === 'external') {
        dismissExternal()
      } else if (bannerMode === 'retry') {
        hideBanner()
        showPending('Actualización pendiente', 'retry')
        setStatus('Actualización pospuesta.')
      }
    })
  }

  if (pendingButton) {
    pendingButton.addEventListener('click', () => {
      const mode = pendingMode ?? 'available'
      hidePending()
      if (mode === 'external') {
        showBanner('external')
        setStatus('La aplicación se actualizó. Recargá para aplicar los cambios.')
      } else if (mode === 'retry') {
        showBanner('retry')
        setStatus(retryMessage || 'No se pudo aplicar la actualización.')
      } else {
        showBanner('available')
        setStatus('Hay una nueva versión disponible.')
      }
    })
  }

  if (interruptWait) {
    interruptWait.addEventListener('click', () => {
      const mode = interruptMode
      interruptMode = null
      closeInterruptDialog()
      hideBanner()
      waitForIdleThen(mode === 'external' ? 'external' : 'update')
    })
  }

  if (interruptConfirm) {
    interruptConfirm.addEventListener('click', () => {
      const mode = interruptMode
      interruptMode = null
      closeInterruptDialog()
      clearWaitTimer()
      if (mode === 'external') {
        reloadAppliedUpdate()
      } else {
        callbacks.prepareForUpdate?.()
        startUpdate()
      }
    })
  }

  if (interruptDialog) {
    interruptDialog.addEventListener('close', () => { interruptMode = null })
  }

  const handleUpdateReady = async worker => {
    if (!worker || worker.state !== 'installed') return
    currentWorker = worker
    if (updateRequested || reloadRequested) return
    const version = await getWorkerVersion(worker)
    if (worker.state !== 'installed' || registration?.waiting !== worker) return
    if (updateRequested || reloadRequested) return
    currentVersion = version
    if (dismissedWorker === worker || (version && dismissedVersion === version)) {
      showPending('Actualización pendiente', 'available')
      return
    }
    showBanner('available')
    setStatus('Hay una nueva versión disponible.')
  }

  const handleExternalActivation = () => {
    if (reloadRequested || updateRequested || externalUpdatePending) return
    externalUpdatePending = true
    clearWaitTimer()
    hideBanner()
    showBanner('external')
    setStatus('La aplicación se actualizó. Recargá para aplicar los cambios.')
  }

  const notifyIfWaiting = worker => {
    if (!worker || notifiedWorker === worker) return
    if (worker.state !== 'installed') return
    if (!registration?.active || registration.waiting !== worker) return
    notifiedWorker = worker
    handleUpdateReady(worker)
    document.dispatchEvent(new CustomEvent('pwa:update-ready', { detail: { worker } }))
  }

  const trackWorker = worker => {
    if (!worker) return
    const onStateChange = () => {
      if (worker.state === 'installed') notifyIfWaiting(worker)
      else if (worker.state === 'redundant') worker.removeEventListener('statechange', onStateChange)
    }
    onStateChange()
    worker.addEventListener('statechange', onStateChange)
  }

  const inspectRegistration = () => {
    if (!registration) return
    trackWorker(registration.installing)
    notifyIfWaiting(registration.waiting)
    setTimeout(() => notifyIfWaiting(registration.waiting), 0)
  }

  const start = async () => {
    if (registration) return registration
    if (!('serviceWorker' in navigator)) return null
    let found = null
    try {
      found = await navigator.serviceWorker.register('./sw.js', { scope: './' })
    } catch (error) {
      try {
        found = await navigator.serviceWorker.getRegistration('./') ?? null
      } catch {
        found = null
      }
      if (!found) {
        console.warn('No se pudo registrar el service worker:', error)
        return null
      }
    }
    registration = found
    if (!watchingRegistration) {
      watchingRegistration = true
      registration.addEventListener('updatefound', () => trackWorker(registration.installing))
    }
    inspectRegistration()
    return registration
  }

  const checkForUpdate = async ({ force = false } = {}) => {
    if (!navigator.onLine) return
    await start()
    if (!registration) return
    const now = Date.now()
    if (!force && now - lastUpdateCheck < UPDATE_CHECK_INTERVAL) return
    lastUpdateCheck = now
    try {
      await registration.update()
      inspectRegistration()
    } catch {
      // Se conserva la versión activa y se reintenta en el próximo evento.
    }
  }

  const afterRegistrationReady = async () => {
    const active = registration?.active ?? navigator.serviceWorker?.controller
    if (!active) return
    const activeVersion = await getWorkerVersion(active)
    if (activeVersion) active.postMessage({ type: 'CLIENT_READY', version: activeVersion })
    if (!restored) return

    const expected = savedRecord?.targetVersion
    if (expected && activeVersion && expected !== activeVersion) {
      showRetryNotice('No se pudo confirmar la actualización.', retryUpdate)
      return
    }

    removeStorage(UPDATE_STATE_KEY)
    savedRecord = null
    restored = false
    dismissedVersion = null
    dismissedWorker = null
    removeStorage(DISMISSED_KEY)
    showToast(activeVersion
      ? `Actualización aplicada: versión ${activeVersion}.`
      : 'Actualización aplicada.')
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (updateRequested) {
        completeActivation()
        return
      }
      const wasControlled = hadController
      hadController = true
      if (wasControlled) handleExternalActivation()
    })

    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data?.type !== 'UPDATE_ACTIVATED') return
      if (updateRequested || reloadRequested) return
      handleExternalActivation()
    })
  }

  const begin = () => {
    start().then(readyRegistration => {
      if (!readyRegistration) return
      afterRegistrationReady()
      checkForUpdate()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkForUpdate()
    })
    window.addEventListener('online', () => checkForUpdate())
  }

  if (document.readyState === 'complete') begin()
  else window.addEventListener('load', begin, { once: true })
}
