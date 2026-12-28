import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { parsePolicy, type Policy } from '../../core/policy.ts'
import { appKey, githubSetup, manifest, SetupError, type AppKey } from '../repositories/github-app.ts'
import { webhookUrl, type Configuration, type setupStore } from '../repositories/setup-store.ts'

type Selection = NonNullable<Configuration['selection']>
export type ManagedRuntime = {
  start(policy: Policy, privateKey: string, secret: string): void
  pause(): Promise<void>
  lastDelivery(): string | undefined
}

const id = z.int().positive()
const commands = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('status') }),
  z.strictObject({ action: z.literal('register'), url: webhookUrl }),
  z.strictObject({
    action: z.literal('exchange'),
    code: z.string().regex(/^[\w-]{1,256}$/),
    state: z.string(),
  }),
  z.strictObject({ action: z.literal('import'), key: appKey, url: webhookUrl }),
  z.strictObject({ action: z.literal('discover') }),
  z.strictObject({
    action: z.literal('preview'),
    repository: z
      .string()
      .regex(/^[\w-]+\/[\w.-]+$/)
      .refine((name) => !/\/\.{1,2}$/.test(name)),
    repositoryId: id,
    operator: z
      .string()
      .trim()
      .regex(/^[\w-]+$/),
    protectedPrefixes: z.array(z.string().trim().min(1)).max(100),
    scopePrefixes: z.array(z.string().trim().min(1)).max(100),
    retentionDays: id.max(365),
    model: z
      .string()
      .trim()
      .regex(/^[\w.:-]{0,128}$/),
  }),
  z.strictObject({ action: z.literal('enable'), confirmation: z.string() }),
  z.strictObject({ action: z.literal('pause') }),
])
const nonce = () => randomBytes(32).toString('hex')
const unavailable = 'Check GitHub connectivity, the App key and installation permissions, then retry.'
const changed = 'GitHub identities changed. Check the original installation, repository and operator.'

function sameIdentity(a: Policy, b: Awaited<ReturnType<typeof githubSetup.resolve>>) {
  return (
    a.appId === b.appId &&
    a.installationId === b.installationId &&
    a.botId === b.botId &&
    a.repositoryId === b.repositoryId &&
    a.repository === b.repository &&
    a.operatorId === b.operatorId
  )
}

export function onboarding(
  store: ReturnType<typeof setupStore>,
  runtime: ManagedRuntime,
  github = githubSetup,
  now = Date.now,
) {
  let config = store.load()
  let running = false
  let busy = false
  let problem = ''
  let registration: { admin: string; state: string; expires: number; url: string } | undefined
  let preview: { admin: string; confirmation: string; expires: number; selection: Selection } | undefined

  function status() {
    return {
      running,
      problem,
      lastDelivery: runtime.lastDelivery(),
      app: config && {
        appId: config.key.appId,
        slug: config.slug,
        owner: config.owner,
        url: config.url,
        selection: config.selection,
      },
    }
  }

  function save(next: Configuration) {
    try {
      store.save(next)
    } catch {
      throw new SetupError('Cannot save configuration. Check private volume permissions and disk space.')
    }
    config = next
    problem = ''
    registration = preview = undefined
  }

  async function connect(key: AppKey, url: string, secret: string) {
    const identity = await github.identify(key)
    if (config?.selection && config.key.appId !== key.appId) throw new SetupError(changed)
    if (config?.selection && config.url !== url) throw new SetupError('Keep the confirmed webhook URL.')
    save({ ...identity, key, url, secret, enabled: false, selection: config?.selection })
    return status()
  }

  async function activate(saved: Configuration, selection: Selection, update: boolean) {
    const { policy, operator } = selection
    const live = await github.resolve(saved.key, policy.repository, operator)
    if (!sameIdentity(policy, live)) throw new SetupError(changed)
    await github.webhook(saved.key, saved.url, update ? saved.secret : undefined)
    if (update) save({ ...saved, selection, enabled: true })
    runtime.start(policy, saved.key.privateKey, saved.secret)
    running = true
    problem = ''
  }

  async function action(input: z.infer<typeof commands>, admin: string, origin: string) {
    if (input.action === 'pause' && config) {
      save({ ...config, enabled: false })
      running = false
      await runtime.pause()
      return status()
    }
    if (running) throw new SetupError('Pause reviews before editing the connection.')
    if (input.action === 'register') {
      if (config?.selection) throw new SetupError('This instance already has a confirmed App.')
      registration = { admin, state: nonce(), url: input.url, expires: now() + 15 * 60_000 }
      return { manifest: manifest(origin, input.url), state: registration.state }
    }
    if (input.action === 'exchange') {
      const current = registration
      if (!current || current.admin !== admin || current.state !== input.state || current.expires <= now())
        throw new SetupError('Registration expired or already used. Import the dedicated App or start again.')
      registration = undefined
      const { key, secret } = await github.exchange(input.code)
      return connect(key, current.url, secret)
    }
    if (input.action === 'import') return connect(input.key, input.url, nonce())
    if (!config) throw new SetupError('Connect a GitHub App first.')
    if (input.action === 'discover') return { repositories: await github.repositories(config.key) }
    if (input.action === 'preview') {
      preview = undefined
      const { repository, operator, protectedPrefixes, scopePrefixes, retentionDays, model } = input
      const live = await github.resolve(config.key, repository, operator)
      const policy = parsePolicy({
        ...live,
        mode: 'observe',
        protectedPrefixes,
        scopePrefixes,
        retentionDays,
        bindings: [],
        local: model ? { host: 'ollama', port: 11434, model } : null,
      })
      if (
        input.repositoryId !== policy.repositoryId ||
        (config.selection && !sameIdentity(config.selection.policy, policy))
      )
        throw new SetupError(changed)
      const selection = { operator, policy }
      preview = { admin, confirmation: nonce(), expires: now() + 5 * 60_000, selection }
      return { selection, confirmation: preview.confirmation, url: config.url }
    }
    if (input.action === 'enable') {
      const current = preview
      preview = undefined
      if (
        !current ||
        current.admin !== admin ||
        current.confirmation !== input.confirmation ||
        current.expires <= now()
      )
        throw new SetupError('Preview the current settings again before enabling reviews.')
      await activate(config, current.selection, true)
      return status()
    }
    throw new SetupError('Choose an available action.')
  }

  return {
    async restore() {
      if (!config?.enabled || !config.selection || busy || running) return
      busy = true
      try {
        await activate(config, config.selection, false)
      } catch (error) {
        problem = error instanceof SetupError ? error.message : unavailable
      } finally {
        busy = false
      }
    },
    async run(body: unknown, admin: string, origin: string) {
      const parsed = commands.safeParse(body)
      if (!parsed.success) throw new SetupError('Check the HTTPS webhook URL, credentials and policy fields.')
      if (busy) throw new SetupError('Another configuration check is in progress. Try again shortly.')
      if (parsed.data.action === 'status') return status()
      busy = true
      try {
        return await action(parsed.data, admin, origin)
      } catch (error) {
        throw error instanceof SetupError ? error : new SetupError(unavailable)
      } finally {
        busy = false
      }
    },
  }
}
