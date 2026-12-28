import { z } from 'zod'
const id = z.int().positive()
export const category = z.enum(['connection', 'configuration', 'delivery', 'review'])
export const activity = z.object({
  installation: id,
  repository: id.optional(),
  pr: id.optional(),
  at: z.int().nonnegative(),
  kind: category,
  outcome: z.enum([
    'connected',
    'enabled',
    'paused',
    'updated',
    'synced',
    'failed',
    'received',
    'ignored',
    'rejected',
    'queued',
    'started',
    'published',
    'incomplete',
    'access removed',
    'retry',
    'refreshed',
  ]),
})
export type Activity = z.infer<typeof activity>
export type Outcome = Activity['outcome']
export type RecordActivity = (activity: Activity, retentionDays: number) => Promise<void>

export function retained(event: Activity, days: number) {
  const item = activity.parse(event)
  return { ...item, expires: new Date(item.at + z.int().min(1).max(365).parse(days) * 86400000) }
}

export const viewRequest = z.strictObject({
  action: z.literal('view'),
  page: z.enum(['Dashboard', 'Repositories', 'Activity', 'Reviews', 'Settings', 'Connection']),
  offset: z.int().min(0).max(1000000).default(0),
  search: z.string().trim().max(120).default(''),
  filter: z
    .enum(['all', 'enabled', 'disabled', 'unavailable', 'pending', 'published', ...category.options])
    .default('all'),
})
