// Turns the scroll position into a place in the night.
//
// "Place" counts the worlds: 1 is the first world, 1.5 is the card between
// world 1 and world 2, and so on. The stage (one screen tall) stays in view
// while the page scrolls worldScreens for each world, so all four worlds
// pass in about two and a half screens (he wanted a shorter walk, 2026-12-24).

export const worldScreens = 0.6
const lastRest = 0.15 // a moment in the dream before the page goes on

// How tall the whole walk is, in screens.
export const walkScreens = 1 + 3 * worldScreens + lastRest

const away = 0.6 // the place when the stage is still below the screen
const locked = 0.9 // the place when the stage fills the screen
const last = 4.1

// scrolledScreens: how far the top of the walk is above the top of the
// screen. -1: it is just below the screen; 0: it fills the screen.
export function placeAt(scrolledScreens: number): number {
  if (scrolledScreens <= -1) return away
  if (scrolledScreens < 0) return away + (scrolledScreens + 1) * (locked - away)
  return Math.min(last, locked + scrolledScreens / worldScreens)
}

// The other way round: where to scroll to stand in world `n` (1 to 4).
export function screensAt(world: number): number {
  return (world - locked) * worldScreens
}

// 1 when the world is in front of the visitor, 0 when it is far away.
// Used to fade a world's words in and out.
export function nearness(place: number, world: number): number {
  const far = Math.abs(place - world)
  if (far <= 0.2) return 1
  return Math.max(0, 1 - (far - 0.2) / 0.22)
}
