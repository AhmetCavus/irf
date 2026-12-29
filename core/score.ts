import type { Review } from './report.ts'

const points = { broken: 0, weak: 25, mixed: 50, sound: 75, strong: 100 }
export const rubric = [
  { key: 'delivery', title: 'Proposal fulfillment', weight: 40 },
  { key: 'engineering', title: 'Implementation quality', weight: 20 },
  { key: 'reliability', title: 'Reliability', weight: 25 },
  { key: 'tests', title: 'Test confidence', weight: 15 },
] as const

export function evaluate({ analysis, inventory, intent, evidence, gaps }: Review) {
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

export type Score = NonNullable<ReturnType<typeof evaluate>> & { previous?: number }

export function achievement(score: Score) {
  if (score.serious || score.failed || score.values.delivery < 75) return
  if (score.previous !== undefined && score.total > score.previous) return 'Level up'
  if (score.values.delivery === 100 && score.values.tests === 100 && !score.limited)
    return 'Promise backed by tests' as const
  if (score.values.reliability === 100 && score.values.engineering >= 75) return 'Resilient design' as const
}
