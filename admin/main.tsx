import { useEffect, useState, useRef, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Alert, Button, createTheme, ThemeProvider, TextField, LinearProgress } from '@mui/material'
import {
  Activity,
  ArrowRight,
  BookOpen,
  GitPullRequest,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelsTopLeft,
  Plug,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react'
import { Badge, time, type Page, type View, type Action, type Query, type Preview } from './common'
import { client, authenticate, post, reason } from './session'
import { Connection } from './connection'
import { Dashboard, Collection } from './views'
import { PreferencesEditor } from './preferences'

const theme = createTheme({
  palette: { primary: { main: '#086c5b' }, background: { default: '#f6f8fa' }, text: { primary: '#192d35' } },
  typography: {
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    button: { textTransform: 'none', fontWeight: 600 },
  },
  shape: { borderRadius: 9 },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiTextField: { defaultProps: { size: 'small', fullWidth: true } },
    MuiOutlinedInput: { styleOverrides: { root: { backgroundColor: '#fff', fontSize: 15 } } },
  },
})
const callback = new URLSearchParams(location.hash.slice(1))
history.replaceState(null, '', '/setup')
const pages = {
  Dashboard: LayoutDashboard,
  Connection: Plug,
  Repositories: BookOpen,
  Reviews: GitPullRequest,
  Activity,
  Settings,
}
const brand = (
  <div className="brand">
    <span>
      <PanelsTopLeft size={22} />
    </span>{' '}
    IRF
  </div>
)
const initial = (page: Page): Query => ({
  page,
  filter: page === 'Reviews' ? 'published' : 'all',
  offset: 0,
  search: '',
})

