import test from 'node:test'
import assert from 'node:assert/strict'
import { evidence, type Run } from '../core/evidence.ts'
import { policy } from './payment.ts'

const rule = policy.bindings[0]
const job = {
  id: 501,
  name: rule.job,
  producerId: rule.producerId,
  head: 'a',
  attempt: 1,
  status: 'completed',
  conclusion: 'success',
}
const run: Run = {
  id: 50,
  workflowId: rule.workflowId,
  path: rule.workflowPath,
  blob: rule.workflowBlob,
  attempt: 1,
  head: 'a',
  status: 'completed',
  jobs: [job],
}
test('V-12 V-13 only a trusted current attempt counts', () => {
  const result = (...runs: Run[]) => evidence(['R1'], policy, 'a', runs)[0].state
  assert.equal(result(run), 'verified')
  for (const changed of [
    { head: 'old' },
    { blob: 'changed' },
    { path: 'other' },
    { workflowId: 3 },
    { jobs: [job, job] },
    { jobs: [{ ...job, producerId: 7 }] },
    { jobs: [{ ...job, head: 'old' }] },
  ])
    assert.equal(result({ ...run, ...changed }), 'unverified')
  assert.equal(result(run, { ...run, attempt: 2 }), 'unverified')
  assert.equal(result(run, { ...run, id: 51, status: 'queued', jobs: [] }), 'pending')
  assert.equal(result({ ...run, jobs: [{ ...job, conclusion: 'failure' }] }), 'failed')
})
