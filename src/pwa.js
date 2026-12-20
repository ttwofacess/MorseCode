import { initInstallUi } from './pwa-install.js'
import { initUpdates } from './pwa-updates.js'

export const initPwa = callbacks => {
  initInstallUi()
  initUpdates(callbacks)
}
