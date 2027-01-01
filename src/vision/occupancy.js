// Pure table-occupancy logic. No DOM, no ML: takes person boxes, returns table states.
// Coordinates are normalised to 0..1 of the frame so they survive resizing.

/** A person "sits at" a table when their foot point (bottom-centre of the box)
 *  or body centre falls inside the table zone, grown by `margin` (chairs, leaning in). */
export function personAtTable(box, table, margin = 0.03) {
  const [x, y, w, h] = box
  const points = [
    [x + w / 2, y + h],
    [x + w / 2, y + h / 2],
  ]
  return points.some(
    ([px, py]) =>
      px >= table.x - margin && px <= table.x + table.w + margin &&
      py >= table.y - margin && py <= table.y + table.h + margin,
  )
}

export function createTracker(zones, { occupyAfter = 2, freeAfter = 8 } = {}) {
  // Zones have a kind: 'table' (default) or 'waiting' (entrance / queue area).
  // Table lifecycle: free -> occupied -> dirty (guests left, needs cleaning) -> free (staff marks cleaned).
  // A dirty table that gets new guests goes straight back to occupied.
  // occupyAfter: seconds of continuous presence before a zone counts as in use.
  // freeAfter: seconds of continuous absence before guests count as gone
  //            (people stand up, walk past, get hidden by staff for a moment).
  const state = new Map(zones.map((t) => [t.id, { status: 'free', since: null, seen: null, gone: null, people: 0 }]))
  const isWaiting = (z) => z.kind === 'waiting'

  function update(personBoxes, now) {
    for (const zone of zones) {
      const s = state.get(zone.id)
      const people = personBoxes.filter((b) => personAtTable(b, zone)).length
      s.people = people
      const busy = isWaiting(zone) ? 'waiting' : 'occupied'
      if (people > 0) {
        s.gone = null
        if (s.seen == null) s.seen = now
        if (s.status !== busy && now - s.seen >= occupyAfter) {
          s.status = busy
          s.since = s.seen
        }
      } else {
        if (s.status !== busy) s.seen = null
        else {
          if (s.gone == null) s.gone = now
          if (now - s.gone >= freeAfter) {
            s.status = isWaiting(zone) ? 'free' : 'dirty'
            s.since = s.gone
            s.seen = null
            s.gone = null
          }
        }
      }
    }
    return snapshot(now)
  }

  /** Staff confirmed the table is clean and reset. */
  function markCleaned(id, now) {
    const s = state.get(id)
    if (s && s.status === 'dirty') { s.status = 'free'; s.since = now; s.seen = null }
    return snapshot(now)
  }

  function snapshot(now) {
    return zones.map((t) => {
      const s = state.get(t.id)
      return {
        id: t.id,
        name: t.name,
        kind: t.kind ?? 'table',
        status: s.status,
        people: s.people,
        since: s.since,
        duration: s.since == null ? null : Math.max(0, now - s.since),
      }
    })
  }

  /** Plain-data copy of every zone's state, for saving to disk. Times are on the same clock as update(). */
  function exportState() {
    return Object.fromEntries([...state].map(([id, s]) => [id, { ...s }]))
  }

  /** Restores saved state for zones that still exist with a compatible kind. Anything odd is ignored. */
  function importState(saved) {
    const num = (v) => (v == null ? null : Number.isFinite(v) ? v : undefined)
    for (const zone of zones) {
      const o = saved?.[zone.id]
      if (!o || typeof o !== 'object') continue
      const allowed = isWaiting(zone) ? ['free', 'waiting'] : ['free', 'occupied', 'dirty']
      const fields = { since: num(o.since), seen: num(o.seen), gone: num(o.gone) }
      if (!allowed.includes(o.status) || Object.values(fields).includes(undefined)) continue
      Object.assign(state.get(zone.id), { status: o.status, ...fields, people: 0 })
    }
  }

  /** After a gap with no data (camera outage, service restart): nobody counts as having left or arrived
   *  during the gap. Established states and their start times are kept; half-finished timers restart. */
  function rebase(now) {
    for (const s of state.values()) {
      if (s.status === 'free') s.seen = null
      else if (s.gone != null) s.gone = now
    }
  }

  return { update, snapshot, markCleaned, exportState, importState, rebase }
}

export const DEFAULT_LIMITS = {
  idleMin: 15, // free table nobody has sat at for this long
  dirtyMin: 3, // guests left but table not marked cleaned
  overstayMin: 90, // same party seated this long
  waitMin: 5, // people standing in the waiting area this long
}

/** Turns a snapshot into the alerts that are active right now. Pure: same input, same output. */
export function evaluateAlerts(snap, limits = DEFAULT_LIMITS) {
  // Wording describes tables and areas, never people.
  const out = []
  for (const z of snap) {
    const min = (z.duration ?? 0) / 60
    const add = (type, severity, message) => out.push({ key: `${z.id}:${type}:${z.since}`, id: z.id, name: z.name, type, severity, message, minutes: min })
    if (z.kind === 'waiting') {
      if (z.status === 'waiting' && min >= limits.waitMin) add('wait', 'high', `${z.name} has been busy for ${Math.floor(min)} min`)
    } else if (z.status === 'dirty' && min >= limits.dirtyMin) {
      add('clean', 'high', `${z.name} needs cleaning`)
    } else if (z.status === 'free' && z.since != null && min >= limits.idleMin) {
      add('idle', 'low', `${z.name} has been free for ${Math.floor(min)} min`)
    } else if (z.status === 'occupied' && min >= limits.overstayMin) {
      add('overstay', 'low', `${z.name} has been taken for ${Math.floor(min)} min`)
    }
  }
  return out
}

export function formatDuration(sec) {
  if (sec == null) return '–'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`
}
