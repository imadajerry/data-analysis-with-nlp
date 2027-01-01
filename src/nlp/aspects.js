import { sentiment } from './sentiment.js'
import { splitSentences } from './text.js'

// Aspect-based sentiment for restaurant feedback. Runs on-device with no model download:
// each review is split into clauses, each clause is matched to the subjects (aspects) it
// talks about, and the polarity is judged per aspect, so "great food but too loud" yields
// food = positive and noise = negative instead of one blurry score.
//
// cues: [regex source, inherent polarity]. Inherent polarity covers words that are both
// the subject and the opinion ("cold", "loud", "overpriced").
const A = (id, label, cues) => ({ id, label, cues: cues.map(([re, pol = 0]) => [new RegExp(re, 'i'), pol]) })

export const ASPECTS = [
  A('wait', 'Waiting time', [
    ['\\b(no|short|little|hardly any)\\s+(wait|queue)', 1], ['\\b(wait(ed|ing|s)?|ages|forever|queue[ds]?|delay(ed|s)?|endless|slow(ly)?|took (so |too )?long)\\b', -1],
    ['\\b(quick(ly)?|fast|prompt(ly)?|immediately|straight away|within (five|ten|\\d+) minutes)\\b', 1], ['\\b(an? hour|\\d+ minutes|forty minutes|twenty minutes)\\b', 0],
  ]),
  A('service', 'Service and staff', [
    ['\\b(service|servers?|waiters?|waitress(es)?|staff|manager|hosts?|hostess|owners?|team|bartenders?|sommelier|welcome|people|nobody came|shrugged)\\b'],
    ['\\b(rude|friendly|attentive|polite|helpful|unhelpful|dismissive|impatient|inattentive|ignored|forgot|apologi[sz]ed)\\b'],
  ]),
  A('food', 'Food quality', [
    ['\\b(food|meals?|dish(es)?|lunch|menu|pasta|pizza|steak|lamb|burgers?|chips|fries|soup|salad|bread|dessert|cheesecake|salmon|meat|ingredients|presentation|flavou?rs?|taste[sd]?|starters?|mains|chicken|fish|curry|sauce|ribeye|pastries|tiramisu|kitchen|tender|juicy|burnt|tough|limp|crumbs)\\b'],
    ['\\b(delicious|tasty|bland|stale|soggy|overcooked|undercooked|greasy|fresh|mediocre|watery)\\b'],
  ]),
  A('temperature', 'Food temperature', [['\\b(cold|lukewarm|tepid)\\b', -1], ['\\b(hot|steaming|piping|warm)\\b', 1]]),
  A('portions', 'Portion size', [['\\b(portions?|portion sizes?)\\b'], ['\\b(tiny|miserly|skimpy|small)\\b', -1], ['\\b(huge|generous|enormous|big|hearty)\\b', 1], ['could not finish|couldn\'t finish', 1]]),
  A('price', 'Price and value', [
    ['\\b(price[sd]?|cost|value|money|penny|pennies|pounds)\\b'], ['higher than we expected|way higher', -1], ['\\b(expensive|overpriced|pricey|steep|rip-?off|crazy prices)\\b', -1], ['\\b(reasonable|affordable|bargain|cheap)\\b', 1],
    ['\\bfair (price|prices)\\b', 1],
  ]),
  A('noise', 'Noise', [
    ['\\b(noise|noisy|loud|music|volume|shout|deafening|blaring|speakers)\\b'], ['\\b(noisy|loud|deafening|blaring)\\b', -1], ['\\b(quiet|peaceful)\\b', 1],
    ['(could|can)(\'?t| not| barely)?\\s+(barely\\s+)?hear|had to shout|hard to hear', -1],
  ]),
  A('atmosphere', 'Atmosphere', [
    ['\\b(atmosphere|ambien(ce|t)|vibe|decor|lighting|room|cosy|cozy|romantic|freezing|stuffy|tired|modern|terrace|crowd|feel)\\b'],
  ]),
  A('cleanliness', 'Cleanliness', [
    ['\\b(clean|spotless|dirty|filthy|sticky|toilets?|bathroom|musty|smell(ed|s)?|smelly|grubby|crumbs|wiped)\\b'], ['\\b(dirty|filthy|sticky|musty|smell(ed|s)?|smelly|grubby|crumbs)\\b', -1], ['\\b(clean|spotless|wiped)\\b', 1],
  ]),
  A('drinks', 'Drinks', [['\\b(drinks?|cocktails?|wine|beer|coffee|tea|sommelier|cups?)\\b']]),
]

const FOOD_CTX = /\b(food|meal|dish(es)?|plates?|soup|pizza|pasta|steak|lamb|burgers?|chips|fries|bread|salmon|meat|chicken|fish|curry|arrived|came out|served|mains|starters?)\b/i
const DRINK_CTX = /\b(beer|wine|cocktails?|drinks?|coffee|tea|water|juice)\b/i
const NEGATION = /\b(not|no|nothing|never|wasn't|weren't|isn't|aren't|don't|didn't|hardly|without)\s+(\w+\s+){0,2}$/i
// Opinion words that don't decide anything by themselves.
const CONTRAST = /\s*(?:;|\bbut\b|\bhowever\b|\balthough\b|\bthough\b|\byet\b|\bwhile\b)\s*/i

