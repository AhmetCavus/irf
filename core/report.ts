import type { Analysis } from './analysis.ts'
import type { Evidence } from './evidence.ts'
import { evaluate, achievement, rubric, type Score } from './score.ts'
import { focus } from './focus.ts'
import type { Inventory } from './inventory.ts'
import { evolution, repair, type Intent, type Requirement } from './specification.ts'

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
  const link = (path: string, sha: string, line?: number, label = path) =>
    `[${safe(label)}${line ? ':' + line : ''}](${repo}/blob/${sha}/${urlPath(path)}${line ? '#L' + line : ''})`
  const fileLink = (index: number, side?: string, line?: number, short = false) => {
    const f = inventory.files[index]
    const left = side === 'base' || f.status === 'removed'
    const path = left ? (f.previous ?? f.path) : f.path
    return link(path, left ? base : head, line, short ? path.split('/').at(-1)?.slice(-80) : path)
  }
  const guarantee = (r: Requirement, sha: string) =>
    safe(
      r.title +
        ' — ' +
        r.text
          .split(/^#### /m)[0]
          .trim()
          .slice(0, 240),
    ) +
    ' ' +
    link(r.path, sha, r.line)
  const summary: string[] = []
  const rows: string[] = []
  const { overview, comparison, strength, challenge } = analysis
  const illustrated = Boolean(challenge && overview)
  if (scope?.source === 'checklist' && !intent.gaps.includes(repair)) {
    const tasks = scope.tasks.slice(0, 6).join(', ') + (scope.tasks.length > 6 ? ' …' : '')
    summary.push(
      'Detected from ' +
        link(scope.root + 'tasks.md', head, undefined, scope.root.split('/')[2] + '/tasks.md') +
        ' · ' +
        safe(tasks) +
        ' · Partial review',
    )
  }
  if (intent.scopeIssue) summary.push(intent.scopeIssue)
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
    rows.push(
      '',
      'The reviewer rates the declared scope, design and reliability from broken (0) to strong (100) in steps of 25. A high-impact risk caps reliability at 50. Only passed and failed trusted criteria count toward test confidence. Unrated categories carry no weight.',
      '',
    )
    if (previous !== undefined)
      rows.push(
        'Compared with the last scored revision with matching scope and evidence. A change in score does not confirm a fix.',
        '',
      )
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
  for (const [i, finding] of view.groups.entries()) {
    const { observation, impact, inspect, anchors } = finding
    const first = anchors[0]
    const source = fileLink(first.file, first.side, first.line, true)
    const text = `**${safe(impact)}**  \n${illustrated ? 'Try this · ' : ''}${safe(inspect)}`
    if (i < 2) summary.push(`${text} · ${source}`)
    else rows.push(text, '')
    const sources = anchors.map((a) => fileLink(a.file, a.side, a.line)).join(' · ')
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
    else if (!score) summary.push('There is too little evidence to score the full scope.')
    else if (score.limited) summary.push('Limited CI evidence · Missing checks carry no penalty.')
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
  if (!view.groups.length && !illustrated) {
    if (!analysis.examined.length || analysis.issue === 'Excluded invalid changed-line anchors') {
      if (!intent.scopeIssue && intent.gaps.includes(repair))
        summary.push('Link the proposal and tasks in the PR description.')
      if (analysis.issue === 'Excluded invalid changed-line anchors')
        summary.push(
          'The reviewer cited a line outside the submitted changes. IRF could not verify the assessment.',
        )
      else summary.push('IRF could not verify the changes.')
    } else {
      summary.push('IRF found no high-impact issues in the changes it reviewed.')
    }
  }
  const failed = review.evidence.filter((e) => e.state === 'failed').length
  if (failed)
    summary.push(
      `**CI failed** for ${failed} ${failed === 1 ? 'criterion' : 'criteria'}. See the check results below.`,
    )
  const extra = view.groups.length - 2
  if (extra > 0)
    summary.push(`${extra} more high-impact finding${extra === 1 ? '' : 's'} in the details below.`)

  rows.push(
    '#### Files and coverage',
    '',
    `${inventory.files.length}/${inventory.total} paths inventoried · ${analysis.examined.length} sent in a validated review · ` +
      (view.bypass ? 'single file, selection bypassed' : `${view.selected.size} in focus`),
    '',
  )
  for (const f of [...inventory.files].sort((a, b) => Number(b.mandatory) - Number(a.mandatory))) {
    const tags = [
      f.status,
      f.critical && 'protected · human inspection outstanding',
      f.governance && 'specification or policy',
      f.outside && 'outside declared policy scope',
      f.unavailable && 'patch unavailable',
      !analysis.examined.includes(f.index) && 'unexamined',
      !view.bypass && (view.selected.has(f.index) ? 'focus' : 'supporting'),
    ]
    rows.push(
      `- ${f.previous ? link(f.previous, base) + ' → ' : ''}${fileLink(f.index)} · ${tags.filter(Boolean).join(' · ')}`,
    )
  }

  for (const pair of view.related)
    rows.push('- Review together · ' + pair.map((i) => fileLink(i)).join(' · '))
  if (gaps.length) {
    rows.push('', '#### Review limits', '')
    for (const gap of new Set(gaps)) rows.push('- ' + safe(gap))
  }
  if (scope || intent.provisional) rows.push('', '#### Proposal and scope', '')
  if (scope)
    rows.push(
      `${link(scope.path, head)} · ${scope.delivery} · tasks ${safe(scope.tasks.join(', '))}`,
      'Deferred tasks — ' + (safe(intent.deferred.join(', ')) || 'none identified'),
    )
  if (scope?.evidence.length) rows.push('Expected evidence — ' + safe(scope.evidence.join(', ')))
  if (intent.provisional)
    rows.push('Provisional proposal. Existing project constraints still apply. Baseline compliance unknown.')
  if (scope?.delivery === 'final')
    rows.push('Final delivery requested — whole-proposal verification pending.')
  if (delta.changes.length) {
    rows.push(
      '',
      '#### Specification changes',
      '',
      delta.warning ?? 'Rationale documented. Human acceptance pending.',
    )
    for (const { kind, before, after } of delta.changes)
      rows.push(
        '- **' +
          kind +
          '** ' +
          [before && 'Prior ' + guarantee(before, target), after && 'Candidate ' + guarantee(after, head)]
            .filter(Boolean)
            .join(' → '),
      )
  }
  rows.push('', '#### CI evidence', '')
  if (!review.evidence.length) rows.push('No criteria could be verified.')
  const unmapped: string[] = []
  for (const e of review.evidence) {
    if (e.reason === 'No trusted mapping' && e.state === 'unverified') {
      unmapped.push(safe(e.criterion))
      continue
    }
    const source = 'producer' in e ? ` · App ${e.producer} · workflow ${e.workflow} · ${safe(e.job)}` : ''
    const run =
      'run' in e && e.run
        ? ` · [attempt ${e.attempt}](${repo}/actions/runs/${e.run}/attempts/${e.attempt})`
        : ''
    rows.push(`- ${safe(e.criterion)} — **${e.state}** (${safe(e.reason)})${source}${run}`)
  }
  if (unmapped.length) {
    rows.push(
      '',
      `${unmapped.length} ${unmapped.length === 1 ? 'criterion has' : 'criteria have'} no linked CI check.`,
      '',
    )
    for (const criterion of unmapped) rows.push('- ' + criterion)
  }
  rows.push('', `Reviewed head \`${head}\` against \`${target}\`.`, '', 'Retry with `/irf review`.')
  const progress = fileProgress(analysis.included ?? analysis.examined.length, inventory.total)
  if (progress) (illustrated ? rows : summary).push(progress)
  const maxLength = 64000
  const heading = (partial: boolean) =>
    [
      marker +
        '\n' +
        (illustrated ? `<img align="right" width="116" alt="" src="${artwork}">\n\n` : '') +
        '### ' +
        title,
      ...summary,
      [diff, partial && 'Incomplete analysis', 'IRF does not block merging.'].filter(Boolean).join(' · '),
      '<details>\n<summary>Review details</summary>',
    ].join('\n\n')
  const close = '\n\n</details>'
  let body = heading(gaps.length > 0) + '\n\n' + rows.join('\n') + close
  const truncated = body.length > maxLength
  if (truncated) {
    gaps.push('Comment size limit')
    body = heading(true) + '\n\nSome details exceeded the comment size limit. See the full diff.\n'
    for (const row of rows) {
      if (body.length + row.length + 1 + close.length > maxLength) break
      body += '\n' + row
    }
    body += close
  }
  return { body, view, gaps, truncated, score }
}
