import { buildTfidf, cosine } from './tfidf.js'

// Flags documents that are semantically far from the rest of the corpus (outlier detection).
export function outliers(docs, { zThreshold = 1.5 } = {}) {
  if (docs.length < 5) return []
  const { vectors } = buildTfidf(docs)
  const dim = vectors[0].length
  if (!dim) return []
  const c = new Float64Array(dim)
  vectors.forEach((v) => v.forEach((x, i) => (c[i] += x / vectors.length)))
  const norm = Math.sqrt(c.reduce((s, x) => s + x * x, 0)) || 1
  const dist = vectors.map((v) => 1 - cosine(v, c.map((x) => x / norm)))
  const mean = dist.reduce((a, b) => a + b, 0) / dist.length
  const sd = Math.sqrt(dist.reduce((a, b) => a + (b - mean) ** 2, 0) / dist.length) || 1
  return dist.map((d, index) => ({ index, z: Number(((d - mean) / sd).toFixed(2)) })).filter((r) => r.z >= zThreshold).sort((a, b) => b.z - a.z)
}
