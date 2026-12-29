import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { Policy } from '../../core/policy.ts'
import { identity, jobKey, transition, type Jobs, type Pull, type Job } from './jobs.ts'

const id = z.int().positive()
const actor = z.object({ id, type: z.string() })
const payload = z.object({
  action: z.string(),
  repository: z.object({ id, full_name: z.string() }),
  installation: z.object({ id }),
  sender: actor,
  issue: z.object({ number: id, pull_request: z.object({}) }).optional(),
  comment: z.object({ id, user: actor, body: z.string() }).optional(),
  pull_request: z.object({ number: id }).optional(),
})

export interface Live {
  pull(pr: number): Promise<Pull>
  authorized(pr: number, comment: number): Promise<boolean>
}

export function webhook(policy: Policy, secret: string, github: Live, jobs: Jobs) {
  if (!secret) throw new Error('Missing signing secret')
  return async (raw: Buffer, signature: string, event: string, delivery: string) => {
    const failure = verifyDelivery(secret, raw, signature, delivery)
    if (failure) return failure
    if (!['issue_comment', 'pull_request'].includes(event)) return 204
    return receive(policy, github, jobs, event, delivery, JSON.parse(raw.toString('utf8')))
  }
}

export function verifyDelivery(secret: string, raw: Buffer, signature: string, delivery: string) {
  const expected = createHmac('sha256', secret).update(raw).digest()
  if (
    !/^sha256=[a-f0-9]{64}$/.test(signature) ||
    !timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'))
  )
    return 401
  if (!/^[\da-f-]{32,40}$/i.test(delivery)) return 400
}

export async function receive(
  policy: Policy,
  github: Live,
  jobs: Jobs,
  event: string,
  delivery: string,
  body: unknown,
  progress?: (pr: number, outcome: 'queued' | 'rejected' | 'ignored') => void,
) {
  if (!['issue_comment', 'pull_request'].includes(event)) return 204
  const parsed = payload.safeParse(body)
  if (!parsed.success) return 204
  const { repository, installation, sender, issue, pull_request, comment, action } = parsed.data
  if (
    repository.id !== policy.repositoryId ||
    repository.full_name !== policy.repository ||
    installation.id !== policy.installationId
  )
    return 403

  const manual = event === 'issue_comment'
  if (manual && (action !== 'created' || comment?.body !== '/irf review' || !issue)) return 204
  if (
    !manual &&
    !['edited', 'synchronize', 'closed', 'reopened', 'converted_to_draft', 'ready_for_review'].includes(
      action,
    )
  )
    return 204
  const pr = manual ? issue?.number : pull_request?.number
  if (!pr) return 204
  const key = jobKey(policy, pr)
  const updated = await transition(jobs, key, async (current) => {
    if (!current && !manual) return null
    if (current?.deliveries.some((d) => d.id === delivery || (manual && d.comment === comment?.id)))
      return null
    const now = Date.now()
    const job: Job = current ?? {
      key,
      pr,
      generation: 0,
      revision: '',
      state: 'idle',
      deliveries: [],
      due: 0,
      requestedAt: 0,
      attempt: 0,
    }
    const deliveries = job.deliveries.filter((d) => d.at > now - policy.retentionDays * 86400000)
    const receipt = { id: delivery, at: now, comment: manual ? comment?.id : undefined }
    if (
      manual &&
      (!comment ||
        sender.type !== 'User' ||
        comment.user.type !== 'User' ||
        sender.id !== policy.operatorId ||
        comment.user.id !== sender.id ||
        !(await github.authorized(pr, comment.id)))
    ) {
      return { ...job, deliveries: [...deliveries, { ...receipt, reason: 'unauthorized' }] }
    }
    const live = await github.pull(pr)
    const revision = identity(live, policy)
    const same = revision === job.revision
    if (same && (!manual || job.state === 'queued')) {
      return { ...job, deliveries: [...deliveries, { ...receipt, reason: 'unchanged' }] }
    }
    const state =
      manual && live.status === 'ready'
        ? 'queued'
        : job.commentId || job.lease || job.state === 'queued' || job.state === 'refresh'
          ? 'refresh'
          : 'idle'
    return {
      ...job,
      head: live.head,
      revision,
      state,
      requestComment: state === 'queued' ? comment?.id : undefined,
      generation: job.generation + 1,
      lease: job.lease && { token: job.lease.token, until: job.lease.until },
      due: now,
      requestedAt: now,
      attempt: 0,
      deliveries: [...deliveries, { ...receipt, reason: live.status }],
    }
  })
  const reason = updated?.deliveries.at(-1)?.reason
  if (manual)
    progress?.(
      pr,
      reason === 'unauthorized'
        ? 'rejected'
        : reason === 'ready' && updated?.state === 'queued'
          ? 'queued'
          : 'ignored',
    )
  return 202
}
