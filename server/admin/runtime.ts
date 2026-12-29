import { setTimeout as sleep } from 'node:timers/promises'
import { githubRepository, installation } from '../repositories/github.ts'
import { jobRepository } from '../repositories/jobs.ts'
import { generate } from '../repositories/inference.ts'
import { assessmentCache } from '../services/assessments.ts'
import { work } from '../services/review.ts'
import { receive } from '../services/webhook.ts'
import { managedWebhook, guard, scheduler } from '../services/managed.ts'
import type { Onboarding } from '../services/onboarding.ts'
import type { RecordActivity, Outcome, Activity } from '../services/activity.ts'

export function managedSession(setup: Onboarding, record: RecordActivity) {
  const assessments = assessmentCache()
  const hook = managedWebhook(
    setup,
    async (policy, body, event, delivery) => {
      const scope = guard(setup, policy)
      async function connect() {
        const token = await installation(policy, scope.key())
        return githubRepository(scope.policy(), token)
      }
      let client: ReturnType<typeof connect> | undefined
      const github = () => (client ??= connect())
      return receive(
        policy,
        {
          async pull(pr) {
            return (await github()).pull(pr)
          },
          async authorized(pr, comment) {
            return (await github()).authorized(pr, comment)
          },
        },
        jobRepository(policy),
        event,
        delivery,
        body,
        (pr, outcome) => {
          void record(
            {
              installation: policy.installationId,
              repository: policy.repositoryId,
              pr,
              kind: 'review',
              outcome,
              at: Date.now(),
            },
            policy.retentionDays,
          ).catch(() => console.error('IRF activity storage unavailable'))
        },
      )
    },
    record,
  )
  const poll = scheduler(setup, async (policy) => {
    const jobs = jobRepository(policy)
    const key = await jobs.next(Date.now())
    if (!key) return false
    const scope = guard(setup, policy)
    const pr = Number(key.split(':')[2])
    function note(outcome: Outcome, detail?: Pick<Activity, 'stage' | 'httpStatus' | 'issue'>) {
      void record(
        {
          installation: policy.installationId,
          repository: policy.repositoryId,
          pr,
          kind: 'review',
          outcome,
          ...detail,
          at: Date.now(),
        },
        policy.retentionDays,
      ).catch(() => console.error('IRF activity storage unavailable'))
    }
    let published = false
    const result = await work(
      {
        jobs,
        async prepare(job) {
          if (job.state !== 'published') note('started')
          await scope.verify()
          const token = await installation(policy, scope.key())
          const client = githubRepository(scope.policy(), token, async () => {
            const writer = await installation(policy, scope.key(), 'publish')
            scope.policy()
            return writer
          })
          return {
            jobs,
            assessments,
            generate,
            previous: jobs.previous,
            policy: scope.policy,
            beforePublish: scope.verify,
            github: {
              ...client,
              async publish(...args) {
                scope.policy()
                const id = await client.publish(...args)
                published = true
                return id
              },
            },
            async record(facts) {
              await jobs.record(facts)
              published = false
              note(
                facts.gaps || facts.truncated || facts.examined < facts.total ? 'incomplete' : 'published',
                { issue: facts.issue },
              )
            },
          }
        },
      },
      key,
    )
    if (result) note('retry', result)
    else if (published) note('refreshed')

    return true
  })
  async function start() {
    await setup.restore()
    while (true) {
      try {
        await poll()
      } catch {
        console.error('IRF worker unavailable')
      }
      await sleep(1000)
    }
  }
  return { hook, start }
}
