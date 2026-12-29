import { useEffect, useState, type FormEvent } from 'react'
import { Button, TextField, Alert, MenuItem } from '@mui/material'
import { Badge, External, time, type Props, type Target, type Preview } from './common'
import { post, reason } from './session'
import { Confirmation } from './preferences'

function Credentials({ status, busy, act }: Props) {
  const { app, account } = status
  const [url, setUrl] = useState(app?.url ?? '')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  async function register() {
    setLoading(true)
    try {
      const { state, manifest } = await post<{ state: string; manifest: object }>({ action: 'register', url })
      sessionStorage.setItem('registration', state)
      const form = document.createElement('form')
      form.method = 'POST'
      form.action = 'https://github.com/settings/apps/new?state=' + encodeURIComponent(state)
      const field = document.createElement('input')
      field.type = 'hidden'
      field.name = 'manifest'
      field.value = JSON.stringify(manifest)
      form.append(field)
      document.body.append(form)
      form.submit()
    } catch (e) {
      setError(reason(e))
      setLoading(false)
    }
  }
  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const file = data.get('key')
    if (!(file instanceof File) || !file.size || file.size > 32000) {
      setError('Select a GitHub App private key file up to 32 KB.')
      return
    }
    e.currentTarget.reset()
    setError('')
    const key = { appId: Number(data.get('id')), privateKey: await file.text() }
    act({ action: 'import', key, url })
  }
  return (
    <div className="stack">
      {error && <Alert severity="error">{error}</Alert>}
      <TextField
        label="Public webhook URL"
        required
        placeholder="https://reviews.example.org/webhook"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        disabled={!!account}
      />
      {!account && (
        <div>
          <Button variant="contained" disabled={busy || loading || !url} onClick={register}>
            Register on GitHub
          </Button>
        </div>
      )}
      <details open={!!app}>
        <summary>{app ? 'Update private key' : 'Import an existing GitHub App'}</summary>
        <form onSubmit={upload} className="stack">
          <TextField
            name="id"
            label="App ID"
            required
            type="number"
            defaultValue={app?.appId}
            slotProps={{ htmlInput: { min: 1, readOnly: !!account } }}
          />
          <label>
            Private key (.pem)
            <input name="key" type="file" accept=".pem" required />
          </label>
          <small>
            Generate the PEM under GitHub App settings → Private keys. IRF stores it on the server.
          </small>
          <div>
            <Button type="submit" variant="outlined" disabled={busy || loading}>
              {app ? 'Update credentials' : 'Connect existing App'}
            </Button>
          </div>
        </form>
      </details>
    </div>
  )
}

function Choose({ status, busy, act }: Props) {
  const [targets, setTargets] = useState<Target[]>()
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    setError('')
    setTargets(undefined)
    setSelected('')
    post<{ accounts: Target[] }>({ action: 'accounts' })
      .then(({ accounts }) => {
        if (!active) return
        setTargets(accounts)
        if (accounts.length === 1 && !accounts[0].suspended) setSelected(String(accounts[0].installationId))
      })
      .catch((e) => {
        if (active) setError(reason(e))
      })
    return () => {
      active = false
    }
  }, [version, status.revision])
  const target = targets?.find((t) => String(t.installationId) === selected)
  return (
    <section>
      <h2>Choose your installation</h2>
      <p>Install the App for the account IRF will manage. You can grant all repositories or select a few.</p>
      <div className="row">
        <External href={'https://github.com/apps/' + status.app?.slug + '/installations/new'}>
          Install on GitHub
        </External>
        <Button disabled={busy} onClick={() => setVersion((v) => v + 1)}>
          Refresh installations
        </Button>
      </div>
      {error && <Alert severity="warning">{error}</Alert>}
      {targets && !targets.length && <p>No installations found. Install the App above, then refresh.</p>}
      {!!targets?.length && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            if (target)
              act({
                action: 'select',
                accountId: target.accountId,
                installationId: target.installationId,
                operator: new FormData(e.currentTarget).get('operator'),
              })
          }}
        >
          <TextField
            select
            label="GitHub account"
            required
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            {targets.map((t) => (
              <MenuItem key={t.installationId} disabled={t.suspended} value={String(t.installationId)}>
                @{t.login} ·{' '}
                {t.suspended ? 'Suspended' : t.grant === 'all' ? 'All repositories' : 'Selected repositories'}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            name="operator"
            label="Human operator’s GitHub login"
            required
            defaultValue={status.app?.owner}
            helperText="This person can request reviews with write or admin access."
          />
          <small>This instance will be bound to the selected account. All repositories start disabled.</small>
          <div>
            <Button type="submit" disabled={!target || busy} variant="contained">
              Confirm account
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}

export function Connection(props: Props & { last?: number }) {
  const { status, go, act, busy, last } = props
  const { account, app } = status
  const [resume, setResume] = useState<Preview>()
  if (status.migrationPending)
    return (
      <section>
        <h2>Verify your previous connection</h2>
        <p>Reviews are off. Restore GitHub access and retry to migrate your saved selection.</p>
        <Button disabled={busy} onClick={() => act({ action: 'discover' })}>
          Retry verification
        </Button>
      </section>
    )
  if (!app)
    return (
      <section>
        <h2>Connect a dedicated GitHub App</h2>
        <p>
          Use your public HTTPS address ending in <code>/webhook</code>. Keep this administration page
          private.
        </p>
        <Credentials {...props} />
      </section>
    )
  return (
    <>
      <section>
        <div className="split">
          <h2>{app.slug}</h2>
          <Badge tone={account && !account.suspended ? 'good' : ''}>
            {account?.suspended ? 'Suspended' : account ? 'Connected' : 'App verified'}
          </Badge>
        </div>
        <dl>
          <dt>App owner</dt>
          <dd>
            @{app.owner} · App {app.appId}
          </dd>
          <dt>Webhook</dt>
          <dd>
            {app.url} · {app.webhookConfigured ? 'Configured' : 'Set on first enable'}
          </dd>
          {account && (
            <>
              <dt>Installation</dt>
              <dd>
                @{account.login} · {account.grant === 'all' ? 'All' : 'Selected'} repositories ·{' '}
                {account.installationId}
              </dd>
              <dt>Operator</dt>
              <dd>@{account.operator}</dd>
              <dt>Required permissions</dt>
              <dd>
                Read contents, issues, checks and actions. Write pull request comments with Pull requests read
                and write access.
              </dd>
              <dt>Last signed delivery</dt>
              <dd>{last ? time(last) : 'No retained delivery'}</dd>
            </>
          )}
        </dl>
        {account && (
          <div className="row">
            <Button variant="contained" onClick={() => go('Repositories')}>
              Manage repositories
            </Button>
            {app.webhookConfigured && (
              <Button
                variant="outlined"
                disabled={busy || account.suspended}
                onClick={() =>
                  status.enabled ? act({ action: 'pause' }) : act({ action: 'resume' }, setResume)
                }
              >
                {status.enabled ? 'Pause account' : 'Resume account'}
              </Button>
            )}
            <External href={'https://github.com/apps/' + app.slug + '/installations/new'}>
              Manage access
            </External>
          </div>
        )}
      </section>
      {!account && <Choose {...props} />}
      {!status.enabled && (
        <section>
          <details>
            <summary>Update credentials</summary>
            <Credentials {...props} />
          </details>
        </section>
      )}
      {resume && <Confirmation {...props} preview={resume} close={() => setResume(undefined)} />}
    </>
  )
}
