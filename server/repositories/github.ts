import { marker } from '../../core/report.ts'
import type { Run } from '../../core/evidence.ts'
import { Octokit } from '@octokit/rest'
import { createAppAuth } from '@octokit/auth-app'
import type { Policy } from '../../core/policy.ts'
import type { Pull } from '../services/jobs.ts'

const readPermissions = {
  contents: 'read',
  pull_requests: 'read',
  issues: 'read',
  actions: 'read',
  checks: 'read',
} as const

// GitHub checks the target resource for PR comments. Only the publisher needs write access.
const commentPermissions = { pull_requests: 'write' } as const
export const reviewPermissions = { ...readPermissions, ...commentPermissions }

const silent = { debug() {}, info() {}, warn() {}, error() {} }

export function githubClient(auth?: string) {
  return new Octokit({ auth, log: silent, request: { timeout: 15000, redirect: 'error' } })
}

export function appAuth(appId: number, privateKey: string) {
  return createAppAuth({ appId, privateKey, log: silent, request: githubClient().request })
}

export async function installation(
  policy: Pick<Policy, 'appId' | 'repositoryId' | 'installationId'>,
  privateKey: string,
  purpose: 'read' | 'publish' = 'read',
) {
  const auth = appAuth(policy.appId, privateKey)
  const { token } = await auth({
    type: 'installation',
    installationId: policy.installationId,
    repositoryIds: [policy.repositoryId],
    permissions: purpose === 'publish' ? commentPermissions : readPermissions,
  })
  return githubClient(token)
}

