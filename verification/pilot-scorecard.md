# IRF pilot scorecard

Copy one row per reviewed PR. Use a separate blind human assessment of the whole diff as the baseline. Strip source content and private identifiers from any shared export. All fields below are unmeasured.

| Repository alias · PR · head | Mode | Files · changed lines | Critical labelled · surfaced · missed | Focused lines or bypass | Findings confirmed · rejected · unresolved | Actual violations · detected · false holds | Baseline · assisted minutes | Queue · inference · total seconds | Route · cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | — | — | — |

## Calibration

- Label critical behaviour before reading IRF’s selection. Record each miss and its impact.
- Count highlighted risks separately from access to a complete diff. Keep one-file bypasses outside the focus ratio.
- Record unknowns, elapsed timeouts and missing denominators explicitly. Never convert “unmeasured” to zero.
- For each potential hold, identify the exact rule and whether the operator agrees with its application.
- Record latency separately from active human time. Use comparable PR sizes when interpreting results.

## Operator decision

| Check | Evidence or open issue |
| --- | --- |
| All deterministic scenarios replayed | — |
| Critical omissions and false holds investigated | — |
| No stale or unauthorized action accepted | — |
| Local-only data path and storage inspected | — |
| Required check source, bypass rules and outage recovery tested | — |
| Rollback tested on disposable repository | — |
| Current mode, proposed mode, operator, date and reason | — |

There is no automatic promotion. Retain the last verified level if the evidence is insufficient.

## Compare a blind assessment with one published review

Before opening the report, record one representative changed range for each critical behaviour. Save the private labels outside the repository. Use the numeric GitHub repository ID, PR number and full commit SHAs. The comparison base is the merge base. The target is the trusted branch tip. Use the old name for a base-side rename and the new name for a head-side rename.

```json
{
  "repository": 1001,
  "pr": 42,
  "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "target": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "base": "cccccccccccccccccccccccccccccccccccccccc",
  "labels": [
    { "path": "src/payments/Writer.ts", "side": "head", "start": 41, "end": 52 }
  ]
}
```

Export just the matching published generation's `IrfHistory.facts` object as private JSON. Older records without hashed focus paths cannot be scored. Run locally with Node 24.

```sh
node verification/compare-focus.ts /private/labels.json /private/facts.json
```

Each output list contains one-based label numbers. Check the original report before judging whether it explained the risk.

| Result | Interpretation |
| --- | --- |
| `highlighted` | An advisory anchor fell within the labelled range on the same side. |
| `focusOnly` | The file was selected without a matching line anchor. |
| `bypassOnly` | A single file was fully visible without a matching line anchor. |
| `missedFocus` | The labelled file was outside the focus set and had no matching anchor. Check the path and side for transcription errors. |
| `inconclusive` | The report was truncated, the inventory count differed, or the label could not be matched to the single file. |

Record every miss and its impact before considering time savings. Keep an empty assessment unmeasured. Use an alias and label numbers for shared results. Keep the original label files, review facts and raw code private.

| PR alias · generation | Label number | Result | Human judgement | Missed impact or unresolved question |
| --- | --- | --- | --- | --- |
| — | — | — | — | — |
