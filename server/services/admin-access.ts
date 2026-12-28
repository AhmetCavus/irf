import { isIPv4 } from 'node:net'
import type { IncomingMessage } from 'node:http'
import { isPrivateRuntimeAddress } from './local.ts'

export function adminOrigins(origin: string, lanIP?: string) {
  const url = new URL(origin)
  if (
    origin !== url.origin ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
  ) {
    throw new Error('Use a private HTTPS origin or loopback HTTP for IRF_ADMIN_ORIGIN.')
  }
  const origins = new Map([[url.host, url.origin]])
  if (lanIP) {
    if (!isIPv4(lanIP) || !isPrivateRuntimeAddress(lanIP))
      throw new Error('Use a private IPv4 address for IRF_ADMIN_LAN_IP.')
    origins.set(lanIP + ':8101', 'http://' + lanIP + ':8101')
  }
  return origins
}

type Request = Pick<IncomingMessage, 'headers' | 'method' | 'url'>
export function requestOrigin(origins: Map<string, string>, req: Request) {
  const origin = origins.get(req.headers.host ?? '')
  if (req.method === 'POST' && origin !== req.headers.origin) return
  return origin
}

const pages = new Set(['/setup', '/setup.js', '/setup.css', '/github-return.html'])
const actions = new Set([
  '/authenticate',
  '/authenticate/refresh',
  '/authenticate/logout',
  '/otp/verify',
  '/setup/api',
])

// The LAN socket must not expose Yappio's generic APIs or the GitHub webhook.
export function adminRoute(req: Request) {
  const path = req.url?.split('?', 1)[0] ?? ''
  return req.method === 'GET' ? pages.has(path) : req.method === 'POST' && actions.has(path)
}
