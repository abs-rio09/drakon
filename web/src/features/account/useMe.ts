import { getMe, type Me } from '../../lib/api'
import { useApi } from '../../lib/useApi'

// Who is signed in, shared by the header and the account pages (one
// request per page load; the API answers a guest without the database).
export function useMe(): Me | undefined {
  return useApi('me', getMe).data
}
