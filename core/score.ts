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

export function ratings({ analysis, inventory, intent, gaps }: Review) {
  const card = analysis.card
  if (
    !card ||
    !intent.scope ||
    card.limited ||
    gaps.length ||
    inventory.total !== inventory.files.length ||
    inventory.files.some(
      (f) =>
        !analysis.examined.includes(f.index) &&
        !(f.unavailable && /\.(?:png|jpe?g|gif|webp|ico)$/i.test(f.path)),
    ) ||
    (analysis.issue && analysis.issue !== 'Specification context reduced') ||
    intent.gaps.some((g) => !g.startsWith('Map acceptance criteria for task '))
  )
    return
  const serious = analysis.groups.some((g) => g.severity === 'high')
  const proposal = card.proposal?.rating
  const architecture = card.architecture?.rating
  return {
    delivery: !proposal || proposal === 'unknown' ? null : points[proposal],
    reliability: card.rating === 'unknown' ? null : Math.min(points[card.rating], serious ? 50 : 100),
    engineering: !architecture || architecture === 'unknown' ? null : points[architecture],
  }
}

function scopedScore(review: Review) {
  const { analysis, inventory, intent, evidence } = review
  const rated = ratings(review)
  if (!rated || !intent.scope || rated.delivery === null || rated.reliability === null) return
  const values = {
    delivery: rated.delivery,
    reliability: rated.reliability,
    engineering: rated.engineering,
    tests: null,
  }
  const serious = analysis.groups.some((g) => g.severity === 'high')
  const passed = evidence.filter((e) => e.state === 'verified').length
  const failed = evidence.filter((e) => e.state === 'failed').length
  let sum = 0,
    weight = 0
  for (const item of dimensions) {
    const value = values[item.key]
    if (value === null) continue
    sum += value * item.weight
    weight += item.weight
  }
  return {
    version: 2 as const,
    values,
    passed,
    failed,
    serious,
    total: Math.round(sum / weight),
    limited:
      weight < 100 ||
      intent.scope.delivery === 'partial' ||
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

export type Score = NonNullable<ReturnType<typeof evaluate>> & { previous?: number; version?: 2 }

export function achievement(score: Score) {
  if (score.serious || score.failed || score.values.delivery < 75) return
  if (score.previous !== undefined && score.total > score.previous) return 'Level up'
  if (score.version === 2)
    return score.values.delivery === 100 &&
      score.values.reliability >= 75 &&
      score.values.engineering === 100 &&
      !score.limited
      ? 'Strong match'
      : undefined
  if (score.values.delivery === 100 && score.values.tests === 100 && !score.limited)
    return 'Promise backed by tests' as const
  if (score.values.reliability === 100 && score.values.engineering >= 75) return 'Resilient design' as const
}
