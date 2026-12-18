import { digest, type Policy } from '../../core/policy.ts'
import type { compose, Review } from '../../core/report.ts'
import type { Job } from './jobs.ts'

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
        path: digest(inventory.files[a.file].path),
        side: a.side,
        line: a.line,
      })),
    })),
    total: inventory.total,
    inventoried: inventory.files.length,
    examined: analysis.examined.length,
    focused: report.view.bypass ? null : report.view.selected.size,
    gaps: report.gaps.length,
    route: analysis.bytes ? 'loopback' : 'none',
    model: policy.local?.model,
    requestBytes: analysis.bytes,
    queueMs: started - job.requestedAt,
    inferenceMs: analysis.elapsed,
    totalMs: created - job.requestedAt,
  }
}
export type History = ReturnType<typeof history>
