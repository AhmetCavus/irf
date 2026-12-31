import type { Inventory } from './inventory.ts'
import { digest, type Policy } from './policy.ts'

export const repair =
  'Supply exactly one Proposal: openspec/changes/CHANGE-NAME/proposal.md, Tasks: 1.1, 1.2, Delivery: partial (or final) and Evidence: JOB-NAME on separate PR body lines. Use unique IDs from tasks.md.'
export type Documents = Map<string, string>
export type Requirement = { path: string; title: string; line: number; text: string; scenarios: string[] }

export function declaration(body: string) {
  const values = (field: string) =>
    body.split(/\r?\n/).flatMap((line) => {
      const match = line.match(/^\s*(Proposal|Tasks|Delivery|Evidence):\s*(.*?)\s*$/i)
      return match?.[1].toLowerCase() === field ? [match[2]] : []
    })
  const one = (field: string) => {
    const matches = values(field)
    return matches.length === 1 ? matches[0] : ''
  }
  const path = one('proposal')
  const delivery = one('delivery')
  const tasks = one('tasks')
    .split(',')
    .map((t) => t.trim())
  const evidence = one('evidence')
    .split(',')
    .map((t) => t.trim())
  if (
    !/^openspec\/changes\/(?!archive\/)[a-zA-Z0-9][\w.-]*\/proposal\.md$/.test(path) ||
    !['partial', 'final'].includes(delivery) ||
    !tasks.every((t) => /^[\w.-]+$/.test(t)) ||
    !evidence.every(Boolean) ||
    new Set(tasks).size !== tasks.length
  )
    return null
  return {
    source: 'description' as const,
    path,
    root: path.slice(0, -'proposal.md'.length),
    tasks,
    delivery,
    evidence,
  }
}

type ChangeFile = Inventory['files'][number]
type Checklist =
  | { reason: string; root?: undefined }
  | { root: string; reason?: undefined; source: 'mention' | 'introduced' | 'checklist'; file?: ChangeFile }

