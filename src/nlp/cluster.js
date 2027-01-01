import { buildTfidf, cosine } from './tfidf.js'
import { mulberry32 } from './text.js'

function kmeans(vectors, k, seed) {
  const rand = mulberry32(seed)
  const dim = vectors[0].length
  // k-means++ initialisation on cosine distance
  const centroids = [Float64Array.from(vectors[Math.floor(rand() * vectors.length)])]
  while (centroids.length < k) {
    const d = vectors.map((v) => Math.min(...centroids.map((c) => 1 - cosine(v, c))) ** 2)
    const total = d.reduce((a, b) => a + b, 0)
    let r = rand() * total
    let pick = d.findIndex((x) => (r -= x) <= 0)
    if (pick < 0) pick = vectors.length - 1
    centroids.push(Float64Array.from(vectors[pick]))
  }
  let assign = new Array(vectors.length).fill(-1)
  for (let iter = 0; iter < 50; iter++) {
    const next = vectors.map((v) => { let b = 0, bs = -Infinity; centroids.forEach((c, j) => { const s = cosine(v, c); if (s > bs) { bs = s; b = j } }); return b })
    if (next.every((a, i) => a === assign[i])) break
    assign = next
    centroids.forEach((c, j) => {
      c.fill(0)
      let cnt = 0
      vectors.forEach((v, i) => { if (assign[i] === j) { cnt++; for (let x = 0; x < dim; x++) c[x] += v[x] } })
      const norm = Math.sqrt(c.reduce((s, x) => s + x * x, 0)) || 1
      for (let x = 0; x < dim; x++) c[x] /= norm
      void cnt
    })
  }
  return { assign, centroids }
}

function silhouette(vectors, assign, k) {
  let total = 0
  vectors.forEach((v, i) => {
    const sums = new Array(k).fill(0), cnts = new Array(k).fill(0)
    vectors.forEach((w, j) => { if (i !== j) { sums[assign[j]] += 1 - cosine(v, w); cnts[assign[j]]++ } })
    const a = cnts[assign[i]] ? sums[assign[i]] / cnts[assign[i]] : 0
    let b = Infinity
    for (let c = 0; c < k; c++) if (c !== assign[i] && cnts[c]) b = Math.min(b, sums[c] / cnts[c])
    total += b === Infinity ? 0 : (b - a) / Math.max(a, b, 1e-9)
  })
  return total / vectors.length
}

// Unsupervised topic discovery. Picks k automatically by best silhouette score.
export function clusterTopics(docs, { k, maxK = 6 } = {}) {
  if (docs.length < 4) return { k: 1, topics: [{ id: 0, docs: docs.map((_, i) => i), terms: [], size: docs.length }], silhouette: 0 }
  const { vocab, vectors, label } = buildTfidf(docs)
  if (!vocab.length) return { k: 1, topics: [{ id: 0, docs: docs.map((_, i) => i), terms: [], size: docs.length }], silhouette: 0 }
  const candidates = k ? [k] : Array.from({ length: Math.min(maxK, Math.floor(docs.length / 2)) - 1 }, (_, i) => i + 2)
  let best = null
  for (const kk of candidates) {
    const { assign, centroids } = kmeans(vectors, kk, 42)
    const s = silhouette(vectors, assign, kk)
    if (!best || s > best.s) best = { k: kk, assign, centroids, s }
  }
  const topics = best.centroids.map((c, id) => ({
    id,
    size: best.assign.filter((a) => a === id).length,
    docs: best.assign.map((a, i) => (a === id ? i : -1)).filter((i) => i >= 0),
    terms: [...c.keys()].sort((a, b) => c[b] - c[a]).slice(0, 5).filter((i) => c[i] > 0).map((i) => label(vocab[i])),
  })).filter((t) => t.size > 0).sort((a, b) => b.size - a.size)
  return { k: topics.length, topics, silhouette: Number(best.s.toFixed(3)) }
}
