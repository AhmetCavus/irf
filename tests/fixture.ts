import { createHmac, randomUUID } from 'node:crypto'
import { parsePolicy } from '../core/policy.ts'
import example from '../examples/observe.json' with { type: 'json' }
import { webhook } from '../server/services/webhook.ts'
import type { Job, Jobs, Pull } from '../server/services/jobs.ts'

export function fixture(policy = parsePolicy(example)) {
  const live: Pull = { head: 'a', target: 'b', ref: 'main', body: '', total: 1, status: 'ready' }
  const actor = { id: policy.operatorId, type: 'User' }
  const records = new Map<string, Job>()
  const jobs: Jobs = {
    async get(key) {
      return records.get(key) ?? null
    },
    async save(previous, job) {
      if ((records.get(job.key) ?? null) !== previous) return false
      records.set(job.key, job)
      return true
    },
  }
  const github = {
    async pull() {
      return { ...live }
    },
    async authorized() {
      return true
    },
  }
  const receive = webhook(policy, 'test', github, jobs)
  const payload = {
    action: 'created',
    repository: { id: policy.repositoryId, full_name: policy.repository },
    installation: { id: policy.installationId },
    sender: actor,
    issue: { number: 42, pull_request: {} },
    comment: { id: 1, user: actor, body: '/irf review' },
  }
  const send = (body: unknown = payload, event = 'issue_comment', delivery = randomUUID(), key = 'test') => {
    const raw = Buffer.from(JSON.stringify(body))
    return receive(raw, 'sha256=' + createHmac('sha256', key).update(raw).digest('hex'), event, delivery)
  }
  const job = () => [...records.values()][0]
  return { policy, live, jobs, github, payload, send, job }
}
