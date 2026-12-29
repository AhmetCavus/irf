import { randomUUID } from 'node:crypto'
import type { Policy } from '../../core/policy.ts'
import records from '../models/history.model.ts'
import reviews from '../models/review.model.ts'
import type { History } from '../services/history.ts'
import { jobKeyPrefix, type Job, type Jobs } from '../services/jobs.ts'

export function jobRepository(policy: Policy) {
  const prefix = jobKeyPrefix(policy)
  const versions = new WeakMap<Job, string>()
  const jobs: Jobs = {
    async get(key) {
      const row = await reviews.findOne({ key })
      if (!row) return null
      versions.set(row.job, row.version)
      return row.job
    },
    async save(previous, job) {
      const lastActivity = job.deliveries.at(-1)?.at ?? job.requestedAt
      const expires = new Date(lastActivity + policy.retentionDays * 86400000)
      const record = { key: job.key, version: randomUUID(), job, expires }
      if (!previous) return reviews.insertIfAbsent(record)
      const version = versions.get(previous)
      if (!version) throw new Error('Unknown review version')
      return reviews.updateIf({ key: job.key, version }, record)
    },
  }
  return {
    ...jobs,
    async previous(pr: number, head: string, basis: string) {
      const row = await records.findOne(
        {
          'facts.installation': policy.installationId,
          'facts.repository': policy.repositoryId,
          'facts.pr': pr,
          'facts.head': { ne: head },
          'facts.scoreBasis': basis,
        },
        { sort: { field: 'facts.created', direction: 'desc' } },
      )
      return row && row.expires.getTime() > Date.now() ? row.facts.score?.total : undefined
    },
    async record(facts: History) {
      const expires = new Date(facts.created + policy.retentionDays * 86400000)
      await records.insertIfAbsent({ key: facts.key, facts, expires })
    },
    async next(now: number) {
      const row = await reviews.findOne(
        {
          key: { startsWith: prefix },
          'job.due': { lte: now },
          'job.state': { ne: 'idle' },
        },
        {
          anyOf: [{ 'job.lease.until': { exists: false } }, { 'job.lease.until': { lte: now } }],
          sort: { field: 'job.due', direction: 'asc' },
        },
      )
      return row?.key
    },
  }
}
