import type { Policy } from './policy.ts'

export type Run = {
  id: number
  attempt: number
  workflowId: number
  path: string
  blob?: string
  head: string
  status: string
  jobs: {
    id: number
    name: string
    producerId: number
    head: string
    attempt: number
    status: string
    conclusion: string | null
  }[]
}

export function evidence(criteria: string[], policy: Policy, head: string, runs: Run[]) {
  return criteria.map((criterion) => {
    const binding = policy.bindings.find((b) => b.criterion === criterion)
    if (!binding) return { criterion, state: 'unverified', reason: 'No trusted mapping' }
    const run = runs
      .filter((r) => r.workflowId === binding.workflowId && r.head === head)
      .sort((a, b) => b.id - a.id || b.attempt - a.attempt)[0]
    const facts = {
      criterion,
      producer: binding.producerId,
      job: binding.job,
      workflow: binding.workflowId,
      head,
      run: run?.id,
      attempt: run?.attempt,
    }
    if (!run || run.attempt < 1 || run.path !== binding.workflowPath || run.blob !== binding.workflowBlob)
      return { ...facts, state: 'unverified', reason: 'Missing current trusted workflow' }
    const matches = run.jobs.filter((j) => j.name === binding.job)
    if (!matches.length && run.status !== 'completed')
      return { ...facts, state: 'pending', reason: 'Awaiting job' }
    const job = matches[0]
    if (
      matches.length !== 1 ||
      job.producerId !== binding.producerId ||
      job.head !== head ||
      job.attempt !== run.attempt
    )
      return {
        ...facts,
        state: 'unverified',
        reason: 'Missing or ambiguous current job, producer or attempt',
      }
    const state =
      job.status !== 'completed'
        ? 'pending'
        : job.conclusion === 'success'
          ? 'verified'
          : job.conclusion === 'failure'
            ? 'failed'
            : 'unverified'
    return { ...facts, state, jobId: job.id, reason: job.conclusion ?? 'Awaiting result' }
  })
}
export type Evidence = ReturnType<typeof evidence>
