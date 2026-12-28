import test from 'node:test'
import assert from 'node:assert/strict'
import example from '../examples/observe.json' with { type: 'json' }
import { parsePolicy } from '../core/policy.ts'
import { isPrivateRuntimeAddress } from '../server/services/local.ts'

test('Observe defaults to loopback and rejects arbitrary inference routes', () => {
  const local = parsePolicy(example).local
  assert.ok(local && local.host !== 'agent')
  assert.equal(local.port, 11434)
  assert.equal(parsePolicy(example).local?.host, undefined)
  assert.equal(parsePolicy({ ...example, local: null }).local, null)
  for (const change of [
    { mode: 'validate' },
    { operatorId: 0 },
    { repository: '*' },
    { local: { ...example.local, url: 'https://example.com' } },
    { local: { ...example.local, host: 'example.com' } },
    { local: { ...example.local, host: '10.0.0.1' } },
    { fallback: true },
  ]) {
    assert.throws(() => parsePolicy({ ...example, ...change }))
  }
})

test('the explicit Docker Ollama route only accepts private IPv4 addresses', () => {
  const docker = parsePolicy({ ...example, local: { ...example.local, host: 'ollama' } })
  assert.equal(docker.local?.host, 'ollama')
  for (const ip of ['10.0.0.2', '172.16.0.2', '172.31.255.254', '192.168.1.2'])
    assert.ok(isPrivateRuntimeAddress(ip))
  for (const ip of ['172.15.0.2', '172.32.0.2', '169.254.169.254', '8.8.8.8', '::1'])
    assert.equal(isPrivateRuntimeAddress(ip), false)
})
