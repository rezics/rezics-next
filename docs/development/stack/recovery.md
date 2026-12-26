# Recover a stack command or its output

[Local development stack](../local-stack.md)

For an interrupted walk, first establish the exact command, host and run. Check the outcome and cleanup before considering a retry.

## Check-host command and output recovery

The check-host supervisor stores the command's root exit in `.command-result` before it reaps detached descendants.
After the root exits, it allows 250 ms for natural cleanup, sends TERM and then KILL, and stops waiting after eight
seconds. The same bound applies when a timeout or signal prevents the root child from exiting. `exit-status` is
published only when the owned tree is gone. If cleanup remains incomplete, the host retains any root result and
`.owned-cleanup-incomplete.json` but leaves `exit-status` absent, so admission continues to count the active cgroup and
stale-run cleanup keeps its evidence. Reconnect reports `CLEANING` while the root `.command-result`, lifetime receipt or
incomplete-cleanup evidence exists without `exit-status`; it exposes the root code only after the terminal file appears.
The run-lifetime receipt is written before process cleanup starts so a disconnected caller retains the deadline cause
without mistaking the root command's exit for a terminal result.

Compiler and Kernel database volumes carry the exact create nonce and physical check-run label. The host reconciles
containers and volumes separately in three bounded attempts; a removal timeout is followed by a fresh listing, and
failed Docker listings retain their stderr as unsettled cleanup evidence. Run-labeled volumes remain recoverable if
the container removal completed first. Unsettled cleanup retains the root code in `.owned-resources-incomplete.json`,
leaves `exit-status` absent and keeps reconnect at `CLEANING`. A removal request error is reported even when a later
listing proves the resource settled.

Before each mapper workspace, the compiler gate rechecks readiness inside the owned container and at its host-facing
PostgreSQL endpoint. A failed compiler result is followed by one readiness probe that retains the first failure and
exact container identity; if the database is unavailable, later mapper workspaces do not run. The compiler exit stays
the primary result when cleanup or the readiness diagnostic also fails.

Auth's private Reylo view covers its own SQL and the shared Kernel SQL source set imported by Auth. It reuses a
compatible Kernel snapshot under the same migrated database schema and toolchain identity, then remains alive with
that database until the Auth checker exits. SQL preparation and type checking are reported as separate command phases.

The declared return files remain in the physical run directory until the transport copies them. A return-copy
transport interruption gets one retry against that same host and run before directory cleanup. The retry does not
rerun the command or switch to another run. If both transfers fail, both transfer codes and bounded diagnostics are
retained with the native exit and any recorded lifetime cause.

Local Web bindings advertise the four installed Auth management review pages (rename, membership, transfer and
organization deletion). An explicit `AUTH_MANAGEMENT_PAGE_ROUTES` deployment value is preserved. These links
select review; native current authority and explicit confirmation still own every command.

Decision: walk stacks are a bounded, queued replacement for the local-container refusal, granted only to workers whose
brief lists native or browser acceptance. Local stack-lease and walk-admission tests set `KERNEL_CHECK_REMOTE` to a
missing hosts file before spawn so they exercise the local lease rather than falling back to shared check hosts.
Decision: the walk creator makes `/tmp/rezics-walk-stacks` mode `01777`; [privileged host provisioning](../../../scripts/provision-check-host.sh)
repairs existing directories and records. All worktrees and supported host identities keep one FIFO: `queue.lock`, the in-place
`sequence`, and slot lock inodes stay in the sticky directory with mode `0666` files, while removable tickets live in
its mode `0777` `tickets` child. Provisioning migrates idle legacy tickets without replacing their inodes; active
legacy wait tickets make provisioning stop before migration. If creator-side
repair cannot change ownership-controlled modes, its filesystem error is preserved and provisioning must succeed
before admission can recover.
Admission skips slots whose application or infrastructure ports are already listening, including containers left by
another interrupted task after its lease was released. It leaves those processes and containers running and queues
when no slot has free ports; port collisions do not authorize stopping another task's stack. A slot is usable only
when this process can bind its loopback ports, so Docker's later bind cannot discover an allocation `ss` missed.
Isolated-stack compiler and Kernel databases attach with `container:<id>` and an independent TCP-to-Unix forwarder;
walk stacks keep published loopback ports. Management walk setup idle-in-transaction is received through that database
lifetime; Content retains launcher, stack and cleanup. Original walks remain open.
Walk stacks do not inherit check-host cgroup placement; the worktree docker wrapper keeps worker attempt labels and
omits `--cgroup-parent` when `REZICS_WALK_STACK_SLOT` is set, so OpenSearch and database run on the host's ordinary
container slice. Worker checks still run on hosts a and b.
Decision: walk readiness keeps a TCP listen check, a remaining-window first-compile fetch, SIGKILL after ignored
SIGTERM, and bounded docker kill then removal so a Vite SSR abort loop, a stuck worker, or a Dead OpenSearch container
cannot replace a seeded product walk. Walk `start` waits for the walk signal rather than the first child exit.
`stopSpawned` accepts Bun subprocesses whose `signalCode` may be a number or a signal name.

