import { readFileSync } from 'node:fs'
import { createServer, type ServerResponse, type RequestListener } from 'node:http'
import { once } from 'node:events'
import { adminRoute, requestOrigin } from '../services/admin-access.ts'
import { isPrivateRuntimeAddress } from '../services/local.ts'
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

// Serve only the private workspace through the published Docker port. Reuse
// the same Yappio application, authentication and request parsing as the API.
export async function listenForAdmins(server: YappioServer, origins: Map<string, string>) {
  function isHandler(value: unknown): value is RequestListener {
    return typeof value === 'function'
  }
  if (!isHandler(server)) throw Error('Missing Yappio request handler')
  const listener = createServer((req, res) => {
    const ip = req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? ''
    if ((ip !== '127.0.0.1' && !isPrivateRuntimeAddress(ip)) || !requestOrigin(origins, req)) {
      res.writeHead(403).end()
      return
    }
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(302, { Location: '/setup' }).end()
      return
    }
    if (!adminRoute(req)) {
      res.writeHead(404).end()
      return
    }
    server(req, res)
  })
  listener.listen(8101, '0.0.0.0')
  await once(listener, 'listening')
}

export function setupController(
  server: YappioServer,
  setup: ReturnType<typeof onboarding>,
  origins: Map<string, string>,
) {
  function privateRequest(req: Request, res: ServerResponse) {
    res.removeHeader('Access-Control-Allow-Origin')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://github.com; object-src 'none'",
    )
    const origin = requestOrigin(origins, req)
    if (!origin) {
      res.writeHead(403).end()
      return undefined
    }
    return origin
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
    const origin = privateRequest(req, res)
    if (!origin) return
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
