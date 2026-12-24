// The air behind the shop pages: two wide soft lights and a few specks of dust
// that drift very slowly (src/slow.css). Only decoration, so it is CSS alone.
const specks = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 37 + 7) % 100}%`,
  size: 2 + ((i * 7) % 4),
  seconds: 22 + ((i * 11) % 20),
  delay: -((i * 13) % 40),
}))

export function SlowSky() {
  return (
    <div aria-hidden="true" className="slow-sky">
      <b />
      <b />
      {specks.map((s, i) => (
        <i
          key={i}
          style={{ left: s.left, width: s.size, height: s.size, animationDuration: `${s.seconds}s`, animationDelay: `${s.delay}s` }}
        />
      ))}
    </div>
  )
}
