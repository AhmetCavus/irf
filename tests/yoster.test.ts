import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { parseEnv } from 'node:util'
import { yosterIssues } from '../verification/yoster.ts'

const replicaSetUri = 'mongodb://user:pass@mongo1:27017,mongo2:27017/irf_observe?replicaSet=rs0&authSource=admin'

test('Yoster accepts authenticated replica sets and SRV connections in setup mode', () => {
  const host = { IRF_MODE: 'setup', JWT_SECRET: 'test', INITIAL_ADMIN_PASS: 'test' }
  for (const uri of [
    replicaSetUri,
    'mongodb://user:p%40ss@[::1]:27017,[::2]:27017/irf_observe',
    'mongodb+srv://user:pass@cluster.example.com/irf_observe',
  ]) {
    assert.deepEqual(yosterIssues({ ...host, DB_URI_DOCKER: uri }), [])
  }
})

test('Yoster rejects invalid seed lists and credentials without printing the URI', () => {
  const host = { IRF_MODE: 'setup', JWT_SECRET: 'test', INITIAL_ADMIN_PASS: 'test' }
  for (const uri of [
    'mongodb://user:canary@mongo1:27017,,mongo2:27017/irf_observe',
    'mongodb://user:canary@mongo1:bad/irf_observe',
    'mongodb+srv://user:canary@mongo1,mongo2/irf_observe',
    'mongodb://user:canary@mongo1:27017,mongo2:27017/other',
    'mongodb://mongo1:27017,mongo2:27017/irf_observe',
    'mongodb://user:REPLACE_ME@mongo1:27017,mongo2:27017/irf_observe',
  ]) {
    const issues = yosterIssues({ ...host, DB_URI_DOCKER: uri })
    assert.equal(issues.length, 1)
    assert.match(issues[0], /DB_URI_DOCKER/)
    assert.doesNotMatch(issues[0], /canary|mongo1|REPLACE_ME/)
  }
})

test('setup and managed modes skip GitHub files and still require host credentials', () => {
  const host = {
    JWT_SECRET: 'test',
    INITIAL_ADMIN_PASS: 'test',
    DB_URI_DOCKER: 'mongodb://test:test@shared-mongo:27017/irf_observe?authSource=irf_observe',
  }
  for (const IRF_MODE of ['setup', 'managed']) {
    assert.deepEqual(yosterIssues({ ...host, IRF_MODE }), [])
    assert.match(yosterIssues({ IRF_MODE }).join(' '), /JWT_SECRET.*INITIAL_ADMIN_PASS.*DB_URI_DOCKER/)
  }
  assert.match(yosterIssues(host).join(' '), /IRF_WEBHOOK_SECRET.*IRF_POLICY_FILE.*IRF_PRIVATE_KEY_FILE/)
  assert.match(yosterIssues({ ...host, IRF_MODE: 'other' }).join(' '), /IRF_MODE/)
})

test('Yoster reports missing settings together without exposing private values', () => {
  const issues = yosterIssues({
    ...parseEnv(readFileSync('.env.example', 'utf8')),
    DB_URI_DOCKER: 'invalid-canary',
    IRF_PRIVATE_KEY_FILE: '/missing-canary/key',
    IRF_POLICY_FILE: '/missing-canary/policy',
  })
  for (const name of [
    'JWT_SECRET',
    'INITIAL_ADMIN_PASS',
    'IRF_WEBHOOK_SECRET',
    'DB_URI_DOCKER',
    'IRF_PRIVATE_KEY_FILE',
    'IRF_POLICY_FILE',
  ]) assert.ok(issues.some((issue) => issue.includes(name)))
  assert.doesNotMatch(issues.join(' '), /canary/)
})

test('Yoster checks local files and rejects standalone database configuration', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'irf-yoster-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = {
    JWT_SECRET: 'test',
    INITIAL_ADMIN_PASS: 'test',
    IRF_WEBHOOK_SECRET: 'test',
    IRF_POLICY_FILE: resolve('examples/observe.json'),
    IRF_PRIVATE_KEY_FILE: join(dir, 'key.pem'),
    DB_URI_DOCKER: 'mongodb://test:test@shared-mongo:27017/irf_observe?authSource=irf_observe',
  }
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  writeFileSync(env.IRF_PRIVATE_KEY_FILE, privateKey.export({ type: 'pkcs8', format: 'pem' }))
  assert.deepEqual(yosterIssues(env), [])
  assert.deepEqual(yosterIssues({ ...env, IRF_MODE: 'observe', DB_URI_DOCKER: replicaSetUri }), [])
  env.DB_URI_DOCKER = 'mongodb://mongo:27017/irf_observe'
  assert.match(yosterIssues(env).join(' '), /DB_URI_DOCKER/)
  env.DB_URI_DOCKER = 'mongodb://irf_user:REPLACE_ME@mongo:27017/irf_observe'
  assert.match(yosterIssues(env).join(' '), /DB_URI_DOCKER/)
  writeFileSync(env.IRF_PRIVATE_KEY_FILE, 'invalid-canary')
  assert.match(yosterIssues(env).join(' '), /IRF_PRIVATE_KEY_FILE/)
  assert.doesNotMatch(yosterIssues(env).join(' '), /canary/)
})
