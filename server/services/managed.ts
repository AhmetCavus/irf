import { z } from 'zod'
import { digest, type Policy } from '../../core/policy.ts'
import { policyFor } from './account.ts'
import { verifyDelivery } from './webhook.ts'
import { verifyRepository, type Onboarding } from './onboarding.ts'
import { githubSetup } from '../repositories/github-app.ts'
import type { RecordActivity, Outcome } from './activity.ts'

type Context = Pick<Onboarding, 'active' | 'configuration' | 'blocked' | 'invalidate'>
type Dispatch = (policy: Policy, body: unknown, event: string, delivery: string) => Promise<number>
const id = z.int().positive()
const envelope = z.object({
  installation: z.object({ id, account: z.object({ id }).optional() }),
  repository: z.object({ id, full_name: z.string() }).optional(),
  repositories_removed: z.array(z.object({ id })).optional(),
  action: z.string().optional(),
})

export function managedWebhook(setup: Context, dispatch: Dispatch, record: RecordActivity) {
  return async (raw: Buffer, signature: string, event: string, delivery: string) => {
    const saved = setup.configuration()
    const account = saved?.account
    if (!saved || !account) return 503
    const failure = verifyDelivery(saved.secret, raw, signature, delivery)
    if (failure) return failure
    let body: unknown
    try {
      body = JSON.parse(raw.toString('utf8'))
    } catch {
      return 400
    }
    if (event === 'ping') {
      await record(
        { installation: account.installationId, at: Date.now(), kind: 'delivery', outcome: 'received' },
        account.defaults.retentionDays,
      )
      return 204
    }
    const parsed = envelope.safeParse(body)
    if (!parsed.success) return 204
    const { installation, repository, repositories_removed, action } = parsed.data
    if (
      installation.id !== account.installationId ||
      (installation.account && installation.account.id !== account.accountId)
    )
      return 403
    const entry = account.repositories.find((r) => r.id === repository?.id)
    function note(outcome: Outcome) {
      void record(
        { installation: installation.id, repository: entry?.id, at: Date.now(), kind: 'delivery', outcome },
        entry?.overrides.retentionDays ?? account!.defaults.retentionDays,
      ).catch(() => console.error('IRF activity storage unavailable'))
    }
    if (event === 'installation' || event === 'installation_repositories') {
      const removed = (repositories_removed ?? [])
        .map((r) => r.id)
        .filter((value) => account.repositories.some((r) => r.id === value))
      setup.invalidate(removed, action === 'suspend' || action === 'deleted')
      note('received')
      return 204
    }
    if (!['pull_request', 'issue_comment'].includes(event)) return 204
    if (!entry || entry.name !== repository?.full_name) {
      note('rejected')
      return 403
    }
    if (!setup.active()) {
      note('ignored')
      return 503
    }
    if (!entry.enabled || entry.access !== 'available' || setup.blocked(entry.id)) {
      note('ignored')
      return 204
    }
    try {
      const code = await dispatch(policyFor(saved.key.appId, account, entry), body, event, delivery)
      note(code === 202 ? 'received' : 'ignored')
      return code
    } catch (error) {
      note('failed')
      throw error
    }
  }
}

export function guard(setup: Context, initial: Policy, github = githubSetup) {
  const fingerprint = digest(initial)
  function current() {
    const config = setup.active()
    const account = config?.account
    const entry = account?.repositories.find((r) => r.id === initial.repositoryId)
    if (
      !config ||
      !account ||
      account.suspended ||
      !entry?.enabled ||
      entry.access !== 'available' ||
      setup.blocked(entry.id) ||
      digest(policyFor(config.key.appId, account, entry)) !== fingerprint
    )
      throw Error('Review access changed')
    return { config, account, entry }
  }
  return {
    policy() {
      current()
      return initial
    },
    key() {
      return current().config.key.privateKey
    },
    async verify() {
      const { config, account, entry } = current()
      await verifyRepository(github, config, account, entry)
      current()
    },
  }
}

// Resume the next poll after the last served queue, including after a failed attempt.
export function scheduler(setup: Context, serve: (policy: Policy) => Promise<boolean>) {
  let last: number | undefined
  return async () => {
    const saved = setup.active()
    const account = saved?.account
    if (!saved || !account || account.suspended) return
    const eligible = account.repositories.filter(
      (r) => r.enabled && r.access === 'available' && !setup.blocked(r.id),
    )
    const start = eligible.findIndex((r) => r.id === last) + 1
    for (let i = 0; i < eligible.length; i++) {
      if (setup.active() !== saved) return
      const entry = eligible[(start + i) % eligible.length]
      last = entry.id
      if (await serve(policyFor(saved.key.appId, account, entry))) return
    }
  }
}
