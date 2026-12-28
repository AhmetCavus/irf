import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { connectedAgents, generate } from './repositories/inference.ts'

const saved = process.env.APP_AGENTS
let requests = 0
let mode = 'ok'
const mock = createServer(async (req, res) => {
  requests++
  let body = ''
  for await (const chunk of req) body += chunk
  const input = JSON.parse(body)
  assert.equal(req.method, 'POST')
  assert.equal(req.url, '/api/agents/registered-agent/stream')
  assert.equal(req.headers.authorization, 'Bearer synthetic')
  assert.deepEqual(input, {
    messages: [{ role: 'user', content: 'synthetic context' }],
    instructions: 'test',
    jsonSchema: { type: 'object' },
  })
  if (mode === 'timeout') return
  if (mode === 'redirect') return res.writeHead(307, { location: '/forbidden' }).end()
  const text = mode === 'oversized' ? 'a'.repeat(65537) : '{"groups":[]}'
  res.write(JSON.stringify({ text }) + '\n')
  if (mode !== 'incomplete') res.write(JSON.stringify({ outcome: 'answer' }) + '\n')
  res.end()
})
mock.listen(0, '127.0.0.1')
await once(mock, 'listening')
try {
  const address = mock.address()
  assert.ok(address && typeof address !== 'string')
  const bind = (baseUrl: string) => {
    process.env.APP_AGENTS = JSON.stringify({
      app: 'irf',
      agents: { 'any-alias': { agentId: 'registered-agent', baseUrl, apiKey: 'synthetic' } },
    })
  }
  const local = { host: 'agent' as const, model: 'any-alias', timeoutMs: 1000, contextBytes: 32000 }
  const input = { prompt: 'synthetic context', instructions: 'test', jsonSchema: { type: 'object' } }
  delete process.env.APP_AGENTS
  assert.deepEqual(connectedAgents(), [])
  await assert.rejects(generate(local, input))
  bind('http://203.0.113.1')
  await assert.rejects(generate(local, input), /private/)
  bind('http://127.0.0.1:' + address.port)
  assert.deepEqual(connectedAgents(), ['any-alias'])
  await assert.rejects(generate({ ...local, model: 'other' }, input))
  await assert.rejects(generate({ ...local, contextBytes: 1 }, input))
  assert.equal(requests, 0)
  assert.deepEqual(await generate(local, input), { groups: [] })
  for (mode of ['timeout', 'redirect', 'oversized', 'incomplete']) {
    await assert.rejects(generate({ ...local, timeoutMs: mode === 'timeout' ? 150 : 1000 }, input))
  }
  assert.equal(requests, 5)
  console.log('Yappio agent alias, stateless stream, local-only routing and failure handling passed.')
} finally {
  if (saved === undefined) delete process.env.APP_AGENTS
  else process.env.APP_AGENTS = saved
  mock.closeAllConnections()
  mock.close()
}
