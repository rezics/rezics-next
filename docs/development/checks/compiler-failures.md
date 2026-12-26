# Interpret compiler failures and receipts

[Compiler entrypoint placement](../compiler-check-placement.md)

## Execution failure classification

Decision: Root, Kernel and Auth classify placed host statuses 75, 124, 130 and 143 as infrastructure status 75,
retaining the raw host status and `phase=placement` in diagnostics. Other placed statuses and ordinary compiler
statuses remain native. Exceptions at placement, database setup and executable launch are infrastructure failures,
not compiler diagnostics. Direct wrappers report `placement`, `database-setup`, `compiler` or `database-cleanup`;
Kernel output publication has its own phase. Kernel construct and the Kernel, Auth and Web typecheck CLIs publish
the terminal compiler status with `process.exit` after owned cleanup settles, matching root typecheck. Late mapper
activity cannot reprice that completed result. Ordinary cleanup still runs after compiler failure, verifies container
and volume settlement, and reports that error beside the original compiler identity without replacing a completed
native status. Invalid external configuration continues to fail validation before any placement or database starts.

The existing direct-wrapper acceptance in `scripts/typecheck-placement.test.ts` pins these cases with inert
placement, database and compiler boundaries. Its admitted and Auth diagnostic subprocesses schedule leftover mapper
work after cleanup returns and still observe native 23, including Auth throwaway settlement; a source match on
`process.exit` does not prove that failure. Its old Auth executable-launch assertion expected a rejected promise;
it now expects status 75 while retaining the original cleanup assertion. Placement-path units inject a refusing
recognizer so they still relocate when the suite itself runs inside a check-host checkout. Composition fixtures that
call `runOnCheckHost` also inject that recognizer and a fake remote so nested-candidate refusal does not fire against
the admitted checkout. Compiler diagnostic assertions unset `REZICS_CHECK_PHASES` so observation lines do not mix with
compiler stderr. Compiler diagnostic/status,
selection, output and physical admission assertions remain unchanged. Native, browser and full root journeys remain
separate acceptance; focused execution does not establish them.

Decision: `scripts/check-startup.ts` is the combined startup selection: migrated compiler database for Auth
composition, project Go Task on PATH, inert SQL-analysis/admission seams so native 23 reaches the fake compiler,
placed 124/130/143 as infrastructure 75 with raw status and placement phase, heartbeat SSH reaped before results,
and `--acceptance` keeping live root plus Auth native/browser suites. Both Web programs stay mandatory. Pin on the
existing suites plus `scripts/check-startup.test.ts`. Fewest tests: those existing placement, compiler-database,
check-startup and Auth config assertions already pin native 23, placed 75/124/130/143, Auth Task/DATABASE_URL,
ordinary cleanup settlement, detached signal cleanup and late mapper activity after a completed native status;
add no extra suite. A source-regex `process.exit` assertion cannot prove that failure. Typecheck repair updates Follow,
contribution-story, public-scope walk and Auth retirement fixtures to current contracts; those assertions stay. Ordinary compiler-database cleanup
waits for `docker rm -f -v` then inspects the container and labelled volume gone; that error stays beside native
0/23 and does not become 75. Root's shared-database cleanup uses the same keep-status rule, and its SIGINT/SIGTERM handlers pass `wait=false` into that removal. spawnSync removal waits
in-process; only SIGTERM/SIGINT uses `beginDetachedDockerRm` so a 200ms SIGKILL cannot abort it. `docker run` retries once after spawn
timeout and nonce reap; that failure stays 75. Kernel derived throwaway create and check-host PostgreSQL create use that
same one retry. Labelled reap lists (`ps -aq`) use the run timeout.

Decision: receive Search's unchanged default heap and explicit heap/container overrides, additive account messages
and History's distinct local/full native module assertion through the combined selection. SSH retirement requires
an affirmatively dead listener under the same exclusive lock that acquisition holds shared; a control-check timeout
remains uncertainty. Home and VN Realm register resources immediately and await every independent cleanup while
retaining the primary error. Their original positive walks remain in `--acceptance`. The existing upload move and
stale-directory sweep remain authoritative; the linked receiving correction cancels additional durable move state.
The Web received-value label needs only a subject identity, matching its existing caller and runtime behavior.

