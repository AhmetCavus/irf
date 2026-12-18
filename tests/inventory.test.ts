import test from 'node:test'
import assert from 'node:assert/strict'
import { inventory } from '../core/inventory.ts'
import { policy } from './payment.ts'

test('V-09 count mismatch, rename away from protected directory, truncated and missing patches', () => {
  const result = inventory(
    [
      {
        path: 'elsewhere',
        previous: 'migrations/old',
        status: 'renamed',
        changes: 2,
        patch: '@@ -2 +3 @@\n-old\n+new',
      },
      { path: 'binary', status: 'added', changes: 0 },
      { path: 'cut', status: 'removed', changes: 3, patch: '@@ -1 +0 @@\n-removed' },
    ],
    4,
    policy,
  )
  assert.ok(result.files[0].critical)
  assert.deepEqual([...result.files[0].lines], ['base:2', 'head:3'])
  assert.equal(result.gaps.length, 3)
  assert.ok(result.files.every((f) => f.mandatory))
})
