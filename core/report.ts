import type { Analysis } from './analysis.ts'
import type { Evidence } from './evidence.ts'
import { evaluate, achievement, rubric, type Score } from './score.ts'
import { focus } from './focus.ts'
import type { Inventory } from './inventory.ts'
import { changedScenarios, evolution, repair, type Intent, type Requirement } from './specification.ts'

export const marker = '<!-- irf-observe-v1 -->'
export const refresh =
  marker +
  '\n### IRF review\n\nThis PR has changed since the last review. Comment `/irf review` for an update. IRF does not block merging.'

export type Review = {
  repository: string
  pr: number
  head: string
  target: string
  base: string
  inventory: Inventory
  analysis: Analysis
  intent: Intent
  evidence: Evidence
  gaps: string[]
}

function safe(text: string) {
  return text
    .replace(/[\p{C}\s]+/gu, ' ')
    .replace(/@/g, '＠')
    .replace(/[<>&]/g, '')
    .replace(/([\\`*_{}[\]()#!|~])/g, '\\$1')
    .replace(/:\/\//g, '∶//')
    .replace(/www\./gi, 'www．')
}
const urlPath = (path: string) =>
  path
    .split('/')
    .map((s) => encodeURIComponent(s).replace(/\(/g, '%28').replace(/\)/g, '%29'))
    .join('/')

function fileProgress(included: number, total: number) {
  if (!total || included > total) return ''
  // A full bar means all files fit in the request, never that a review passed.
  const width = Math.min(total, 14)
  const scaled = Math.round((width * included) / total)
  const filled = included === total ? width : Math.min(width - 1, Math.max(included ? 1 : 0, scaled))
  const bar = '█'.repeat(filled) + '░'.repeat(width - filled)
  return `\`${bar}\` **${included} of ${total}** ${total === 1 ? 'file' : 'files'} included in the review request`
}

// An immutable public illustration. No repo name, rating or user data in the request.
const artwork =
  'https://raw.githubusercontent.com/AhmetCavus/irf/b25ce1011788f6dfe6087c366567b7f295b8a6a1/docs/artwork/review.svg'

export function compose(review: Review, previous?: number) {
  const evaluation = evaluate(review)
  const score: Score | undefined = evaluation && { ...evaluation, previous }

  const { inventory, analysis, intent, head, base, target, pr } = review
  const { scope } = intent
  const view = focus(inventory, { ...analysis, groups: analysis.groups.filter((g) => g.severity === 'high') })
  const delta = evolution(intent)
  const gaps = [...review.gaps, ...intent.gaps, ...inventory.gaps, ...analysis.gaps]
  const repo = 'https://github.com/' + review.repository
  const diff = `[Full diff](${repo}/pull/${pr}/files)`
  const link = (path: string, sha: string, line?: number, label = path) => {
    const source = `[${safe(label)}${line ? ':' + line : ''}](${repo}/blob/${sha}/${urlPath(path)}${line ? '#L' + line : ''})`
    if (source.length <= 350) return source
    return safe(label.slice(-80)) + (line ? ':' + line : '') + ' (see full diff)'
  }
  const fileLink = (index: number, side?: string, line?: number, short = false) => {
    const f = inventory.files[index]
    const left = side === 'base' || f.status === 'removed'
    const path = left ? (f.previous ?? f.path) : f.path
    return link(path, left ? base : head, line, short ? path.split('/').at(-1)?.slice(-80) : path)
  }
  const lead = (r: Requirement) => r.text.split(/^#### Scenario:/m, 1)[0].trim()
  const guarantee = (r: Requirement, sha: string) =>
    link(r.path, sha, r.line, r.title.slice(0, 50)) + ' · ' + safe(lead(r).slice(0, 100))
  const summary: string[] = []
  const rows: string[] = []
  const { overview, comparison, strength, challenge, scenario } = analysis
  const illustrated = Boolean(challenge && overview)
  if (scope?.source === 'checklist' && !intent.gaps.includes(repair)) {
    const tasks = scope.tasks.slice(0, 6).join(', ') + (scope.tasks.length > 6 ? ' …' : '')
    rows.push(
      'Detected from ' +
        link(scope.root + 'tasks.md', head, undefined, scope.root.split('/')[2] + '/tasks.md') +
        ' · ' +
        safe(tasks) +
        ' · Partial review',
    )
  }
  if (intent.scopeIssue) rows.push(intent.scopeIssue)
  let title = 'IRF review'
  if (illustrated) {
    title += score ? ' · ' + score.total + '/100' : ' · Unscored'
    if (score && previous !== undefined) {
      const change = score.total - previous
      title = 'IRF review · ' + previous + ' → ' + score.total + ' (' + (change > 0 ? '+' : '') + change + ')'
    }
  }
  if (score) {
    rows.push('#### How the score works', '', '| Category | Score | Weight |', '| --- | ---: | ---: |')
    for (const { title, weight, key } of rubric) {
      const value = score.values[key]
      rows.push(`| ${title} | ${value ?? 'Unrated'} | ${value === null ? '—' : weight} |`)
    }
    rows.push('')
  }
  if (scenario) {
    const { file, side, line } = scenario.anchor
    title = safe(scenario.question)
    summary.push(safe(scenario.observation))
    const label = { supported: 'Try it', uncertain: 'Worth checking', harm: 'Reproduce' }[scenario.outcome]
    summary.push('**' + label + '** · ' + safe(scenario.check) + ' · ' + fileLink(file, side, line, true))
  }
  if (overview) {
    if (comparison && scope) {
      summary.push('**The promise** · ' + safe(comparison.promise))
      if (view.groups.length) rows.push('Assessment · ' + safe(comparison.judgment), '')
      else summary.push('**What ships** · ' + safe(comparison.judgment))
      rows.push(
        'Decisive task · ' + link(scope.path, head, undefined, comparison.task) + ' · ' + safe(overview.text),
        '',
      )
    } else if (view.groups.length) rows.push(safe(overview.text), '')
    else summary.push(safe(overview.text))
    const { file, side, line } = overview.anchor
    rows.push('Overview source · ' + fileLink(file, side, line), '')
  }
  // A demonstrated scenario risk is already in the headline.
  const findings = scenario ? [] : view.groups
  for (const [i, finding] of findings.entries()) {
    const { observation, impact, inspect, anchors } = finding
    const first = anchors[0]
    const source = fileLink(first.file, first.side, first.line, true)
    const text = `**${safe(impact)}**  \n${illustrated ? 'Try this · ' : ''}${safe(inspect)}`
    if (i === 0) summary.push(`${text} · ${source}`)
    else rows.push(text, '')
    const sources = anchors
      .slice(1, 3)
      .map((a) => fileLink(a.file, a.side, a.line, true))
      .join(' · ')
    rows.push(`Finding ${i + 1} · ${safe(observation)} ${sources}`, '')
  }
  if (challenge && overview) {
    const { file, side, line } = overview.anchor
    if (!view.groups.length)
      summary.push('**Try this** · ' + safe(challenge) + '  \n' + fileLink(file, side, line, true))
    if (!comparison)
      summary.push(
        scope
          ? 'Behavior review only. The proposal could not be assessed.'
          : 'Behavior review only. Link the proposal and tasks in the PR description to compare them.',
      )
    else if (score?.limited) rows.push('Test evidence is limited.')
  }
  const badge = score && achievement(score)
  if (strength && overview && !view.groups.length) {
    const { file, side, line } = strength.anchor
    summary.push(
      '**' +
        (badge ? '🏅 ' + badge : 'Worth keeping') +
        '** · ' +
        safe(strength.text) +
        ' · ' +
        fileLink(file, side, line, true),
    )
  } else if (badge) summary.push('🏅 **' + badge + '**')
  if (!view.groups.length && !illustrated && !scenario) {
    if (analysis.issue === 'Cross-file assessment unavailable') {
      summary.push('IRF could not verify the combined result. Retry with `/irf review`.')
    } else if (!analysis.examined.length || analysis.issue === 'Excluded invalid changed-line anchors') {
      if (!intent.scopeIssue && intent.gaps.includes(repair))
        summary.push('Link the proposal and tasks in the PR description.')
      if (analysis.issue === 'Excluded invalid changed-line anchors')
        summary.push(
          'The reviewer cited a line outside the submitted changes. IRF could not verify the assessment.',
        )
      else if (analysis.issue === 'Local endpoint failed or timed out')
        summary.push('IRF could not reach the reviewer. Retry with `/irf review`.')
      else summary.push('IRF could not verify the changes.')
    } else {
      summary.push('IRF found no high-impact issues in the changes it reviewed.')
    }
  }
  // The full inventory, evidence and gap list stay available to history and
  // policy. GitHub only needs the outcome and the most important actions.
  const failed = review.evidence.filter((e) => e.state === 'failed')
  const warnings: string[] = []
  if (failed.length) {
    warnings.push(`**[CI failed](${repo}/pull/${pr}/checks)** (${failed.length})`)
    const first = failed[0]
    rows.unshift(safe(first.criterion.slice(0, 100)) + ' — **failed**')
  }
  const critical = inventory.files.filter((f) => f.critical)
  if (critical.length) {
    rows.unshift(
      critical.length +
        ' protected ' +
        (critical.length === 1 ? 'file' : 'files') +
        ' to inspect · ' +
        safe(critical[0].path.slice(-120)),
    )
  }
  if (inventory.files.some((f) => f.outside)) warnings.push('Changes outside declared policy scope')
  if (view.groups.length > 1) warnings.push(view.groups.length + ' high-impact risks')
  if (intent.gaps.includes(repair) && !intent.scopeIssue) rows.push(repair)
  if (intent.provisional) rows.push('Provisional proposal · baseline unknown.')
  if (scope?.delivery === 'final') rows.push('Final delivery · whole-proposal verification pending.')
  // Show weakened or removed guarantees rather than copying the specification.
  const changed = delta.changes.find(
    ({ before, after }) =>
      before &&
      (!after ||
        lead(before) !== lead(after) ||
        changedScenarios(before.text, after.text).removed.length > 0),
  )
  if (changed?.before) {
    const { before, after, kind } = changed
    warnings.push('Existing guarantee changed')
    const regression = inventory.files.find(
      (f) => f.status === 'removed' && /(?:[._-](?:test|spec)|Test)\./i.test(f.path),
    )
    if (regression)
      rows.unshift(safe(regression.path.slice(-100)) + ' removed · human inspection outstanding')
    rows.unshift(
      '**' + kind + '** · Prior ' + guarantee(before, target) + (after ? ' → ' + guarantee(after, head) : ''),
      delta.warning ?? 'Rationale documented. Human acceptance pending.',
    )
  }
  if (warnings.length) summary.unshift(warnings.join(' · '))
  if (analysis.issue === 'Excluded invalid changed-line anchors')
    rows.push(...analysis.gaps.filter((g) => g.startsWith('Excluded ') || g.startsWith('Omitted ')).map(safe))
  const progress = fileProgress(analysis.included ?? analysis.examined.length, inventory.total)
  if (analysis.issue === 'Incomplete review passes')
    rows.push('Some changes or observations could not be assessed.')
  const unavailable = inventory.files.filter((f) => f.unavailable).length
  if (
    scenario ||
    illustrated ||
    analysis.issue === 'Cross-file assessment unavailable' ||
    analysis.issue === 'Incomplete review passes'
  ) {
    if (analysis.examined.length < inventory.total || analysis.gaps.length)
      rows.push(
        unavailable && inventory.total === inventory.files.length
          ? `Reviewed ${analysis.examined.length} of ${inventory.total - unavailable} available text patches across ${inventory.total} files.`
          : `Reviewed ${analysis.examined.length} of ${inventory.total} files. Some context was unavailable.`,
      )
  } else if (progress) summary.push(progress)
  if (unavailable) rows.push('Unavailable or partial patches excluded (' + unavailable + ').')
  const pending = review.evidence.filter(
    (e) => e.state === 'pending' || (e.state === 'unverified' && e.reason !== 'No trusted mapping'),
  )
  if (pending.length)
    rows.push(
      pending.length + ' linked ' + (pending.length === 1 ? 'check' : 'checks') + ' pending or unverified.',
    )
  else if (review.evidence.length && review.evidence.every((e) => e.reason === 'No trusted mapping'))
    rows.push('No linked CI checks.')
  const footer = (partial: boolean) =>
    [diff, partial && 'Incomplete analysis', 'IRF does not block merging.'].filter(Boolean).join(' · ')
  const limit = 2000
  const heading =
    marker +
    '\n' +
    (illustrated || scenario ? `<img align="right" width="82" alt="" src="${artwork}">\n\n` : '') +
    '### ' +
    title
  const details = (lines: string[]) =>
    lines.length
      ? '\n\n<details>\n<summary>Review details</summary>\n\n' + lines.join('  \n') + '\n\n</details>'
      : ''
  const render = (parts: string[], partial: boolean) => [heading, ...parts, footer(partial)].join('\n\n')
  let body = render(summary, gaps.length > 0) + details(rows)
  const truncated = body.length > limit
  if (truncated) {
    gaps.push('Comment size limit')
    const parts: string[] = []
    for (const part of summary) {
      if (render([...parts, part], true).length <= limit) parts.push(part)
    }
    body = render(parts, true)
    const kept: string[] = []
    for (const row of rows) {
      if (body.length + details([...kept, row]).length > limit) break
      kept.push(row)
    }
    body += details(kept)
  }
  return { body, view, gaps, truncated, score }
}