Decision: receive Zone Collection port/preload binding `b96e751c2753` through this Driver's original Kernel/Auth/both-Web
typing and full History preload. Zone owns the Collection port and work host; Library supplies the native adapter;
composition binds it when that owner lands. Keep the six existing walk selections and unchanged work budgets. No extra
startup task or native growth walk. Existing placement, compiler-database, check-startup and Auth config tests remain
the fewest pins for native 23, placed 75/124/130/143 and cleanup.

Additional sources: the integrated Search/History, History semantic return, Web compiler/settlement and integrated
startup receiving decisions, their linked upload-move correction, and the installed Search, History, Web and SSH
callers and tests. Regression changes distinguish affirmatively dead listeners from uncertain control checks;
the existing native/compiler assertions remain intact.

The combined Kernel selection also executes History's real Semantic source-set declaration, seal callback and event
copy association. Positive cases require the installed producer; an unavailable-producer branch cannot establish a
native pass. Receive its existing fixture correction: native begin owns the sole declaration, registered seal work
requires an event, and a digest mismatch uses a well-formed digest. History's owner prose remains with its owner.

Sources for this repair: this placement contract, Scripts, verification and local-stack owner runbooks, the two
contract-linked receiving decisions, the installed compiler/transport fixtures and Auth startup callers, and the
read-only reference index. Go Task's [official installation guidance](https://taskfile.dev/docs/installation) supports
a project dependency whose installer verifies the downloaded binary checksum. Frozen-install identity checks the
public `bin/task` once with a 30-second bound; Bun store copies of the same package are not executed, and the 5-second
Docker probe window does not apply. No product authorization boundary changes.

## Authored acceptance and execution receipts

The root composition regression was committed before implementation. It exercises the real selection and database
branches and composes both direct wrappers with fake compiler executables. Placement, database and physical evidence
are inert fixtures. Coverage includes a/b filtering through the real placement helper, native statuses and cancellation,
forged markers and explicit URLs, one database through SQL/construct and cleanup, exact diagnostics, pure dependent
closure, empty selection and bounded input rejection. Existing compiler diagnostic/output/cleanup assertions retain
their checks under injected physical admission instead of their obsolete environment-only bypasses.

The three-file acceptance command was not run for this revision.
`scripts/typecheck.test.ts` includes a real Docker/PostgreSQL relation check.
The bounded command below did not exercise that check.

The one bounded unit invocation, `bun test scripts/root-typecheck-placement.test.ts scripts/typecheck-placement.test.ts`,
ran at implementation commit 30d0d76ae5: exit 1, 41 passed, 2 failed, 457 expectations, 5.08 seconds. All 26 direct
wrapper tests passed. The new root diagnostic test incorrectly required stdout/stderr adjacency despite native Bun
script-launcher lines; it now asserts the complete original block including those lines. The new root/direct
composition fixture returned 1: its package launcher could prepend real ancestor executable directories ahead of the
fixture PATH. The receiving fixture now confines both process and child executable lookup to its inert bin directory.
That first fixture did not establish exclusively fake compiler execution; it must not be reported as a pure compiler
or physical proof. Database preparation was injected throughout. No database or remote transport was intentionally
started by these units. The corrections were committed; the bounded invocation was not repeated. The final root
fixture corrections and the untouched live relation acceptance remain unverified by execution.

Foreground workspace typing ran sequentially from the worktree root at source commit 2ee6a0f9ae, using the
supported placement and existing foreground session handles until each terminal result:

| Command                                   | Host | Terminal status | Remote command duration | Reported peak memory |
| ----------------------------------------- | ---- | --------------- | ----------------------- | -------------------- |
| `bun run --cwd services/kernel typecheck` | b    | 0               | 361.939 s               | 9180 MiB             |
| `bun run --cwd services/auth typecheck`   | b    | 0               | 332.244 s               | 5073 MiB             |

Kernel's receipt includes `bun scripts/construct.ts`; Auth's includes its compiler database owner message. Both runs
used the normal producer and physical receiving code, not injected evidence, local/off overrides or a replacement
compiler. The unchanged source continued in the admitted run and returned zero. Neither command has a detached check
ID. No original stopped consumer was started or retried, and neither compiler was interrupted or duplicated.

These receipts establish direct workspace typing at the named revision only. They do not establish
root selected-workspace relocation, schema or client output transport, live database acceptance,
historical consumer failure causes or complete native and browser behavior.
