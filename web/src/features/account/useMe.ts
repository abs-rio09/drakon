import { getMe, type Me } from '../../lib/api'
import { useApi, type ApiState } from '../../lib/useApi'

// Who is signed in, shared by the header and the account pages (one
// request per page load; the API answers a guest without the database).
// The whole state, not only the data: a page can then say that it failed
// and offer Try again, instead of "loading" forever.
export function useMe(): ApiState<Me> {
  return useApi('me', getMe)
}
