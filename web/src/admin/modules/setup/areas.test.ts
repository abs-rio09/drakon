import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AdminArea } from '../../core/types'
import { areasByDistrict } from './areas.ts'

const area = (id: number, district: string): AdminArea => ({ id, district, label: district, hint: '', zoneId: 1, isActive: true }) as AdminArea

test('areas are grouped by district, in the order they came', () => {
  const groups = areasByDistrict([area(1, 'Dhaka'), area(2, 'Bogura'), area(3, 'Dhaka')])
  assert.deepEqual([...groups.keys()], ['Dhaka', 'Bogura'])
  assert.deepEqual(groups.get('Dhaka')?.map((a) => a.id), [1, 3])
  assert.equal(areasByDistrict([]).size, 0)
})