function mentions(clause) {
  const out = []
  for (const a of ASPECTS) {
    let hit = false
    let inherent = 0
    for (const [re, pol] of a.cues) {
      const m = clause.match(re)
      if (!m) continue
      if (a.id === 'temperature' && (!FOOD_CTX.test(clause) || (DRINK_CTX.test(clause) && !/\b(food|meal|dish|plates?)\b/i.test(clause)))) continue
      hit = true
      if (pol) {
        const before = clause.slice(0, m.index)
        inherent = NEGATION.test(before) ? -pol : pol
      }
    }
    if (hit) out.push({ id: a.id, inherent })
  }
  return out
}

// Split a sentence into clauses. Contrast words always split; commas and "and" split only
// when both sides talk about something, so "Hot, fresh pizza" stays in one piece.
function clauses(sentence) {
  const parts = []
  sentence.split(CONTRAST).forEach((chunk) => {
    const pieces = chunk.split(/,\s*(?:and\s+)?|\s+and\s+/i).map((s) => s.trim()).filter(Boolean)
    let acc = ''
    pieces.forEach((p) => {
      if (acc && mentions(acc).length && mentions(p).length) { parts.push(acc); acc = p } else acc = acc ? `${acc}, ${p}` : p
    })
    if (acc) parts.push(acc)
  })
  return parts
}

// The part of the sentence that was actually about the aspect, marked with … where cut.
function excerpt(sentence, clause) {
  const i = sentence.indexOf(clause)
  if (i < 0 || clause.length >= sentence.length - 1) return sentence
  const end = i + clause.length
  const text = clause.replace(/[,;]\s*$/, '')
  return `${i > 0 ? '…' : ''}${text}${sentence.slice(end).replace(/[\s.!?]/g, '') ? '…' : ''}`
}

const pol = (score) => (score >= 0.15 ? 1 : score <= -0.15 ? -1 : 0)

// Returns, for one review: [{ id, polarity: 1 | -1 | 0, quote }]
export function reviewAspects(review) {
  const found = new Map() // id -> { pos, neg, lastSign, quotes }
  const add = (id, sign, quote, strength) => {
    const f = found.get(id) || { pos: 0, neg: 0, last: 0, quote: null, best: -1, seen: true }
    if (sign > 0) f.pos++
    if (sign < 0) f.neg++
    if (sign) f.last = sign
    if (sign && strength > f.best) { f.best = strength; f.quote = quote }
    if (!f.quote) f.quote = quote
    found.set(id, f)
  }
  let prevNeutral = []
  splitSentences(review).forEach((sentence) => {
    const cl = clauses(sentence)
    cl.forEach((c) => {
      const ms = mentions(c)
      const s = sentiment(c)
      if (!ms.length) {
        // A pure opinion ("Awful and very frustrating.") refers back to what was just discussed.
        if (pol(s.score) && prevNeutral.length) prevNeutral.forEach((id) => add(id, pol(s.score), sentence, Math.abs(s.score)))
        prevNeutral = []
        return
      }
      const neutralHere = []
      ms.forEach((m) => {
        const sign = m.inherent || pol(s.score)
        const quote = excerpt(sentence, c)
        if (sign) add(m.id, sign, quote, Math.abs(s.score) + (m.inherent ? 0.5 : 0))
        else { add(m.id, 0, quote, 0); neutralHere.push(m.id) }
      })
      prevNeutral = neutralHere
    })
  })
  return [...found].map(([id, f]) => ({ id, polarity: f.pos === f.neg ? f.last : f.pos > f.neg ? 1 : -1, quote: f.quote }))
}

// Aggregate over many reviews: share of reviews praising / complaining per aspect, with real quotes.
export function aspectSummary(reviews) {
  const n = reviews.length
  const agg = new Map(ASPECTS.map((a) => [a.id, { id: a.id, label: a.label, positive: 0, negative: 0, neutral: 0, posQuote: null, negQuote: null, posScore: -1, negScore: -1 }]))
  reviews.forEach((r) => {
    reviewAspects(r).forEach((m) => {
      const a = agg.get(m.id)
      const strength = Math.abs(sentiment(m.quote).score)
      if (m.polarity > 0) { a.positive++; if (strength > a.posScore) { a.posScore = strength; a.posQuote = m.quote } }
      else if (m.polarity < 0) { a.negative++; if (strength > a.negScore) { a.negScore = strength; a.negQuote = m.quote } }
      else a.neutral++
    })
  })
  return [...agg.values()].filter((a) => a.positive + a.negative + a.neutral > 0).map((a) => {
    const mentionsN = a.positive + a.negative + a.neutral
    return { id: a.id, label: a.label, mentions: mentionsN, reviews: n, positive: a.positive, negative: a.negative, neutral: a.neutral,
      positiveShare: Number((a.positive / n).toFixed(2)), negativeShare: Number((a.negative / n).toFixed(2)), positiveQuote: a.posQuote, negativeQuote: a.negQuote }
  }).sort((x, y) => y.negative - x.negative || y.negativeShare - x.negativeShare || y.positive - x.positive)
}
