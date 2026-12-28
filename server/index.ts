import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { Yappio } from 'yappio'
import { parsePolicy } from '../core/policy.ts'
import { webhookController } from './controllers/webhook.ts'
import { githubRepository, installation } from './repositories/github.ts'
import { jobRepository } from './repositories/jobs.ts'
import { generate } from './services/local.ts'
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

async function start() {
  for (const name of ['DB_URI', 'JWT_SECRET', 'INITIAL_ADMIN_PASS']) required(name)
  const mode = process.env.IRF_MODE ?? 'observe'
  if (mode !== 'setup' && mode !== 'observe') throw new Error('Invalid IRF_MODE')
  const review = mode === 'observe' ? reviewConfiguration() : null
  const app = new Yappio({
    platform: {
      enabled: true,
      appId: 'irf',
      appName: review ? 'Intelligent Review Focus' : 'Intelligent Review Focus (setup)',
      authAdmin: { enabled: false, rootAccessSupported: false, rootResetSupported: false },
    },
  })
  let controller: ReturnType<typeof webhookController> | undefined
  app.use((server) => {
    server.use(
      (_error: unknown, _request: unknown, response: import('node:http').ServerResponse, _next: unknown) => {
        response.writeHead(400).end()
      },
    )
    server.post('/irf/webhook', (...args: Parameters<ReturnType<typeof webhookController>>) => {
      if (!controller) {
        args[1].writeHead(503).end()
        return
      }
      return controller(...args)
    })
  })
  await app.start()
  if (!review) {
    console.warn('IRF setup mode. Reviews are disabled and webhooks return 503.')
    return
  }
  const { initial, policy, secret, privateKey } = review
  const jobs = jobRepository(initial)
  let cached: Awaited<ReturnType<typeof installation>> | undefined
  let expires = 0
  async function github() {
    if (!cached || Date.now() > expires) {
      cached = await installation(initial, privateKey)
      expires = Date.now() + 45 * 60000
    }
    return githubRepository(policy(), cached)
  }
  const live = {
    async pull(pr: number) {
      return (await github()).pull(pr)
    },
    async authorized(pr: number, comment: number) {
      return (await github()).authorized(pr, comment)
    },
  }
  controller = webhookController((...args) => webhook(policy(), secret, live, jobs)(...args))
  for (;;) {
    try {
      const key = await jobs.next(Date.now())
      if (key) await work({ policy, record: jobs.record, github: await github(), generate, jobs }, key)
    } catch {
      console.error('IRF worker unavailable')
    }
    await sleep(1000)
  }
}

start().catch(() => {
  console.error('IRF startup failed')
  process.exit(1)
})
