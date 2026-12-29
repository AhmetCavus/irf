import type { assessmentCache } from './assessments.ts'
import { scoringVersion } from '../../core/score.ts'
import type { ReviewStage } from './activity.ts'
import { history, scoreBasis, type History } from './history.ts'
import { referencePaths, reviewPull } from '../../core/scorecard.ts'
import type { Generate } from '../../core/analysis.ts'
import { evidence } from '../../core/evidence.ts'
import { inventory } from '../../core/inventory.ts'
import { digest, type Policy } from '../../core/policy.ts'
import { compose, refresh, type Review } from '../../core/report.ts'
import { checklist, declaration, resolve } from '../../core/specification.ts'
import type { githubRepository } from '../repositories/github.ts'
import {
  checkpoint,
  claim,
  identity,
  owns,
  release,
  transition,
  type Job,
  type Jobs,
  type Pull,
} from './jobs.ts'

type Github = ReturnType<typeof githubRepository>
export type Services = {
  assessments?: ReturnType<typeof assessmentCache>
  previous?: (pr: number, head: string, basis: string) => Promise<number | undefined>
  record: (facts: History) => Promise<void>
  jobs: Jobs
  github: Github
  policy: () => Policy
  beforePublish?: () => Promise<void>
  generate: Generate
}

async function observeRuns(github: Github, head: string, blobs: Map<string, string>) {
  try {
    return { runs: await github.runs(head, blobs), gaps: [] }
  } catch {
    return { runs: [], gaps: ['CI observations unavailable'] }
  }
}

async function collect(services: Services, job: Job, pull: Pull, policy: Policy) {
  const { github } = services
  const [diff, left, right] = await Promise.all([
    github.files(job.pr, pull),
    github.tree(pull.target),
    github.tree(pull.head),
  ])
  const changes = inventory(diff.files, pull.total, policy)
  const hint =
    diff.gaps.length || left.gaps.length || right.gaps.length ? undefined : checklist(pull.body, changes)
  const root = declaration(pull.body)?.root ?? hint?.root
  const paths = policy.local ? referencePaths(left.blobs, changes) : new Set<string>()
  const [baseline, candidate, ci, references] = await Promise.all([
    github.documents(left.blobs, root),
    github.documents(right.blobs, root),
    observeRuns(github, pull.head, right.blobs),
    paths.size
      ? github.documents(left.blobs, undefined, paths).catch(() => ({ files: new Map<string, string>() }))
      : undefined,
  ])
  const intent = resolve(
    pull.body,
    baseline.files,
    candidate.files,
    policy,
    baseline.gaps.length || candidate.gaps.length ? undefined : hint,
  )
  const facts = evidence(intent.criteria, policy, pull.head, ci.runs)
  const current = await github.pull(job.pr)
  if (identity(current, services.policy()) !== job.revision || !owns(job, await services.jobs.get(job.key)))
    return null
  const gaps = [...diff.gaps, ...left.gaps, ...right.gaps, ...baseline.gaps, ...candidate.gaps, ...ci.gaps]
  const ciDigest = digest(ci)
  // Revision includes the complete policy, PR metadata, head and pinned target.
  // Include the actual bounded inputs too, since an API response can be partial.
  const key = digest([
    scoringVersion,
    job.key,
    job.revision,
    diff,
    intent.scope,
    intent.baseline.digest,
    intent.candidate.digest,
    [...(references?.files ?? [])],
    ciDigest,
    gaps,
  ])
  const reuse = services.assessments?.read(key)
  let first = true
  const analysis = await reviewPull(
    policy.local,
    intent,
    changes,
    services.generate,
    async (progress) => {
      if (!first) {
        if (!owns(job, await services.jobs.get(job.key)) || !job.requestComment) return false
        if (!(await github.authorized(job.pr, job.requestComment))) return false
        if (identity(await github.pull(job.pr), services.policy()) !== job.revision) return false
      }
      first = false
      return Boolean(await checkpoint(services.jobs, job, progress))
    },
    references?.files ?? new Map(),
    reuse,
  )
  if (!analysis) return null
  const review: Review = {
    repository: policy.repository,
    pr: job.pr,
    head: pull.head,
    target: pull.target,
    base: diff.base,
    inventory: changes,
    intent,
    evidence: facts,
    analysis,
    gaps,
  }
  return {
    review,
    ciDigest,
    blobs: right.blobs,
    remember: () => {
      if (reuse) services.assessments?.save(key, reuse)
    },
  }
}

