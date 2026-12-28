import { readFileSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { retrieveProfileFromToken, type YappioServer } from 'yappio'
import { view } from '../repositories/administration.ts'
import { SetupError } from '../repositories/github-app.ts'
import type { onboarding } from '../services/onboarding.ts'

type Request = Parameters<typeof retrieveProfileFromToken>[0]

async function administrator(request: Request) {
  const match = /^Bearer [\w-]+\.([\w-]+)\.[\w-]+$/.exec(request.headers.authorization ?? '')
  if (!match) return
  try {
    // Yappio verifies the JWT and loads the current role. Reject OTP and reset tokens too.
    const profile = await retrieveProfileFromToken(request)
    const claims = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8'))
    if (claims.apiMode !== true || !['admin', 'root'].includes(claims.role)) return
    if (profile?.role === 'admin' || profile?.role === 'root') return String(profile._id)
  } catch {
    return
  }
}

export function adminOrigin(value: string) {
  const url = new URL(value)
  if (
    value !== url.origin ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
  ) {
    throw new Error('Use a private HTTPS origin or loopback HTTP for IRF_ADMIN_ORIGIN.')
  }
  return url.origin
}

export function setupController(server: YappioServer, setup: ReturnType<typeof onboarding>, origin: string) {
  const host = new URL(origin).host
  function privateRequest(req: Request, res: ServerResponse) {
    res.removeHeader('Access-Control-Allow-Origin')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://github.com; object-src 'none'",
    )
    if (req.headers.host !== host || (req.method === 'POST' && req.headers.origin !== origin)) {
      res.writeHead(403).end()
      return false
    }
    return true
  }

  for (const [path, name, mime] of [
    ['/setup', 'index.html', 'text/html'],
    ['/setup.js', 'dist/setup.js', 'text/javascript'],
    ['/setup.css', 'setup.css', 'text/css'],
  ]) {
    const source = readFileSync(new URL('./' + name, import.meta.url))
    server.get(path, (req: Request, res: ServerResponse) => {
      if (privateRequest(req, res))
        res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' }).end(source)
    })
  }
  server.post('/setup/api', async (req: Request, res: ServerResponse) => {
    if (!privateRequest(req, res)) return
    const admin = await administrator(req)
    if (!admin) return res.writeHead(403).end()
    res.setHeader('Content-Type', 'application/json')
    try {
      res.end(
        JSON.stringify(
          req.body?.action === 'view'
            ? await view(setup, req.body)
            : await setup.run(req.body, admin, origin),
        ),
      )
    } catch (error) {
      const message = error instanceof SetupError ? error.message : 'Configuration unavailable.'
      res.writeHead(400).end(JSON.stringify({ error: message }))
    }
  })
}
