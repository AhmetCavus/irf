import type { Policy } from './policy.ts'

export type FileChange = {
  path: string
  previous?: string
  status: string
  patch?: string
  changes: number
}

export function changedLines(patch: string) {
  let left = 0,
    right = 0
  const lines = new Set<string>()
  for (const line of patch.split('\n')) {
    const header = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
    if (header) {
      left = Number(header[1])
      right = Number(header[2])
      continue
    }
    if (line.startsWith('-')) lines.add('base:' + left++)
    else if (line.startsWith('+')) lines.add('head:' + right++)
    else if (line.startsWith(' ')) {
      left++
      right++
    }
  }
  return lines
}

export function inventory(changes: FileChange[], total: number, policy: Policy) {
  const gaps: string[] = []
  if (new Set(changes.map((f) => f.path)).size !== total || changes.length !== total || !total)
    gaps.push(`Inventory mismatch (${changes.length}/${total}). Inspect full diff.`)
  const files = changes.map((file, index) => {
    const paths = file.previous ? [file.path, file.previous] : [file.path]
    const matches = (prefixes: string[]) => paths.some((path) => prefixes.some((p) => path.startsWith(p)))
    const critical = matches(policy.protectedPrefixes)
    const governance = matches([
      'openspec/',
      'decisions/',
      '.github/workflows/',
      '.github/actions/',
      'AGENTS.md',
    ])
    const outside =
      policy.scopePrefixes.length > 0 &&
      paths.some((path) => !policy.scopePrefixes.some((p) => path.startsWith(p)))
    const lines = changedLines(file.patch ?? '')
    const unavailable = !file.patch || lines.size !== file.changes
    if (unavailable) gaps.push('Unavailable or partial patch ' + file.path)
    const mandatory = critical || governance || outside || unavailable
    return { ...file, index, critical, governance, outside, mandatory, lines, unavailable }
  })
  return { files, total, gaps }
}
export type Inventory = ReturnType<typeof inventory>
