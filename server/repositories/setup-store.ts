import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, writeFileSync, rmSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { z } from 'zod'
import { parsePolicy } from '../../core/policy.ts'
import { appKey } from './github-app.ts'

export const webhookUrl = z.url({ protocol: /^https$/ }).refine((value) => {
  const url = URL.parse(value)
  return url && !url.hostname.split('.').includes('') && value === url.origin + '/webhook'
})

const saved = z
  .strictObject({
    key: appKey,
    secret: z.string().min(1),
    slug: z.string().regex(/^[\w-]+$/),
    owner: z.string(),
    url: webhookUrl,
    selection: z
      .strictObject({
        operator: z.string().regex(/^[\w-]+$/),
        policy: z.unknown().transform(parsePolicy),
      })
      .optional(),
    enabled: z.boolean(),
  })
  .refine(
    (item) =>
      (!item.enabled || item.selection) &&
      (!item.selection || item.key.appId === item.selection.policy.appId),
  )

export type Configuration = z.infer<typeof saved>

export function setupStore(directory: string) {
  const info = lstatSync(directory)
  const outside = relative(realpathSync(new URL('../..', import.meta.url)), realpathSync(directory))
  if (!isAbsolute(directory) || !info.isDirectory() || info.mode & 0o077 || !outside.startsWith('..' + sep))
    throw new Error('Use a private settings directory outside the application.')
  const file = join(directory, 'connection.json')
  return {
    load() {
      if (!existsSync(file)) return
      const info = lstatSync(file)
      if (!info.isFile() || info.mode & 0o077) throw new Error('Unsafe settings file')
      return saved.parse(JSON.parse(readFileSync(file, 'utf8')))
    },
    save(config: Configuration) {
      const value = saved.parse(config)
      const temp = join(directory, randomUUID() + '.tmp')
      try {
        writeFileSync(temp, JSON.stringify(value), { flag: 'wx', mode: 0o600, flush: true })
        renameSync(temp, file)
      } finally {
        rmSync(temp, { force: true })
      }
    },
  }
}
