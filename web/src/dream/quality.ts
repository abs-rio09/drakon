// Which version of the walk a visitor gets:
//   full   the living 3D scene
//   light  a slow-motion video of each world (weak phone, no 3D); only its
//          picture, slowly moving, with a data saver or slow internet
//   still  the same pictures without movement ("reduce motion" is on)

export type Version = 'full' | 'light' | 'still'

export type Device = {
  reducedMotion: boolean
  saveData: boolean
  connection?: string // navigator.connection.effectiveType, where it exists
  memoryGB?: number // navigator.deviceMemory, where it exists
  cores?: number
}

export function chooseVersion(device: Device, asked?: string | null): Version {
  // /?dream=light and so on: to look at a version on purpose
  if (asked === 'full' || asked === 'light' || asked === 'still') return asked
  if (device.reducedMotion) return 'still'
  if (device.saveData) return 'light'
  if (device.connection === 'slow-2g' || device.connection === '2g') return 'light'
  if (device.memoryGB !== undefined && device.memoryGB <= 2) return 'light'
  if (device.cores !== undefined && device.cores <= 2) return 'light'
  return 'full'
}

// The videos of the light version are 230 to 620 KB per world.
export function videoIsFine(device: Device): boolean {
  return !device.saveData && !/2g|3g/.test(device.connection ?? '')
}

export function readDevice(): Device {
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
    deviceMemory?: number
  }
  return {
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    saveData: nav.connection?.saveData === true,
    connection: nav.connection?.effectiveType,
    memoryGB: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
  }
}

// Watches the frame times of the running scene and says when to lower its
// sharpness. Showing the videos instead is the last way out: a softer picture
// that moves is better than a sharp one that does not.
export const sharpness = [1.5, 1.25, 1, 0.75, 0.6, 0.5]
const warmUpMs = 2500 // the first seconds are always slow: shaders and pictures are still arriving
const sampleFrames = 45
const sampleMs = 1500 // a slow device should not need 45 frames to show that it is slow
const pausesInARow = 10
const slowFrameMs = 1000 / 27
const hopelessFrameMs = 1000 / 14 // at the lowest sharpness

export type Watch = { step: number; ranMs: number; frames: number; totalMs: number; pauses: number }
export const newWatch = (): Watch => ({ step: 0, ranMs: 0, frames: 0, totalMs: 0, pauses: 0 })

// Returns the next state, and what to do now.
export function watchFrame(watch: Watch, frameMs: number): { watch: Watch; action: 'none' | 'lower' | 'stop' } {
  const ranMs = watch.ranMs + frameMs
  // One very long frame is a pause (a slow download, another tab). Many in a
  // row are not: this device cannot draw the scene at all.
  if (frameMs > 250) {
    const pauses = watch.pauses + 1
    return { watch: { ...watch, ranMs, pauses }, action: pauses >= pausesInARow ? 'stop' : 'none' }
  }
  if (ranMs < warmUpMs) return { watch: { ...watch, ranMs, pauses: 0 }, action: 'none' }
  const frames = watch.frames + 1
  const totalMs = watch.totalMs + frameMs
  if (frames < sampleFrames && totalMs < sampleMs) return { watch: { ...watch, ranMs, frames, totalMs, pauses: 0 }, action: 'none' }
  const average = totalMs / frames
  const fresh = { step: watch.step, ranMs, frames: 0, totalMs: 0, pauses: 0 }
  if (average <= slowFrameMs) return { watch: fresh, action: 'none' }
  const lowest = sharpness.length - 1
  if (watch.step === lowest) return { watch: fresh, action: average > hopelessFrameMs ? 'stop' : 'none' }
  // Far too slow: go down two steps at once
  const step = Math.min(lowest, watch.step + (average > slowFrameMs * 1.8 ? 2 : 1))
  return { watch: { ...fresh, step }, action: 'lower' }
}