Decision: lightweight account walks gate on native JWKS and Kernel health, then start Auth pages and Web after seeding
through `startSeededFrontends`; full-effect walks start Auth issuer pages before Kernel and start Web after seeding.
Both modes defer Vite compilation until after seed and stop only the child processes they started. Seed and account-key
calls use native Auth as transport and keep CSRF Origin plus assertion audience on the issuer;
`REZICS_LOCAL_STACK_ISSUER_ORIGIN` supplies that issuer when `AUTH_ORIGIN` is the native port. Each admitted stack also
owns a signed loopback Stripe fixture and resets prior seed journals because the new database reuses the slot's
PostgreSQL identity string.
For an admitted native walk, `REZICS_WALK_DEVICE_AUTHORIZATION=1` registers the first-party Launcher client
and a fixture grantor client with `access:grant` and `gate:any` consent. The private seed environment identifies
that grantor client as `REZICS_DEV_DEVICE_GRANTOR_CLIENT`. It uses the walk's existing development governance
account and key to create the selected human accounts' direct Global grants through the ordinary endpoint.
Each walk registers frontend and browser cleanup immediately after acquisition. Every registered cleanup is awaited
on provisioning, seed, locale, persona and browser failures. Independent cleanup failures retain the original cause
and do not prevent other resources from settling.

Decision: focused preparation, `storybook-dev --app` and Vite's serve hook use the same app-local Paraglide lock and
recheck catalogue freshness after acquiring it. Startup completes every generated catalogue leaf, including
`messages/access_account.js`, before routes or Vite import them; a completed compile is reused. The preparation and
compiler report their stage and child evidence. Message preparation owns the full `bun run generate` process group;
cancellation forwards its signal, escalates to SIGKILL after one second, and waits up to five seconds for the group to
settle before releasing the shared lock. Dev-server readiness still waits for useful `/en` HTML and reports the
observed probe, fetch or child-exit cause. Only an actual ECONNREFUSED is hydration startup; a closed-listener
probe does not invent that code. The generator parent stays lightweight and only its isolated worker imports the
Paraglide compiler. A barrel without `messages/access_account.js` is not current. Original native walks remain open.

Decision: `storybook-dev --app` logs entry before loading check custody, uses lightweight physical Web admission for
finite Vite commands, and imports operator policy only when `--operator` is present. Regular app startup does not load
the Web placement graph.

Decision: website sign-in and `/token` POST the issuer Origin with that Origin header, the same form as Home and
VN-realm walks. Seed and account-key calls use native Auth as transport and keep CSRF Origin plus assertion audience
on the issuer; `REZICS_LOCAL_STACK_ISSUER_ORIGIN` supplies that issuer when `AUTH_ORIGIN` is the native port. Walk
Vite does not `holdUntilCrawlEnd` across every client route: that crawl exhausted Node's 2 GiB heap after `/en` SSR
on the Semantic walk. Worker SSR keeps `noDiscovery`. A heap-size raise is not the repair. Own-drafts CurrentPost
fixtures follow the Content post contract; they are not a Vite startup seam.

Decision: keep one causal binding regression and the existing launcher assertions. Kernel setup persists the selected
loopback Auth issuer, audience, JWKS URL, Kernel host and API port in `services/kernel/.env`; start applies the same
tuple after reading that file, overriding a previous stack's identity. Native Library growth and browser qualification
remain separate acceptance outcomes.

Decision: admitted stacks set `AUTH_JWKS_URL` on the issuer origin and fetch that exact public JWKS from native Auth
through the trusted local composition seam, start Kernel without watch, and defer Auth pages and Web
until seeding finishes; Web installs the declared Reylo mapper so local and remote typing share one identity. Cleanup
keeps the original failure and the exact cleanup diagnostic. Mapper-enabled workspace typechecks run one at a time
inside an admitted 6GiB slice. Admitted runs reclaim inactive file pages in the run slice after install and before each
mapper compiler. Original native acceptance remains open. Slot 2 is issuer `:20021`, native Auth `:20022` and Kernel
`:20023`; Worker and Kernel admit that issuer JWKS after fetching the document from native Auth, without substitute
credentials or a blanket fetch override. Membership admission and bearer verification refuse `AUTH_JWKS_URL` on native
Auth's port. The same producer is `developmentKernelBindings`, `readMembershipWorkConfig`/`localJwksTransport`,
Kernel HTTP `createKernelRuntimeDefaults`, assembled Access in `assemble()`, and the default Worker.