// Only select a repository-relative directory. Never follow links or search
// other repositories for a matching change name.
function mentionedChanges(body: string) {
  const roots = new Set<string>()
  const paths =
    /(?:^|[\s(`"'\[])(?:\.\/)?(openspec\/changes\/(?!archive\/)[a-zA-Z0-9][\w.-]*?)(?:\/(?:proposal\.md)?)?(?=[\s)`"'\],;!?]|\.(?:\s|$)|$)/g
  for (const match of body.matchAll(paths)) {
    if (match[1] !== 'openspec/changes/archive') roots.add(match[1] + '/')
  }
  const names =
    /\b(?:proposal|openspec change)[ \t]+(?:`([a-z0-9][\w.-]*)`|([a-z0-9]+(?:-[a-z0-9]+)+)(?=[\s,;!?]|\.(?:\s|$)|$))/gi
  for (const match of body.matchAll(names)) {
    const name = match[1] ?? match[2]
    if (name !== 'archive') roots.add('openspec/changes/' + name + '/')
  }
  return roots
}

export function checklist(body: string, changes: Inventory): Checklist | undefined {
  if (/^\s*(Proposal|Tasks|Delivery|Evidence):/im.test(body)) return
  const mentioned = mentionedChanges(body)
  const candidates = new Set<string>()
  for (const file of changes.files) {
    const match = file.path.match(
      /^(openspec\/changes\/(?!archive\/)[a-zA-Z0-9][\w.-]*\/)(tasks|proposal)\.md$/,
    )
    if (match && (match[2] === 'tasks' || file.status === 'added')) candidates.add(match[1])
  }
  const roots = mentioned.size ? mentioned : candidates
  if (!roots.size) return
  if (roots.size > 1)
    return { reason: 'Multiple proposals found. Specify the intended scope in the PR description.' }
  if (changes.files.length !== changes.total)
    return { reason: 'The file list is incomplete. Specify the intended scope in the PR description.' }
  const [root] = roots
  const file = changes.files.find((f) => f.path === root + 'tasks.md')
  const proposal = changes.files.find((f) => f.path === root + 'proposal.md')
  if (proposal?.previous || proposal?.status === 'removed')
    return {
      reason: 'The proposal moved or was removed. Specify the current proposal in the PR description.',
    }
  if (
    file &&
    (file.unavailable || !file.patch || file.previous || !['added', 'modified'].includes(file.status))
  )
    return {
      reason: 'The task changes could not be verified. Specify the intended tasks in the PR description.',
    }
  const source = mentioned.size ? 'mention' : proposal?.status === 'added' ? 'introduced' : 'checklist'
  return { root, source, file }
}

function completedTasks(hint: Checklist | undefined, base: Documents, head: Documents) {
  if (!hint?.root) return
  const { root, source, file } = hint
  const path = root + 'proposal.md'
  const checklistPath = root + 'tasks.md'
  if (!head.get(path)?.trim() || (source === 'introduced' && base.has(path))) return
  const ids = new Set<string>()
  if (file?.patch) {
    const added = file.status === 'added'
    const after = head.get(checklistPath)
    if (!after) return
    if (added && base.has(checklistPath)) return
    const lines = file.patch.split(/\r?\n/)
    const additions = lines.filter((l) => l.startsWith('+')).map((l) => l.slice(1))
    if (
      added &&
      (lines.some((l) => l.startsWith('-')) ||
        additions.join('\n') !== after.replace(/\r\n/g, '\n').replace(/\n$/, ''))
    )
      return
    const removed = new Set(lines.filter((l) => l.startsWith('-')).map((l) => l.slice(1).trim()))
    const open = new Set(
      base
        .get(checklistPath)
        ?.split(/\r?\n/)
        .map((l) => l.trim()),
    )
    const current = new Set(after.split(/\r?\n/).map((l) => l.trim()))
    for (const line of additions) {
      const checked = line.trim()
      const match = checked.match(/^[-*] \[x\]\s+([\w.-]+)\s+.+$/i)
      if (!match) continue
      const unchecked = checked.replace(/\[x\]/i, '[ ]')
      if (!added && (!removed.has(unchecked) || !open.has(unchecked))) return
      if (!current.has(checked) || ids.has(match[1])) return
      ids.add(match[1])
    }
  }
  if (!ids.size && source === 'checklist') return
  return { source, path, root, tasks: [...ids], delivery: 'partial' as const, evidence: [] as string[] }
}

export function section(markdown: string, heading: string) {
  return (
    markdown
      .split(/^## /m)
      .slice(1)
      .find((block) => block.split('\n')[0].trim() === heading)
      ?.split('\n')
      .slice(1)
      .join('\n')
      .trim() ?? ''
  )
}

function snapshot(files: Documents, root: string, gaps: Set<string>) {
  const proposal = files.get(root + 'proposal.md')
  const tasks = new Map<string, string>()
  const requirements = new Map<string, Requirement>()
  const ordered = [...files].sort(([a], [b]) => a.localeCompare(b))
  if (proposal !== undefined) {
    for (const match of (files.get(root + 'tasks.md') ?? '').matchAll(
      /^\s*[-*] \[.\]\s+([\w.-]+)\s+(.+)$/gm,
    )) {
      if (tasks.has(match[1])) gaps.add(repair)
      tasks.set(match[1], match[2])
    }
    if (!proposal.trim()) gaps.add(repair)
  }
  // Apply the named proposal's deltas after the standing project requirements.
  for (const prefix of ['openspec/specs/', root + 'specs/']) {
    for (const [path, source] of ordered) {
      if (!path.startsWith(prefix) || !path.endsWith('/spec.md')) continue
      const capability = path.slice(prefix.length)
      const seen = new Set<string>()
      const lines = source.split(/\r?\n/)
      let mode = ''
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (line.startsWith('## ')) mode = line.slice(3).trim()
        if (mode === 'RENAMED Requirements' && line.startsWith('- FROM:')) {
          const names = [line, lines[i + 1] ?? ''].map((s) =>
            s.match(/### Requirement:\s*([^`]+)`?$/)?.[1]?.trim(),
          )
          const previous = requirements.get(capability + '#' + names[0])
          if (!previous || !names[1]) {
            gaps.add('Unresolved rename in ' + path)
            continue
          }
          requirements.delete(capability + '#' + names[0])
          requirements.set(capability + '#' + names[1], { ...previous, title: names[1], path, line: i + 2 })
        }
        const title = line.match(/^### Requirement:\s*(.+)$/)?.[1].trim()
        if (!title) continue
        const key = capability + '#' + title
        if (seen.has(key)) gaps.add('Ambiguous requirement in ' + path)
        seen.add(key)
        if (mode === 'REMOVED Requirements') {
          requirements.delete(key)
          continue
        }
        if (!['Requirements', 'ADDED Requirements', 'MODIFIED Requirements'].includes(mode))
          gaps.add('Unknown section in ' + path)
        let end = i + 1
        while (end < lines.length && !/^#{1,3} /.test(lines[end])) end++
        const text = lines
          .slice(i + 1, end)
          .join('\n')
          .trim()
        const scenarios = [...text.matchAll(/^#### Scenario:\s*(.+)$/gm)].map((m) => m[1].trim())
        if (!text || !scenarios.length) gaps.add('Missing description or scenarios in ' + path)
        requirements.set(key, { path, line: i + 1, title, text, scenarios })
      }
      if (!seen.size && !source.includes('## RENAMED Requirements'))
        gaps.add('Cannot resolve requirements in ' + path)
    }
  }
  return { proposal, tasks, requirements, digest: digest(ordered) }
}

export function resolve(body: string, base: Documents, head: Documents, policy: Policy, hint?: Checklist) {
  const scope = declaration(body) ?? completedTasks(hint, base, head) ?? null
  const gaps = new Set<string>()
  const scopeIssue =
    !scope && hint
      ? (hint.reason ??
        'Could not verify the proposal or task changes. Specify the intended scope in the PR description.')
      : undefined
  if (scopeIssue) gaps.add(scopeIssue)
  const baseline = snapshot(base, scope?.root ?? '', gaps)
  const candidate = snapshot(head, scope?.root ?? '', gaps)
  if (!scope || !candidate.proposal || scope.tasks.some((t) => !candidate.tasks.has(t))) gaps.add(repair)
  const deferred = [...candidate.tasks.keys()].filter((t) => !scope?.tasks.includes(t))
  const applicable = policy.bindings.filter(
    (b) => b.task === '*' || (!gaps.has(repair) && scope?.tasks.includes(b.task)),
  )
  const criteria = new Set<string>()
  for (const requirement of [...baseline.requirements.values(), ...candidate.requirements.values()]) {
    const code = requirement.title.split(/[:\s]/)[0]
    const binding = policy.bindings.find((b) => b.criterion === code)
    if (binding) {
      if (applicable.includes(binding)) criteria.add(code)
    } else {
      for (const scenario of requirement.scenarios) criteria.add(requirement.title + ' / ' + scenario)
    }
  }
  for (const binding of applicable) criteria.add(binding.criterion)
  for (const task of scope?.tasks ?? []) {
    if (!applicable.some((b) => b.task === task))
      gaps.add('Map acceptance criteria for task ' + task + ' in trusted policy.')
  }
  if (
    scope?.tasks.length &&
    ![...candidate.requirements.values()].some((r) => r.path.startsWith(scope.root)) &&
    !section(candidate.proposal ?? '', 'Acceptance')
  )
    gaps.add('Supply linked acceptance criteria or scenarios.')
  return {
    scope,
    scopeIssue,
    baseline,
    candidate,
    deferred,
    criteria: [...criteria],
    gaps: [...gaps],
    provisional: baseline.proposal === undefined && Boolean(candidate.proposal),
  }
}
export type Intent = ReturnType<typeof resolve>

// When the entire requirement pair is too large, retain changed scenarios
// together, including the previous text for a replacement or a removal.
export function changedScenarios(before = '', after = '') {
  const blocks = (text: string) =>
    text
      .split(/(?=^#### Scenario:)/m)
      .filter((s) => s.startsWith('#### Scenario:'))
      .map((s) => s.trim())
  const prior = new Set(blocks(before))
  const next = new Set(blocks(after))
  return {
    removed: [...prior].filter((item) => !next.has(item)),
    added: [...next].filter((item) => !prior.has(item)),
  }
}

export function evolution({ baseline, candidate }: Intent) {
  const keys = new Set([...baseline.requirements.keys(), ...candidate.requirements.keys()])
  const changes = []
  for (const key of keys) {
    const before = baseline.requirements.get(key)
    const after = candidate.requirements.get(key)
    if (before?.text === after?.text) continue
    const kind = !before ? 'added' : !after ? 'removed' : 'modified'
    changes.push({ kind, before, after })
  }
  const rationale = section(candidate.proposal ?? '', 'Rationale')
  const documented = Boolean(rationale && rationale !== section(baseline.proposal ?? '', 'Rationale'))
  return {
    changes,
    documented,
    warning:
      changes.length && !documented
        ? 'Missing rationale. Add a Rationale section to proposal.md explaining the changed guarantees.'
        : null,
  }
}
