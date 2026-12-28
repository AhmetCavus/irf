import { createHash } from 'node:crypto'
import { z } from 'zod'

export function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

const id = z.int().positive()
const name = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/)
const binding = z.strictObject({
  criterion: name,
  task: z.union([name, z.literal('*')]),
  job: z.string().trim().min(1).max(128),
  producerId: id,
  workflowId: id,
  workflowPath: z.string().regex(/^\.github\/workflows\/[\w.-]+\.ya?ml$/),
  workflowBlob: z.string().regex(/^[a-f0-9]{40}$/),
})

// The operator can select the internal Docker service explicitly. No arbitrary URLs.
const policySchema = z
  .strictObject({
    repository: z
      .string()
      .regex(/^[\w-]+\/[\w.-]+$/)
      .refine((v) => !v.endsWith('/..') && !v.endsWith('/.')),
    repositoryId: id,
    installationId: id,
    appId: id,
    botId: id,
    operatorId: id,
    mode: z.literal('observe'),
    local: z
      .strictObject({
        host: z.enum(['127.0.0.1', 'ollama']).optional(),
        port: id.max(65535),
        model: z.string().regex(/^[\w.:-]{1,128}$/),
        timeoutMs: id.max(120000).default(60000),
        contextBytes: id.max(256000).default(32000),
      })
      .nullable(),
    protectedPrefixes: z.array(z.string().min(1)),
    scopePrefixes: z.array(z.string().min(1)).default([]),
    bindings: z.array(binding),
    retentionDays: id.max(365).default(30),
  })
  .refine((p) => new Set(p.bindings.map((b) => b.criterion)).size === p.bindings.length)
  .refine((p) => p.bindings.every((b) => b.producerId !== p.appId))

export type Policy = z.infer<typeof policySchema>
export function parsePolicy(input: unknown): Policy {
  const result = policySchema.safeParse(input)
  if (!result.success) throw new Error('Invalid Observe policy')
  return result.data
}
