import { z } from 'zod'
import { connectionName, parsePolicy, type Policy } from '../../core/policy.ts'
import { targetSchema, SetupError, type Target } from '../repositories/github-app.ts'

const id = z.int().positive()
const paths = z.array(z.string().trim().min(1).max(500)).max(100)
export const preferences = z.strictObject({
  protectedPrefixes: paths,
  scopePrefixes: paths,
  retentionDays: id.max(365),
  model: z
    .string()
    .trim()
    .refine(
      (value) =>
        /^[\w.:-]{0,128}$/.test(value) ||
        (value.startsWith('agent/') && connectionName.safeParse(value.slice(6)).success),
    ),
})
export type Preferences = z.infer<typeof preferences>
export const defaults: Preferences = {
  protectedPrefixes: [],
  scopePrefixes: [],
  retentionDays: 30,
  model: '',
}

export const repositorySchema = z.strictObject({
  id,
  name: z
    .string()
    .regex(/^[\w-]+\/[\w.-]+$/)
    .refine((name) => !/\/\.{1,2}$/.test(name)),
  updated: z.string().nullable(),
  access: z.enum(['available', 'archived', 'removed', 'renamed']),
  enabled: z.boolean(),
  overrides: preferences.partial(),
})
export type Entry = z.infer<typeof repositorySchema>
export const accountSchema = targetSchema
  .extend({
    operator: z.string().regex(/^[\w-]+$/),
    operatorId: id,
    botId: id,
    synced: z.number().nullable(),
    defaults: preferences,
    repositories: z.array(repositorySchema),
  })
  .refine((a) => new Set(a.repositories.map((r) => r.id)).size === a.repositories.length)
export type Account = z.infer<typeof accountSchema>

export function selected(accounts: Target[], installationId: number, accountId: number) {
  const match = accounts.find((a) => a.installationId === installationId && a.accountId === accountId)
  if (!match || match.suspended)
    throw new SetupError('Installation unavailable or suspended. Check GitHub access.')
  return match
}

export function policyFor(appId: number, account: Account, entry: Entry): Policy {
  const { model, ...settings } = { ...account.defaults, ...entry.overrides }
  return parsePolicy({
    ...settings,
    mode: 'observe',
    appId,
    installationId: account.installationId,
    operatorId: account.operatorId,
    botId: account.botId,
    repository: entry.name,
    repositoryId: entry.id,
    bindings: [],
    local: model.startsWith('agent/')
      ? { host: 'agent', model: model.slice(6) }
      : model
        ? { host: 'ollama', port: 11434, model }
        : null,
  })
}

type Remote = { id: number; name: string; archived: boolean; updated: string | null }
export function reconcile(account: Account, snapshot: Remote[], synced: number): Account {
  const previous = new Map(account.repositories.map((entry) => [entry.id, entry]))
  const repositories = snapshot.map((repo): Entry => {
    const old = previous.get(repo.id)
    previous.delete(repo.id)
    const access = repo.archived ? 'archived' : old && old.name !== repo.name ? 'renamed' : 'available'
    return {
      id: repo.id,
      name: repo.name,
      updated: repo.updated,
      access,
      overrides: old?.overrides ?? {},
      enabled: access === 'available' && !!old?.enabled,
    }
  })
  for (const old of previous.values()) repositories.push({ ...old, access: 'removed', enabled: false })
  return accountSchema.parse({ ...account, repositories, synced })
}
