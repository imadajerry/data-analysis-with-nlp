// Turns raw alerts into what staff should see: one ranked list, repeats folded, at most
// three urgent items at a time, with snooze / dismiss state. Pure, so it is easy to test.

export const MAX_URGENT = 3
export const SNOOZE_SECONDS = 10 * 60

// Lower number = more urgent. Waiting area first (a guest is waiting now), then dirty tables.
const RANK = { wait: 0, clean: 1, overstay: 2, idle: 3 }

/**
 * @param alerts   output of evaluateAlerts()
 * @param muted    { dismissed: Set<key>, snoozed: Map<key, untilSeconds> }
 * @param now      seconds on the same clock the tracker uses
 */
export function buildBoard(alerts, muted, now) {
  const live = alerts.filter((a) => !muted.dismissed.has(a.key) && !((muted.snoozed.get(a.key) ?? -Infinity) > now))

  // Fold every "needs cleaning" alert into one group, oldest first (the busser's order).
  const cleans = live.filter((a) => a.type === 'clean').sort((a, b) => b.minutes - a.minutes)
  const rest = live.filter((a) => a.type !== 'clean')
  const items = rest.map((a) => ({ kind: 'single', urgent: a.severity === 'high', rank: RANK[a.type], alerts: [a], minutes: a.minutes }))
  if (cleans.length) {
    items.push({
      kind: cleans.length > 1 ? 'group' : 'single',
      urgent: true,
      rank: RANK.clean,
      alerts: cleans,
      minutes: cleans[0].minutes,
    })
  }
  items.sort((a, b) => a.rank - b.rank || b.minutes - a.minutes)

  const urgent = items.filter((i) => i.urgent)
  const later = items.filter((i) => !i.urgent)
  return {
    urgent: urgent.slice(0, MAX_URGENT),
    hiddenUrgent: Math.max(0, urgent.length - MAX_URGENT),
    later,
  }
}

export function itemTitle(item) {
  if (item.kind === 'group') return `${item.alerts.length} tables need cleaning`
  return item.alerts[0].message
}

export function snooze(muted, keys, now) {
  const snoozed = new Map(muted.snoozed)
  keys.forEach((k) => snoozed.set(k, now + SNOOZE_SECONDS))
  return { ...muted, snoozed }
}

export function dismiss(muted, keys) {
  return { ...muted, dismissed: new Set([...muted.dismissed, ...keys]) }
}

/** Repeats of the same alert on the same table fold into one history row with a count. */
export function foldLog(log) {
  const rows = []
  for (const e of log) {
    const row = rows.find((r) => r.id === e.id && r.type === e.type)
    if (row) row.count++
    else rows.push({ ...e, count: 1 })
  }
  return rows
}
