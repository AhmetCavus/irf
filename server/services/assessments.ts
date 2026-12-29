import type { Assessments } from '../../core/scorecard.ts'

// Hold only validated assessments within one worker session. A read does
// not renew the lifetime, even if a failed stage must be retried.
export function assessmentCache() {
  const entries = new Map<string, { expires: number; value: Assessments }>()
  return {
    read(key: string, now = Date.now()): Assessments {
      const entry = entries.get(key)
      return entry && entry.expires > now ? structuredClone(entry.value) : {}
    },
    save(key: string, value: Assessments, now = Date.now()) {
      if (!Object.keys(value).length) return
      for (const [id, entry] of entries) if (entry.expires <= now) entries.delete(id)
      const expires = entries.get(key)?.expires ?? now + 60 * 60 * 1000
      entries.set(key, { expires, value: structuredClone(value) })
      if (entries.size > 64) entries.delete(entries.keys().next().value!)
    },
  }
}
