# Web and UI check entrypoints

This document owns Web/UI launcher placement and its bounded coverage. It supersedes the older local-focused and
local-fallback descriptions in the app README. Performance owns shared classification, check-host admission,
`scripts/check-run.ts`, remote execution, preparation, authenticated receipts, cancellation and artifact transport.
The verifier retains its existing admission and publication authority. Web does not create a broker or a verifier API.

## Finite execution

`scripts/check-placement.ts` is the Web receiving adapter. Every finite route below enters it before native heavy
work. The default native continuation requires an actual, realpath-resolved workspace and cwd confined beneath the
existing remote-check run root. Caller remote markers, local/off switches, memory/stack leases and historical weights
cannot admit native work on a worker. Missing producer source, missing hosts and failed transport fail closed; there
is no local replay. The sole opt-in exception is ordinary Storybook publication validation with `--local`, bounded
to its exact clean committed snapshot and the finite deployment validation commands below. Unknown focused commands
also go remote. Workspace typecheck scripts remain direct compiler routes; this slice adds no competing small-unit
classifier.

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
select affected tests. Host runtime/cache settings, Goal/session credentials, publication credentials and placement bypass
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

| Entry                                                                 | Physical command / behavior                                                                                                                                                                                              | Returns to the caller                                                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Web `build`                                                           | `node node_modules/vite/bin/vite.js build --config vite.config.ts`                                                                                                                                                        | `apps/web/.cloudflare/output`                                                                        |
| Web `check`, `test:stories`, `test:host`, explicit host/browser modes | Original check argv and native test selection; preparation occurs remotely before tests                                                                                                                                  | Timing cache; explicit browser report directory; prepare-only template `.dev.vars`                   |
| Web `test`                                                            | Original isolated wrapper and its Bun test argv                                                                                                                                                                          | Declared named state/profile/event paths; otherwise no persistent result tree                        |
| `focused.ts`                                                          | Original command after remote message/route preparation; each call starts a new placement; leftover journals never refuse; optional private network, output relay and independent process-group/fixture cleanup retained | Declared named state/profile/event paths                                                             |
| `storybook-build.ts`                                                  | Both original Web and UI Storybook builds in the same physical run                                                                                                                                                       | Entire selected output tree, including `ui/`, compatibility indexes and exact candidate `build.json` |
| `storybook-deploy.ts`                                                 | Remote validation by default; explicit `--local` uses the same finite build and unchanged six smoke scenarios before local publication                                                                                   | Entire validated Storybook output tree                                                               |
| `storybook-smoke.ts`                                                  | Same six selectors and render/image/language/cover assertions, on existing artifacts in that physical snapshot                                                                                                           | No new artifact tree                                                                                 |
| `screenshots.ts`                                                      | Original capture selectors, locales, themes and widths, then build/browser capture remotely                                                                                                                              | Exact contained `--out` tree; default `.temp/screenshots`                                            |
| `cards.ts`                                                            | Original browser card rendering                                                                                                                                                                                          | `apps/web/public/cards`                                                                              |
| UI `test`, `test:stories:slow-frames`, direct UI `isolated.ts`        | Original command after placement and before network probing or child spawn                                                                                                                                               | Declared named state/profile/event paths; no implicit temp fixture returns                           |
| UI `check`                                                            | Existing formatting/compiler steps, then routed test command                                                                                                                                                             | Same as UI test                                                                                      |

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

`storybook-deploy.ts --validate-only` is a finite build-and-smoke command with no upload or publication branch.
The ordinary deployment command accepts this explicit local validation option:

```sh
bun run --cwd apps/web storybook:deploy --local
```

Without `--local`, validation keeps its default remote placement. With it, the deploy entrypoint labels validation as
local, requires a full commit SHA and a clean tree, and passes that exact revision to check-placement. Check-placement
admits only `storybook-deploy.ts --validate-only`, `storybook-build.ts` with no extra arguments, and
`storybook-smoke.ts` with no extra arguments from `apps/web`; each local continuation rechecks the revision and
clean tree. The build and the same six smoke scenarios run unchanged. This narrow grant does not admit interactive
servers or other heavy commands, create remote custody or receipts, or alter the separate remote receiver and
prepare/register work. `--local` cannot be combined with `--validate-only` or `--status`.

`runDeployment` retains its clean-tree check and unchanged same-commit/force cadence before validation. For the local
option it checks the same committed snapshot again after validation, then removes local leftover Cloudflare output,
performs dry-run or upload/deploy/triggers through the native local Wrangler runner, and requires live `build.json`
equality. The existing build/smoke callback contract remains usable; the CLI uses the finite combined validation
callback. No other workflow or publication authorization changes.

Standalone smoke does not implicitly transfer a previous ignored local build. The finite CLI has no agreed input-
artifact option. When its physical snapshot has no built Web/UI indexes, it reports unavailable before launching a
browser. Use finite validation for a source-derived build and smoke together; an independently supplied prepared
artifact/input identity remains a Performance interface gap. Do not invent an input flag or use stale local output.

