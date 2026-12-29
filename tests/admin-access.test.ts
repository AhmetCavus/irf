import test from 'node:test'
import assert from 'node:assert/strict'
import { adminOrigins, requestOrigin, adminRoute } from '../server/services/admin-access.ts'

test('LAN access requires explicit private IP, exact host and matching POST origin', () => {
  const local = 'http://127.0.0.1:8101'
  const lan = '192.168.10.5'
  const host = lan + ':8101'
  const origin = 'http://' + host
  const req = { method: 'POST', url: '/setup/api', headers: { host, origin } }
  assert.equal(requestOrigin(adminOrigins(local), req), undefined)
  const allowed = adminOrigins(local, lan)
  assert.equal(requestOrigin(allowed, req), origin)
  assert.equal(requestOrigin(allowed, { ...req, headers: { host, origin: local } }), undefined)
  assert.equal(requestOrigin(allowed, { ...req, headers: { host } }), undefined)
  assert.equal(requestOrigin(allowed, { ...req, headers: { host: '127.0.0.1:8101', origin: local } }), local)
  for (const address of [
    '0.0.0.0',
    'example.com',
    '127.0.0.1',
    '169.254.169.254',
    '1.1.1.1',
    '192.168.10.5:8101',
    '::',
  ]) {
    assert.throws(() => adminOrigins(local, address))
  }
})
test('the published admin port serves the sign-in flow and rejects unrelated Yappio routes', () => {
  for (const url of ['/setup', '/setup.css', '/setup.js', '/github-return.html?code=test'])
    assert.ok(adminRoute({ method: 'GET', url, headers: {} }))
  for (const url of [
    '/authenticate',
    '/authenticate/refresh',
    '/authenticate/logout',
    '/otp/verify',
    '/setup/api',
  ])
    assert.ok(adminRoute({ method: 'POST', url, headers: {} }))
  for (const url of [
    '/webhook',
    '/profile',
    '/collection',
    '/yappio/health',
    '/setup/../authenticate',
    '/authenticate/register',
  ]) {
    for (const method of ['GET', 'POST']) assert.equal(adminRoute({ method, url, headers: {} }), false)
  }
})

test('session requests are POST-only and bound to the exact private workspace origin', () => {
  const host = 'admin.internal:8443'
  const origin = 'https://' + host
  const allowed = adminOrigins(origin)
  for (const url of ['/authenticate/refresh', '/authenticate/logout']) {
    const req = { method: 'POST', url, headers: { host, origin } }
    assert.equal(requestOrigin(allowed, req), origin)
    assert.equal(requestOrigin(allowed, { ...req, headers: { host } }), undefined)
    assert.equal(requestOrigin(allowed, { ...req, headers: { host, origin: 'http://' + host } }), undefined)
    assert.equal(adminRoute({ ...req, method: 'GET' }), false)
    assert.equal(adminRoute({ ...req, url: url + '/extra' }), false)
  }
})
