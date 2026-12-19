import { ref } from 'vue'

export const standalone = ref(false)
export const installed = ref(false)
export const installing = ref(false)
export const showInstallHelp = ref(false)

// Capture the single-use event before the first route finishes loading.
let offer
export function listenForInstall() {
  const mode = window.matchMedia('(display-mode: standalone)')
  function updateMode() {
    standalone.value = mode.matches || navigator.standalone === true
    if (standalone.value) showInstallHelp.value = false
  }
  function capture(event) {
    if (standalone.value) return
    event.preventDefault()
    installed.value = false
    offer = event
  }
  function finish() {
    offer = undefined
    installed.value = true
    showInstallHelp.value = !standalone.value
  }
  updateMode()
  mode.addEventListener('change', updateMode)
  window.addEventListener('beforeinstallprompt', capture)
  window.addEventListener('appinstalled', finish)
  return () => {
    mode.removeEventListener('change', updateMode)
    window.removeEventListener('beforeinstallprompt', capture)
    window.removeEventListener('appinstalled', finish)
    offer = undefined
  }
}

export async function installApp() {
  if (standalone.value || installing.value) return
  if (!offer) {
    showInstallHelp.value = true
    return
  }
  const prompt = offer
  offer = undefined
  installing.value = true
  try {
    await prompt.prompt()
    const { outcome } = await prompt.userChoice
    if (outcome === 'accepted' && !standalone.value) showInstallHelp.value = true
  } catch {
    showInstallHelp.value = !standalone.value
  } finally {
    installing.value = false
  }
}
