import { inventory } from '../core/inventory.ts'
import { evaluate } from '../core/score.ts'
import { reviewPull } from '../core/scorecard.ts'
import { resolve } from '../core/specification.ts'
import { generate } from './repositories/inference.ts'
import { body, documents, policy } from '../tests/payment.ts'

const local = {
  host: 'agent' as const,
  model: process.argv[2] ?? 'reviewer',
  contextBytes: 32000,
  timeoutMs: 120000,
}
const intent = resolve(body, documents, documents, policy)
const changes = inventory(
  [
    {
      path: 'src/payments/checkout.ts',
      status: 'modified',
      changes: 7,
      patch: `@@ -1,3 +1,8 @@
 async function checkout(order) {
-  return charge(order)
+  try {
+    return await charge(order, order.paymentKey)
+  } catch (error) {
+    if (!isTimeout(error)) throw error
+    return charge(order, order.paymentKey)
+  }
 }`,
    },
  ],
  1,
  policy,
)
const baseline = new Map([
  [
    'docs/architecture.md',
    'Checkout owns the retry policy. All payments must go through the charge service. The service uses the payment key to reject duplicate operations.',
  ],
])
const scores: number[] = []
for (let run = 1; run <= 10; run++) {
  const analysis = await reviewPull(local, intent, changes, generate, async () => true, baseline)
  const score =
    analysis &&
    evaluate({
      analysis,
      inventory: changes,
      intent,
      repository: policy.repository,
      pr: 42,
      head: 'a'.repeat(40),
      target: 'b'.repeat(40),
      base: 'b'.repeat(40),
      evidence: [],
      gaps: [],
    })
  console.log({
    run,
    parts: score?.parts,
    score: score?.total,
    possible: score?.possible,
    reviewed: analysis?.examined.length,
    gaps: analysis?.gaps,
  })
  if (
    score &&
    score.values.delivery !== null &&
    score.values.reliability !== null &&
    score.values.engineering !== null &&
    analysis?.examined.length === 1
  )
    scores.push(score.total)
}
scores.sort((a, b) => a - b)
const median = scores.length === 10 ? (scores[4] + scores[5]) / 2 : undefined
const passed = median !== undefined && scores.every((value) => Math.abs(value - median) <= 5)
console.log({ scores, median, passed })
if (!passed) process.exitCode = 1
