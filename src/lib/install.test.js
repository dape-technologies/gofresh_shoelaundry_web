import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installed, installing, installApp, listenForInstall, showInstallHelp, standalone } from './install'

let stop, mode
beforeEach(() => {
  mode = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', () => mode)
  installed.value = showInstallHelp.value = false
  stop = listenForInstall()
})
afterEach(() => {
  stop()
  vi.unstubAllGlobals()
})

function offer(outcome) {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(), userChoice: Promise.resolve({ outcome }),
  })
  window.dispatchEvent(event)
  return event
}

it('consumes a prompt once, handles cancellation and accepts a new offer', async () => {
  const first = offer('dismissed')
  expect(first.defaultPrevented).toBe(true)
  await Promise.all([installApp(), installApp()])
  expect(first.prompt).toHaveBeenCalledTimes(1)
  expect(showInstallHelp.value).toBe(false)
  expect(installing.value).toBe(false)
  offer('accepted')
  await installApp()
  window.dispatchEvent(new Event('appinstalled'))
  expect(installed.value).toBe(true)
  expect(showInstallHelp.value).toBe(true)
})

it('provides manual instructions without a prompt or when prompting fails', async () => {
  await installApp()
  expect(showInstallHelp.value).toBe(true)
  showInstallHelp.value = false
  offer('dismissed').prompt.mockRejectedValue(new Error('Unavailable'))
  await installApp()
  expect(showInstallHelp.value).toBe(true)
})

it('hides installation in standalone windows', async () => {
  mode.matches = true
  mode.dispatchEvent(new Event('change'))
  expect(standalone.value).toBe(true)
  const event = offer('accepted')
  await installApp()
  expect(event.prompt).not.toHaveBeenCalled()
  expect(showInstallHelp.value).toBe(false)
})
