// Day by day: the dream world grows for 30 nights. A new night starts at
// midnight in Bangladesh, for everyone at the same moment.

export const totalNights = 30

const dayMs = 24 * 60 * 60 * 1000
const dhakaMs = 6 * 60 * 60 * 1000 // UTC+6, no summer time

// Which night it is, 1 to 30. Before the first night it is 1; after the last
// it stays 30, and the dream stays complete.
export function nightNumber(firstNight: string, now: number): number {
  const first = Date.parse(firstNight + 'T00:00:00Z')
  if (Number.isNaN(first)) return totalNights // a wrong date: show the whole dream
  const today = Math.floor((now + dhakaMs) / dayMs)
  const night = today - first / dayMs + 1
  return Math.min(totalNights, Math.max(1, night))
}

export function nightWords(night: number): string {
  return night >= totalNights ? 'The dream is complete' : `Night ${night} of ${totalNights}`
}

// The picture of the dream world for visitors without 3D: three are kept,
// and the newest one that is already true is shown.
export const dreamPictures = [1, 15, 30]
export function dreamPicture(night: number): number {
  return dreamPictures.filter((n) => n <= night).at(-1) ?? dreamPictures[0]
}
