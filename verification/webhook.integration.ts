import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'

// Run in the API container. Ping never queues a review or calls GitHub.
const url = 'http://127.0.0.1:4000/webhook'
const body = JSON.stringify({ zen: 'IRF webhook smoke test' })
async function ping(signature: string) {
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'content-type': 'application/json',
      'x-github-delivery': randomUUID(),
      'x-github-event': 'ping',
      'x-hub-signature-256': signature,
    },
    body,
  })
  return response.status
}

assert.equal((await fetch(url)).status, 404)
const invalid = 'sha256=' + '0'.repeat(64)
if (process.env.IRF_MODE === 'managed') {
  const status = await ping(invalid)
  assert.ok(status === 401 || status === 503)
  console.log(status === 401 ? 'Managed webhook rejected an invalid signature.' : 'Managed reviews are off.')
} else if (process.env.IRF_MODE === 'setup') {
  assert.equal(await ping(invalid), 503)
} else {
  assert.equal(await ping(invalid), 401)
  const secret = process.env.IRF_WEBHOOK_SECRET
  assert.ok(secret, 'Missing webhook secret')
  assert.equal(await ping('sha256=' + createHmac('sha256', secret).update(body).digest('hex')), 204)
}
console.log('Internal webhook checks passed.')
