# Choose and interpret a focused check

[Verification](../verification.md)

Use this guide when a blocker or a release decision needs a specific signal. Start with the failing journey, then choose its smallest reliable reproducer.

## Focused checks

Web’s focused runner (`apps/web/scripts/focused.ts`) canonicalizes explicit test-file selectors to the child
`apps/web` working directory before isolated per-file execution. Repository-relative (`apps/web/tests/foo.test.ts`),
application-relative (`tests/foo.test.ts`) and absolute paths that resolve inside that directory all run the same
child file. Each child has a fresh runtime. Explicit unit files reuse the scheduler's classification and skip
the default Vite server. A private issuer journey such as `shell-navigation.test.ts` owns its server. Files
that borrow Web, broad selections and unclassified selectors retain preparation. Mixed selections keep each
file's network and process-group isolation. Option operands stay unchanged. A zero-match log is not execution
evidence. Pin current-reader recovery in the existing Subject community, CollectionList, Copies
session and Person Location tests; Auth metadata uses the existing protocol cases plus a consumed-body fallback.

Decision: the focused CLI treats Bun's consumed `--` as the command boundary and also accepts a retained delimiter.
`--private-network` and routed selection keep their existing bindings, and command arguments pass through unchanged
to selection normalization.

Decision: test dependency admission uses the consuming workspace's declared packages and the syntax parser owned by
root tooling, including type-only imports. Web fixtures import their DOM tools directly, preserve the full public
exports of mocked modules, and explicitly restore module replacements; `mock.restore()` alone does not retire those
replacements. Locale transitions in mounted fixtures change the browser's locale-bearing URL as well as locale state.
Keep credential preparation and reached-work assertions on the real producers. Run retained multi-file selections
through the focused runner's fresh runtime for each file, in the original selection order.

Typecheck Kernel, Auth and Web one at a time inside each admitted slice to fit mapper memory. Run independent
checks in separately admitted slices and leaf packages within their assigned resources. Use the affected producer
and consumer ordering and money-path checks above.