function Admin() {
  const [restoring, setRestoring] = useState(true)
  const [signed, setSigned] = useState(false)
  const [otp, setOtp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState(initial('Dashboard'))
  const [view, setView] = useState<View>()
  const [open, setOpen] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const sequence = useRef(0)
  const { page } = query
  const go = (next: Page) => {
    setView(undefined)
    setQuery(initial(next))
    setOpen(false)
    setError('')
  }
  useEffect(() => {
    const unsubscribe = client.subscribe((event) => {
      if (event.type !== 'signed_out') return
      sequence.current++
      setSigned(false)
      setOtp(false)
      go('Dashboard')
      if (event.reason === 'refresh_rejected') setError('Your session ended. Sign in again.')
    })
    void run(async () => {
      if ((await client.restoreSession()).success) await enterWorkspace()
    }).finally(() => setRestoring(false))
    return unsubscribe
  }, [])
  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    event.currentTarget.reset()
    void run(async () => {
      if ((await authenticate(form)) === 'otp') {
        setOtp(true)
        return
      }
      setOtp(false)
      await enterWorkspace()
    })
  }
  async function enterWorkspace() {
    await post({ action: 'status' })
    if (!client.isInitialized()) return
    setSigned(true)
    if (callback.has('code') || callback.has('state')) {
      const code = callback.get('code'),
        state = callback.get('state')
      callback.delete('code')
      callback.delete('state')
      const expected = sessionStorage.getItem('registration')
      sessionStorage.removeItem('registration')
      go('Connection')
      if (!code || !expected || expected !== state) {
        setError('Registration did not match this session. Start again.')
        return
      }
      await post({ action: 'exchange', code, state })
      setRefresh((v) => v + 1)
    }
  }
  const act: Action = (body, after) =>
    void run(async () => {
      const result = await post<Preview>(body).catch((error) => {
        setRefresh((v) => v + 1)
        throw error
      })
      if (!client.isInitialized()) return
      if (after) after(result)
      else setRefresh((v) => v + 1)
    })
  useEffect(() => {
    if (!signed) return
    const id = ++sequence.current
    let loading = false
    async function load() {
      if (loading || document.hidden) return
      loading = true
      try {
        const result = await post<View>({ action: 'view', ...query })
        if (id === sequence.current) setView(result)
      } catch (e) {
        if (id === sequence.current) setError(reason(e))
      } finally {
        loading = false
      }
    }
    const first = setTimeout(load, query.search ? 200 : 0)
    const liveReviews = query.page === 'Dashboard' || (query.page === 'Reviews' && query.filter === 'pending')
    const poll = setInterval(load, liveReviews ? 5000 : 30000)
    document.addEventListener('visibilitychange', load)
    return () => {
      sequence.current++
      clearTimeout(first)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', load)
    }
  }, [signed, query, refresh])
  const notice = error && (
    <Alert severity="error" onClose={() => setError('')}>
      {error}
    </Alert>
  )
  if (restoring) return <LinearProgress aria-label="Restoring session" />
  if (!signed)
    return (
      <div className="login">
        <main>
          {brand}
          <p className="eyebrow">Intelligent Review Focus</p>
          <h1>{otp ? 'Verify your email' : 'Administrator sign-in'}</h1>
          <p>
            {callback.has('code')
              ? 'Sign in again to finish registering your GitHub App.'
              : otp
                ? 'Enter the verification code sent to your email.'
                : 'Use your Yappio account to manage GitHub connections and reviews.'}
          </p>
          {!window.isSecureContext && (
            <Alert severity="warning">
              This connection is unencrypted. Use private HTTPS or a localhost tunnel to stay signed in after
              a reload.
            </Alert>
          )}
          {notice}
          <form onSubmit={signIn} className="stack">
            {otp ? (
              <TextField
                autoFocus
                required
                label="Email verification code"
                name="otp"
                autoComplete="one-time-code"
              />
            ) : (
              <>
                <TextField
                  required
                  name="login"
                  autoComplete="username"
                  label="Administrator login"
                  defaultValue="admin"
                />
                <TextField
                  required
                  name="password"
                  autoComplete="current-password"
                  label="Password"
                  type="password"
                />
              </>
            )}
            <Button
              size="large"
              variant="contained"
              type="submit"
              endIcon={<ArrowRight size={18} />}
              disabled={busy}
            >
              {otp ? 'Verify' : 'Sign in'}
            </Button>
            {otp && (
              <Button
                onClick={() => {
                  client.reset()
                  setOtp(false)
                }}
              >
                Back to sign-in
              </Button>
            )}
          </form>
        </main>
      </div>
    )
  const status = view?.status
  const account = status?.account
  const props = status && { status, go, act, busy, error }
  return (
    <div className="layout">
      <header className="mobile">
        {brand}
        <button aria-label="Toggle navigation" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </header>
      {open && <button className="shade" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <aside className={open ? 'open' : ''}>
        {brand}
        <div className="eyebrow">Administration</div>
        <nav>
          {Object.entries(pages).map(([title, Icon]) => (
            <button
              key={title}
              aria-current={page === title ? 'page' : undefined}
              onClick={() => go(title as Page)}
            >
              <Icon size={18} />
              {title}
            </button>
          ))}
        </nav>
        <div className="account">
          <div className="row">
            <strong>{account ? '@' + account.login : 'IRF administrator'}</strong>
          </div>
          <small>{status?.running ? 'Observe active' : 'Reviews off'}</small>
        </div>
        <button disabled={busy} onClick={() => void run(() => client.signOut())}>
          <LogOut size={17} />
          Sign out
        </button>
      </aside>
      <main className="workspace">
        {(busy || (!view && !error)) && <LinearProgress className="progress" />}
        <div className="heading">
          <div>
            <div className="eyebrow">Intelligent Review Focus</div>
            <h1>{page}</h1>
          </div>
          {account && (
            <Button
              variant="outlined"
              disabled={busy}
              startIcon={<RefreshCw size={16} />}
              onClick={() => act({ action: 'discover' })}
            >
              Refresh access
            </Button>
          )}
        </div>
        {account && (
          <div className="sub">
            <Badge tone={status?.running ? 'good' : ''}>
              {status?.running ? 'Observe active' : 'Reviews off'}
            </Badge>{' '}
            @{account.login} · Last sync {time(account.synced)}
          </div>
        )}
        {notice}
        {status?.problem && (
          <Alert
            severity="warning"
            action={
              <Button disabled={busy} onClick={() => act({ action: 'discover' })}>
                Retry
              </Button>
            }
          >
            Last known configuration · {status.problem}
          </Alert>
        )}
        {view &&
          props &&
          (page === 'Dashboard' ? (
            <Dashboard {...props} view={view} />
          ) : page === 'Connection' ? (
            <Connection {...props} last={view.last} />
          ) : !account ? (
            <section>
              <h2>Connect a GitHub account</h2>
              <p>Choose an installation to manage its repositories.</p>
              <Button variant="contained" onClick={() => go('Connection')}>
                Open Connection
              </Button>
            </section>
          ) : page === 'Settings' ? (
            <PreferencesEditor {...props} key={status?.revision} />
          ) : (
            <Collection {...props} view={view} query={query} set={setQuery} />
          ))}
      </main>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <ThemeProvider theme={theme}>
    <Admin />
  </ThemeProvider>,
)
