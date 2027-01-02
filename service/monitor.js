// The always-on brain: table states, alerts, snooze/dismiss, events. Pure logic with an injected clock,
// so it can be tested without a camera. Only table events are kept, never frames or person boxes.
import { createTracker, evaluateAlerts, DEFAULT_LIMITS } from '../src/vision/occupancy.js'
import { buildBoard, snooze, dismiss } from '../src/vision/alertBoard.js'

const MAX_EVENTS = 500
const MAX_CORRECTIONS = 200

export class Monitor {
  constructor({ zones = [], limits = DEFAULT_LIMITS, saved = null, now, onAlert = () => {} }) {
    this.limits = { ...DEFAULT_LIMITS, ...limits }
    this.onAlert = onAlert
    this.events = []
    this.corrections = []
    this.muted = { dismissed: new Set(), snoozed: new Map() }
    this.fired = new Set()
    this.people = [] // latest boxes, only held for display on screens, never saved
    this.raw = []
    this.prev = new Map()
    this.lastUpdate = null
    this.#build(zones)
    if (saved) this.#restore(saved, now)
  }

  #build(zones, carry) {
    this.zones = zones
    this.tracker = createTracker(zones)
    if (carry) this.tracker.importState(carry)
    this.prev = new Map(this.tracker.snapshot(0).map((s) => [s.id, s.status]))
  }

  #restore(saved, now) {
    if (saved.v !== 1) return
    this.tracker.importState(saved.tracker)
    this.prev = new Map(this.tracker.snapshot(now).map((s) => [s.id, s.status]))
    this.muted = {
      dismissed: new Set(saved.muted?.dismissed ?? []),
      snoozed: new Map(saved.muted?.snoozed ?? []),
    }
    this.fired = new Set(saved.fired ?? [])
    this.events = (saved.events ?? []).slice(-MAX_EVENTS)
    this.corrections = (saved.corrections ?? []).slice(-MAX_CORRECTIONS)
    if (Number.isFinite(saved.savedAt)) {
      this.tracker.rebase(now)
      this.#event(now, 'service', `Service restarted after ${Math.round(now - saved.savedAt)}s; table timers kept`)
    }
  }

  toSaved(now) {
    return {
      v: 1,
      savedAt: now,
      tracker: this.tracker.exportState(),
      muted: { dismissed: [...this.muted.dismissed], snoozed: [...this.muted.snoozed] },
      fired: [...this.fired],
      events: this.events,
      corrections: this.corrections,
    }
  }

  #event(t, type, message, extra = {}) {
    this.events.push({ t, type, message, ...extra })
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS)
  }

  /** Feed one detection result. `boxes` are normalised [x, y, w, h]. */
  update(boxes, now) {
    const st = this.tracker.update(boxes, now)
    for (const s of st) {
      const before = this.prev.get(s.id)
      if (before !== s.status) {
        this.#event(now, 'state', `${s.name}: ${before} to ${s.status}`, { table: s.id, to: s.status })
        this.prev.set(s.id, s.status)
      }
    }
    const active = evaluateAlerts(st, this.limits)
    const keys = new Set(active.map((a) => a.key))
    for (const a of active) {
      if (!this.fired.has(a.key)) {
        this.fired.add(a.key)
        this.#event(now, 'alert', a.message, { table: a.id, alert: a.type, severity: a.severity })
        this.onAlert(a)
      }
    }
    // Keep the bookkeeping bounded: forget alerts that ended.
    for (const k of this.fired) if (!keys.has(k)) this.fired.delete(k)
    for (const k of this.muted.dismissed) if (!keys.has(k)) this.muted.dismissed.delete(k)
    for (const k of this.muted.snoozed.keys()) if (!keys.has(k)) this.muted.snoozed.delete(k)
    this.raw = active
    this.people = boxes
    this.lastUpdate = now
  }

  /** Called when data resumes after the camera or service was away. */
  resume(now) {
    this.tracker.rebase(now)
    this.#event(now, 'feed', 'Camera feed is back')
  }

  /** Table events record when tables had guests, so they are not kept forever. */
  pruneEvents(now, days) {
    const cutoff = now - days * 86400
    this.events = this.events.filter((e) => e.t >= cutoff)
    this.corrections = this.corrections.filter((c) => c.t >= cutoff)
  }

  feedLost(now, why) { this.#event(now, 'feed', `Camera feed lost: ${why}`) }

  markCleaned(id, now) {
    const z = this.zones.find((x) => x.id === id)
    if (!z) return false
    this.tracker.markCleaned(id, now)
    this.prev.set(id, 'free')
    this.#event(now, 'cleaned', `${z.name} marked cleaned`, { table: id })
    const next = evaluateAlerts(this.tracker.snapshot(now), this.limits)
    this.raw = next
    return true
  }

  snooze(keys, now) { this.muted = snooze(this.muted, this.#known(keys), now) }
  dismiss(keys) { this.muted = dismiss(this.muted, this.#known(keys)) }
  reportWrong(key, now) {
    const a = this.raw.find((x) => x.key === key)
    if (!a) return false
    this.corrections.push({ t: now, table: a.name, alert: a.type })
    if (this.corrections.length > MAX_CORRECTIONS) this.corrections.shift()
    this.#event(now, 'correction', `Reported wrong: ${a.message}`, { table: a.id })
    this.dismiss([key])
    return true
  }
  #known(keys) { const ok = new Set(this.raw.map((a) => a.key)); return keys.filter((k) => ok.has(k)) }

  setZones(zones, now) {
    const carry = this.tracker.exportState()
    this.#build(zones, carry)
    this.raw = []
    this.#event(now, 'config', `Layout changed: ${zones.length} zone${zones.length === 1 ? '' : 's'}`)
  }

  setLimits(limits) { this.limits = { ...this.limits, ...limits } }

  snapshot(now, feed) {
    return {
      now,
      feed, // { state: 'live' | 'stale' | 'starting', lastFrameAt }
      zones: this.zones,
      statuses: this.tracker.snapshot(now),
      board: buildBoard(this.raw, this.muted, now),
      people: this.people,
      limits: this.limits,
      events: this.events.slice(-60),
      corrections: this.corrections.length,
    }
  }
}
