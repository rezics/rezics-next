# Web and UI check entrypoints

This document owns Web/UI launcher placement and coverage. See [Web commands](../../apps/web/README.md#testing)
for test selection. Performance owns shared classification, check-host admission,
`scripts/check-run.ts`, remote execution, preparation, authenticated receipts, cancellation and artifact transport.
The verifier retains its existing admission and publication authority. Web does not create a broker or a verifier API.

## Finite execution

[Web placement](../../apps/web/scripts/check-placement.ts) calls the [shared placement driver](../../scripts/check-placement.ts). Every finite route below enters it before native heavy
work. The default native continuation requires an actual, realpath-resolved workspace and cwd confined beneath the
existing remote-check run root. Caller remote markers, local/off switches, memory/stack leases and historical weights
cannot admit native work on a worker. Missing producer source, missing hosts and failed transport fail closed; there
is no local replay. The sole opt-in exception is ordinary Storybook publication validation with `--local`, bounded
to its exact clean committed snapshot and the finite deployment validation commands below. Unknown focused commands
also go remote. Workspace typecheck scripts use the compiler directly.

A Web `check --tests-only` requires explicit test files or matching file globs. A directory or test name alone
cannot select this mode. The routed driver still prepares the workspace and isolates the selected tests. It skips
the workspace formatter, compiler and build. Only the unit-only selection skips Vite optimization. Preparation
checks message freshness and reuses an unchanged route tree within the same frozen run. Each workspace owns
its own format check.
The default Web `check` covers top-level `tests/*.test.ts` and the native host lane. Select nested source and
TSX tests by path, or use the Web `test` script for recursive discovery. Release coverage is separate.

The full Realm/Space lifetime fixture mounts real routes in Happy DOM. Run it with
`bun run --cwd apps/web check --tests-only tests/space-page-lifetime.test.tsx`, not with direct `bun test` on a
development machine. A test-name filter does not avoid module initialization. For a bounded diagnostic, set
`REZICS_WEB_SPACE_FIXTURE_MEMORY_TRACE=1` on the routed invocation to log memory at fixture load and mount boundaries.

The adapter invokes the agreed Performance CLI with individual argv tokens:

```text
bun <trusted-root>/scripts/check-run.ts --hosts <absolute-hosts-json> --workspace <absolute-candidate-root> --cwd <workspace-relative-directory> --source-revision <full-candidate-commit> --env-file <absolute-environment-json> [--returns <workspace-relative-path>]... -- <original-argv...>
```

The default trusted root is the main checkout discovered through Git's common directory; a caller may select a
separate snapshot with `WEB_CHECK_DRIVER_ROOT`. Selection captures `refs/heads/dev` once from the candidate's common
Git directory. The chosen driver must be a separate physical checkout in that same common repository, and its full
HEAD must be an ancestor of the captured dev commit. The main checkout may lag behind dev; its current HEAD is not
the integration authority. A missing dev ref, foreign repository, unintegrated snapshot, changed or untracked source
in the driver's imported closure, or imported bytes differing from their committed versions is unavailable before
spawning. Unrelated checkout entries do not affect this source-integrity check. The driver root must differ from the
candidate root; a candidate cannot select its own newly committed driver. This is a source-integrity guard, not
verifier admission or a release receipt.
The candidate revision comes from the candidate's Git identity, independently of the driver root. Performance must
freeze/verify exact candidate inputs, native Git identity and same-snapshot generated Web inputs, and use its pinned
Bun/frozen dependency preparation. Absent or unsupported producer source is unavailable, never an installed receipt.

A private per-invocation environment JSON lives outside candidate source and is removed after the driver settles.
Semantic strings and newlines survive JSON; argv is never joined into shell text. Inherited Node, npm, nvm,
desktop/debug settings and host-absolute paths are omitted; explicitly requested unsupported host-local settings and
host-absolute environment assignments are refused. Web omits every inherited `KERNEL_CHECK_` variable, including
`KERNEL_CHECK_AFFECTED`. Direct kernel `--affected` and an intentionally supplied driver `--env-file` may still
select affected tests. Host runtime/cache settings, session credentials, publication credentials and placement bypass
controls are excluded from the native overlay.
`STORYBOOK_OUTPUT_DIR`, `GROWTH_PROFILE`, `WEB_TEST_STATE_DIR` and `WEB_CHECK_EVENTS` are explicitly relocated from
contained workspace paths relative to the native cwd. Growth profiles, named test state and event outputs are also
declared returns. Treat only the ambient `NIX_SSL_CERT_FILE` as a host-only Nix toolchain setting: omit it from the
native semantic overlay without opening the path or transferring the local path/certificate, and leave the caller's
environment unchanged. The remote host uses its own trust configuration. Other host-absolute file settings,
host-absolute argv dependencies and paths escaping through symlinks are unavailable. These restrictions are
diagnostics, not permission to drop required semantics.

The local driver process inherits its receipt fd 3 and nonce, signal/cancellation controls and stdout/stderr.
The native environment overlay does not inherit receipt authority. INT/TERM/HUP and an invocation AbortSignal reach
that driver. The driver owns queued cancellation, physical cleanup and confirmed terminality. Each focused Web check
starts a new invocation with its own descriptor; the worker sees that invocation's result. An earlier run that is still
marked occupied, or whose result, receipt or exit code is unknown, is not a result and is not a reason to refuse.
Stale descriptors, journals and receipts from earlier invocations are ignored or removed best effort and never block a
new run. Web does not reconcile an unknown earlier run in order to prevent a duplicate, manufacture receipts from
logs/exit codes, or delete a remote snapshot it did not start. Native status, timeout 124 and transport 75 pass back
unchanged. Private-file cleanup of this invocation is best effort and cannot replace its result.

Decision: a focused Web check can always be run again; leftover occupancy adds no refusal.

## Routes and returned artifacts

| Entry | Physical command / behavior | Returns to the caller |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Web `build` | `node node_modules/vite/bin/vite.js build --config vite.config.ts` | `apps/web/.cloudflare/output` |
| Web `check`, `test:stories`, `test:host`, explicit host/browser modes | Original check argv and native test selection; preparation occurs remotely before tests | Timing cache; explicit browser report directory; prepare-only template `.dev.vars` |
| Web `test` | Original isolated wrapper and its Bun test argv | Declared named state/profile/event paths; otherwise no persistent result tree |
| `focused.ts` | Original command after remote message/route preparation; each call starts a new placement; leftover journals never refuse; optional private network, output relay and independent process-group/fixture cleanup retained | Declared named state/profile/event paths |
| `storybook-build.ts` | Build all [six catalogues](../../apps/web/.storybook/README.md) together | Complete static tree and `build.json` |
| `storybook-deploy.ts` | Default remote validation or `--local` at a clean revision | Verified publication archive for the remote path |
| `storybook-smoke.ts` | Inspect the built pages in the same snapshot | No new artifact tree |
| `screenshots.ts` | Original capture selectors, locales, themes and widths, then build/browser capture remotely | Exact contained `--out` tree; default `.temp/screenshots` |
| UI `test`, `test:stories:slow-frames`, direct UI `isolated.ts` | Original command after placement and before network probing or child spawn | Declared named state/profile/event paths; no implicit temp fixture returns |
| UI `check` | Existing formatting/compiler steps, then routed test command | Same as UI test |

Run `bun run --cwd apps/web check:release` for standalone Web release qualification. The root Gate
(`bun scripts/gate.ts`) selects the same entry, including with `--workspaces apps/web`. It uses the existing finite
placement and timing return. The native HTTP fixtures build and start the production Worker with their own service
bindings. Run `bun run --cwd apps/web check` for the development suite.

Use the standard Web host lane to select the cold two-Book Search check.

```sh
bun run --cwd apps/web test:host tests/native/search-stack.host.test.ts --test-name-pattern '^native web stack default search returns its API-created matching books$'
```

At the 30-second HTTP cutoff, `native-web-search-cutoff` logs one bounded sample with the Subject publication cursor,
Source enrollment and repair progress, fixture writer visibility, and read alias state. A null observation means that
read was unavailable. The original readiness error still determines the result.

The screenshots output argument is relocated in place, preserving the order of all flags. A destination outside the
candidate is refused before capture. Build outputs likewise must be contained. Artifact transport must copy only
outputs of this physical run, including on failure, and retain native failure plus return/cleanup failure. Web adds
no competing artifact copier. The complete composed Storybook tree must return before remote removal, not just Web's
index. The UI scratch build cleanup and the exact Git-derived build metadata remain native build behavior.

`runWebTestLanes` and `runBrowserWorker` are receiving workers and refuse direct local calls. A supplied browser in
`smokeStorybook` is usable only under actual physical run custody; an in-memory browser cannot cross placement.
The caller continues owning a supplied browser. An owned browser and static server are independently cleaned up;
setup errors are detected before browser launch and primary/cleanup failures remain visible.
In-process focused preparation/start/output hooks cannot be serialized through the finite CLI. They are supported
only under actual remote custody; a local programmatic caller receives unavailable before any preparation or spawn.

## Validation and native publication

The [Storybook publisher](../../apps/web/scripts/storybook-deploy.ts) keeps Cloudflare credentials
out of build and smoke processes. The default remote path returns a verified artifact. Standalone
smoke requires built indexes in that same snapshot. An ignored local tree does not travel with a check.

The [deployment workflow](../../.github/workflows/storybook-deploy.yml) uses `--local` at the checked-out
commit. That exception covers the finite Storybook commands only. Local publication rechecks the
working tree and commit before the [static Worker publisher](../../scripts/publish-static-worker.ts)
invokes `cf`. See the [publication runbook](storybook/publication.md) for transport, validation
and recovery. The `--status` read and `--validate-only` check cannot take `--local`.

## Interactive access

Use [Web development](../../apps/web/README.md#local-public-app) for the product and
[Storybook](storybook/preview.md#agent-access) for component review. A local interactive
session grants no authority to launch a finite test fixture. When `REZICS_TEST_RUNTIME=1`,
the Web test launcher checks the run before starting Vite.

## Direct launchers

A direct test file can bypass a package wrapper. Follow the fixture to its first listener,
temporary story, server or browser. Check placement there, including callers that create a
mock API before starting Vite. Ownership of an already spawned process covers cleanup only.

For example, [the Web server fixture](../../apps/web/tests/support/dev-server.ts) takes
custody of the child after spawn. The [shared story launcher](../../packages/ui/scripts/check-stories.ts)
serves both UI and Editor selections. Review each call path, including any locally generated
report path, before assuming the fixture can move to another host.

### Finding launch sites

Look up current call sites from the repository root before changing admission or cleanup. Follow each caller
through its fixture and wrapper to the first resource acquisition. This search includes embedded fixture source,
mock listeners and new browser pages. Check aliases and indirect calls separately.

```sh
rg -n -g '*.ts' -g '*.tsx' \
  -e '\b(startDevServer|start(Web|Auth|NativeStack|NativeWeb|TestServer|Server)|createServer)\s*\(' \
  -e '\b(exec(File)?(Sync)?|spawn(Sync)?|fork|serve)\s*\(' \
  -e '\b(launch(PersistentContext|Server)?|connectOverCDP|newContext|newPage)\s*\(' \
  apps/web/tests packages/ui/tests packages/ui/scripts/check-stories.ts
```
