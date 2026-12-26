# Collect and calibrate growth profiles

For each run, set `GROWTH_PROFILE` to a fresh file inside the workspace and run the
[owning native check](../../../docs/development/checks/native-growth.md#native-growth-evidence).
The remote stack runner forwards the workspace-relative path and merges the returned
profile with existing local lines. Use a distinct basename for each run you will compare.

## Require complete output

Default export warns once per destination and preserves the growth verdict. For calibration
set `GROWTH_PROFILE_REQUIRED=1` alongside the destination. Any other set value is invalid.
A missing, incomplete or oversized required record raises `GrowthProfileExportError` with
the destination and original cause. The flag alone supplies no destination.

[The writer](../test/support/growth-profile-output.ts) encodes each JSONL record once before
appending. Getters and `toJSON` run once. Allow at most 64 nested containers, 1,048,576
visited objects and enumerable slots, and 2 MiB UTF-8 including the newline. Cyclic,
unsupported or oversized data fails encoding before any part of the record is written.

## Read a profile

[Each completed report](../test/support/growth.ts) carries the test file, check name,
scales, bounds, measurement identity and terminal eligibility.

| Field                             | Interpretation                                                                                                                                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `measurement`                     | Version 1, `indexProbes` (default zero) and source from `git rev-parse HEAD` when available. This revision identifies a commit only.                                                                 |
| `seeding`                         | Grow time, statements and rows written across all pools including admin, post-grow ANALYZE settlement in `vacuumMs` and total scale settlement in `settleMs`.                                        |
| `repetitions` and `relationSizes` | Ordered measured costs and relation footprints by scale. Inspect backend IDs, cold discards, cold exhaustion and `settleFailures` alongside them.                                                    |
| `limitations`                     | Per-repetition notes and the scale union. An absent field is valid. Calibration uses numeric repetitions only.                                                                                       |
| `statements`                      | Complete list by scale with median rows, blocks and execution counts. Read declared attempts and counted units alongside this list.                                                                  |
| `verdicts` and `shadow`           | Selected results and the whole-series comparison. Use [verdict rules](growth-verdicts.md) for inconclusive metrics and step exceptions.                                                              |
| `eligibility`                     | A background, attempt or counted-unit guard failure makes the run ineligible and records its reason. An inclusive growth violation stays eligible. The reader treats absent eligibility as eligible. |

## Record an incomplete capture

Use [`growthFailureEvidence(thrown)`](../test/support/growth-failure-evidence.ts).
The exact initiating value stays primary. Preserve drain, cleanup, verification and
diagnostic export failures as secondary causes, even for required export. A shared bounded
descriptor records inaccessible name, message or SQLSTATE fields as omissions.

Keep references to the charged occurrences, raw trees and ownership arrays or folded costs
and notices under [the capture limits](../performance-contract.md#native-growth-capture-memory).
Record omitted native captures explicitly. Append the diagnostic with check, source,
phase, scale and repetition when known. Retain up to 200,000 text and key bytes, 8,192 values,
64 items or keys per container, depth 32 and 2,048 characters per string before the line cap.
[The reader](../test/support/growth-profile-read.ts) keeps diagnostics separate from measured points.

## Compare unchanged runs

From `services/kernel`, pass at least two calibration profiles followed by one independent
coverage run to [the calibration command](../scripts/growth-calibrate.ts).

```sh
bun scripts/growth-calibrate.ts "$first" "$second" "$coverage"
```

Group by file, check and occurrence. Every run needs an identified version 1 measurement
with identical revision, index probes, bounds and scales. Inspect omissions by run for missing
or incompatible identities, mismatched scales and guard failures. Raw shadow and relation
records remain available. If any metric lacks complete calibration checks the CLI prints
the omissions to stderr and exits nonzero without fitted uncertainty, coverage or classifications.

## Respect admission limits

| Stage                                                | Capacity and failure boundary                                                                                                                                                                 |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [File loading](../scripts/growth-profile-files.ts)   | 4,096 files and 64 MiB total. Admit observed sizes before retaining contents, including subsequent growth. Close opened files on failure. File errors use line 1 of the run basename.         |
| [Input](../test/support/growth-profile-input.ts)     | Per read, 64 MiB UTF-8, 250,000 physical lines, 50,000 nonblank records and 2 MiB per physical line. Identify source and line on excess.                                                      |
| Missing runs                                         | Up to 8,192 check and run pairs before allocating incomplete-group diagnostics. Empty sources count as runs. Preserve identity, occurrence and order.                                         |
| Expansion                                            | At most 256 repetitions per point and 3,145,728 scalar and footprint values across all metrics and entries, including omitted checks. Reject before mapping and identify run, line and scale. |
| [Calibration](../test/support/growth-calibration.ts) | 256 checks, 32 runs per check, 256 repetitions per point, 4,096 check by run by scale points and 2,048 leave-one-run-out folds. Classification uses the same repetition ceiling.              |

Reject excess numeric work before copying, sorting or fitting it. Index medians and spreads
per run, then refit omitted runs from those statistics. Avoid expanding evidence into function
arguments. A refused fit supplies no partial result. The larger import capacity leaves
[the native sampling limit](growth-design.md#select-the-population) unchanged.
