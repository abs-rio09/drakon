// Money is always whole paisa (1 taka = 100 paisa), never a float.
// This is the ONE place that turns paisa into text like "৳1,250".

const wholeTaka = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const withPaisa = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// 125000 -> "৳1,250", 210050 -> "৳2,100.50" (never "৳2,100.5").
// A negative amount (a report period with more refunds than sales) puts
// the minus sign before the taka sign: -5000 -> "−৳50", not "৳-50".
export function formatTaka(paisa: number): string {
  const abs = Math.abs(paisa)
  const text = '৳' + (abs % 100 === 0 ? wholeTaka.format(abs / 100) : withPaisa.format(abs / 100))
  return paisa < 0 ? '\u2212' + text : text
}
