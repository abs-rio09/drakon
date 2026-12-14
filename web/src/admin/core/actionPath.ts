// A suggestion's action path (after /api/admin) must be one of the routes
// the server builds actions for. The server already checks this; this is a
// second lock in the browser. No React here (actionPath.test.ts).
const allowed = [/^\/products\/\d+\/interest-goal$/, /^\/reports\/\d+$/, /^\/settings$/]

export function isActionPath(path: string): boolean {
  return allowed.some((re) => re.test(path))
}
