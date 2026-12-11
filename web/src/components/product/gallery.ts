// Moving between a product's photos by swipe (the big photo on a phone)
// and by arrow keys (the row of photo buttons). Pure, so Node can test it.

// A finger must travel this far sideways (CSS px) to count as a swipe;
// a shorter move is a tap or a shaky scroll.
export const swipeDistance = 40

// What a finger move from down to up means: +1 = next photo (finger moved
// left, like turning a page), -1 = previous, 0 = not a swipe. The move must
// be mostly sideways, so scrolling the page down never changes the photo.
export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < swipeDistance || Math.abs(dx) < Math.abs(dy) * 1.5) return 0
  return dx < 0 ? 1 : -1
}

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
