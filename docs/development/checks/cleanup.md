# Clean up check files

[Verification](../verification.md)

## Temporary files

Local check workers use `.temp/check-tmp-*`. [Bun test setup](../../../scripts/test-environment.ts)
creates `.temp/tests/run-*` and cleans it up after the suite or at process exit.
Remote checks and Gate use `.temp/tmp` in their disposable checkout. Child processes inherit
`TMPDIR`, `TMP` and `TEMP`. Disable the Node compile cache in these environments, including
tools such as Vite that can enable it programmatically.
Stop fixture processes before removing their directories.
These use Bun's [temp environment](https://bun.sh/docs/runtime/environment-variables) and
[global test teardown](https://bun.sh/docs/test/lifecycle) interfaces.

Decision: keep the pinned runtime, confine markers, expire inactive `.hm` entries after one hour and other recognized
entries after 24 hours, and run maintenance with permission to inspect every process's `/proc` references.

Preview cleanup with `bun scripts/tmp-janitor.ts --dry-run`. The process needs permission to inspect `/proc`, including nondumpable user daemons; a
privileged service selects the owner's numeric UID with `--owner-uid=<uid>`. An unprivileged invocation cannot select
another UID. It examines only entries belonging to the selected UID with the patterns in
`scripts/tmp-janitor.ts`. It checks both modification and metadata age, including descendants. It preserves
unrecognized entries, top-level symlinks, foreign-owned descendants, and entries referenced by a live cwd, descriptor,
memory mapping or inherited temp/cache environment. Failure to inspect a live process refuses the
pass. Shared stack and memory lease directories are never janitor candidates. A stale globally shared compile cache
with active users remains protected; new check and worker processes do not refill it.

### Cost: temporary cleanup

- Touches: one `/tmp` directory listing, one process reference snapshot, and each eligible stale tree once.
- Bound: linear in process references plus recognized entries and their descendants; active processes reserve
  ancestor paths in a set, so each marker needs a constant-time lookup. Normal teardown removes run scratch.
  The next maintenance pass can collect recognized leftovers after their retention period.
- Growth check: `scripts/tmp-janitor.test.ts` covers retention, ownership boundaries, live references, failed tests
  and read-only teardown. A dry run lists eligible paths without removing them.
