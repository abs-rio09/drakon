// Turns the scroll position into a place in the night.
//
// The gate is one screen tall, each world is 1.25 screens (Walk.tsx uses the
// same two numbers). "Place" counts the stops: 0 is the gate, 1 is the middle
// of the first world, 1.5 is the card between world 1 and world 2, and so on.

export const gateScreens = 1
export const worldScreens = 1.25

// How far (in screens) the page is scrolled when stop `n` sits in the middle.
export function screensAt(stop: number): number {
  if (stop <= 0) return 0
  return gateScreens + (stop - 0.5) * worldScreens - 0.5
}

export function placeAt(scrolledScreens: number): number {
  const first = screensAt(1)
  if (scrolledScreens <= 0) return 0
  if (scrolledScreens < first) return scrolledScreens / first
  return 1 + (scrolledScreens - first) / worldScreens
}

// 1 when the stop is in the middle of the screen, 0 when it is far away.
// Used to fade a world's words in and out.
export function nearness(place: number, stop: number): number {
  const away = Math.abs(place - stop)
  if (away <= 0.2) return 1
  return Math.max(0, 1 - (away - 0.2) / 0.22)
}
