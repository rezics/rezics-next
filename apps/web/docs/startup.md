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

Interactive Web prepares Paraglide in a short-lived process under the app-local generation
lock. The live compiler and both Vite environments use `apps/web/.temp/live-paraglide`
with 16 labels per module. Each page imports only the groups it uses. Edit the source
catalogues or project configuration to update the browser and Worker. Vite keeps changes
until both have observed them. When keys change groups it invalidates affected imports
and reloads the route once. A dynamic namespace lookup still imports the full catalogue.

Focused preparation and release builds keep per-message output in `src/paraglide`.
Preparation checks every leaf including `messages/access_account.js` under the same lock.
It owns the entire `bun run generate` process group, forwards cancellation, escalates to
SIGKILL after one second and waits up to five seconds for settlement before releasing it.
The parent reports the stage, child PID, exit status and elapsed time with a bounded log tail.
Readiness requires useful `/en` HTML and reports the actual probe, fetch or process failure.

## Watch a linked checkout

App and Storybook launches in `.temp/` default to one-second polling to share the host’s
inotify quota. Explicit Chokidar settings take precedence. Other checkouts retain native
watches. If the primary checkout reports `ENOSPC` from its file watcher, launch with
`CHOKIDAR_USEPOLLING=true CHOKIDAR_INTERVAL=1000 bun run dev` in `apps/web`.

An unpacked source archive can contain ignore files without Git metadata. Keep Tailwind’s
[Web scan](../src/styles.css) clear of dependencies, generated Paraglide files and temporary
outputs. The startup fixture compiles the actual stylesheet and checks Web and shared UI utilities.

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
optimizer includes the UI's icon and primitive packages. A cold install prepares the Worker
cache in a disposable child before Cloudflare loads the application. Only that new cache
crosses from the middleware plugin list to the live graph. Later starts let Vite validate
its live configuration and reuse dependencies. Finite checks keep their own cache paths and plugins.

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
