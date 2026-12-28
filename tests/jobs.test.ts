import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fixture } from './fixture.ts'
import { claim, owns, release } from '../server/services/jobs.ts'

test('V-01 exact authenticated command is atomic and replay safe', async () => {
  const { job, send, payload, github } = fixture()
  assert.equal(await send(payload, 'issue_comment', randomUUID(), 'incorrect'), 401)
  assert.equal(await send(payload, 'push'), 204)
  assert.equal(await send({ ...payload, installation: { id: 999 } }), 403)
  assert.equal(await send({ ...payload, action: 'edited' }), 204)
  assert.equal(await send({ ...payload, comment: { ...payload.comment, body: '> /irf review' } }), 204)
  assert.equal(job(), undefined)
  const id = randomUUID()
  await Promise.all([send(payload, 'issue_comment', id), send(payload, 'issue_comment', id), send()])
  assert.equal(job().generation, 1)
  assert.equal(job().state, 'queued')
  assert.equal(job().deliveries.length, 1)
  github.authorized = async () => false
  await send({ ...payload, comment: { ...payload.comment, id: 2 } })
  assert.equal(job().deliveries.at(-1)?.reason, 'unauthorized')
  assert.equal(job().generation, 1)
})

test('draft, bot and revoked requester never queue', async () => {
  const { job, send, payload, github, live } = fixture()
  live.status = 'draft'
  await send()
  assert.equal(job().deliveries[0].reason, 'draft')
  live.status = 'ready'
  await send({
    ...payload,
    sender: { ...payload.sender, type: 'Bot' },
    comment: { ...payload.comment, id: 2 },
  })
  github.authorized = async () => false
  await send({ ...payload, comment: { ...payload.comment, id: 3 } })
  assert.deepEqual(
    job().deliveries.map((d) => d.reason),
    ['draft', 'unauthorized', 'unauthorized'],
  )
  assert.equal(job().state, 'idle')
})

test('V-06 latest live revision wins and a stale lease cannot overwrite recovery', async () => {
  const { live, send, job, jobs, payload } = fixture()
  await send()
  const key = job().key
  const first = await claim(jobs, key)
  assert.ok(first?.lease)
  assert.equal(await claim(jobs, key), null)
  const recovered = await claim(jobs, key, first.lease.until)
  assert.ok(recovered)
  await release(jobs, first)
  assert.equal(owns(first, job()), false)
  assert.ok(owns(recovered, job()))
  for (const [action, updates] of [
    ['synchronize', { head: 'c' }],
    ['synchronize', { head: 'd' }],
    ['edited', { body: 'new' }],
    ['closed', { status: 'closed' }],
    ['reopened', { status: 'ready' }],
  ] as const) {
    Object.assign(live, updates)
    await send({ ...payload, action, pull_request: { number: 42 } }, 'pull_request')
  }
  assert.equal(owns(recovered, job()), false)
  await release(jobs, recovered)
  assert.equal(job().generation, 6)
  assert.equal(job().state, 'refresh')
  await send({ ...payload, comment: { ...payload.comment, id: 2 } })
  assert.equal(job().state, 'queued')
})
