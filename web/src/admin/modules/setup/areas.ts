// The delivery areas grouped by district, for the Delivery page.
// Pure logic (no React), tested in areas.test.ts.
import type { AdminArea } from '../../core/types'

// One pass over the areas. Asking the whole list again for each of the 64
// districts would do the same work 64 times. The order is kept.
export function areasByDistrict(areas: AdminArea[]): Map<string, AdminArea[]> {
  const groups = new Map<string, AdminArea[]>()
  for (const area of areas) {
    const group = groups.get(area.district)
    if (group) group.push(area)
    else groups.set(area.district, [area])
  }
  return groups
}
