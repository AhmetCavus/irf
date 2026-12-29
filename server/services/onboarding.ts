import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { digest } from '../../core/policy.ts'
import { appKey, githubSetup, manifest, SetupError, type AppKey } from '../repositories/github-app.ts'
import { webhookUrl, type Configuration, type setupStore } from '../repositories/setup-store.ts'
import { defaults, preferences, selected, reconcile, policyFor, type Account, type Entry } from './account.ts'
import { migrate } from './migration.ts'
import type { RecordActivity, Activity } from './activity.ts'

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
  z.strictObject({ action: z.literal('accounts') }),
  z.strictObject({
    action: z.literal('select'),
    accountId: id,
    installationId: id,
    operator: z
      .string()
      .trim()
      .regex(/^[\w-]+$/),
  }),
  z.strictObject({ action: z.literal('discover') }),
  z.strictObject({ action: z.literal('preview'), repositoryId: id, overrides: preferences.partial() }),
  z.strictObject({ action: z.literal('defaults'), settings: preferences }),
  z.strictObject({ action: z.literal('resume') }),
  z.strictObject({ action: z.literal('enable'), confirmation: z.string() }),
  z.strictObject({ action: z.literal('pause'), repositoryId: id.optional() }),
])
const nonce = () => randomBytes(32).toString('hex')
const unavailable = 'Check GitHub connectivity, the App key and installation permissions, then retry.'
const changed = 'GitHub identities changed. Check the original installation, repository and operator.'
const message = (error: unknown) => (error instanceof SetupError ? error.message : unavailable)
type Preview = {
  admin: string
  confirmation: string
  expires: number
  next: Configuration
  revision: number
  repositoryId?: number
  resume: boolean
}

export async function verifyRepository(
  github: typeof githubSetup,
  config: Configuration,
  account: Account,
  entry: Entry,
) {
  const policy = policyFor(config.key.appId, account, entry)
  const live = await github.resolve(config.key, entry.name, account.operator, account)
  if (
    live.repository !== entry.name ||
    live.repositoryId !== entry.id ||
    live.installationId !== account.installationId ||
    live.appId !== config.key.appId ||
    live.botId !== account.botId ||
    live.operatorId !== account.operatorId
  )
    throw new SetupError(changed)
  return policy
}

