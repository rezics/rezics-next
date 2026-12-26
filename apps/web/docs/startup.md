# Web startup and dependency loading

Start with [the local app commands](../README.md#local-public-app). If the app is slow to start, identify the
last completed stage before changing optimizer settings. A listening socket, usable HTML and an interactive
page are separate milestones.

## Diagnose startup

The startup trace correlates message readiness and the Vite child with a per-launch ID. It records the effective
test/walk/cache flags, resolved executable and package identity, Node/Vite identity, Vite config and environment
plugin-hook entry/exit, and the actual listener event. It omits environment values and command arguments. Signals are
installed before message preparation so its owned compiler can settle; each Vite or preparation child uses the
existing process-tree owner, forwarding interruption, escalating ignored termination and awaiting descendants.

Require usable `/en` HTML, then check hydration, the Home mount and a shell interaction separately.
Only `ECONNREFUSED` indicates a refused connection. Retain the actual probe, fetch or child failure.
See [retained startup logs](evidence.md#startup-traces) for two inconclusive attempts.

## Generate messages

Focused preparation, `storybook-dev --app` and Vite's serve hook share one app-local generation lock. Each
caller checks freshness while holding it, compiles only incomplete or stale catalogues, and confirms the barrel,
runtime and every catalogue leaf are complete before routes or Vite import them. A completed compile is reused by
the next startup; partial output is completed before imports. Preparation and compiler lines report the stage, child
PID, attempt, exit status and elapsed time. The generation parent stays lightweight; only its isolated worker imports
the Paraglide compiler, and captured output keeps a bounded tail while preserving the original compiler failure.

Message preparation owns the full `bun run generate` process group; cancellation forwards its signal,
escalates to SIGKILL after one second, and waits up to five seconds for the group to settle before releasing the shared
lock. Readiness keeps the existing budget, waits for useful `/en` HTML, and reports the actual probe, fetch, or child
exit cause.

The dev message transform resolves direct and finite-template accesses through the exports listed by
Paraglide's generated `src/paraglide/messages/_index.js`, groups selected bindings by leaf module, and retains the
full namespace for dynamic or unresolved access. Public message IDs therefore keep working when compiler-normalized
leaf filenames differ from those IDs during ordinary local startup.

The installed live Paraglide plugin validates its own content cache, primed under the existing message lock with
`message-modules` output. Direct imports preserve explicit locales and computed message families; unrestricted
namespace uses retain the full namespace. Rules-authoring labels call their declared message functions directly;
an unrestricted fallback lookup had loaded every catalogue module before the integrated stack could listen. Plain property names such as the shelf density key `m` do not
count as namespace references; passing `{ m }` still retains all exports. Generated SSR catalogues omit redundant source maps; authored maps remain.

Message catalogues use code-point key order and the same key set in every locale. Missing translations
materialize the existing English fallback without replacing supplied translations. The existing messages test pins
ordering and parity. Reaction controls apply their explicit locale to both number formatting and accessible labels.
The focused action and provenance suites retain exact counts, score privacy, revision/body and no-added-read checks;
fixtures provide ordinary browser location and identify headings independently of their CSS attributes.

Finite test runtimes use the prepared catalogue and omit the live compiler so startup cannot rewrite
locale modules under the next Bun import. Interactive development retains live compilation. Production cache
and walk fixtures remove an inherited test runtime and restore it afterwards.

## Keep the cold path bounded

Interactive Web uses the installed TanStack Start route splitter with `codeSplittingOptions` for loaders and
page components; route-safe Subject data helpers stay outside React view modules, and the Semantic renderer installs
only from the lazy Subject component. The root shell imports Inbox and Settings adapters from their view-free leaves.
Ordinary serve disables optimizer discovery and prebundles the pinned shell graph. The top-level Vite resolver maps
Base UI's CommonJS `use-sync-external-store/shim` to the installed React hook for both the browser and Worker.
The shared cache identity includes that mapping.

The selector ESM adapter serves both browser and Worker graphs. Storybook development, the interactive Web client
and Worker SSR share the nested CommonJS includes in `tests/support/vite-dep-cache.ts`. With discovery disabled,
Vite must prebundle these packages to support named imports such as Puck's `FilterXSS` and the distribution
solver's `Range`. Resolve `flat`, `object-hash` and `xss` through `@puckeditor/core`, and `semver` through
`@rezics/distribution`. When adding a nested CommonJS dependency to this graph, extend the shared list and the
installed optimizer case in `tests/client-startup-config.test.ts`. Keep startup entries empty.

The ordinary app defaults to a 2 GiB V8 heap, retaining an explicit caller limit and other Node options. Its Worker
optimizer includes the UI's icon and primitive packages and finishes in a disposable process before Cloudflare loads the application.

Before the application loads, the [interactive client configuration](../tests/support/vite-dep-cache.ts)
pins imports, disables dependency discovery and clears route scan entries. Vite can still load other ESM
modules on demand. Home and creator edition views remain in their own modules. `ThreadPage` stays private
to its route. Keep loaders and components in separate lazy groups.

The [final Vite hooks](../vite.config.ts) clear entries another plugin may have added. Test runtimes have
separate bounded entries. Worker SSR uses a pinned set including `react-dom/server` and
`react-dom/server.edge` so Vite converts those CommonJS wrappers. Its browser deny list still protects
dependencies of `cloudflare.config.ts` such as `src/session/website-scopes.ts` while the Worker can load them.

Vite resolves Elysia, Eden and TypeBox from their installed ESM exports. Both client and Worker graphs use
Elysia's live TypeBox modules to avoid synchronous Node loaders in workerd. The Worker optimizer and its aliases
share the same list of public TypeBox exports, independent of Elysia's internal import order.

## Integrated startup

An admitted Importer walk that mounts the catalogue compiles and minifies its locale modules in a disposable
process. Both Vite environments load those modules and the same request locale runtime from `.temp`. After setup
and before native service startup, the walk builds the Worker and client into a private directory using its
validated website bindings. After seeding, Vite preview serves that directory and receives the local secrets at
runtime. The walk removes its output when it ends.

Native startup overlaps Web with native identity. It prepares live messages and Worker dependencies in
separate disposable processes, loads visited message modules and keeps the 180-second listener and
300-second integrated native deadlines, actual readiness and owned settlement. The integrated fixture reserves its
last 30 seconds for cleanup and accepts Web readiness after Worker and Auth pages. Its original account journey
remains separate from the focused listener check; cancellation settles the attempt-owned child tree.

`storybook-dev --app` logs entry before loading physical check-host admission through
`web-check-custody.ts`. Operator policy loads only for `--operator`. See [process cleanup](checks.md#process-cleanup)
for child ownership and [Web and Auth fixture lifetime](../tests/native/README.md#web-and-auth-fixture-lifetime)
for native lifecycle requirements.
