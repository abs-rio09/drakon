// Which version of the walk a visitor gets:
//   full   the living 3D scene
//   light  a picture of each world (weak phone, data saver, slow internet, no 3D)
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
// sharpness, or to give up and show the pictures.
export const sharpness = [1.75, 1.25, 1, 0.75]
const sampleFrames = 45
const pausesInARow = 10
const slowFrameMs = 1000 / 30

export type Watch = { step: number; frames: number; totalMs: number; pauses: number }
export const newWatch = (): Watch => ({ step: 0, frames: 0, totalMs: 0, pauses: 0 })

// Returns the next state, and what to do now.
export function watchFrame(watch: Watch, frameMs: number): { watch: Watch; action: 'none' | 'lower' | 'stop' } {
  // One very long frame is a pause (a slow download, another tab). Many in a
  // row are not: this device cannot draw the scene at all.
  if (frameMs > 250) {
    const pauses = watch.pauses + 1
    return { watch: { ...watch, pauses }, action: pauses >= pausesInARow ? 'stop' : 'none' }
  }
  const frames = watch.frames + 1
  const totalMs = watch.totalMs + frameMs
  if (frames < sampleFrames) return { watch: { ...watch, frames, totalMs, pauses: 0 }, action: 'none' }
  const fresh = { step: watch.step, frames: 0, totalMs: 0, pauses: 0 }
  if (totalMs / frames <= slowFrameMs * 1.05) return { watch: fresh, action: 'none' }
  if (watch.step + 1 >= sharpness.length) return { watch: fresh, action: 'stop' }
  return { watch: { ...fresh, step: watch.step + 1 }, action: 'lower' }
}
