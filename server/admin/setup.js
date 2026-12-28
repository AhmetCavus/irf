const el = (id) => document.getElementById(id)
const show = (id, on) => {
  el(id).hidden = !on
}
const value = (id) => el(id).value.trim()
const lines = (id) =>
  value(id)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
let token
let confirmation
let current
const introduction = el('intro').textContent
let callback = new URLSearchParams(location.hash.slice(1))
history.replaceState(null, '', '/setup')

function notify(message) {
  el('notice').textContent = message
  show('notice', !!message)
}

function bind(id, handler) {
  const item = el(id)
  item.addEventListener(item.tagName === 'FORM' ? 'submit' : 'click', async (event) => {
    event.preventDefault()
    const buttons = document.querySelectorAll('button')
    for (const button of buttons) button.disabled = true
    notify('Working…')
    try {
      await handler()
      if (el('notice').textContent === 'Working…') notify('')
    } catch (error) {
      notify(error.message)
    } finally {
      for (const button of buttons) button.disabled = false
    }
  })
}

async function post(path, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    redirect: 'error',
  })
  if (path === '/setup/api' && response.status === 403) {
    token = undefined
    show('dashboard', false)
    show('logout', false)
    show('login', true)
    show('credentials', true)
    show('second', false)
    throw new Error('Sign in with a current Yappio administrator account.')
  }
  if (!response.ok && path !== '/setup/api') throw new Error('Sign-in failed. Check your credentials.')
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Unable to complete setup.')
  return result
}
const api = (action, data = {}) => post('/setup/api', { action, ...data })

function webhook() {
  const url = value('webhook')
  if (!/^https:\/\/[^/?#@]+\/webhook$/.test(url)) throw new Error('Enter an HTTPS URL ending in /webhook.')
  return url
}

function clearPreview() {
  confirmation = undefined
  show('preview', false)
}

async function discover() {
  clearPreview()
  const select = el('repository')
  const previous = current.app.selection?.policy.repositoryId || Number(select.value)
  select.replaceChildren(new Option('Select a repository', ''))
  const { repositories } = await api('discover')
  for (const repo of repositories) {
    select.add(new Option(repo.name, repo.id, false, previous === repo.id))
  }
  if (!repositories.length)
    notify('No eligible repositories yet. Install the App for selected repositories and refresh.')
}

async function render(status) {
  current = status
  el('intro').textContent = introduction
  const { app, running, problem, lastDelivery } = status
  clearPreview()
  show('login', false)
  show('logout', true)
  show('dashboard', true)
  show('connect', !app)
  show('overview', !!app)
  show('configure', !!app && !running)
  notify(problem)
  if (!app) return
  const policy = app.selection?.policy
  el('appName').textContent = app.slug
  el('badge').textContent = running ? 'Observe enabled' : 'Reviews off'
  el('badge').classList.toggle('active', running)
  el('summary').textContent = policy
    ? policy.repository + ' · @' + app.selection.operator + ' · ' + app.url
    : 'App connected. Choose a repository to continue.'
  el('delivery').textContent = running
    ? lastDelivery
      ? 'Last signed delivery this session: ' + new Date(lastDelivery).toLocaleString()
      : 'Waiting for a signed delivery. Check Recent deliveries in the GitHub App settings.'
    : ''
  show('pause', running || !!problem)
  show('replace', !running)
  if (running) return
  el('webhook').value = app.url
  el('appId').value = app.appId
  el('appId').readOnly = el('webhook').readOnly = !!policy
  show('register', !policy)
  el('install').href = 'https://github.com/apps/' + app.slug + '/installations/new'
  el('operator').value = app.selection?.operator || app.owner
  el('protected').value = policy?.protectedPrefixes.join('\n') || ''
  el('scope').value = policy?.scopePrefixes.join('\n') || ''
  el('model').value = policy?.local?.model || ''
  el('days').value = policy?.retentionDays || 30
  if (!problem) await discover()
}

async function signedIn() {
  if (!token) throw new Error('Sign-in failed.')
  const status = await api('status')
  const code = callback.get('code')
  const state = callback.get('state')
  callback = new URLSearchParams()
  if (!code && !state) return render(status)
  const expected = sessionStorage.getItem('registration')
  sessionStorage.removeItem('registration')
  if (!expected || expected !== state || !code) {
    await render(status)
    throw new Error('Registration did not match this session. Start again.')
  }
  try {
    await render(await api('exchange', { code, state }))
  } catch (error) {
    if (el('dashboard').hidden) await render(status)
    throw error
  }
}

if (callback.has('code')) el('intro').textContent = 'Sign in again to finish the GitHub App registration.'
bind('credentials', async () => {
  const password = el('password').value
  el('password').value = ''
  const { data } = await post('/authenticate', { email: value('loginName'), password })
  token = data.token
  if (data.otp) {
    show('credentials', false)
    show('second', true)
    return
  }
  await signedIn()
})
bind('second', async () => {
  const result = await post('/otp/verify', { otp: value('otp') })
  el('otp').value = ''
  token = result.token
  await signedIn()
})
bind('logout', () => location.replace('/setup'))
bind('refresh', async () => render(await api('status')))
bind('pause', async () => render(await api('pause')))
bind('replace', () => {
  show('connect', true)
  el('existing').open = true
  clearPreview()
})
bind('register', async () => {
  const { state, manifest } = await api('register', { url: webhook() })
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
})
bind('import', async () => {
  const file = el('key').files[0]
  if (!file || file.size > 32000) throw new Error('Choose a GitHub App private key file.')
  el('key').value = ''
  const key = { appId: Number(value('appId')), privateKey: await file.text() }
  await render(await api('import', { key, url: webhook() }))
})
bind('discover', discover)
el('preferences').addEventListener('input', clearPreview)
bind('preferences', async () => {
  const repository = el('repository').selectedOptions[0].text
  const result = await api('preview', {
    repository,
    repositoryId: Number(value('repository')),
    operator: value('operator'),
    protectedPrefixes: lines('protected'),
    scopePrefixes: lines('scope'),
    retentionDays: Number(value('days')),
    model: value('model'),
  })
  confirmation = result.confirmation
  el('target').textContent =
    repository + ' · @' + result.selection.operator + ' can request a review with /irf review.'
  el('policy').textContent = JSON.stringify(result.selection.policy, null, 2)
  el('warning').textContent =
    'This sets the webhook URL and secret for the entire App. Destination: ' + result.url
  show('preview', true)
  el('enable').focus()
})
bind('enable', async () => {
  const code = confirmation
  clearPreview()
  await render(await api('enable', { confirmation: code }))
})
