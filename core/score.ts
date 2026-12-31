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

// A reviewer identifies concrete outcomes. Only Core assigns points.
export const criteria: Record<Dimension, Record<string, number>> = {
  delivery: { objective: 16, tasks: 12, requirements: 8, scope: 4 },
  reliability: { correctness: 12, integrity: 10, edgeCases: 8, regressions: 5 },
  engineering: { boundaries: 10, dependencies: 7, consistency: 5, maintainability: 3 },
}
export type Dimension = (typeof dimensions)[number]['key']
export type Contribution = { earned: number; possible: number }
export const scoringVersion = 3

export function canAssessProposal(intent: Review['intent']) {
  return Boolean(intent.scope && intent.gaps.every((g) => g.startsWith('Map acceptance criteria for task ')))
}

export function contributions({ analysis, intent }: Review) {
  const card = analysis.card
  if (!card) return
  const grades = {
    delivery: canAssessProposal(intent) ? card.proposal : undefined,
    reliability: card.foundation,
    engineering: card.architecture,
  }
  const parts = {} as Record<Dimension, Contribution>
  for (const { key } of dimensions) {
    const grade = grades[key]
    const part = { earned: 0, possible: 0 }
    if (grade && 'met' in grade) {
      for (const [criterion, weight] of Object.entries(criteria[key])) {
        if (key === 'delivery' && !intent.scope?.tasks.length && criterion !== 'objective') continue
        const met = grade.met.includes(criterion)
        if (!met && !grade.deductions.some((d) => d.criterion === criterion)) continue
        part.possible += weight
        if (met) part.earned += weight
      }
    }
    parts[key] = part
  }
  return parts
}

function scopedScore(review: Review): Score | undefined {
  const { analysis, inventory, intent, evidence } = review
  const parts = contributions(review)
  if (!parts) return
  const values: Score['values'] = { delivery: null, reliability: null, engineering: null, tests: null }
  let earned = 0,
    possible = 0
  for (const { key } of dimensions) {
    const part = parts[key]
    if (!part.possible) continue
    values[key] = Math.round((100 * part.earned) / part.possible)
    earned += part.earned
    possible += part.possible
  }
  if (!possible) return
  const passed = evidence.filter((e) => e.state === 'verified').length
  const failed = evidence.filter((e) => e.state === 'failed').length
  const incomplete =
    possible < 100 ||
    Boolean(
      analysis.card?.limited ||
        analysis.issue ||
        analysis.gaps.length ||
        inventory.gaps.length ||
        analysis.examined.length < inventory.total ||
        review.gaps.length,
    )
  return {
    version: scoringVersion,
    values,
    parts,
    earned,
    possible,
    passed,
    failed,
    incomplete,
    serious: analysis.groups.some((g) => g.severity === 'high'),
    total: Math.round((100 * earned) / possible),
    limited:
      incomplete ||
      intent.scope?.delivery === 'partial' ||
      intent.gaps.length > 0 ||
      !evidence.length ||
      passed + failed < evidence.length,
  }
}

export function evaluate(review: Review): Score | undefined {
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

export type Score = {
  values: Record<Dimension | 'tests', number | null>
  total: number
  limited: boolean
  serious: boolean
  passed: number
  failed: number
  parts?: Record<Dimension, Contribution>
  earned?: number
  possible?: number
  incomplete?: boolean
  previous?: number
  version?: 2 | 3
  adjustment?: Adjustment
}

export function achievement(score: Score) {
  if (
    score.adjustment ||
    score.incomplete ||
    score.serious ||
    score.failed ||
    score.values.delivery === null ||
    score.values.delivery < 75
  )
    return
  if (score.previous !== undefined && score.total > score.previous) return 'Level up'
  if (score.version)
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
