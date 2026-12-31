import { inventory } from '../core/inventory.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve, declaration, repair, checklist, evolution } from '../core/specification.ts'
import { body, documents, policy, root, spec } from './payment.ts'

test('V-11 partial scope, standing constraints and provisional introduction', () => {
  const base = new Map([
    [
      'openspec/specs/ledger/spec.md',
      '## Requirements\n### Requirement: Journal\nSHALL preserve\n#### Scenario: failure\nKeep records',
    ],
  ])
  const intent = resolve(body, base, new Map([...base, ...documents]), policy)
  assert.ok(intent.provisional)
  assert.deepEqual(intent.deferred, ['1.3'])
  assert.deepEqual(intent.criteria, ['Journal / failure', 'R1', 'R2'])
  assert.deepEqual(intent.gaps, [])
  assert.deepEqual(declaration(body.replace('1.1, 1.2', '1.10, 1.1'))?.tasks, ['1.10', '1.1'])
})
test('V-02 V-03 missing, conflicting, traversal and unknown references need repair', () => {
  for (const input of [
    '',
    body + '\nProposal: ' + root + 'proposal.md',
    body.replace('safe-payment-retries', '..'),
    body.replace('1.2', '1.9'),
  ]) {
    assert.ok(resolve(input, documents, documents, policy).gaps.includes(repair))
  }
})

