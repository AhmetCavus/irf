import type { Analysis } from './analysis.ts'
import type { Evidence } from './evidence.ts'
import { focus } from './focus.ts'
import type { Inventory } from './inventory.ts'
import { evolution, type Intent, type Requirement } from './specification.ts'

export const marker = '<!-- irf-observe-v1 -->'
export const refresh =
  marker +
  '\n## IRF · Observe · Refresh needed\nInputs changed. Request `/irf review` on the ready PR. No IRF merge condition.'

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

export function compose(review: Review) {
  const { inventory, analysis, intent, head, base, target, pr } = review
  const { scope } = intent
  const view = focus(inventory, analysis)
  const delta = evolution(intent)
  const gaps = [...review.gaps, ...intent.gaps, ...inventory.gaps, ...analysis.gaps]
  const repo = 'https://github.com/' + review.repository
  const diff = `[Full diff](${repo}/pull/${pr}/files)`
  const link = (path: string, sha: string, line?: number) =>
    `[${safe(path)}${line ? ':' + line : ''}](${repo}/blob/${sha}/${urlPath(path)}${line ? '#L' + line : ''})`
  const fileLink = (index: number, side?: string, line?: number) => {
    const f = inventory.files[index]
    const left = side === 'base' || f.status === 'removed'
    return link(left ? (f.previous ?? f.path) : f.path, left ? base : head, line)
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
  const lead = view.groups[0]
  const rows = [
    marker,
    '## IRF · Observe · ' + (gaps.length ? 'Incomplete analysis' : 'Assisted review'),
    `Head ${head} · target ${target} · ${diff} · No IRF merge condition`,
    '',
    lead
      ? safe(lead.observation + ' ' + lead.impact)
      : `${inventory.files.length} paths inventoried. Behaviour and impact remain unverified.`,
    '### Proposal and scope',
  ]
  if (scope)
    rows.push(
      `${link(scope.path, head)} · ${scope.delivery} · tasks ${safe(scope.tasks.join(', '))}`,
      'Deferred tasks — ' + (safe(intent.deferred.join(', ')) || 'none identified'),
    )
  if (scope) rows.push('Expected evidence — ' + safe(scope.evidence.join(', ')))
  if (intent.provisional)
    rows.push('Provisional proposal. Existing project constraints still apply. Baseline compliance unknown.')
  if (scope?.delivery === 'final')
    rows.push('Final delivery requested — whole-proposal verification pending.')
  if (delta.changes.length) {
    rows.push('### Specification changes', delta.warning ?? 'Rationale documented. Human acceptance pending.')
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
  rows.push('### Deterministic evidence')
  if (!review.evidence.length) rows.push('No resolved criteria. Evidence unverified.')
  for (const e of review.evidence) {
    const source = 'producer' in e ? ` · App ${e.producer} · workflow ${e.workflow} · ${safe(e.job)}` : ''
    const run =
      'run' in e && e.run
        ? ` · [attempt ${e.attempt}](${repo}/actions/runs/${e.run}/attempts/${e.attempt})`
        : ''
    rows.push(`- ${safe(e.criterion)} — **${e.state}** (${safe(e.reason)})${source}${run}`)
  }
  rows.push('### Advisory findings')
  for (const g of view.groups) {
    const anchors = g.anchors.map((a) => fileLink(a.file, a.side, a.line)).join(' · ')
    rows.push(`- **${g.severity}** ${anchors} — ${safe(g.observation + ' ' + g.impact + ' ' + g.inspect)}`)
  }
  if (!view.groups.length) rows.push('No grounded findings available.')
  for (const pair of view.related)
    rows.push(
      '- Inspect implementation and regression coverage together — ' +
        pair.map((i) => fileLink(i)).join(' · '),
    )
  rows.push(
    '### Coverage',
    `${inventory.files.length}/${inventory.total} paths inventoried · ${analysis.examined.length} sent in a validated review · ` +
      (view.bypass ? 'single file, selection bypassed · ' + diff : `${view.selected.size} in focus`),
  )
  for (const gap of gaps) rows.push('- Gap — ' + safe(gap))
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
  rows.push('', diff + ' · Human review required. Retry with `/irf review`.')
  let body = rows.join('\n')
  const truncated = body.length > 64000
  if (truncated) {
    gaps.push('Comment size limit')
    body =
      refresh.replace('Refresh needed', 'Incomplete analysis') +
      '\nComment size limit. Some items omitted. ' +
      diff +
      '\n' +
      rows
        .slice(2)
        .join('\n')
        .slice(0, 62500)
        .replace(/\n[^\n]*$/, '')
  }
  return { body, view, gaps, truncated }
}
