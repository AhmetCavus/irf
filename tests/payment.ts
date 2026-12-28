import { readFileSync } from 'node:fs'
import example from '../examples/observe.json' with { type: 'json' }
import { parsePolicy } from '../core/policy.ts'

export const body = readFileSync(new URL('../examples/payment-retries.md', import.meta.url), 'utf8')
  .split('```text\n')[1]
  .split('```')[0]
export const root = 'openspec/changes/safe-payment-retries/'
export const spec = root + 'specs/payment/spec.md'
export const policy = parsePolicy(example)
export const documents = new Map([
  [root + 'proposal.md', '# Safe payment retries\n## Why\nPrevent duplicates.'],
  [root + 'tasks.md', '- [ ] 1.1 Retry\n- [ ] 1.2 Preserve keys\n- [ ] 1.3 Reconcile'],
  [
    spec,
    '## ADDED Requirements\n### Requirement: R1 Retry\nSHALL retry\n#### Scenario: timeout\nRetry safely\n### Requirement: R2 Preserve operation key\nSHALL prevent duplicate charges\n#### Scenario: response loss\nReuse key\n### Requirement: R3 Reconcile\nSHALL reconcile\n#### Scenario: missing status\nLook up payment',
  ],
])
