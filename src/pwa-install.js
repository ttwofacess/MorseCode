const standaloneQuery = window.matchMedia('(display-mode: standalone)')
const minimalUiQuery = window.matchMedia('(display-mode: minimal-ui)')

const isStandalone = () =>
  standaloneQuery.matches ||
  minimalUiQuery.matches ||
  navigator.standalone === true

const detectManualInstructions = () => {
  const ua = navigator.userAgent
  const isIOS = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isAndroid = /Android/i.test(ua)
  const isFirefox = /Firefox/i.test(ua)
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR/i.test(ua)

  if (isIOS) {
    return 'Toca el botón Compartir y elige «Añadir a pantalla de inicio».'
  }

  if (isAndroid) {
    return 'Abre el menú del navegador (⋮) y elige «Instalar app» o «Añadir a pantalla de inicio».'
  }

  if (isSafari) {
    return 'Elige Archivo → Añadir al Dock.'
  }

  if (isFirefox) {
    return null
  }

  if (/Chrome|Chromium|Edg|OPR/i.test(ua)) {
    return 'Haz clic en el icono de instalación de la barra de direcciones o abre el menú del navegador y elige «Instalar Código Morse».'
  }

  return 'Busca la opción «Instalar» o «Añadir a pantalla de inicio» en el menú del navegador.'
}

export const initInstallUi = () => {
  const installButton = document.querySelector('#install-button')
  const helpDialog = document.querySelector('#install-help')
  const helpText = document.querySelector('#install-help-text')
  if (!installButton || !helpDialog || !helpText) return

  let deferredPrompt = null
  let installed = isStandalone()

  const hideButton = () => { installButton.hidden = true }
  const showButton = () => {
    if (!installed) installButton.hidden = false
  }

  const openInstructions = () => {
    const instructions = detectManualInstructions()
    if (!instructions) return
    helpText.textContent = instructions
    if (typeof helpDialog.showModal === 'function') {
      if (!helpDialog.open) helpDialog.showModal()
    } else {
      helpDialog.setAttribute('open', '')
    }
  }

  const showManualIfAvailable = () => {
    if (installed || deferredPrompt) return
    if (detectManualInstructions()) showButton()
    else hideButton()
  }

  if (installed) {
    hideButton()
    return
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    deferredPrompt = event
    installed = false
    showButton()
  })

  installButton.addEventListener('click', async () => {
    if (deferredPrompt) {
      const promptEvent = deferredPrompt
      deferredPrompt = null
      hideButton()
      promptEvent.prompt()
      try {
        await promptEvent.userChoice
      } catch {
        // El resultado solo se usa para gestionar la interfaz.
      }
      return
    }
    openInstructions()
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    installed = true
    hideButton()
  })

  const onDisplayModeChange = () => {
    installed = isStandalone()
    if (installed) {
      deferredPrompt = null
      hideButton()
    } else {
      showManualIfAvailable()
    }
  }

  standaloneQuery.addEventListener?.('change', onDisplayModeChange)
  minimalUiQuery.addEventListener?.('change', onDisplayModeChange)

  const startFallback = () => setTimeout(showManualIfAvailable, 600)

  if (document.readyState === 'complete') startFallback()
  else window.addEventListener('load', startFallback, { once: true })
}
