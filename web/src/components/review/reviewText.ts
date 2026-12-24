// The words around comments and reviews. Pure logic (no React), checked by
// reviewText.test.ts.
import { countOf } from '../../lib/text.ts'

// Before a piece is on sale nobody has it, so the box asks for comments and
// has no stars. After that it is reviews. The server checks the same rule.
export function reviewWords(comingSoon: boolean) {
  return comingSoon
    ? { title: 'Comments', one: 'comment', empty: 'No comments yet. Yours can be the first.', formTitle: 'Leave a comment' }
    : { title: 'Reviews', one: 'review', empty: 'No reviews yet. Yours can be the first.', formTitle: 'Write a review' }
}

// "4.5 out of 5 from 2 ratings", or '' while nobody gave stars.
export function averageText(average: number, rated: number): string {
  if (rated === 0) return ''
  const shown = Number(average.toFixed(1)) // 5, not 5.0
  return `${shown} out of 5 from ${countOf(rated, 'rating')}`
}
