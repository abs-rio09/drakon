// A line whose words turn up out of the depth one after another, quickly
// and softly (src/slow.css). `on` false puts them back, so they can play again.
// Screen readers and copying get the normal sentence.
export function SlowWords({ text, on = true }: { text: string; on?: boolean }) {
  return (
    <span className="slow-words" data-on={on ? '' : undefined}>
      {text.split(' ').map((word, i) => (
        <span key={i}>
          {i > 0 && ' '}
          <span className="slow-word" style={{ transitionDelay: on ? `${i * 45}ms` : '0ms' }}>
            {word}
          </span>
        </span>
      ))}
    </span>
  )
}