## Interactive access

Decision: ordinary Web `dev` starts the product app on loopback, separately from the local Storybook interface catalogue.
Local startup does not enter finite check routing, publication or capture. The supported preparation and command
are documented in [the Web README](../../apps/web/README.md#local-public-app).

The finite remote CLI does not provide interactive access, a tunnel API or durable long-running interactive custody
for Web or Storybook. Web `dev` callers with `REZICS_TEST_RUNTIME=1` still require an actual remote run before Vite
starts; the `--web` launcher remains finite-only, and test-runtime environment alone is insufficient. Those finite
fixtures retain their existing independent server/browser cleanup.

## Receiving obligations and remaining coverage

`check-placement.test.ts` authors pure mocked placement, argv/environment/returns, native/transport failure,
cleanup aggregation, cancellation and callable/supplied-browser regressions. It starts no browser/build/server.
This source slice does not supply physical proof. The original native acceptance, six-smoke execution, artifact
round trips, authenticated receipts and cancellation cases require normal integration receiving.
No claim of runtime release, all-launcher closure, or whole-Goal completion follows from compiler success.

The integrated producer CLI, prepared-input/return verification and physical host admission remain Performance/CP
receiving obligations. The verifier's durable pre-spawn acquire/bind/release interface is not the existing post-spawn
ProcessCustody helper; this slice neither invents that ABI nor changes its consumers.
Direct `apps/web/scripts/isolated.ts` and shared `stack-run.ts` receiving remain Performance-owned: their historical
fallback is not repaired by changing Web's package wrapper. This slice guards the Web package route and its own
check/browser workers, and makes no claim that a direct invocation of that other owner's isolated script is closed.

Direct test launchers still need sequential receiving work under Web ownership. Package placement protects a test
started through these packages, but a raw `bun test <file>` can reach a direct launcher without visiting a package
wrapper. Guard/route at the owning test's entry before fixture creation, not only after starting its fake server or
creating an ignored temporary story. Preserve exact native argv/assertions and independent safety cleanup. In
particular:

- `tests/support/dev-server.ts` needs its physical-custody guard before the first server spawn; Vite-caller tests
  need receiving at their fixture entry, including callers that start fake API listeners first.
- Raw Storybook tests need receiving before scratch-tree generation and direct Storybook/browser launch. Existing
  post-spawn custody and cleanup helpers remain responsible for independent fixture settlement.
- Raw Vitest wrappers need receiving before writing probe stories/reports. UI tests already invoking `isolated.ts`
  reach its new guard, but transport of a caller-created host-absolute report or probe is not implicitly supported.
- Native stack/private-browser and public-render/pages-worker fixtures need their own supported physical placement
  and admission, before their first listener/container/browser spawn. This slice changes no native fixture file.
- Bounded mock/compiler/helper fixtures in the inventory need positive shared classification, not a blanket browser
  label. Neither an import match nor the historical inventory establishes heavy work or proves closure.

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

The groups below retain the receiving categories of previously identified files. Review new matches too.
`inspect` marks a site awaiting classification. Multiple categories on one file cover different call paths.
A file remains open for review until the relevant wrapper covers its invocation path. The UI and Editor story
selections share the indirect Vitest launcher in `packages/ui/scripts/check-stories.ts`.

#### `inspect`

- `apps/web/tests/auth-binding.host.test.ts`
- `apps/web/tests/check-fresh.host.test.ts`
- `apps/web/tests/cover-viewer.test.ts`
- `apps/web/tests/dev-server.test.ts`
- `apps/web/tests/dev-vars.test.ts`
- `apps/web/tests/focused-runner.test.ts`
- `apps/web/tests/generate.test.ts`
- `apps/web/tests/hydration.test.ts`
- `apps/web/tests/inbox-list-rows.test.ts`
- `apps/web/tests/label-shelf.test.ts`
- `apps/web/tests/library-copies.browser.ts`
- `apps/web/tests/library-logs.test.ts`
- `apps/web/tests/library-profiles.test.ts`
- `apps/web/tests/meta-separators.test.ts`
- `apps/web/tests/native-lifecycle.test.ts`
- `apps/web/tests/native/library-labels.host.test.ts`
- `apps/web/tests/native/lifecycle-injection.ts`
- `apps/web/tests/native/lifecycle.ts`
- `apps/web/tests/native/native-auth-security-fixture.ts`
- `apps/web/tests/native/native-moderation-fixture.ts`
- `apps/web/tests/native/private-browser-host.ts`
- `apps/web/tests/native/private-browser.ts`
- `apps/web/tests/native/search-stack.host.test.ts`
- `apps/web/tests/native/stack.host.test.ts`
- `apps/web/tests/native/subject-rating.host.test.ts`
- `apps/web/tests/native/web-publication-wrapper.host.test.ts`
- `apps/web/tests/network-isolation.test.ts`
- `apps/web/tests/new-thread-media-cost.test.ts`
- `apps/web/tests/post-history-recovery.test.ts`
- `apps/web/tests/progress-pages-layout.test.ts`
- `apps/web/tests/record-script.test.ts`
- `apps/web/tests/recorded-responses.test.ts`
- `apps/web/tests/recorder-isolation.test.ts`
- `apps/web/tests/screenshots-build.test.ts`
- `apps/web/tests/screenshots.test.ts`
- `apps/web/tests/server-custody.test.ts`
- `apps/web/tests/session-token.ts`
- `apps/web/tests/stabilize-bootstrap.test.ts`
- `apps/web/tests/storybook-catalogue.test.ts`
- `apps/web/tests/storybook-deploy.test.ts`
- `apps/web/tests/subject-labels.test.ts`
- `apps/web/tests/subject-reactions-phone.test.ts`
- `apps/web/tests/support/dev-server.ts`
- `apps/web/tests/support/reaction-pages.ts`
- `apps/web/tests/upload-memory.test.ts`
- `apps/web/tests/vite-config.test.ts`
- `packages/ui/tests/consumer-types.test.ts`

#### `storybook-direct`

- `apps/web/tests/header-search-composition.test.tsx`
- `apps/web/tests/library-stories.test.ts`
- `apps/web/tests/mine-cards.test.ts`
- `apps/web/tests/shell-toast.test.tsx`
- `apps/web/tests/space-story.test.ts`
- `apps/web/tests/storybook-local-manifest.test.ts`
- `apps/web/tests/subject-relation-continuation.test.tsx`
- `apps/web/tests/thread-replies.test.ts`

#### `vite-dev-preview`

- `apps/web/tests/agent-handle-forwarding.test.ts`
- `apps/web/tests/anonymous-reads.test.ts`
- `apps/web/tests/checkout-cost.test.ts`
- `apps/web/tests/checkout.test.ts`
- `apps/web/tests/closed-controls.test.ts`
- `apps/web/tests/csrf.test.ts`
- `apps/web/tests/dev-inspector.test.ts`
- `apps/web/tests/home-continue.test.ts`
- `apps/web/tests/library-collection-editing.test.ts`
- `apps/web/tests/library-collection.test.ts`
- `apps/web/tests/library-copies-filter.test.ts`
- `apps/web/tests/library-entries.test.ts`
- `apps/web/tests/library-mine.test.ts`
- `apps/web/tests/library-progress.test.ts`
- `apps/web/tests/library-rebuild.test.ts`
- `apps/web/tests/library-subject-slot.test.ts`
- `apps/web/tests/locale-labels.test.ts`
- `apps/web/tests/media-reserve.test.ts`
- `apps/web/tests/media.test.ts`
- `apps/web/tests/native/auth-stack.ts`
- `apps/web/tests/new-thread-media.test.ts`
- `apps/web/tests/page-heading.test.ts`
- `apps/web/tests/platform-closed.test.ts`
- `apps/web/tests/rate-limit.test.ts`
- `apps/web/tests/refresh-errors.test.ts`
- `apps/web/tests/report.test.ts`
- `apps/web/tests/request-cost.test.ts`
- `apps/web/tests/request-languages.test.ts`
- `apps/web/tests/scaffold.test.ts`
- `apps/web/tests/security-headers.test.ts`
- `apps/web/tests/session-controls.test.ts`
- `apps/web/tests/session.test.ts`
- `apps/web/tests/settings-notifications.test.ts`
- `apps/web/tests/settings-page.test.ts`
- `apps/web/tests/shelf-page.test.ts`
- `apps/web/tests/shell-frame.test.ts`
- `apps/web/tests/shell-menus.test.ts`
- `apps/web/tests/shell-navigation.test.ts`
- `apps/web/tests/shell.test.ts`
- `apps/web/tests/signed-in-routes.test.ts`
- `apps/web/tests/sitemap-serve.test.ts`
- `apps/web/tests/subject-urls.test.ts`
- `apps/web/tests/subject-view-continuation.test.ts`
- `apps/web/tests/subject.test.ts`
- `apps/web/tests/support/browser-issuer.ts`
- `apps/web/tests/support/library-browser.ts`
- `apps/web/tests/support/media-session.ts`
- `apps/web/tests/support/pages-worker-fixture.ts`
- `apps/web/tests/support/public-render-fixture.ts`
- `apps/web/tests/support/session-browser.ts`
- `apps/web/tests/thread-urls.test.ts`
- `apps/web/tests/type-names.test.ts`
- `apps/web/tests/worker-persistence-isolation.test.ts`
- `apps/web/tests/zone-shell.test.ts`

#### `vitest-indirect`

- `packages/ui/scripts/check-stories.ts`

#### `inspect`, `storybook-direct`

- `apps/web/tests/fake-modules.test.ts`

#### `storybook-direct`, `vitest-indirect`

- `apps/web/tests/page-stories.test.ts`

#### `vite-dev-preview`, `inspect`

- `apps/web/tests/dev-dependencies.test.ts`
- `apps/web/tests/native/stack.ts`
