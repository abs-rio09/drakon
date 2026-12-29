// What to tell the buyer when "Place order" fails. Pure logic (no React),
// tested in orderError.test.ts.
import { ApiError } from '../../lib/api.ts'

// Codes that mean "no answer came back": the connection dropped, or the
// server did not answer in time. The order may have arrived all the same.
const noAnswer = new Set(['NETWORK', 'UNAVAILABLE', 'API_UNREACHABLE'])

// Says the truth when we do not know: a second try could make a second
// order. That is safe to sort out, because nothing ships before our call.
const maybePlaced =
  'The connection dropped, so we do not know if your order reached us. You can try again. If it was placed twice, tell us when we call to confirm: nothing ships before that call.'

export function orderErrorText(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Something went wrong. Please try again.'
  // 409 is a real refusal, and Go uses the word UNAVAILABLE there too (a
  // sold-out piece): nothing was placed.
  if (noAnswer.has(err.code) && err.status !== 409) return maybePlaced
  if (err.code === 'VALIDATION') return 'Some details need fixing.'
  return err.message
}
