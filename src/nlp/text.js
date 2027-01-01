// Tokenisation helpers shared by all analysers.
export const STOPWORDS = new Set(`a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just me more most my no nor not of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your get got one two`.split(/\s+/))

export function tokenize(text, { keepStopwords = false } = {}) {
  const tokens = (String(text).toLowerCase().match(/[a-z][a-z'’-]*[a-z]|[a-z]/g) || [])
    .map((t) => t.replace(/['’]s$/, ''))
  return keepStopwords ? tokens : tokens.filter((t) => t.length > 1 && !STOPWORDS.has(t))
}

// Light suffix stemmer: good enough to merge plurals / -ing / -ed for term statistics.
export function stem(word) {
  let w = word
  if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3)
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2)
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1)
  return w
}

// Map each stem to its most frequent surface form, for human-readable output.
export function surfaceForms(docs) {
  const counts = new Map()
  docs.forEach((d) => tokenize(d).forEach((t) => { const k = stem(t); const m = counts.get(k) || new Map(); m.set(t, (m.get(t) || 0) + 1); counts.set(k, m) }))
  return (k) => { const m = counts.get(k); return m ? [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0] : k }
}

export const terms = (text) => tokenize(text).map(stem)

export function splitSentences(text) {
  return String(text).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter((s) => s.length > 2) || []
}

// Deterministic PRNG so clustering is reproducible.
export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