Use [check selection](../verification.md#choosing-checks) for wider coverage and run each selected check after the last relevant
edit. A discretionary check names at most twelve nearby files and a reachable failure that changes the next action.

For every operation, document one Cost entry with Operation, Touches, Bound and Growth check. Use one operation
subsection with the bullets `Touches:`, `Bound:` and `Growth check:`; its heading supplies Operation. Existing Cost
tables remain readable evidence; migrate them when touched rather than introducing a competing new format. Derive the bound before
implementation. Measure native examined rows, buffers, statements and other relevant work at three seeded scales.
Grow unrelated data and history independently while holding the selected neighbourhood fixed.

Include authorization, denied and empty paths, deep pages, projections and cleanup. Charge rereads, lookahead and
discarded work to the shared budget. A bounded returned array or request count does not prove bounded engine work.

Do not weaken a growth bound to fit a failure. Distinguish an algorithm defect, a fixture defect and a classifier
question; route each to its owner. A counted `limits` ceiling applies to every repetition at every scale and reports
the unit, scale, 1-based repetition, value and limit; counted `bounds` continue to compare medians.

Review interfaces in the running product. Compare phone and desktop, both themes, representative content and important
empty, loading and failure states. Compare shared components across surfaces. Fix the defect class. Automated tests
support this review; they do not establish visual quality.

Review screenshots after interface landings. During active interface work, publish reviewed evidence after each round
and at least every three hours through the configured channel. Check within an hour that a requested visible fix is
actually running.

Admit heavy checks through shared resource controls. Slice admission counts inactive file pages as headroom and may
reclaim them once through `memory.reclaim` before treating a host as full; a missing or unwritable reclaim file keeps
the previous probe and does not fail the run. After dependency-artifact eviction, a host below its configured free-disk
floor takes no new run; the slot-wait status reports that free space and the run is placed on another host. A check waiting for a slot is queued; let it run. Park workers until completion or meaningful output instead of
waking the model for “still running”. Worker admission and heavy-check admission are separate controls.
Remote-check stderr splits connection work, Git snapshot staging, GitHub fetch and rsync; overlay rsync after a
successful fetch is the expected upload. Remaining command-time cost is `bun install` and the admitted command.
Connection count is bounded by configured hosts, not by polls or concurrent runs: one ControlMaster socket per host
under `$XDG_RUNTIME_DIR/rezics-ssh` (relocated under `/tmp` when OpenSSH's unix_listener suffix would overflow). A
placement-probe timeout recovers only an affirmatively dead ControlMaster, at most once per host per minute, under the
same exclusive lease lock that acquisition holds shared; a delayed control check remains uncertainty. Five minutes of
probe-timeout skips report one environment event and do not retire a live master.
Slot and marker SSH admission drains stderr concurrently with stdout and retains a scrubbed 4 KiB byte tail.
Transport failures identify the host alias, allocated run, connection, local SSH PID, actual exit or signal and any
progress timeout separately. Configured addresses and identity paths are redacted. A zero-exit SSH EOF without the
required admission marker is an incomplete protocol response, not capacity-busy; the explicit busy status keeps
ordinary slot waiting. Before this boundary retained stderr, a missing marker could silently wait or report only a
generic transport failure. Retry diagnostics now survive the existing bounded backoff and failed-host preference,
which can continue on a healthy configured host. Neither these diagnostics nor termination of the local SSH child
establish a native command result or remote physical cleanup. EOF alone does not identify a network or shell cause;
that diagnosis requires the retained boundary evidence from the next already-required admitted check.

A stopped stale run can outlive its transient systemd scope. `systemctl stop` returns exit 5 for an unloaded unit;
that remote command exit must not be diagnosed as an SSH network failure. Existing exact-birth supervisor
terminality remains required: a started run with missing supervisor custody is retained, without deletion or a
cleanup claim. Unit absence is only a component observation. After that ownership check, owned-unit cleanup observes
`LoadState` and `ActiveState`: `not-found` plus `inactive` is already absent. Loaded owned units are stopped and
re-observed; query failures, unsuccessful stops with an active unit, or unknown states retain cleanup uncertainty
and their diagnostics. Only the `rezics-check-*.scope`/`.slice` namespace is eligible. Marker descriptor probes scope
their stderr redirection so a failed later command cannot become silent. These changes establish admission health,
not a native product result or cleanup proof for a different original invocation.

Throwaway Kernel/compiler PostgreSQL uses `--rm` plus exact owner and create-nonce labels. A timed-out removal is a
request, not observed absence: ordinary cleanup retries a bounded number of times and verifies the container and its
nonce-labelled volume are absent. A failed Docker listing or inspect stays an unsettled cleanup result with its actual
error; it never certifies absence. Native command status and diagnostics remain separate from cleanup failures, and
terminal result publication follows observed cleanup. `docker run`, `volume create` and `rm -f` use Auth's 120-second spawn timeout,
including host-lifetime Python cleanup; inspect/exec/ps/port probes use 5 seconds. Signal-path removal is detached so
a 200ms SIGKILL cannot abort it. Failed creates reconcile each nonce before retrying with a new one. Data stays on a
labelled volume, not a 1 GiB tmpfs. Compiler/Kernel create named volumes with the physical check-run label so host
lifetime cleanup can recover a volume after its container disappears. It reconciles containers and volumes independently
in three attempts; a successful fresh listing is the only absence proof, while Docker command failures retain stderr and
keep settlement unknown. Unsettled host cleanup records `.owned-resources-incomplete.json`, retains the root exit and
does not publish terminal `exit-status`. A later listing that proves removal still retains the earlier request error as
cleanup evidence. Isolated-stack databases attach with `container:<id>`, never `ns:/proc/...`, and publish
PostgreSQL through an independent TCP-to-Unix child rather than a same-process proxy, and wait for in-container
`pg_isready` plus a protocol reply before migrations. Empty-directory source and result manifests share the
`directory\0` digest.
Owned compiler databases are rechecked inside their exact container and at the host-facing endpoint before each mapper
workspace. The first post-failure readiness error includes the container identity, later mapper consumers stop when it
fails, and the compiler result remains primary.
Keep diagnostic reruns visible. Mixed suites with load signals may be rerun in isolation. A one-file run with an
anchored name filter already runs in isolation and keeps its initial verdict. Exclude cleanup failures. Preserve security TTLs, explicit deadlines and work budgets. A deadline multiplier cannot prove
deployment. Distinguish product and infrastructure failures. Verify baselines before counting passes.

Infrastructure failures, including check transport, rsync exit 24, SSH drops and killed Git processes, are retried
by the tools without consuming a worker attempt. Preserve their exact errors; do not classify them as flaky product
assertions or weaken a check. Follow the bounded escalation in [maintenance](../maintenance.md). A fresh worktree's
check must pass without manual preparation of generated output, Vite pre-bundles or test-only Worker variables;
check runners own that preparation. Once a remote command starts, its recorded exit status remains the result.

Check-host dependency garbage is reclaimed by a continuous systemd service, independent of routed runs. Inspect
physical bytes, alarm, deletion progress and observation validity using the exact commands in
[cache maintenance](../../../scripts/docs/maintenance.md#dependency-garbage-maintenance-operations).
Missing/stale measurements and cleanup errors remain unhealthy; command success does not prove cache health.
Deployment must replace the legacy captured timer/program on each configured host before claiming live recovery.

Check fixtures invoke the current erasure producer-list function and define each Search service method once. Fixture
repairs of this kind align trusted producers with the current contracts; they add no authorization rule and change no
account custody.
