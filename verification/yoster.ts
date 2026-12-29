import { createPrivateKey } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { parseEnv } from 'node:util'
import { ConnectionString } from 'mongodb-connection-string-url'
import { adminOrigins } from '../server/services/admin-access.ts'
import { parsePolicy } from '../core/policy.ts'

// Inspect the app's own file. The host shell may define unrelated Yappio secrets.
export function yosterIssues(env: NodeJS.ProcessEnv) {
  const issues: string[] = []
  for (const name of ['JWT_SECRET', 'INITIAL_ADMIN_PASS']) {
    if (!env[name]?.trim()) issues.push(`Set ${name} in the IRF .env file.`)
  }
  try {
    const uri = new ConnectionString(env.DB_URI_DOCKER ?? '')
    // The MongoDB parser splits the seed list but leaves individual ports unchecked.
    if (
      uri.hosts.some((host) => !host || !URL.canParse(`mongodb://${host}`)) ||
      !uri.username ||
      !uri.password ||
      uri.password === 'REPLACE_ME' ||
      uri.pathname !== '/irf_observe'
    )
      throw new Error()
  } catch {
    issues.push('Set DB_URI_DOCKER to an authenticated shared MongoDB URI for irf_observe.')
  }
  if (env.IRF_MODE === 'managed') {
    try {
      adminOrigins(env.IRF_ADMIN_ORIGIN || 'http://127.0.0.1:8101', env.IRF_ADMIN_LAN_IP)
    } catch {
      issues.push('Check IRF_ADMIN_ORIGIN and the private IPv4 address in IRF_ADMIN_LAN_IP.')
    }
    return issues
  }
  if (env.IRF_MODE === 'setup') return issues
  if (env.IRF_MODE !== undefined && env.IRF_MODE !== 'observe') {
    issues.push('Set IRF_MODE to setup, managed or observe.')
  }
  if (!env.IRF_WEBHOOK_SECRET?.trim()) issues.push('Set IRF_WEBHOOK_SECRET in the IRF .env file.')
  for (const name of ['IRF_POLICY_FILE', 'IRF_PRIVATE_KEY_FILE']) {
    const path = env[name]
    try {
      if (!path || !isAbsolute(path) || !statSync(path).isFile()) throw new Error()
      const contents = readFileSync(path, 'utf8')
      if (name === 'IRF_POLICY_FILE') parsePolicy(JSON.parse(contents))
      else if (createPrivateKey(contents).asymmetricKeyType !== 'rsa') throw new Error()
    } catch {
      const expected = name === 'IRF_POLICY_FILE' ? 'Observe policy JSON' : 'GitHub App RSA private key'
      issues.push(`Set ${name} to an absolute, readable file path for the ${expected}.`)
    }
  }
  return issues
}

if (import.meta.main) {
  try {
    const env = parseEnv(readFileSync('.env', 'utf8'))
    const issues = yosterIssues(env)
    for (const issue of issues) console.error(issue)
    if (issues.length) process.exitCode = 1
    else if (env.IRF_MODE === 'managed')
      console.log('IRF hosting settings checked. Verify GitHub in the private setup page.')
    else if (env.IRF_MODE === 'setup')
      console.log('IRF setup configuration checked locally. Reviews are disabled.')
    else console.log('IRF Observe configuration checked locally. External services were not contacted.')
  } catch {
    console.error('Cannot read the IRF .env file. Start with .env.example in the project root.')
    process.exitCode = 1
  }
}
