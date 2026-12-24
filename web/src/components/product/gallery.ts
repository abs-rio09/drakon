// Moving between a product's photos by the arrows on the photo and by the
// arrow keys (the row of photo buttons). Pure, so Node can test it. Swiping
// is the browser's own scrolling (Gallery.tsx).

// The photo after a step, staying inside 0..count-1 (no jump from the last
// photo back to the first: the buyer sees the end of the row).
export function stepPhoto(index: number, step: number, count: number): number {
  if (count <= 0) return 0
  return Math.min(count - 1, Math.max(0, index + step))
}

// The photo a key on the photo row moves to, or null when the key does
// nothing there (Tab and the rest keep their normal job).
export function photoForKey(key: string, index: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
      return stepPhoto(index, 1, count)
    case 'ArrowLeft':
      return stepPhoto(index, -1, count)
    case 'Home':
      return 0
    case 'End':
      return Math.max(0, count - 1)
    default:
      return null
  }
}
