// When the admin pages ask the server again by themselves (useAutoRefresh.ts).
// No React here, so `npm test` can run it.

// After this long without a tap, key, scroll or mouse move, the page stops
// asking. A desk with the dashboard left open all day then lets the free
// API server sleep and the free database pause (their free hours are
// limited).
export const idleAfterMs = 10 * 60_000

// Should a timer tick ask the server again? Only while the tab is on
// screen and the owner did something recently. Pure, so Node can test it.
export function shouldRefresh(visible: boolean, now: number, lastActivity: number): boolean {
  return visible && now - lastActivity < idleAfterMs
}
