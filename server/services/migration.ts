import { digest } from '../../core/policy.ts'
import { type githubSetup, SetupError } from '../repositories/github-app.ts'
import type { Configuration, Legacy } from '../repositories/setup-store.ts'
import { defaults, policyFor, type Account, type Entry } from './account.ts'

export async function migrate(old: Legacy, github: typeof githubSetup): Promise<Configuration> {
  const { selection, ...base } = old
  const next: Configuration = { ...base, version: 2, webhookConfigured: false }
  if (!selection) return next
  const { policy, operator } = selection
  const target = (await github.accounts(old.key)).find((t) => t.installationId === policy.installationId)
  if (!target || target.suspended)
    throw new SetupError('Restore access to the previous installation to migrate.')
  const identity = await github.resolve(old.key, policy.repository, operator, target)
  const entry: Entry = {
    id: policy.repositoryId,
    name: policy.repository,
    access: 'available',
    enabled: true,
    updated: null,
    overrides: {
      retentionDays: policy.retentionDays,
      model: policy.local?.host === 'agent' ? 'agent/' + policy.local.model : (policy.local?.model ?? ''),
      scopePrefixes: policy.scopePrefixes,
      protectedPrefixes: policy.protectedPrefixes,
    },
  }
  const account: Account = {
    ...target,
    operator,
    operatorId: identity.operatorId,
    botId: identity.botId,
    defaults,
    synced: null,
    repositories: [entry],
  }
  if (
    identity.repositoryId !== entry.id ||
    identity.installationId !== target.installationId ||
    digest(policyFor(old.key.appId, account, entry)) !== digest(policy)
  )
    throw new SetupError(
      'The previous identity or policy cannot be verified. Keep the original file and check access.',
    )
  return { ...next, account, webhookConfigured: true }
}