export function githubRepository(policy: Policy, api: Octokit, publisher?: () => Promise<Octokit>) {
  const [owner, repo] = policy.repository.split('/')
  const scope = { owner, repo }
  return {
    async reportId(pr: number, stored?: number): Promise<number | undefined> {
      // Recover a successful create even if its response or the Mongo receipt was lost.
      const comments = await api.paginate(api.issues.listComments, {
        ...scope,
        issue_number: pr,
        per_page: 100,
      })
      const ours = comments.filter(
        (c) =>
          c.user?.id === policy.botId &&
          c.user.type === 'Bot' &&
          (!c.performed_via_github_app || c.performed_via_github_app.id === policy.appId) &&
          (c.id === stored || c.body?.startsWith(marker)),
      )
      return (ours.find((c) => c.id === stored) ?? ours[0])?.id
    },
    async publish(pr: number, id: number | undefined, body: string) {
      if (!publisher) throw new Error('No report publisher configured')
      const writer = await publisher()
      const result = id
        ? await writer.issues.updateComment({ ...scope, comment_id: id, body })
        : await writer.issues.createComment({ ...scope, issue_number: pr, body })
      return result.data.id
    },
    async runs(head: string, blobs: Map<string, string>) {
      const runs: Run[] = []
      for (const workflow_id of new Set(policy.bindings.map((b) => b.workflowId))) {
        // Push jobs have an unambiguous head. A pull_request run can test a synthetic merge.
        const { data } = await api.actions.listWorkflowRuns({
          ...scope,
          workflow_id,
          head_sha: head,
          event: 'push',
          per_page: 1,
        })
        const run = data.workflow_runs[0]
        if (
          !run ||
          run.event !== 'push' ||
          run.workflow_id !== workflow_id ||
          run.head_repository?.id !== policy.repositoryId ||
          run.head_sha !== head ||
          !run.run_attempt
        )
          continue
        const jobs: Run['jobs'] = []
        const rows = await api.paginate(api.actions.listJobsForWorkflowRunAttempt, {
          ...scope,
          run_id: run.id,
          attempt_number: run.run_attempt,
          per_page: 100,
        })
        for (const row of rows) {
          if (!policy.bindings.some((b) => b.workflowId === workflow_id && b.job === row.name)) continue
          const match = row.check_run_url?.match(/\/check-runs\/(\d+)$/)
          if (!match || row.run_id !== run.id || row.run_attempt !== run.run_attempt) continue
          const { data: check } = await api.checks.get({ ...scope, check_run_id: Number(match[1]) })
          if (
            !check.app ||
            check.head_sha !== row.head_sha ||
            check.conclusion !== row.conclusion ||
            check.status !== row.status ||
            check.check_suite?.id !== run.check_suite_id
          )
            continue
          jobs.push({
            id: row.id,
            name: row.name,
            head: row.head_sha,
            producerId: check.app.id,
            attempt: row.run_attempt,
            status: row.status,
            conclusion: row.conclusion,
          })
        }
        runs.push({
          id: run.id,
          attempt: run.run_attempt,
          workflowId: run.workflow_id,
          path: run.path,
          blob: blobs.get(run.path),
          head: run.head_sha,
          status: run.status ?? 'unknown',
          jobs,
        })
      }
      return runs
    },
    async files(pr: number, pull: Pull) {
      const { data: comparison } = await api.repos.compareCommitsWithBasehead({
        ...scope,
        basehead: pull.target + '...' + pull.head,
        per_page: 1,
      })
      const base = comparison.merge_base_commit.sha
      const rows = await api.paginate(api.pulls.listFiles, { ...scope, pull_number: pr, per_page: 100 })
      const files = rows.map((row) => ({
        path: row.filename,
        previous: row.previous_filename,
        status: row.status,
        patch: row.patch,
        changes: row.changes,
      }))
      const gaps: string[] = []
      if (files.length !== pull.total) {
        // GitHub limits the files endpoint. Recover remaining names from the pinned trees.
        const [left, right] = await Promise.all([this.tree(base), this.tree(pull.head)])
        gaps.push(...left.gaps, ...right.gaps)
        const seen = new Set(files.flatMap((f) => [f.path, f.previous]))
        for (const path of new Set([...left.blobs.keys(), ...right.blobs.keys()])) {
          if (seen.has(path) || left.blobs.get(path) === right.blobs.get(path)) continue
          files.push({
            path,
            previous: undefined,
            status: !right.blobs.has(path) ? 'removed' : left.blobs.has(path) ? 'modified' : 'added',
            changes: 0,
            patch: undefined,
          })
        }
      }
      return { base, files, gaps }
    },
    async tree(sha: string) {
      const { data } = await api.git.getTree({ ...scope, tree_sha: sha, recursive: '1' })
      const blobs = new Map<string, string>()
      const gaps: string[] = []
      if (data.truncated) gaps.push('Incomplete Git tree at ' + sha)
      for (const entry of data.tree) {
        if (!entry.path || !entry.sha || entry.type === 'tree') continue
        if (entry.type === 'blob' && ['100644', '100755'].includes(entry.mode ?? ''))
          blobs.set(entry.path, entry.sha)
        else if (entry.path.startsWith('openspec/')) gaps.push('Unsupported link or submodule ' + entry.path)
      }
      return { blobs, gaps }
    },
    async documents(blobs: Map<string, string>, root: string | undefined, references?: ReadonlySet<string>) {
      const files = new Map<string, string>()
      const gaps: string[] = []
      for (const [path, file_sha] of blobs) {
        if (
          references
            ? !references.has(path)
            : !(path.startsWith('openspec/specs/') && path.endsWith('/spec.md')) &&
              !(
                root &&
                (path === root + 'proposal.md' ||
                  path === root + 'tasks.md' ||
                  (path.startsWith(root + 'specs/') && path.endsWith('/spec.md')))
              )
        )
          continue
        try {
          const { data } = await api.git.getBlob({ ...scope, file_sha })
          if (data.encoding !== 'base64' || data.size === null || data.size > 1000000)
            throw new Error('Unsupported document')
          files.set(path, Buffer.from(data.content, 'base64').toString('utf8'))
        } catch {
          gaps.push('Unavailable document ' + path)
        }
      }
      return { files, gaps }
    },
    async authorized(pr: number, comment: number) {
      const { data } = await api.issues.getComment({ ...scope, comment_id: comment })
      if (
        data.id !== comment ||
        data.user?.type !== 'User' ||
        data.user.id !== policy.operatorId ||
        data.body !== '/irf review' ||
        data.created_at !== data.updated_at ||
        data.issue_url !== `https://api.github.com/repos/${policy.repository}/issues/${pr}`
      )
        return false
      const { data: access } = await api.repos.getCollaboratorPermissionLevel({
        ...scope,
        username: data.user.login,
      })
      return access.user?.id === policy.operatorId && ['admin', 'write'].includes(access.permission)
    },
    async pull(pr: number): Promise<Pull> {
      const { data } = await api.pulls.get({ ...scope, pull_number: pr })
      if (data.base.repo.id !== policy.repositoryId) throw new Error('Unexpected base')
      const { data: tip } = await api.git.getRef({ ...scope, ref: 'heads/' + data.base.ref })
      return {
        head: data.head.sha,
        target: tip.object.sha,
        ref: data.base.ref,
        body: data.body ?? '',
        total: data.changed_files,
        status:
          data.state === 'closed'
            ? 'closed'
            : data.draft
              ? 'draft'
              : data.head.repo?.id !== policy.repositoryId
                ? 'fork'
                : 'ready',
      }
    },
  }
}
