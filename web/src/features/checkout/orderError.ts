// What to tell the buyer when "Place order" fails. Pure logic (no React),
// tested in orderError.test.ts.
import { ApiError } from '../../lib/api.ts'

// Codes that mean "no answer came back": the connection dropped, or the
// server did not answer in time. The order may have arrived all the same.
const noAnswer = new Set(['NETWORK', 'UNAVAILABLE', 'API_UNREACHABLE'])

// Pressing again is safe: the same details with the same key are the same
// order for the server (newRequestKey in lib/api.ts).
const maybePlaced =
  'The connection dropped, so we do not know if your order reached us. Press Place order again without changing anything: if it did, you will see that order, not a second one.'

export function orderErrorText(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Something went wrong. Please try again.'
  // 409 is a real refusal, and Go uses the word UNAVAILABLE there too (a
  // sold-out piece): nothing was placed.
  if (noAnswer.has(err.code) && err.status !== 409) return maybePlaced
  if (err.code === 'VALIDATION') return 'Some details need fixing.'
  return err.message
}
