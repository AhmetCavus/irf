import { z } from 'zod'
import { appAuth, githubClient, installation, reviewPermissions } from './github.ts'

export class SetupError extends Error {}

export const appKey = z.strictObject({
  appId: z.int().positive(),
  privateKey: z.string().trim().min(1).max(32000),
})
export type AppKey = z.infer<typeof appKey>

const events = ['issue_comment', 'pull_request']

export function manifest(origin: string, webhook: string) {
  return {
    url: new URL(webhook).origin,
    redirect_url: origin + '/github-return.html',
    public: false,
    hook_attributes: { url: webhook, active: true },
    default_permissions: reviewPermissions,
    default_events: events,
  }
}

async function check<T>(message: string, request: () => Promise<T>) {
  try {
    return await request()
  } catch {
    // Octokit errors may contain request headers, keys or the manifest code.
    throw new SetupError(message)
  }
}

function verifyAccess(app: { permissions?: object; events?: string[] }) {
  for (const [name, level] of Object.entries(reviewPermissions)) {
    const actual = Object.entries(app.permissions ?? {}).find(([key]) => key === name)?.[1]
    if (actual !== level && actual !== 'write') {
      throw new SetupError(`Grant ${name} ${level} and approve the installation permissions on GitHub.`)
    }
  }
  for (const event of events) {
    if (!app.events?.includes(event)) throw new SetupError(`Subscribe the App to ${event} on GitHub.`)
  }
}

async function authenticated(key: AppKey) {
  const auth = appAuth(key.appId, key.privateKey)
  const { token } = await auth({ type: 'app' })
  return githubClient(token)
}

async function metadataClient(key: AppKey, installationId: number) {
  const auth = appAuth(key.appId, key.privateKey)
  const { token } = await auth({ type: 'installation', installationId, permissions: { metadata: 'read' } })
  return githubClient(token)
}

export const githubSetup = {
  exchange(code: string) {
    return check(
      'GitHub could not exchange the registration code. Import the App with a fresh key.',
      async () => {
        const { data } = await githubClient().apps.createFromManifest({ code })
        return {
          key: appKey.parse({ appId: data.id, privateKey: data.pem }),
          secret: z.string().min(1).parse(data.webhook_secret),
        }
      },
    )
  },

  identify(key: AppKey) {
    return check('Check the App ID, private key and GitHub connectivity.', async () => {
      const api = await authenticated(key)
      const { data } = await api.apps.getAuthenticated()
      if (data?.id !== key.appId) throw new Error()
      const slug = z
        .string()
        .regex(/^[\w-]+$/)
        .parse(data.slug)
      return { slug, owner: data.owner && 'login' in data.owner ? data.owner.login : '' }
    })
  },

  async repositories(key: AppKey) {
    const api = await authenticated(key)
    const installations = await api.paginate(api.apps.listInstallations, { per_page: 100 })
    const repos: { id: number; name: string }[] = []
    for (const item of installations) {
      if (item.suspended_at || item.repository_selection !== 'selected') continue
      const client = await metadataClient(key, item.id)
      const available = await client.paginate(client.apps.listReposAccessibleToInstallation, {
        per_page: 100,
      })
      for (const repo of available) {
        if (!repo.archived && !repo.disabled) repos.push({ id: repo.id, name: repo.full_name })
      }
    }
    return repos.sort((a, b) => a.name.localeCompare(b.name))
  },

  async resolve(key: AppKey, repository: string, operator: string) {
    const api = await authenticated(key)
    const { data: app } = await api.apps.getAuthenticated()
    if (app?.id !== key.appId || !app.slug) throw new SetupError('Verify the GitHub App credentials.')
    verifyAccess(app)
    const [owner, repo] = repository.split('/')
    const { data: installed } = await check('Install the App on the selected repository.', () =>
      api.apps.getRepoInstallation({ owner, repo }),
    )
    if (
      installed.suspended_at ||
      installed.app_id !== key.appId ||
      installed.repository_selection !== 'selected'
    )
      throw new SetupError('Use an active installation with Only select repositories on GitHub.')
    verifyAccess(installed)

    const installationId = installed.id
    const client = await metadataClient(key, installationId)
    const { data: target } = await client.repos.get({ owner, repo })
    if (target.full_name !== repository || target.archived || target.disabled)
      throw new SetupError('Repository changed or unavailable. Refresh the selection.')
    const identity = { appId: key.appId, installationId, repositoryId: target.id, repository }
    const scoped = await check('Verify installation approval for all requested permissions.', () =>
      installation(identity, key.privateKey),
    )
    const { data: bot } = await scoped.users.getByUsername({ username: app.slug + '[bot]' })
    const { data: access } = await check('Check the GitHub login and its repository access.', () =>
      scoped.repos.getCollaboratorPermissionLevel({ owner, repo, username: operator }),
    )
    if (
      bot.type !== 'Bot' ||
      access.user?.type !== 'User' ||
      access.user.login.toLowerCase() !== operator.toLowerCase() ||
      !['write', 'admin'].includes(access.permission)
    )
      throw new SetupError('Choose a human operator with write or admin access.')
    return { ...identity, botId: bot.id, operatorId: access.user.id }
  },

  async webhook(key: AppKey, url: string, secret?: string) {
    const api = await authenticated(key)
    if (secret) {
      await check('Could not configure the dedicated App webhook. Check GitHub access.', () =>
        // Octokit reserves top-level url for the request destination.
        api.request('PATCH /app/hook/config', {
          data: { url, secret, content_type: 'json', insecure_ssl: '0' },
        }),
      )
    }
    const { data } = await api.apps.getWebhookConfigForApp()
    if (data.url !== url || data.content_type !== 'json' || data.insecure_ssl !== '0' || !data.secret)
      throw new SetupError('Webhook settings changed. Preview and enable again to restore them.')
  },
}