async function processJob(services: Services, job: Job, stage: (value: ReviewStage) => void) {
  stage('Reading pull request')
  const started = Date.now()
  const { jobs, github, policy } = services
  const live = await github.pull(job.pr)
  const config = policy()
  const current = () => jobs.get(job.key)
  const same = async () => identity(await github.pull(job.pr), policy()) === job.revision
  const save = (changes: Partial<Job>) =>
    transition(jobs, job.key, async (row) =>
      row && owns(job, row) ? { ...row, ...changes, lease: undefined, attempt: 0 } : null,
    )
  const nextPoll = () => Date.now() + 300000
  const unchanged = job.revision === identity(live, config) && live.status === 'ready'
  if (unchanged && job.state === 'published') {
    const { blobs } = await github.tree(live.head)
    if (digest(await observeRuns(github, live.head, blobs)) === job.publishedDigest) {
      await save({ due: nextPoll() })
      return
    }
  }
  const authorized = async () =>
    job.requestComment !== undefined && github.authorized(job.pr, job.requestComment)
  stage('Preparing review')
  const collected =
    unchanged && job.state === 'queued' && (await authorized())
      ? await collect(services, job, live, config)
      : null
  const previous =
    collected && collected.review.analysis.card
      ? await services.previous?.(job.pr, live.head, scoreBasis(collected.review, config))
      : undefined
  const report = collected && compose(collected.review, previous)
  stage('Finding existing report')
  const id = await github.reportId(job.pr, job.commentId)
  const fresh = async () =>
    collected &&
    digest(await observeRuns(github, live.head, collected.blobs)) === collected.ciDigest &&
    (await authorized()) &&
    (await same())
  stage('Checking publication access')
  await services.beforePublish?.()
  const publish = Boolean(report && (await fresh()))
  if (!owns(job, await current())) return
  stage('Posting GitHub comment')
  const commentId = await github.publish(job.pr, id, publish && report ? report.body : refresh)
  if (publish && collected && report) {
    // Reconcile changes between the last read and GitHub's non-transactional write.
    stage('Checking published revision')
    const stillCurrent = await fresh()
    const row = await current()
    if (stillCurrent && owns(job, row)) {
      stage('Saving review history')
      await services.record(history(job, collected.review, report, config, commentId, started))
      if (
        await save({ commentId, state: 'published', publishedDigest: collected.ciDigest, due: nextPoll() })
      ) {
        collected.remember()
        return
      }
    }
    const latest = await current()
    if (latest?.lease?.token !== job.lease?.token || (latest?.lease?.until ?? 0) <= Date.now()) return
    await services.beforePublish?.()
    stage('Posting GitHub comment')
    await github.publish(job.pr, commentId, refresh)
  }
  await save({
    commentId,
    state: 'idle',
    generation: job.generation + 1,
    revision: identity(await github.pull(job.pr), policy()),
  })
}

type DeferredServices = { jobs: Jobs; prepare: (job: Job) => Promise<Services> }

export async function work(services: Services | DeferredServices, key: string) {
  const job = await claim(services.jobs, key)
  if (!job) return
  let stage: ReviewStage = 'Verifying repository access'
  try {
    const ready = 'prepare' in services ? await services.prepare(job) : services
    await processJob(ready, job, (value) => {
      stage = value
    })
  } catch (error) {
    // Octokit errors may carry headers, request bodies and source. Keep only a valid HTTP error status.
    const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined
    const httpStatus =
      typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
        ? status
        : undefined
    const failure = { stage, httpStatus }
    console.error('IRF review pending retry', failure)
    return failure
  } finally {
    await release(services.jobs, job)
  }
}
