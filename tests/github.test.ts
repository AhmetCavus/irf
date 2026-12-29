import { Octokit } from '@octokit/rest'
import assert from 'node:assert/strict'
import test from 'node:test'
import { githubRepository } from '../server/repositories/github.ts'
import { marker } from '../core/report.ts'
import { policy } from './payment.ts'

test('Octokit checks live author and permission and only edits an App-owned report', async () => {
  const requests: string[] = []
  const user = { login: 'owner', id: policy.operatorId, type: 'User' }
  const bot = { id: policy.botId, type: 'Bot' }
  const prefix = 'https://api.github.com/repos/' + policy.repository
  const responses: unknown[] = [
    { id: 1, user, body: '/irf review', issue_url: prefix + '/issues/42', created_at: 't', updated_at: 't' },
    { user, permission: 'write' },
    { id: 2, user, body: '/irf review', issue_url: prefix + '/issues/41', created_at: 't', updated_at: 't' },
    [
      { id: 1, user, body: marker },
      { id: 2, user: bot, body: marker, performed_via_github_app: { id: 5 } },
      { id: 3, user: bot, body: marker, performed_via_github_app: { id: policy.appId } },
    ],
    { id: 3 },
  ]
  const api = new Octokit({
    request: {
      fetch: async (url: string, init: RequestInit) => {
        assert.ok(url.startsWith(prefix + '/'))
        requests.push(init.method + ' ' + url.slice(prefix.length))
        return Object.defineProperty(Response.json(responses.shift()), 'url', { value: url })
      },
    },
  })
  let writers = 0
  const repo = githubRepository(policy, api, async () => {
    writers++
    return api
  })
  assert.ok(await repo.authorized(42, 1))
  assert.equal(await repo.authorized(42, 2), false)
  const id = await repo.reportId(42)
  assert.equal(id, 3)
  assert.equal(writers, 0)
  await assert.rejects(githubRepository(policy, api).publish(42, id, marker), /No report publisher/)
  assert.equal(await repo.publish(42, id, marker), 3)
  assert.equal(writers, 1)
  assert.deepEqual(requests, [
    'GET /issues/comments/1',
    'GET /collaborators/owner/permission',
    'GET /issues/comments/2',
    'GET /issues/42/comments?per_page=100',
    'PATCH /issues/comments/3',
  ])
})

test('Octokit joins a push workflow attempt to its own job and check without following supplied URLs', async () => {
  const binding = policy.bindings[0]
  const requests: string[] = []
  const responses = [
    {
      total_count: 1,
      workflow_runs: [
        {
          id: 500,
          event: 'push',
          workflow_id: binding.workflowId,
          run_attempt: 2,
          head_sha: 'a',
          head_repository: { id: policy.repositoryId },
          check_suite_id: 22,
          path: binding.workflowPath,
          status: 'completed',
        },
      ],
    },
    {
      total_count: 1,
      jobs: [
        {
          id: 12,
          name: binding.job,
          head_sha: 'a',
          run_id: 500,
          run_attempt: 2,
          status: 'completed',
          conclusion: 'success',
          check_run_url: 'https://invalid.example/check-runs/13',
        },
      ],
    },
    {
      head_sha: 'a',
      status: 'completed',
      conclusion: 'success',
      app: { id: binding.producerId },
      check_suite: { id: 22 },
    },
  ]
  const api = new Octokit({
    request: {
      fetch: async (url: string) => {
        const target = new URL(url)
        assert.equal(target.host, 'api.github.com')
        requests.push(target.pathname)
        if (requests.length === 1) {
          assert.equal(target.searchParams.get('head_sha'), 'a')
          assert.equal(target.searchParams.get('event'), 'push')
        }
        return Object.defineProperty(Response.json(responses.shift()), 'url', { value: url })
      },
    },
  })
  const repo = githubRepository(policy, api)
  const runs = await repo.runs('a', new Map([[binding.workflowPath, binding.workflowBlob]]))
  assert.equal(runs[0].jobs[0].producerId, binding.producerId)
  assert.equal(runs[0].jobs[0].attempt, 2)
  assert.deepEqual(requests, [
    '/repos/example/online-checkout/actions/workflows/5001/runs',
    '/repos/example/online-checkout/actions/runs/500/attempts/2/jobs',
    '/repos/example/online-checkout/check-runs/13',
  ])
})

test('target references read only the selected blobs, without including OpenSpec or absent paths', async () => {
  const calls: string[] = []
  const api = new Octokit({
    request: {
      fetch: async (url: string) => {
        calls.push(url)
        const blob = {
          encoding: 'base64',
          content: Buffer.from('Prior behavior').toString('base64'),
          size: 14,
        }
        return Object.defineProperty(Response.json(blob), 'url', { value: url })
      },
    },
  })
  const tree = new Map([
    ['src/pay.ts', 'pinned'],
    ['openspec/specs/payments/spec.md', 'spec'],
    ['unrelated.ts', 'other'],
  ])
  const { files } = await githubRepository(policy, api).documents(
    tree,
    undefined,
    new Set(['src/pay.ts', 'absent.ts']),
  )
  assert.deepEqual([...files], [['src/pay.ts', 'Prior behavior']])
  assert.deepEqual(calls, ['https://api.github.com/repos/' + policy.repository + '/git/blobs/pinned'])
})
