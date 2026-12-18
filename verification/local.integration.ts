import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { generate } from '../server/services/local.ts'

const hits: string[] = []
const server = createServer((req, res) => {
  hits.push(req.url ?? '')
  req.resume()
  if (hits.length === 1) return
  if (hits.length === 2) {
    res.writeHead(307, { Location: '/forbidden' }).end()
    return
  }
  if (hits.length === 3) {
    res.end('x'.repeat(65537))
    return
  }
  res.end(JSON.stringify({ done: true, response: '{"groups":[]}' }))
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const local = { model: 'test', contextBytes: 1000, port: address.port, timeoutMs: 1000 }
  await assert.rejects(generate({ ...local, timeoutMs: 150 }, '{}'), { name: 'AbortError' })
  await assert.rejects(generate(local, '{}'))
  await assert.rejects(generate(local, '{}'))
  assert.deepEqual(await generate(local, '{}'), { groups: [] })
  assert.deepEqual(hits, Array(4).fill('/api/generate'))
  console.log('V-14 loopback timeout, redirect rejection, size limit and recovery passed')
} finally {
  server.closeAllConnections()
  server.close()
}
