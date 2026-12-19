import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { digest } from '../core/policy.ts'

const positive = z.int().positive()
const sha = z.string().regex(/^[a-f0-9]{40}$/)
const revision = { repository: positive, pr: positive, base: sha, target: sha, head: sha }
const side = z.enum(['base', 'head'])
const range = z
  .strictObject({
    path: z.string().min(1),
    side,
    start: positive,
    end: positive,
  })
  .refine((item) => item.start <= item.end)
const assessment = z.strictObject({ ...revision, labels: z.array(range) })
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const anchor = z.object({ path: hash, side, line: positive })
const observation = z.object({
  ...revision,
  total: positive,
  inventoried: z.int().nonnegative(),
  truncated: z.boolean(),
  focused: z.int().nonnegative().nullable(),
  focusPaths: z.array(z.object({ base: hash.nullable(), head: hash.nullable() })),
  groups: z.array(z.object({ anchors: z.array(anchor) })),
})

export function compareFocus(labels: unknown, facts: unknown) {
  const human = assessment.parse(labels)
  const review = observation.parse(facts)
  if (
    human.repository !== review.repository ||
    human.pr !== review.pr ||
    human.base !== review.base ||
    human.head !== review.head ||
    human.target !== review.target
  )
    throw new Error('Review revision does not match the assessment')

  const bypass = review.focused === null
  if (review.focusPaths.length !== (review.focused ?? 1) || (bypass && review.total !== 1))
    throw new Error('Inconsistent focus set')

  const anchors = review.groups.flatMap((group) => group.anchors)
  const result = {
    labelled: human.labels.length,
    highlighted: [] as number[],
    focusOnly: [] as number[],
    bypassOnly: [] as number[],
    missedFocus: [] as number[],
    inconclusive: [] as number[],
  }
  // Report only one-based row numbers. A line match still needs human adjudication.
  for (const [index, label] of human.labels.entries()) {
    const row = index + 1
    const path = digest(label.path)
    if (review.truncated || review.inventoried !== review.total) {
      result.inconclusive.push(row)
    } else if (
      anchors.some(
        (a) => a.side === label.side && a.path === path && a.line >= label.start && a.line <= label.end,
      )
    ) {
      result.highlighted.push(row)
    } else if (review.focusPaths.some((file) => file[label.side] === path)) {
      if (bypass) result.bypassOnly.push(row)
      else result.focusOnly.push(row)
    } else if (bypass) {
      result.inconclusive.push(row)
    } else {
      result.missedFocus.push(row)
    }
  }
  return result
}

if (import.meta.main) {
  try {
    const load = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
    console.log(JSON.stringify(compareFocus(load(process.argv[2]), load(process.argv[3])), null, 2))
  } catch {
    console.error('Cannot compare. Check the private labels and history facts files and their PR revisions.')
    process.exitCode = 1
  }
}
