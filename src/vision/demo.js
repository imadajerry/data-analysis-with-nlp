// Scripted demo so the monitor can be tried without footage or a camera.
// It feeds fake person boxes through the same tracker and alert code as real detections.
export const DEMO_SPEED = 30 // 1 real second = 30 seconds of restaurant time

export const DEMO_ZONES = [
  { id: 101, kind: 'table', name: 'Table 1', x: 0.06, y: 0.12, w: 0.2, h: 0.28 },
  { id: 102, kind: 'table', name: 'Table 2', x: 0.32, y: 0.12, w: 0.2, h: 0.28 },
  { id: 103, kind: 'table', name: 'Table 3', x: 0.06, y: 0.55, w: 0.2, h: 0.3 },
  { id: 104, kind: 'table', name: 'Table 4', x: 0.32, y: 0.55, w: 0.2, h: 0.3 },
  { id: 105, kind: 'table', name: 'Table 5', x: 0.58, y: 0.12, w: 0.18, h: 0.28 },
  { id: 106, kind: 'waiting', name: 'Entrance', x: 0.8, y: 0.3, w: 0.17, h: 0.5 },
]

// [zone id, present from (s), present until (s), number of people]
const SCRIPT = [
  [101, 0, 1e9, 2], // stays seated all demo
  [102, 0, 70, 2], // leaves, never cleaned -> cleaning alert
  [103, 15, 45, 1], // leaves, never cleaned
  [104, 0, 110, 3], // leaves later
  [106, 240, 1e9, 2], // guests stand at the entrance -> waiting alert
]

export function demoPeople(t) {
  const boxes = []
  for (const [id, from, to, n] of SCRIPT) {
    if (t < from || t > to) continue
    const z = DEMO_ZONES.find((x) => x.id === id)
    for (let i = 0; i < n; i++) {
      const cx = z.x + z.w * ((i + 1) / (n + 1))
      const foot = z.y + z.h * 0.75
      boxes.push({ box: [cx - 0.025, foot - 0.2, 0.05, 0.2], score: 0.9 })
    }
  }
  return boxes
}
