import { request } from 'node:http'
import type { Generate } from '../../core/analysis.ts'

// No proxy, redirects, API keys, tools or alternate destinations.
export const generate: Generate = (local, body) =>
  new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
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
