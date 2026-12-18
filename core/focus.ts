import type { Analysis } from './analysis.ts'
import type { Inventory } from './inventory.ts'

function stem(path: string) {
  return path
    .split('/')
    .at(-1)
    ?.replace(/\.[^.]+$/, '')
    .replace(/([._-](test|spec)|Test)$/i, '')
    .toLowerCase()
}

export function focus({ files, total }: Inventory, analysis: Analysis, budget = 3) {
  const bypass = total === 1 && files.length === 1
  const rank = { high: 3, medium: 2, low: 1 }
  const groups = [...analysis.groups].sort((a, b) => rank[b.severity] - rank[a.severity])
  const selected = new Set<number>()
  const pairs = new Map<number, number[]>()
  for (const file of files) {
    if (bypass || total <= budget || file.mandatory) selected.add(file.index)
    if (!bypass && !/(?:[._-](?:test|spec)|Test)\./i.test(file.path)) {
      const tests = files.filter(
        (f) => /(?:[._-](?:test|spec)|Test)\./i.test(f.path) && stem(f.path) === stem(file.path),
      )
      if (tests.length)
        pairs.set(
          file.index,
          tests.map((t) => t.index),
        )
    }
  }
  for (const group of groups) {
    if (
      selected.size < budget ||
      group.severity === 'high' ||
      group.anchors.some((a) => selected.has(a.file))
    ) {
      for (const a of group.anchors) selected.add(a.file)
    }
  }
  const related = []
  for (const [writer, tests] of pairs) {
    const linked = [writer, ...tests]
    if (selected.size < budget || linked.some((i) => selected.has(i))) {
      linked.forEach((i) => selected.add(i))
      related.push(linked)
    }
  }
  return {
    bypass,
    selected,
    related,
    groups: groups.filter((g) => g.anchors.some((a) => selected.has(a.file))),
  }
}
