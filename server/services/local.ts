import { lookup } from 'node:dns'
import { request } from 'node:http'
import { BlockList } from 'node:net'
import type { Local } from '../../core/analysis.ts'

const privateNetworks = new BlockList()
privateNetworks.addSubnet('10.0.0.0', 8)
privateNetworks.addSubnet('172.16.0.0', 12)
privateNetworks.addSubnet('192.168.0.0', 16)

export function isPrivateRuntimeAddress(address: string) {
  return privateNetworks.check(address, 'ipv4')
}

// No proxy, redirects, API keys, tools or alternate destinations.
export const generate = (local: Exclude<Local, { host: 'agent' }>, body: string): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: local.host === 'ollama' ? 'ollama' : '127.0.0.1',
        family: 4,
        // Node skips DNS for numeric loopback. Check the actual address used by the socket.
        lookup(host, _options, done) {
          lookup(host, 4, (error, address) => {
            if (error || !isPrivateRuntimeAddress(address))
              return done(error ?? new Error('Expected private Ollama address'), '')
            done(null, address, 4)
          })
        },
        port: local.port,
        path: '/api/generate',
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        agent: false,
        signal: AbortSignal.timeout(local.timeoutMs),
      },
      (res) => {
        const fail = () => {
          res.destroy()
          reject(new Error('Local response unavailable'))
        }
        res.on('error', fail)
        if (res.statusCode !== 200) return fail()
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > 65536) return fail()
          chunks.push(chunk)
        })
        res.on('end', () => {
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            if (!data.done || data.done_reason === 'length' || typeof data.response !== 'string')
              return fail()
            resolve(JSON.parse(data.response))
          } catch {
            fail()
          }
        })
      },
    )
    req.on('error', reject)
    req.end(body)
  })
