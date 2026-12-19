import { syncHearts, type Heart } from '../../lib/api'
import { replaceInterests, visitorKey } from '../../lib/interest'
import { useApi, type ApiState } from '../../lib/useApi'

// The signed-in customer's hearts. Loading them also moves this browser's
// guest hearts to the account, and makes every heart on the page show the
// account's list (hearts given on the phone show filled on the laptop).
// Call it only while signed in (the server answers 401 to a guest).
export function useHearts(): ApiState<Heart[]> {
  return useApi('me-hearts', async () => {
    const hearts = await syncHearts(visitorKey())
    replaceInterests(hearts.map((h) => h.slug))
    return hearts
  })
}

// Rendered by the header while signed in: one sync per page load.
export function HeartSync() {
  useHearts()
  return null
}
