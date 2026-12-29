import type { Progress } from '../../core/passes.ts'
import { randomUUID } from 'node:crypto'
import { digest, type Policy } from '../../core/policy.ts'

export type Pull = {
  head: string
  target: string
  ref: string
  body: string
  total: number
  status: 'ready' | 'closed' | 'draft' | 'fork'
}

export function identity(pull: Pull, policy: Policy) {
  return digest(['observe-v1', policy, pull])
}

export type Delivery = {
  id: string
  comment?: number
  at: number
  reason: 'unauthorized' | Pull['status'] | 'unchanged'
}

export type Job = {
  key: string
  pr: number
  generation: number
  head?: string
  revision: string
  state: 'queued' | 'refresh' | 'published' | 'idle'
  deliveries: Delivery[]
  due: number
  requestedAt: number
  attempt: number
  requestComment?: number
  commentId?: number
  publishedDigest?: string
  lease?: { token: string; until: number; progress?: Progress }
}

export interface Jobs {
  get(key: string): Promise<Job | null>
  save(previous: Job | null, next: Job): Promise<boolean>
}

export function jobKeyPrefix(policy: Policy) {
  return `${policy.installationId}:${policy.repositoryId}:`
}

export function jobKey(policy: Policy, pr: number) {
  return `${jobKeyPrefix(policy)}${pr}`
}

export async function transition(
  jobs: Jobs,
  key: string,
  change: (current: Job | null) => Promise<Job | null>,
) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await jobs.get(key)
    const next = await change(current)
    if (!next || (await jobs.save(current, next))) return next
  }
  throw new Error('Review state contention')
}

const leaseMs = 300000

export function claim(jobs: Jobs, key: string, now = Date.now()) {
  return transition(jobs, key, async (current) => {
    if (!current || current.state === 'idle' || current.due > now || (current.lease?.until ?? 0) > now)
      return null
    return { ...current, attempt: current.attempt + 1, lease: { token: randomUUID(), until: now + leaseMs } }
  })
}

// A newer generation can invalidate work without allowing overlapping publication.
export function owns(job: Job, current: Job | null, now = Date.now()) {
  return (
    current?.generation === job.generation &&
    current.lease !== undefined &&
    current.lease.token === job.lease?.token &&
    current.lease.until > now
  )
}

export function checkpoint(jobs: Jobs, job: Job, progress: Progress) {
  return transition(jobs, job.key, async (row) => {
    if (!row?.lease || !owns(job, row)) return null
    return { ...row, lease: { token: row.lease.token, until: Date.now() + leaseMs, progress } }
  })
}

export function release(jobs: Jobs, job: Job) {
  return transition(jobs, job.key, async (current) => {
    if (!current?.lease || current.lease.token !== job.lease?.token) return null
    const delay = Math.min(300000, 1000 * 2 ** Math.min(9, job.attempt))
    return {
      ...current,
      lease: undefined,
      due: current.generation === job.generation ? Date.now() + delay : current.due,
    }
  })
}
