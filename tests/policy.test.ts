import test from 'node:test'
import assert from 'node:assert/strict'
import example from '../examples/observe.json' with { type: 'json' }
import { parsePolicy } from '../core/policy.ts'

test('only an explicit Observe policy and loopback port or disabled inference are accepted', () => {
  assert.equal(parsePolicy(example).local?.port, 11434)
  assert.equal(parsePolicy({ ...example, local: null }).local, null)
  for (const change of [
    { mode: 'validate' },
    { operatorId: 0 },
    { repository: '*' },
    { local: { ...example.local, url: 'https://example.com' } },
    { fallback: true },
  ]) {
    assert.throws(() => parsePolicy({ ...example, ...change }))
  }
})
