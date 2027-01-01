import { tokenize } from './text.js'

// Compact valence lexicon (-4..4) with VADER-style negation, intensifier and
// punctuation handling. Runs fully in the browser; no network or model download.
const LEX = {}
const add = (score, words) => words.split(/\s+/).forEach((w) => (LEX[w] = score))
add(3, 'excellent amazing outstanding fantastic wonderful superb perfect love loved brilliant awesome delightful')
add(2, 'good great happy nice pleasant enjoy enjoyed enjoyable helpful recommend impressive reliable fast easy beautiful best better clean smooth friendly useful valuable')
add(1, 'fine ok okay decent fair adequate like liked satisfied works worked improved improve interesting')
add(-1, 'meh mediocre slow confusing dated average bland boring clunky issue issues')
add(-2, 'bad poor disappointing disappointed unhappy annoying broken buggy useless waste worse difficult hard expensive rude noisy dirty unreliable problem problems complaint')
add(-3, 'terrible awful horrible worst hate hated disgusting pathetic unacceptable garbage scam fraud nightmare')
// Restaurant / service vocabulary
add(3, 'heavenly incredible superb spotless divine perfectly')
add(2, 'delicious tasty fresh cosy cozy lovely attentive charming generous friendly polite efficient romantic welcoming reasonable fair fantastic special peaceful relaxing lively juicy flavourful flavorful prompt promptly quick quickly fast worth')
add(-1, 'tired overwhelmed watery weak chipped crowded cramped crazy overpriced steep pricey dry greasy stale impatient careless sloppy overcooked undercooked soggy letdown musty sticky')
add(-2, 'ignored forgot forgotten dismissive unhelpful rude filthy dirty disgusting inattentive overpriced mistake')
add(-3, 'disgusting filthy')
add(2, 'tender juicy wonderful calm comfortable tidy happy')
add(-2, 'rubbish burnt bitter tough smelly grubby stuffy limp shrugged unacceptable blaring')
add(2, 'sublime crisp crispy scrumptious yummy mouthwatering succulent outstanding exceptional cheerful bright tranquil gorgeous stunning patient kind knowledgeable courteous apologised apologized')
add(-2, 'gluey rubbery tasteless flavourless inedible corked sour stewed vinegary uncomfortable pushy grimy vanished underwhelming joke eternity thimble fortune')
add(-1, 'flat avoided raw')
add(-3, 'eye-watering')
const NEGATORS = new Set(["not", "no", "never", "n't", "cannot", "without", "hardly", "neither", "nor", "dont", "don't", "doesn't", "didn't", "isn't", "wasn't", "won't", "can't", "couldn't", "wouldn't", "aren't"])
const BOOST = { very: 0.3, really: 0.3, extremely: 0.5, incredibly: 0.5, absolutely: 0.5, so: 0.25, quite: 0.15, totally: 0.4, highly: 0.3, slightly: -0.25, somewhat: -0.2, barely: -0.4, bit: -0.2 }

export function sentiment(text) {
  const tokens = tokenize(text, { keepStopwords: true })
  let sum = 0
  let hits = 0
  tokens.forEach((tok, i) => {
    const base = LEX[tok]
    if (base === undefined) return
    let v = base
    for (let k = 1; k <= 3 && i - k >= 0; k++) {
      const prev = tokens[i - k]
      if (BOOST[prev] !== undefined && k === 1) v += Math.sign(v) * BOOST[prev] * 2
      if (NEGATORS.has(prev)) { v *= -0.74; break }
    }
    sum += v
    hits++
  })
  const bangs = Math.min((String(text).match(/!/g) || []).length, 3)
  if (sum !== 0) sum += Math.sign(sum) * bangs * 0.3
  if (/\b[A-Z]{3,}\b/.test(text) && sum !== 0) sum += Math.sign(sum) * 0.4
  const score = sum / Math.sqrt(sum * sum + 15) // normalise to (-1, 1) like VADER compound
  const label = score >= 0.15 ? 'positive' : score <= -0.15 ? 'negative' : 'neutral'
  return { score: Number(score.toFixed(3)), label, confidence: Number(Math.min(1, Math.abs(score) * 1.5 + hits * 0.05).toFixed(2)) }
}
