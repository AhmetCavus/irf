import { progress } from '../../core/passes.ts'
import type { Job } from '../services/jobs.ts'
import type { History } from '../services/history.ts'
import { analysisIssue } from '../../core/analysis.ts'
import { randomUUID } from 'node:crypto'
import events from '../models/activity.model.ts'
import history from '../models/history.model.ts'
import reviews from '../models/review.model.ts'
import { retained, activity, viewRequest, type RecordActivity } from '../services/activity.ts'
import type { Onboarding } from '../services/onboarding.ts'
import { SetupError } from './github-app.ts'

export const recordActivity: RecordActivity = async (event, days) => {
  await events.insertIfAbsent({ key: randomUUID(), ...retained(event, days) })
}

const size = 10
export async function view(setup: Onboarding, body: unknown) {
  const input = viewRequest.safeParse(body)
  if (!input.success) throw new SetupError('Choose a valid view or filter.')
  const { page, filter, offset, search } = input.data
  const status = setup.status()
  const account = setup.configuration()?.account
  if (!account || page === 'Settings') return { status }
  const installation = account.installationId
  const entries = account.repositories.filter((r) => r.name.toLowerCase().includes(search.toLowerCase()))
  const names = new Map(entries.map((r) => [r.id, r.name]))
  const ids = [...names.keys()]
  const expires = { $gt: new Date() }
  const scope = { installation, expires, repository: { $in: search ? ids : [...ids, null] } }
  const facts = { 'facts.installation': installation, 'facts.repository': { $in: ids }, expires }
  const pending = {
    key: { $in: ids.map((id) => new RegExp('^' + installation + ':' + id + ':')) },
    'job.state': { $in: ['queued', 'refresh'] },
    expires,
  }
  const name = (id?: number) => (id ? names.get(id) : undefined)
  const pendingItem = ({ key, job }: { key: string; job: Job }) => ({
    name: name(Number(key.split(':')[1])),
    pr: job.pr,
    head: job.head,
    at: job.requestedAt,
    state: job.state,
    attempt: job.attempt,
    progress:
      job.lease && job.lease.until > Date.now() ? progress.safeParse(job.lease.progress).data : undefined,
  })
  const report = (f: History) => ({
    name: name(f.repository),
    pr: f.pr,
    head: f.head,
    at: f.created,
    comment: f.commentId,
    score: f.score,
    serious: f.groups?.some((group) => group.severity === 'high'),
    total: f.total,
    examined: f.examined,
    gaps: f.gaps,
    issue: analysisIssue.safeParse(f.issue).data,
    truncated: f.truncated,
    state: f.gaps || f.examined < f.total || f.truncated ? 'incomplete' : 'published',
  })
  if (page === 'Repositories') {
    const matching = entries.filter((entry) => {
      const available = entry.access === 'available' && !setup.blocked(entry.id)
      return (
        filter === 'all' ||
        (filter === 'unavailable' ? !available : available && entry.enabled === (filter === 'enabled'))
      )
    })
    const items = matching.slice(offset, offset + size)
    const latest = await history.model.aggregate<{ _id: number; last: number }>([
      { $match: { ...facts, 'facts.repository': { $in: items.map((r) => r.id) } } },
      { $group: { _id: '$facts.repository', last: { $max: '$facts.created' } } },
    ])
    return {
      status,
      more: offset + size < matching.length,
      items: items.map((r) => ({
        ...r,
        problem: setup.blocked(r.id),
        last: latest.find((v) => v._id === r.id)?.last,
      })),
    }
  }
  if (page === 'Reviews') {
    if (filter === 'pending') {
      const rows = await reviews.model
        .find(pending)
        .sort({ 'job.requestedAt': -1, key: 1 })
        .skip(offset)
        .limit(size + 1)
        .lean()
      return {
        status,
        more: rows.length > size,
        items: rows.slice(0, size).map(pendingItem),
      }
    }
    const rows = await history.model
      .find(facts)
      .sort({ 'facts.created': -1, key: 1 })
      .skip(offset)
      .limit(size + 1)
      .lean()
    return {
      status,
      more: rows.length > size,
      items: rows.slice(0, size).map(({ facts }) => report(facts)),
    }
  }
  const last = await events.model
    .findOne({ ...scope, kind: 'delivery', outcome: { $in: ['received', 'ignored'] } })
    .sort({ at: -1 })
    .lean()
  if (page === 'Connection') return { status, last: last?.at }
  const dashboard = page === 'Dashboard'
  const limit = dashboard ? 5 : size
  const rows = await events.model
    .find(filter === 'all' ? scope : { ...scope, kind: filter })
    .sort({ at: -1, key: 1 })
    .skip(offset)
    .limit(limit + 1)
    .lean()
  const items = rows.slice(0, limit).map((row) => ({ ...activity.parse(row), name: name(row.repository) }))
  if (!dashboard) return { status, items, more: rows.length > limit }
  const [active, latest, waiting, reports, failures] = await Promise.all([
    reviews.model
      .findOne({
        ...pending,
        'job.lease.until': { $gt: Date.now() },
        'job.lease.progress': { $exists: true },
      })
      .lean(),
    history.model.findOne(facts).sort({ 'facts.created': -1, key: 1 }).lean(),
    reviews.model.countDocuments(pending),
    history.model.countDocuments(facts),
    events.model.countDocuments({
      ...scope,
      at: { $gte: Date.now() - 86400000 },
      outcome: { $in: ['failed', 'rejected', 'retry', 'access removed'] },
    }),
  ])
  return {
    status,
    items,
    last: last?.at,
    waiting,
    reports,
    failures,
    active: active ? pendingItem(active) : undefined,
    latestReview: latest && report(latest.facts),
  }
}
