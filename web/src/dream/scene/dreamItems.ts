// What the dream world is made of, one line per night: item 1 is there from
// night 1, item 30 arrives on night 30. The old, the present and the tech
// world slowly gather here. x is left/right, y is height, z is how far away.

export type DreamItem = {
  kind: 'island' | 'tree' | 'lantern' | 'boat' | 'drone' | 'arch' | 'lamp'
  x: number
  y: number
  z: number
  size: number
  turn?: number
}

export const dreamItems: DreamItem[] = [
  { kind: 'island', x: 2.7, y: 2.0, z: -13, size: 1.25 },
  { kind: 'tree', x: 2.7, y: 2.0, z: -13.1, size: 1.05 },
  { kind: 'lantern', x: 1.5, y: 3.4, z: -11.5, size: 1 },
  { kind: 'island', x: -4.0, y: 1.9, z: -14.5, size: 1.6 },
  { kind: 'lantern', x: -2.5, y: 4.0, z: -13, size: 1 },
  { kind: 'tree', x: -4.1, y: 1.9, z: -14.6, size: 1.3 },
  { kind: 'boat', x: 0.9, y: 0.15, z: -10.6, size: 0.5, turn: 0.9 },
  { kind: 'island', x: -8, y: 3.9, z: -20, size: 2.1 },
  { kind: 'lantern', x: -4.4, y: 4.1, z: -13, size: 1.1 },
  { kind: 'arch', x: -8, y: 3.9, z: -20, size: 0.62 },
  { kind: 'lantern', x: 4.6, y: 4.6, z: -14, size: 1.1 },
  { kind: 'drone', x: 2.9, y: 4.9, z: -11.5, size: 1.1, turn: -0.6 },
  { kind: 'tree', x: -6.9, y: 3.9, z: -19.4, size: 1.1 },
  { kind: 'island', x: 7.6, y: 3.6, z: -20, size: 2.4 },
  { kind: 'lamp', x: -3.3, y: 1.9, z: -13.8, size: 1 },
  { kind: 'tree', x: 7.2, y: 3.6, z: -20, size: 1.7 },
  { kind: 'lantern', x: -2.6, y: 7.4, z: -17, size: 1.2 },
  { kind: 'boat', x: -4.2, y: 5.4, z: -18, size: 0.7, turn: -0.8 },
  { kind: 'island', x: -11, y: 5.6, z: -26, size: 3 },
  { kind: 'tree', x: 8.6, y: 3.6, z: -20.5, size: 1.3 },
  { kind: 'lantern', x: 6.0, y: 6.4, z: -18, size: 1.3 },
  { kind: 'tree', x: -11.4, y: 5.6, z: -26, size: 2.2 },
  { kind: 'drone', x: -3.4, y: 6.3, z: -14, size: 1.1, turn: 0.7 },
  { kind: 'island', x: 9.5, y: 10.6, z: -28, size: 2.2 },
  { kind: 'lantern', x: -7.4, y: 6.5, z: -19, size: 1.3 },
  { kind: 'tree', x: 9.5, y: 10.6, z: -28, size: 1.8 },
  { kind: 'boat', x: 6.4, y: 8.2, z: -22, size: 0.8, turn: 2.4 },
  { kind: 'lantern', x: 2.4, y: 7.4, z: -19, size: 1.3 },
  { kind: 'drone', x: 7.4, y: 6.0, z: -17, size: 1.2, turn: -0.3 },
  { kind: 'tree', x: -9.9, y: 5.6, z: -25.4, size: 1.7 },
]
