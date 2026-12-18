import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve, declaration, repair } from '../core/specification.ts'
import { body, documents, policy, root, spec } from './payment.ts'
import { evolution } from '../core/specification.ts'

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
