import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { Yappio } from 'yappio'
import { parsePolicy, type Policy } from '../core/policy.ts'
import { adminOrigins } from './services/admin-access.ts'
import { listenForAdmins, setupController } from './admin/routes.ts'
import { managedSession } from './admin/runtime.ts'
import { recordActivity } from './repositories/administration.ts'
import { setupStore } from './repositories/setup-store.ts'
import { onboarding } from './services/onboarding.ts'
import { webhookController } from './controllers/webhook.ts'
import { githubRepository, installation } from './repositories/github.ts'
import { jobRepository } from './repositories/jobs.ts'
import { generate, connectedAgents } from './repositories/inference.ts'
import { assessmentCache } from './services/assessments.ts'
import { work } from './services/review.ts'
import { webhook } from './services/webhook.ts'

function required(name: string) {
  const value = process.env[name]
  if (!value?.trim()) {
    console.error(`Missing configuration: ${name}`)
    throw new Error('Missing configuration')
  }
  return value
}

function reviewConfiguration() {
  const loadPolicy = () => parsePolicy(JSON.parse(readFileSync(required('IRF_POLICY_FILE'), 'utf8')))
  const initial = loadPolicy()
  function policy() {
    const current = loadPolicy()
    if (
      initial.repository !== current.repository ||
      initial.repositoryId !== current.repositoryId ||
      initial.installationId !== current.installationId ||
      initial.appId !== current.appId ||
      initial.botId !== current.botId ||
      initial.retentionDays !== current.retentionDays
    )
      throw new Error('Restart required')
    return current
  }
  const secret = required('IRF_WEBHOOK_SECRET')
  const privateKey = readFileSync(required('IRF_PRIVATE_KEY_FILE'), 'utf8')
  return { initial, policy, secret, privateKey }
}

function reviewSession(initial: Policy, privateKey: string, secret: string, policy = () => initial) {
  const jobs = jobRepository(initial)
  const assessments = assessmentCache()
  let cached: Awaited<ReturnType<typeof installation>> | undefined
  let expires = 0
  async function github() {
    if (!cached || Date.now() > expires) {
      cached = await installation(initial, privateKey)
      expires = Date.now() + 45 * 60000
    }
    return githubRepository(policy(), cached, () => installation(policy(), privateKey, 'publish'))
  }
  const live = {
    async pull(pr: number) {
      return (await github()).pull(pr)
    },
    async authorized(pr: number, comment: number) {
      return (await github()).authorized(pr, comment)
    },
  }
  const controller = webhookController((...args) => webhook(policy(), secret, live, jobs)(...args))
  async function poll() {
    while (true) {
      try {
        const key = await jobs.next(Date.now())
        if (key)
          await work(
            {
              policy,
              assessments,
              record: jobs.record,
              previous: jobs.previous,
              github: await github(),
              generate,
              jobs,
            },
            key,
          )
      } catch {
        console.error('IRF worker unavailable')
      }
      await sleep(1000)
    }
  }
  void poll()
  return { controller }
}

async function start() {
  for (const name of ['DB_URI', 'JWT_SECRET', 'INITIAL_ADMIN_PASS']) required(name)
  const mode = process.env.IRF_MODE ?? 'observe'
  if (mode !== 'setup' && mode !== 'observe' && mode !== 'managed') throw new Error('Invalid IRF_MODE')
  const review = mode === 'observe' ? reviewConfiguration() : null
  const adminOrigin = process.env.IRF_ADMIN_ORIGIN || 'http://127.0.0.1:8101'
  const origins = mode === 'managed' && adminOrigins(adminOrigin, process.env.IRF_ADMIN_LAN_IP)
  // Yappio reads session settings at construction. Plain HTTP LAN access is memory-only.
  if (origins) process.env.SESSION_ALLOWED_ORIGINS = adminOrigin
  const app = new Yappio({
    platform: {
      enabled: true,
      appId: 'irf',
      appName: review ? 'Intelligent Review Focus' : `Intelligent Review Focus (${mode})`,
      authAdmin: { enabled: false, rootAccessSupported: false, rootResetSupported: false },
    },
  })
  const setup =
    mode === 'managed'
      ? onboarding(
          setupStore(required('IRF_CONFIGURATION_DIR')),
          recordActivity,
          undefined,
          undefined,
          connectedAgents(),
        )
      : undefined
  const managed = setup && managedSession(setup, recordActivity)
  let controller = managed && webhookController(managed.hook)
  let listen: (() => Promise<void>) | undefined
  app.use((server) => {
    server.use(
      (_error: unknown, _request: unknown, response: import('node:http').ServerResponse, _next: unknown) => {
        response.writeHead(400).end()
      },
    )
    if (setup && origins) {
      setupController(server, setup, origins)
      if (process.env.IRF_ADMIN_LISTENER === 'true') listen = () => listenForAdmins(server, origins)
    }
    server.post('/webhook', (...args: Parameters<ReturnType<typeof webhookController>>) => {
      if (!controller) {
        args[1].writeHead(503).end()
        return
      }
      return controller(...args)
    })
  })
  await app.start()
  await listen?.()
  if (review)
    controller = reviewSession(review.initial, review.privateKey, review.secret, review.policy).controller
  else if (managed) await managed.start()
  else console.warn('IRF setup mode. Reviews are disabled and webhooks return 503.')
}

start().catch(() => {
  console.error('IRF startup failed')
  process.exit(1)
})
