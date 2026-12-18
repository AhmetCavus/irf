import records from '../models/history.model.ts'
import type { History } from '../services/history.ts'
import { randomUUID } from 'node:crypto'
import reviews from '../models/review.model.ts'
import type { Job, Jobs } from '../services/jobs.ts'
import { jobKey } from '../services/jobs.ts'
import type { Policy } from '../../core/policy.ts'

export async function mongoJobs(policy: Policy) {
  const model = reviews.model
  await model.init()
  await model.collection.createIndex({ key: 1 }, { unique: true })
  await model.collection.createIndex({ expires: 1 }, { expireAfterSeconds: 0 })
  await records.model.collection.createIndex({ key: 1 }, { unique: true })
  await records.model.collection.createIndex({ expires: 1 }, { expireAfterSeconds: 0 })
  const versions = new WeakMap<Job, string>()
  const jobs: Jobs = {
    async get(key) {
      const row = await model.findOne({ key }).lean()
      if (!row) return null
      versions.set(row.job, row.version)
      return row.job
    },
    async save(previous, job) {
      const lastActivity = job.deliveries.at(-1)?.at ?? job.requestedAt
      const expires = new Date(lastActivity + policy.retentionDays * 86400000)
      const record = { key: job.key, version: randomUUID(), job, expires }
      if (previous) {
        const version = versions.get(previous)
        if (!version) throw new Error('Unknown review version')
        return (await model.updateOne({ key: job.key, version }, { $set: record })).matchedCount === 1
      }
      try {
        await model.create(record)
        return true
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 11000) return false
        throw error
      }
    },
  }
  return {
    ...jobs,
    async record(facts: History) {
      const expires = new Date(facts.created + policy.retentionDays * 86400000)
      await records.model.updateOne(
        { key: facts.key },
        { $setOnInsert: { key: facts.key, facts, expires } },
        { upsert: true },
      )
    },
    async next(now: number) {
      const prefix = jobKey(policy, 0).slice(0, -1)
      const row = await model
        .findOne({
          key: { $regex: '^' + prefix },
          'job.due': { $lte: now },
          'job.state': { $ne: 'idle' },
          $or: [{ 'job.lease': { $exists: false } }, { 'job.lease.until': { $lte: now } }],
        })
        .sort({ 'job.due': 1 })
        .lean()
      return row?.key
    },
  }
}
