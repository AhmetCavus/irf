import { lookup } from 'node:dns/promises'
import { isIPv4 } from 'node:net'
import { createAgents } from 'yappio-ai'
import { z } from 'zod'
import type { Generate } from '../../core/analysis.ts'
import { connectionName } from '../../core/policy.ts'
import { generate as legacy, isPrivateRuntimeAddress } from '../services/local.ts'

const settings = z.object({
  app: z.literal('irf'),
  agents: z.record(
    connectionName,
    z.object({
      baseUrl: z.string().url(),
      agentId: z.string().min(1),
      apiKey: z.string().optional(),
    }),
  ),
})

function registry() {
  try {
    return settings.parse(JSON.parse(process.env.APP_AGENTS || '{}')).agents
  } catch {
    return {}
  }
}

export function connectedAgents() {
  return Object.keys(registry()).sort()
}

// Resolve Docker aliases once per request and pin the client to the checked
// address. A registry change or DNS error must never redirect PR text off-site.
async function privateEndpoint(baseUrl: string) {
  const url = new URL(baseUrl)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw Error('Invalid agent endpoint')
  const address = isIPv4(url.hostname) ? url.hostname : (await lookup(url.hostname, 4)).address
  if (address !== '127.0.0.1' && !isPrivateRuntimeAddress(address))
    throw Error('Expected private agent address')
  url.hostname = address
  return url.toString()
}

export const generate: Generate = async (local, input) => {
  const { instructions, jsonSchema, prompt } = input
  if (local.host !== 'agent') {
    const body = JSON.stringify({
      model: local.model,
      stream: false,
      format: jsonSchema,
      options: { num_predict: 2048 },
      system: instructions,
      prompt,
    })
    if (Buffer.byteLength(body) > local.contextBytes) throw Error('Request too large')
    return legacy(local, body)
  }
  const connections = registry()
  const name = local.model
  if (!Object.hasOwn(connections, name)) throw Error('Agent disconnected')
  const connection = connections[name]
  const baseUrl = await privateEndpoint(connection.baseUrl)
  const agent = createAgents(() =>
    JSON.stringify({ app: 'irf', agents: { [name]: { ...connection, baseUrl } } }),
  ).get(name)
  const messages = [{ role: 'user' as const, content: prompt }]
  if (Buffer.byteLength(JSON.stringify({ messages, instructions, jsonSchema })) > local.contextBytes)
    throw Error('Request too large')
  // The stateless stream has no threads, tools, peer calls or workflow dispatch.
  const stream = agent.stream(messages, { instructions, jsonSchema, timeoutMs: local.timeoutMs })
  let output = ''
  let bytes = 0
  for await (const text of stream) {
    bytes += Buffer.byteLength(text)
    if (bytes > 65536) throw Error('Agent response too large')
    output += text
  }
  return JSON.parse(output)
}
