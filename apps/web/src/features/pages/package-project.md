# Compare a saved package selection

[Open a previous project](../../../../../docs/products/creation/distribution.md#keep-a-project-record)
in the [planner](package-plan.tsx). The [review](package-project.tsx) compares a validated local
snapshot with the current successful solve. The earlier selection stays on the device.
The [project contract](../../../../../packages/distribution/PROJECT.md) owns the snapshot and its limits.

## What changed for one dependency?

[GitHub dependency review](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/reviewing-dependency-changes-in-a-pull-request)
shows additions, updates and removals with versions or ranges. It also identifies a limit of that view.
A manifest edit can fall outside the parsed dependency changes. The separate open source
[review action summary](https://github.com/actions/dependency-review-action/blob/v4.7.3/src/summary.ts#L245-L270)
places package, version, licence and issue type in the same row for licence findings.

For our [dependency comparison](package-requirements.tsx), align the requesting package and the
requested package by ID. Replacing the requesting release can leave its requirements unchanged.
A root selection belongs under **Selected releases**. Neither the order of the solver's results nor
the root change alone should mark a dependency as changed. Compare the kind, constraint, any required
release, fulfilment method and actual selection. Preserve repeated requirements as a group, including
multiplicity. Show changes first and keep the unchanged groups available. Partial evidence makes a
one-sided difference uncertain. This comparison has no advisory or licence-policy feed.

Two differently named or independently catalogued files can have the same recorded SHA-256 and byte
count. Compare that pair across the entire snapshot. Keep File identity, ownership, licence and missing
evidence separate. A match elsewhere never establishes a replacement, grants reuse or verifies local bytes.
