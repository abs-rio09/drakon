// A product name that never breaks inside a word like "Key-ring": without
// this a narrow heading reads "Key-" on one line and "ring" on the next.
export function ProductName({ children: name }: { children: string }) {
  if (!name.includes('-')) return name
  return name.split(' ').map((word, i) => (
    <span key={i}>
      {i > 0 && ' '}
      <span className={word.includes('-') ? 'whitespace-nowrap' : undefined}>{word}</span>
    </span>
  ))
}
