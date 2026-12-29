import { digest, type Policy } from '../../core/policy.ts'
import type { compose, Review } from '../../core/report.ts'
import type { Job } from './jobs.ts'

export function scoreBasis(review: Review, policy: Policy) {
  const { intent, evidence } = review
  return digest([
    review.analysis.card
      ? [
          'rubric-2-coverage',
          Boolean(
            review.analysis.card.architecture && review.analysis.card.architecture.rating !== 'unknown',
          ),
          review.analysis.issue ?? null,
          review.inventory.gaps.length,
        ]
      : 'rubric-1',
    policy,
    review.pr,
    review.target,
    intent.scope,
    intent.candidate.digest,
    evidence
      .filter((e) => e.state === 'verified' || e.state === 'failed')
      .map((e) => e.criterion)
      .sort(),
  ])
}

export function history(
  job: Job,
  review: Review,
  report: ReturnType<typeof compose>,
  policy: Policy,
  commentId: number,
  started: number,
) {
  const { analysis, inventory, intent } = review
  const created = Date.now()
  function pathHash(index: number, side: 'base' | 'head') {
    const file = inventory.files[index]
    return digest(side === 'base' ? (file.previous ?? file.path) : file.path)
  }
  // Allowlist facts here. No Markdown, model prose, source, PR body or arbitrary error text.
  return {
    key: digest([job.key, job.generation, job.revision, job.requestedAt]),
    revision: job.revision,
    pr: job.pr,
    head: review.head,
    target: review.target,
    base: review.base,
    generation: job.generation,
    attempt: job.attempt,
    commentId,
    score: report.score,
    scoreBasis: report.score && !report.score.adjustment ? scoreBasis(review, policy) : undefined,
    created,
    baseline: intent.baseline.digest,
    candidate: intent.candidate.digest,
    policy: digest(policy),
    actor: policy.operatorId,
    installation: policy.installationId,
    repository: policy.repositoryId,
    proposal: digest(intent.scope?.path ?? null),
    tasks: intent.scope?.tasks ?? [],
    evidence: review.evidence.map((e) => ({
      criterion: digest(e.criterion),
      state: e.state,
      ...('producer' in e
        ? { producer: e.producer, workflow: e.workflow, run: e.run, attempt: e.attempt }
        : {}),
      ...('jobId' in e ? { jobId: e.jobId } : {}),
    })),
    groups: report.view.groups.map((g) => ({
      severity: g.severity,
      anchors: g.anchors.map((a) => ({
        path: pathHash(a.file, a.side),
        side: a.side,
        line: a.line,
      })),
    })),
    total: inventory.total,
    inventoried: inventory.files.length,
    examined: analysis.examined.length,
    focused: report.view.bypass ? null : report.view.selected.size,
    truncated: report.truncated,
    focusPaths: [...report.view.selected].map((index) => ({
      base: inventory.files[index].status === 'added' ? null : pathHash(index, 'base'),
      head: inventory.files[index].status === 'removed' ? null : pathHash(index, 'head'),
    })),
    gaps: report.gaps.length,
    issue: analysis.issue,
    route: !analysis.bytes
      ? 'none'
      : policy.local?.host === 'agent'
        ? 'agent'
        : policy.local?.host === 'ollama'
          ? 'ollama'
          : 'loopback',
    model: policy.local?.model,
    requestBytes: analysis.bytes,
    queueMs: started - job.requestedAt,
    inferenceMs: analysis.elapsed,
    totalMs: created - job.requestedAt,
  }
}
export type History = ReturnType<typeof history>
