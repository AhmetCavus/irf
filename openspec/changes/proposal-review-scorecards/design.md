## Context

The previous schema had no judgment of whether a change fulfilled its purpose. A file count and an empty risk list could convey success without answering the key question.

## Goals / Non-Goals

Prioritize a real consequence or decision, reward strengths and show progress on one PR. Never grade people, count formatting issues, infer undeclared intent, execute candidate code or give the model approval authority.

## Decisions

- Request a short comparison and a practical challenge anchored to submitted changes. Use declared tasks only. Keep partial scope distinct from deferred work. Without declared intent ask for a behavior review only.
- Use bounded rubric levels for delivery (40), engineering (20) and reliability (25). Trusted current CI outcomes contribute test confidence (15). Exclude unavailable checks and normalize the remaining weights. Withhold scores when essential evidence is missing. Keep ratings separate from mandatory policy.
- Retain only typed score facts alongside existing history. Compare the same PR across distinct heads with matching policy, target, proposal, task scope, rubric and test basis. A point improvement never proves a defect was fixed.
- Use fixed original animated artwork on GitHub without repository data in asset URLs. Render private graphics locally with text equivalents. Retain the single-comment and publication guards.

## Risks / Trade-offs

Ratings reflect judgment. Disclose context gaps, make the rubric inspectable and avoid celebratory treatment of unresolved serious concerns. Legacy records without score facts stay readable. A rollback can ignore the added optional fields.