export function onboarding(
  store: ReturnType<typeof setupStore>,
  record: RecordActivity = async () => {},
  github = githubSetup,
  now = Date.now,
  agents: readonly string[] = [],
) {
  const stored = store.load()
  let legacy = stored && !('version' in stored) ? stored : undefined
  let config = stored && 'version' in stored ? stored : undefined
  let blocked = new Map<number, string>()
  let ready = false,
    busy = false,
    problem = '',
    revision = 0
  let registration: { admin: string; state: string; expires: number; url: string } | undefined
  let preview: Preview | undefined
  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  let retries = 0

  function status() {
    const account = config?.account
    return {
      revision,
      agents,
      enabled: !!config?.enabled,
      running: !!(
        ready &&
        config?.enabled &&
        account?.repositories.some((r) => r.enabled && !blocked.has(r.id))
      ),
      problem: problem || Array.from(blocked.values())[0] || '',
      migrationPending: !!legacy,
      app: config && {
        appId: config.key.appId,
        slug: config.slug,
        owner: config.owner,
        url: config.url,
        webhookConfigured: config.webhookConfigured,
      },
      account: account && {
        ...account,
        repositories: undefined,
        total: account.repositories.length,
        enabled: account.repositories.filter((r) => r.enabled).length,
      },
    }
  }
  function log(kind: Activity['kind'], outcome: Activity['outcome'], repository?: number) {
    const account = config?.account
    if (account)
      void record(
        { installation: account.installationId, repository, kind, outcome, at: now() },
        account.repositories.find((r) => r.id === repository)?.overrides.retentionDays ??
          account.defaults.retentionDays,
      ).catch(() => console.error('IRF activity storage unavailable'))
  }
  function save(next: Configuration, expected = revision) {
    if (expected !== revision) throw new SetupError('Access changed. Refresh and retry.')
    try {
      store.save(next, !!legacy)
    } catch {
      throw new SetupError(
        'Cannot save configuration. Check private volume permissions, backup and disk space.',
      )
    }
    legacy = undefined
    config = next
    revision++
    preview = registration = undefined
  }
  async function connect(key: AppKey, url: string, secret: string) {
    const expected = revision
    if (config?.enabled) throw new SetupError('Pause reviews before updating credentials.')
    if (config?.account && (config.key.appId !== key.appId || config.url !== url))
      throw new SetupError(changed)
    const identity = await github.identify(key)
    save(
      {
        version: 2,
        ...identity,
        key,
        url,
        secret: config?.account ? config.secret : secret,
        enabled: false,
        webhookConfigured: config?.webhookConfigured ?? false,
        account: config?.account,
      },
      expected,
    )
    return status()
  }
  async function snapshot(saved: Configuration, account: Account) {
    const targets = await github.accounts(saved.key)
    const matching = targets.find(
      (a) => a.installationId === account.installationId && a.accountId === account.accountId,
    )
    if (!matching || matching.suspended) {
      if (config === saved && !account.suspended) invalidate([], true)
      throw new SetupError('Installation unavailable or suspended. Check GitHub access.')
    }
    const current = matching
    const user = await github.operator(saved.key, current, account.operator, saved.slug)
    if (user.operatorId !== account.operatorId || user.botId !== account.botId) {
      if (config === saved) ready = false
      throw new SetupError(changed)
    }
    const entries = await github.repositories(saved.key, current)
    return reconcile({ ...account, ...current }, entries, now())
  }
  async function sync() {
    const expected = revision
    if (legacy) {
      const result = await migrate(legacy, github)
      if (result.account) {
        const account = await snapshot(result, result.account)
        if (!account.repositories.some((entry) => entry.enabled)) throw new SetupError(changed)
        await github.webhook(result.key, result.url)
        result.account = account
      }
      save(result, expected)
      problem = ''
      ready = true
      if (result.account) log('connection', 'synced')
      return
    }
    if (!config?.account) return
    const saved = config
    const start = revision
    const account = await snapshot(saved, config.account)
    const failures = new Map<number, string>()
    if (saved.enabled) {
      try {
        await github.webhook(saved.key, saved.url)
      } catch (error) {
        ready = false
        throw error
      }
      for (const entry of account.repositories.filter((r) => r.enabled)) {
        try {
          await verifyRepository(github, saved, account, entry)
        } catch (error) {
          failures.set(entry.id, message(error))
          log('configuration', 'failed', entry.id)
        }
      }
    }
    save({ ...saved, account }, start)
    problem = ''
    blocked = failures
    ready = true
    retries = 0
    for (const entry of account.repositories) {
      if (
        entry.access !== 'available' &&
        saved.account?.repositories.some((r) => r.id === entry.id && r.enabled)
      )
        log('configuration', 'access removed', entry.id)
    }
    log('connection', 'synced')
  }
  function schedule(delay = 500) {
    if (refreshTimer) return
    refreshTimer = setTimeout(async () => {
      refreshTimer = undefined
      if (busy) {
        schedule()
        return
      }
      busy = true
      try {
        await sync()
      } catch (error) {
        problem = message(error)
        log('connection', 'failed')
        if (++retries <= 5) schedule(1000 * 2 ** retries)
      } finally {
        busy = false
      }
    }, delay)
    refreshTimer.unref()
  }
  function invalidate(removed: number[], suspended: boolean) {
    if (!config?.account) return
    const account = config.account
    if (suspended || removed.length) {
      const entries = account.repositories.map(
        (r): Entry => (removed.includes(r.id) ? { ...r, enabled: false, access: 'removed' } : r),
      )
      const next = {
        ...config,
        enabled: !suspended && config.enabled,
        account: { ...account, suspended: suspended || account.suspended, repositories: entries },
      }
      if (suspended) ready = false
      try {
        save(next)
      } catch (error) {
        ready = false
        revision++
        throw error
      }
      for (const id of removed) log('configuration', 'access removed', id)
      if (suspended) log('connection', 'paused')
    }
    retries = 0
    schedule()
  }
  async function action(input: z.infer<typeof commands>, admin: string, origin: string) {
    const expected = revision
    if (input.action === 'discover') {
      try {
        await sync()
      } catch (error) {
        problem = message(error)
        log('connection', 'failed')
        throw error
      }
      return status()
    }
    if (legacy) throw new SetupError('Retry verification to migrate the existing configuration.')
    if (input.action === 'register') {
      if (config?.account) throw new SetupError('This instance already has a confirmed account.')
      registration = { admin, state: nonce(), url: input.url, expires: now() + 900000 }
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
    const saved = config
    if (!saved.account) {
      if (input.action === 'accounts') return { accounts: await github.accounts(saved.key) }
      if (input.action === 'select') {
        const target = selected(await github.accounts(saved.key), input.installationId, input.accountId)
        const operator = await github.operator(saved.key, target, input.operator, saved.slug)
        const account = reconcile(
          { ...target, ...operator, synced: null, repositories: [], defaults },
          await github.repositories(saved.key, target),
          now(),
        )
        save({ ...saved, account }, expected)
        ready = true
        log('connection', 'connected')
        return status()
      }
      throw new SetupError('Confirm a GitHub account first.')
    }
    const account = saved.account
    if (input.action === 'pause') {
      const id = input.repositoryId
      if (id && !account.repositories.some((r) => r.id === id)) throw new SetupError(changed)
      save(
        id
          ? {
              ...saved,
              account: {
                ...account,
                repositories: account.repositories.map((r) => (r.id === id ? { ...r, enabled: false } : r)),
              },
            }
          : { ...saved, enabled: false },
      )
      if (id) blocked.delete(id)
      log('configuration', 'paused', id)
      return status()
    }
    if (input.action === 'enable') {
      const p = preview
      preview = undefined
      if (
        !p ||
        p.admin !== admin ||
        p.confirmation !== input.confirmation ||
        p.expires <= now() ||
        p.revision !== revision ||
        !p.next.account
      )
        throw new SetupError('Preview the current settings again before confirming.')
      const next = p.next.account
      const targets = next.repositories.filter((r) =>
        p.repositoryId ? r.id === p.repositoryId : p.resume && r.enabled,
      )
      for (const r of targets) await verifyRepository(github, saved, next, r)
      if (targets.length || p.resume) {
        if (expected !== revision) throw new SetupError(changed)
        await github.webhook(saved.key, saved.url, saved.webhookConfigured ? undefined : saved.secret)
        p.next.webhookConfigured = true
      }
      save(p.next, expected)
      if (p.resume) blocked.clear()
      if (p.repositoryId) blocked.delete(p.repositoryId)
      if (p.resume || (p.repositoryId && !saved.webhookConfigured)) ready = true
      log('configuration', p.resume || p.repositoryId ? 'enabled' : 'updated', p.repositoryId)
      return status()
    }
    if (account.suspended) throw new SetupError('Refresh and verify the installation first.')
    if (!['preview', 'defaults', 'resume'].includes(input.action))
      throw new SetupError('Choose an available action.')
    preview = undefined
    const next = structuredClone(account)
    let repositoryId: number | undefined
    let selection
    let overrides
    let affected: string[] = []
    function validateSelection(value: string | undefined, previous: string | undefined) {
      if (!value || value === previous) return
      if (!value.startsWith('agent/') || !agents.includes(value.slice(6)))
        throw new SetupError('Select an agent connected to IRF in Yoster.')
    }
    const resume = input.action === 'resume'
    if (input.action === 'preview') {
      const entry = next.repositories.find((r) => r.id === input.repositoryId)
      if (!entry || entry.access !== 'available')
        throw new SetupError('Refresh and choose an available repository.')
      repositoryId = entry.id
      entry.enabled = true
      validateSelection(input.overrides.model, entry.overrides.model)
      entry.overrides = input.overrides
      overrides = entry.overrides
      selection = { policy: await verifyRepository(github, saved, next, entry), operator: account.operator }
      affected = [entry.name]
    } else if (input.action === 'defaults') {
      validateSelection(input.settings.model, account.defaults.model)
      next.defaults = input.settings
      affected = next.repositories
        .filter(
          (r) =>
            digest(policyFor(saved.key.appId, next, r)) !== digest(policyFor(saved.key.appId, account, r)),
        )
        .map((r) => r.name)
    } else if (resume) {
      if (!saved.webhookConfigured) throw new SetupError('Enable a repository first.')
      affected = next.repositories.filter((r) => r.enabled).map((r) => r.name)
    }
    const enabled = saved.enabled || resume || (!saved.webhookConfigured && !!repositoryId)
    preview = {
      admin,
      confirmation: nonce(),
      expires: now() + 300000,
      revision: expected,
      repositoryId,
      resume,
      next: { ...saved, account: next, enabled },
    }
    return {
      confirmation: preview.confirmation,
      settings: resume ? undefined : { ...next.defaults, ...overrides },
      overrides,
      affected,
      selection,
      url: saved.url,
      configureHook: !saved.webhookConfigured && !!repositoryId,
      enabled,
    }
  }
  return {
    status,
    configuration: () => config,
    blocked: (id: number) => blocked.get(id),
    active: () => (ready && config?.enabled ? config : undefined),
    invalidate,
    async restore() {
      if (busy || ready) return
      busy = true
      try {
        await sync()
      } catch (error) {
        problem = message(error)
      } finally {
        busy = false
      }
    },
    async run(body: unknown, admin: string, origin: string) {
      const parsed = commands.safeParse(body)
      if (!parsed.success) throw new SetupError('Check the HTTPS webhook URL, credentials and policy fields.')
      if (parsed.data.action === 'status') return status()
      if (busy) throw new SetupError('Another configuration check is in progress. Try again shortly.')
      busy = true
      try {
        return await action(parsed.data, admin, origin)
      } catch (error) {
        throw new SetupError(message(error))
      } finally {
        busy = false
      }
    },
  }
}
export type Onboarding = ReturnType<typeof onboarding>
