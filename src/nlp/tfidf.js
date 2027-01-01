import { terms, surfaceForms } from './text.js'

export function buildTfidf(docs) {
  const docTerms = docs.map(terms)
  const df = new Map()
  docTerms.forEach((ts) => new Set(ts).forEach((t) => df.set(t, (df.get(t) || 0) + 1)))
  const n = docs.length
  // Drop terms that appear in only one doc when we have many (noise), or in nearly all docs.
  const vocab = [...df.keys()].filter((t) => (n < 6 || df.get(t) >= 2) && df.get(t) / n <= 0.85).sort()
  const index = new Map(vocab.map((t, i) => [t, i]))
  const idf = vocab.map((t) => Math.log((1 + n) / (1 + df.get(t))) + 1)
  const vectors = docTerms.map((ts) => {
    const v = new Float64Array(vocab.length)
    ts.forEach((t) => { const i = index.get(t); if (i !== undefined) v[i] += 1 })
    let norm = 0
    for (let i = 0; i < v.length; i++) { v[i] = (v[i] ? 1 + Math.log(v[i]) : 0) * idf[i]; norm += v[i] * v[i] }
    norm = Math.sqrt(norm) || 1
    for (let i = 0; i < v.length; i++) v[i] /= norm
    return v
  })
  return { vocab, vectors, idf, label: surfaceForms(docs) }
}

export const cosine = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }

export function keywords(docs, topN = 10) {
  const { vocab, vectors, label } = buildTfidf(docs)
  const total = new Float64Array(vocab.length)
  vectors.forEach((v) => v.forEach((x, i) => (total[i] += x)))
  return [...total.keys()].sort((a, b) => total[b] - total[a]).slice(0, topN).map((i) => ({ term: label(vocab[i]), weight: Number(total[i].toFixed(3)) }))
}

// Semantic-ish search: rank documents against a free-text query in TF-IDF space.
export function search(docs, query, topN = 5) {
  const { vocab, vectors, idf } = buildTfidf([...docs, query])
  const q = vectors[vectors.length - 1]
  void vocab; void idf
  return vectors.slice(0, -1).map((v, i) => ({ index: i, score: Number(cosine(v, q).toFixed(3)) }))
    .filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, topN)
}
