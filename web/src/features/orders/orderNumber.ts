// Order numbers look like DRK-7K3Q9P (blueprint, part 5). The six characters
// come from the same alphabet as the server (api/internal/orders/tokens.go):
// digits 2-9 and letters without I and O, so 0/O and 1/I are never mixed up.
const code = /^[2-9A-HJ-NP-Z]{6}$/

// normalizeOrderNumber turns what a buyer typed or pasted into the form the
// server expects: "drk 7k3q9p", "DRK7K3Q9P", "7K3Q9P" and "DRK–7K3Q9P"
// (a long dash from a phone keyboard) all become "DRK-7K3Q9P". Anything
// else is returned trimmed and upper-cased, for orderNumberProblem to name.
export function normalizeOrderNumber(input: string): string {
  const compact = input.toUpperCase().replace(/[\s‐-―-]+/g, '')
  const rest = compact.startsWith('DRK') ? compact.slice(3) : compact
  if (rest.length === 6) return `DRK-${rest}`
  return input.trim().toUpperCase()
}

// orderNumberProblem returns the message to show under the field, or ''
// when the number has the right shape (it may still not exist).
export function orderNumberProblem(input: string): string {
  if (input.trim() === '') return 'Enter your order number from the confirmation page.'
  const n = normalizeOrderNumber(input)
  const rest = n.startsWith('DRK-') ? n.slice(4) : ''
  if (rest.length === 6 && /[01IO]/.test(rest)) {
    return 'Order numbers never use 0, O, 1 or I. Check those characters against your confirmation page.'
  }
  if (!code.test(rest)) return 'Order numbers look like DRK-7K3Q9P. Check the number and try again.'
  return ''
}
