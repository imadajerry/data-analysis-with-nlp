import { splitSentences, terms } from './text.js'
import { cosine } from './tfidf.js'

// TextRank: rank sentences by PageRank over a sentence-similarity graph.
export function summarize(text, maxSentences = 3) {
  const sentences = splitSentences(text)
  if (sentences.length <= maxSentences) return sentences
  const bags = sentences.map((s) => terms(s))
  const vocab = [...new Set(bags.flat())]
  const vecs = bags.map((b) => { const v = new Float64Array(vocab.length); b.forEach((t) => v[vocab.indexOf(t)]++); const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1; return v.map((x) => x / n) })
  const n = sentences.length
  const sim = vecs.map((a, i) => vecs.map((b, j) => (i === j ? 0 : cosine(a, b))))
  let rank = new Array(n).fill(1 / n)
  for (let it = 0; it < 40; it++) {
    rank = rank.map((_, i) => 0.15 / n + 0.85 * sim.reduce((s, row, j) => { const out = row.reduce((a, b) => a + b, 0); return s + (out ? (sim[j][i] / out) * rank[j] : 0) }, 0))
  }
  return [...rank.keys()].sort((a, b) => rank[b] - rank[a]).slice(0, maxSentences).sort((a, b) => a - b).map((i) => sentences[i])
}