test('V-04 V-05 previous guarantee survives removal or revision, with separate rationale', () => {
  const text = documents.get(spec) ?? ''
  const head = new Map(documents).set(
    spec,
    text.replace(/### Requirement: R2[^]+?(?=### Requirement: R3)/, ''),
  )
  const removal = evolution(resolve(body, documents, head, policy))
  assert.equal(removal.changes[0].kind, 'removed')
  assert.match(removal.changes[0].before?.text ?? '', /prevent duplicate/)
  assert.match(removal.warning ?? '', /Missing rationale/)
  head.set(spec, text.replace('prevent duplicate charges', 'report errors').replace('R3', 'R4'))
  head.set(root + 'proposal.md', '## Rationale\nThe gateway owns deduplication.')
  const changed = evolution(resolve(body, documents, head, policy))
  assert.deepEqual(
    changed.changes.map((c) => c.kind),
    ['modified', 'removed', 'added'],
  )
  assert.equal(changed.documented, true)
})

test('a declaration wins and malformed fields cannot silently fall back to the checklist', () => {
  const changes = inventory([taskChange], 1, policy)
  assert.equal(checklist(body, changes), undefined)
  assert.equal(checklist('Proposal: incomplete', changes), undefined)
  assert.equal(checklist('Evidence: test', changes), undefined)
  assert.equal(
    resolve(body, documents, documents, policy, checklist('', changes)).scope?.source,
    'description',
  )
})

const taskChange = {
  path: root + 'tasks.md',
  status: 'modified',
  changes: 2,
  patch: '@@ -1 +1 @@\n-- [ ] 1.1 Retry\n+- [x] 1.1 Retry',
}

test('incomplete diffs, changed wording, archived, renamed or ambiguous checklists require explicit scope', () => {
  const completed = new Map(documents).set(root + 'tasks.md', '- [x] 1.1 Retry')
  for (const rows of [
    [{ ...taskChange, changes: 3 }],
    [{ ...taskChange, patch: taskChange.patch.replace('1.1 Retry', '1.1 Edit') }],
    [{ ...taskChange, path: root.replace('changes/', 'changes/archive/true/') + 'tasks.md' }],
    [{ ...taskChange, previous: 'other/tasks.md' }],
    [taskChange, { ...taskChange, path: 'openspec/changes/other/tasks.md' }],
  ]) {
    const hint = checklist('', inventory(rows, rows.length, policy))
    const result = resolve('', documents, completed, policy, hint)
    assert.equal(result.scope, null)
    assert.ok(result.gaps.includes(repair))
  }
  const hint = checklist('', inventory([taskChange], 1, policy))
  assert.equal(resolve('', documents, documents, policy, hint).scope, null)
  assert.equal(resolve('', completed, completed, policy, hint).scope, null)
  completed.delete(root + 'proposal.md')
  assert.equal(resolve('', documents, completed, policy, hint).scope, null)
})

function addedFile(path: string, text: string) {
  const lines = text.trimEnd().split('\n')
  return {
    path,
    status: 'added',
    changes: lines.length,
    patch: '@@ -0,0 +1,' + lines.length + ' @@\n' + lines.map((l) => '+' + l).join('\n'),
  }
}

const freshTasks = '# Tasks\n\n- [x] 1.1 Retry\n- [X] 1.2 Preserve keys\n- [ ] 1.3 Reconcile\n'
const freshDocs = new Map(documents).set(root + 'tasks.md', freshTasks)
const newTasks = addedFile(root + 'tasks.md', freshTasks)
const newProposal = addedFile(root + 'proposal.md', documents.get(root + 'proposal.md')!)

test('a PR may introduce a proposal and an already checked checklist without declaring fields', () => {
  const changes = inventory([newProposal, newTasks], 2, policy)
  for (const description of [
    '',
    'Implements the proposal `openspec/changes/safe-payment-retries`.',
    'See [the proposal](./' + root + 'proposal.md).',
    'Implements proposal `safe-payment-retries`.',
    'Implements the proposal safe-payment-retries.',
    'Implements OpenSpec change `safe-payment-retries`.',
  ]) {
    const hint = checklist(description, changes)
    const intent = resolve(description, new Map(), freshDocs, policy, hint)
    assert.equal(hint?.root, root)
    assert.equal(intent.scope?.source, description ? 'mention' : 'introduced')
    assert.deepEqual(intent.scope?.tasks, ['1.1', '1.2'])
    assert.equal(intent.scope?.delivery, 'partial')
    assert.deepEqual(intent.deferred, ['1.3'])
    assert.ok(intent.provisional)
    assert.deepEqual(intent.gaps, [])
  }
})

test('a new checklist on an existing proposal needs no previous unchecked lines', () => {
  const baseline = new Map(documents)
  baseline.delete(root + 'tasks.md')
  const hint = checklist('', inventory([newTasks], 1, policy))
  const intent = resolve('', baseline, freshDocs, policy, hint)
  assert.equal(intent.scope?.source, 'checklist')
  assert.deepEqual(intent.scope?.tasks, ['1.1', '1.2'])
  assert.deepEqual(intent.gaps, [])
})

test('an unambiguous prose reference selects its own checklist and never imports old completions', () => {
  const extra = { ...newTasks, path: 'openspec/changes/other/tasks.md' }
  const changes = inventory([newTasks, extra], 2, policy)
  const description = 'Implements ' + root + 'proposal.md. See also `' + root + '`.'
  assert.deepEqual(
    resolve(description, new Map(), freshDocs, policy, checklist(description, changes)).scope?.tasks,
    ['1.1', '1.2'],
  )
  const noChecklist = inventory([extra], 1, policy)
  const objective = resolve(description, freshDocs, freshDocs, policy, checklist(description, noChecklist))
  assert.equal(objective.scope?.root, root)
  assert.deepEqual(objective.scope?.tasks, [])
  assert.deepEqual(objective.deferred, ['1.1', '1.2', '1.3'])
  assert.equal(checklist(description + ' And openspec/changes/other.', changes)?.root, undefined)
  assert.equal(checklist('', changes)?.root, undefined)
  assert.equal(checklist('Tasks: 1.1\n' + description, changes), undefined)
})

test('a unique newly added proposal can identify the objective without inventing task IDs', () => {
  const hint = checklist('', inventory([newProposal], 1, policy))
  const head = new Map([[newProposal.path, documents.get(newProposal.path)!]])
  const intent = resolve('', new Map(), head, policy, hint)
  assert.equal(intent.scope?.source, 'introduced')
  assert.deepEqual(intent.scope?.tasks, [])
  assert.deepEqual(intent.gaps, [])
  assert.equal(resolve('', head, head, policy, hint).scope, null)
})

test('new scope hints reject partial patches, conflicting revisions, renamed files and unsafe paths', () => {
  const infer = (row: typeof newTasks, base = new Map<string, string>(), head = freshDocs, total = 1) =>
    resolve('', base, head, policy, checklist('', inventory([row], total, policy))).scope
  assert.equal(infer(newTasks, documents), null)
  assert.equal(infer(newTasks, new Map(), documents), null)
  assert.equal(infer(newTasks, new Map(), freshDocs, 2), null)
  assert.equal(infer({ ...newTasks, changes: 99 }), null)
  assert.equal(infer({ ...newTasks, patch: newTasks.patch.replace('Retry', 'Change') }), null)
  const duplicate = freshTasks + '- [x] 1.1 Retry again\n'
  assert.equal(
    infer(addedFile(newTasks.path, duplicate), new Map(), new Map(freshDocs).set(newTasks.path, duplicate)),
    null,
  )
  const noProposal = new Map(freshDocs)
  noProposal.delete(newProposal.path)
  assert.equal(infer(newTasks, new Map(), noProposal), null)
  for (const text of [
    'https://example.com/' + root,
    '../' + root,
    root + '../other',
    'openspec/changes/archive/prior/proposal.md',
    'openspec/changes/../proposal.md',
  ]) {
    assert.equal(checklist(text, inventory([], 0, policy))?.root, undefined)
  }
})
