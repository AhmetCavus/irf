import type { Review } from './report.ts'

const points = { broken: 0, weak: 25, mixed: 50, sound: 75, strong: 100 }
export const rubric = [
  { key: 'delivery', title: 'Proposal fulfillment', weight: 40 },
  { key: 'engineering', title: 'Implementation quality', weight: 20 },
  { key: 'reliability', title: 'Reliability', weight: 25 },
  { key: 'tests', title: 'Test confidence', weight: 15 },
] as const

export const dimensions = [
  { key: 'delivery', title: 'Proposal match', weight: 40 },
  { key: 'reliability', title: 'Business logic', weight: 35 },
  { key: 'engineering', title: 'Architecture match', weight: 25 },
] as const

type Adjustment = {
  base: number
  reviewed: number
  expected: number
  incompleteComparison: boolean
  missingWeight: number
}

export function adjustmentText(score: Score) {
  const change = score.adjustment
  if (!change) return ''
  const { base, reviewed, expected, incompleteComparison, missingWeight } = change
  const factors = [String(base)]
  if (reviewed < expected) factors.push(reviewed + '/' + expected + ' text patches')
  if (incompleteComparison) factors.push('90% for incomplete comparison')
  return (
    factors.join(' × ') +
    (factors.length > 1 ? ' = ' + score.total : '') +
    (missingWeight ? ' · ' + missingWeight + '% unrated' : '')
  )
}

export function ratings({ analysis, intent }: Review) {
  const card = analysis.card
  if (!card || !intent.scope || intent.gaps.some((g) => !g.startsWith('Map acceptance criteria for task ')))
    return
  const serious = analysis.groups.some((g) => g.severity === 'high')
  const proposal = card.proposal?.rating
  const logic = card.foundation?.rating
  const architecture = card.architecture?.rating
  return {
    delivery: !proposal || proposal === 'unknown' ? null : points[proposal],
    reliability: !logic || logic === 'unknown' ? null : Math.min(points[logic], serious ? 50 : 100),
    engineering: !architecture || architecture === 'unknown' ? null : points[architecture],
    tests: null,
  }
}

function scopedScore(review: Review) {
  const { analysis, inventory, intent, evidence } = review
  const card = analysis.card
  const values = ratings(review)
  if (!values || !intent.scope || !card) return
  const serious = analysis.groups.some((g) => g.severity === 'high')
  const passed = evidence.filter((e) => e.state === 'verified').length
  const failed = evidence.filter((e) => e.state === 'failed').length
  // An absent architecture baseline is neutral. A failed assessment leaves
  // the category unrated and its points unearned, without implying a defect.
  let sum = 0,
    weight = 0,
    missingWeight = 0
  for (const item of dimensions) {
    const value = values[item.key]
    if (item.key === 'engineering' && value === null && !card.architectureFailed) continue
    weight += item.weight
    if (value === null) missingWeight += item.weight
    else sum += value * item.weight
  }
  if (weight === missingWeight) return
  const text = inventory.files.filter(
    (f) => !(f.unavailable && /\.(?:png|jpe?g|gif|webp|ico)$/i.test(f.path)),
  )
  const expected = text.length + Math.max(0, inventory.total - inventory.files.length)
  if (!expected) return
  const examined = new Set(analysis.examined)
  const reviewed = text.filter((f) => !f.unavailable && examined.has(f.index)).length
  const incompleteComparison =
    card.limited ||
    review.gaps.some((gap) => gap !== 'CI observations unavailable') ||
    Boolean(
      analysis.issue &&
        analysis.issue !== 'Specification context reduced' &&
        (analysis.issue !== 'Incomplete review passes' || reviewed === expected),
    ) ||
    analysis.gaps.includes('Not all observations fit the comparison')
  const base = Math.round(sum / weight)
  const adjustment =
    reviewed < expected || incompleteComparison || missingWeight
      ? { base, reviewed, expected, incompleteComparison, missingWeight }
      : undefined
  return {
    version: 2 as const,
    values,
    passed,
    failed,
    serious,
    adjustment,
    total: Math.round(((base * reviewed) / expected) * (incompleteComparison ? 0.9 : 1)),
    limited:
      Boolean(adjustment) ||
      weight < 100 ||
      intent.scope.delivery === 'partial' ||
      review.gaps.length > 0 ||
      inventory.gaps.length > 0 ||
      analysis.gaps.length > 0 ||
      intent.gaps.length > 0 ||
      !evidence.length ||
      passed + failed < evidence.length,
  }
}

export function evaluate(review: Review) {
  const { analysis, inventory, intent, evidence, gaps } = review
  if (analysis.card !== undefined) return scopedScore(review)

  const c = analysis.comparison
  if (
    !c ||
    !analysis.overview ||
    !intent.scope ||
    c.delivery === 'unknown' ||
    c.engineering === 'unknown' ||
    c.reliability === 'unknown'
  )
    return
  // Only rate a comparison backed by a complete set of patches and declared context.
  if (
    analysis.gaps.length ||
    inventory.gaps.length ||
    gaps.length ||
    analysis.examined.length !== inventory.total ||
    intent.gaps.some((g) => !g.startsWith('Map acceptance criteria for task ')) ||
    inventory.files[analysis.overview.anchor.file]?.governance
  )
    return
  const passed = evidence.filter((e) => e.state === 'verified').length
  const failed = evidence.filter((e) => e.state === 'failed').length
  const serious = analysis.groups.some((g) => g.severity === 'high')
  const values = {
    delivery: points[c.delivery],
    engineering: points[c.engineering],
    reliability: Math.min(points[c.reliability], serious ? 50 : 100),
    tests: passed + failed ? Math.round((100 * passed) / (passed + failed)) : null,
  }
  let sum = 0
  let weight = 0
  for (const item of rubric) {
    const value = values[item.key]
    if (value === null) continue
    sum += value * item.weight
    weight += item.weight
  }
  return {
    values,
    passed,
    failed,
    serious,
    total: Math.round(sum / weight),
    limited: evidence.length === 0 || passed + failed < evidence.length || intent.gaps.length > 0,
  }
}

export type Score = NonNullable<ReturnType<typeof evaluate>> & {
  previous?: number
  version?: 2
  adjustment?: Adjustment
}

export function achievement(score: Score) {
  if (
    score.adjustment ||
    score.serious ||
    score.failed ||
    score.values.delivery === null ||
    score.values.delivery < 75
  )
    return
  if (score.previous !== undefined && score.total > score.previous) return 'Level up'
  if (score.version === 2)
    return score.values.delivery === 100 &&
      (score.values.reliability ?? 0) >= 75 &&
      score.values.engineering === 100 &&
      !score.limited
      ? 'Strong match'
      : undefined
  if (score.values.delivery === 100 && score.values.tests === 100 && !score.limited)
    return 'Promise backed by tests' as const
  if (score.values.reliability === 100 && (score.values.engineering ?? 0) >= 75)
    return 'Resilient design' as const
}
