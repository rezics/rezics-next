# Storybook catalogue

## Catalogue and ownership

See [sidebar organization](../../apps/web/.storybook/README.md#sidebar-organization) for browsing and display titles
and [source layout](../../apps/web/.storybook/README.md#source-layout) for story placement across Web, Auth, UI, Editor, Launcher, Vault and REZICS Browser.

Lead with a populated, ordinary visit in the real shell. Reuse recordings and contract-shaped fakes across the
journey. Vary records, images and relationships, including meaningful personal facts for signed-in readers.
Exercise the product's [information hierarchy](feature-design.md#information-placement) with rich input.
Keep fixture explanations in story docs. Give sparse, overflowing, unavailable and recovery outcomes their own
examples where they change the experience.

Name stories for persona and outcome. Add a page variant when the frame, access or journey changes. Use a
connected story without the shell for regional differences. Cover shared control states once at their owner.
Use the same story across viewport, theme and locale unless behavior or data differs. Reserve `play` for
necessary setup or a consequential outcome such as focus return or retry. Leave ordinary examples at rest
for visual review. [Test value](verification.md#test-value)

Regression stories carry the `!dev` tag. Use `exposure` for cross-cutting exposure views on their page.

The composed desktop manager starts with the addon panel closed. Use **Show addon panel** or
**Alt+A** to inspect Controls, Actions, Interactions or Accessibility. On a phone, use **Open addon panel**
in the bottom bar. Drag the sidebar divider to read longer names or give the preview more room.

Use the toolbar to review each canonical ID at `phone390` and `desktop1280`. Leave viewport, theme and locale
free for global controls in stories and the runner. Set project defaults in `initialGlobals`. Add a locale fixture
only for a distinct interaction or supplied data. Use Controls for layout options independent of width.
The canvas is white in light mode and black in dark mode. Shared application colors stay unchanged.
Legacy size links resolve to the same outcome with a toolbar selection. Keep size aliases out of the index.

Publish one URL per distinct outcome. Keep the recovered comparison at
`pages-library-collection-comparison--recovered-comparison` at both toolbar sizes. Preserve Current Book editor's
`pages-catalogue-book-and-book-series-work-editor--current-book` identity. The responsive navigation family uses
`patterns-shell-navigation`; product phone navigation and credential-device labels retain their semantic meaning.
An explicit sheet presentation is a component behavior fixture, independent of preview width. Shared `PageStory`
and `PatternStory` remain the production composition owners; story wrappers must inherit theme and available width.
Source identity coverage is in `apps/web/tests/storybook-identities.test.ts`; publication coverage checks all six built
indexes in `apps/web/tests/storybook-catalogue.test.ts`. A source delivery does not establish built-index, browser,
smoke-scenario or physical-image acceptance; the combined catalogue verifier owns those checks.

Group ordinary content with headings, spacing, and a horizontal divider where adjacent sections need separation.
Do not frame ordinary sections with an outline, raised surface, or decorative card. Controls and focus indicators
retain their own boundaries.

The title and story name rules follow [Storybook naming](https://storybook.js.org/docs/writing-stories/naming-components-and-hierarchy),
[tags](https://storybook.js.org/docs/writing-stories/tags), [globals](https://storybook.js.org/docs/essentials/toolbars-and-globals),
and [refs](https://storybook.js.org/docs/api/main-config/main-config-refs).

The critical Personal Library navigation regression renders the actual tabs component in a focused DOM test. It checks
that the caller and all eight generated locale messages load without starting Storybook or a native service. Run it
from the repository root with:

```sh
bun test apps/web/tests/library-page-smoke.test.ts
```

The Web landing integration check selects this command for changes under `apps/web`, `packages/ui`, and
`packages/document`.

## Choosing Storybook features

Use typed CSF stories for reproducible states. Use shared args for defaults, decorators for providers and story-level
setup with cleanup for fixture state. Retain stable IDs for shared links. Build named stories for outcomes that should
be reviewed or tested on their own, and give the reviewer Controls for variations within each outcome.
[Story format](https://storybook.js.org/docs/writing-stories/component-story-format),
[decorators](https://storybook.js.org/docs/writing-stories/decorators),
[interaction tests](https://storybook.js.org/docs/writing-tests/interaction-testing).

Storybook 11 recommends CSF 4 factories for typed composition. When changing a story family to use them, verify its
index, Docs/source and browser tests together. Use the installed `migrate --list` and `doctor` for supported mechanical
changes and version diagnostics. Review codemod output and check IDs before landing it.
[Migration guide](https://storybook.js.org/docs/11/releases/migration-guide),
[CLI options](https://storybook.js.org/docs/api/cli-options).

| Tool                                      | Use in REZICS                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Args and Controls                         | Describe real inputs with `argTypes`. Prefer scalar args with named presets for large data and map them to fixtures in the story. Use `useArgs` when a controlled input must stay in sync with the panel. [Controls](https://storybook.js.org/docs/essentials/controls), [args](https://storybook.js.org/docs/writing-stories/args).                                                                                                                                                                                                                                                           |
| Actions                                   | Add `fn()` callbacks for meaningful events and payloads, such as the chosen item or the submitted value. Assert the callback in `play` when it is part of the behavior contract. [Actions](https://storybook.js.org/docs/essentials/actions).                                                                                                                                                                                                                                                                                                                                                  |
| Fixtures, loaders and mocks               | Use the existing PageStory, recording and fake Kernel seams for routed stories. Use loaders when a story needs asynchronous preparation and restore story-owned state on exit. Use module mocks for isolated dependencies. Storybook documents MSW for HTTP interception when a catalogue uses it. [Loaders](https://storybook.js.org/docs/writing-stories/loaders), [module mocks](https://storybook.js.org/docs/writing-stories/mocking-data-and-modules/mocking-modules), [network mocks](https://storybook.js.org/docs/writing-stories/mocking-data-and-modules/mocking-network-requests). |
| Toolbar and globals                       | Change actual theme, locale and viewport without changing the fixture. Keep viewer permissions and data with the story. The canvas backdrop is useful for isolated transparent artwork. [Globals](https://storybook.js.org/docs/essentials/toolbars-and-globals), [Viewport](https://storybook.js.org/docs/essentials/viewport), [Backgrounds](https://storybook.js.org/docs/essentials/backgrounds).                                                                                                                                                                                          |
| Measure, Outline and Highlight            | Measure spacing and bounds in the canvas, outline element boxes, or highlight a targeted DOM element during diagnosis. Reproduce a regression with an assertion or capture. [Measure and Outline](https://storybook.js.org/docs/essentials/measure-and-outline), [Highlight](https://storybook.js.org/docs/essentials/highlight).                                                                                                                                                                                                                                                              |
| Docs, MDX and Code Panel                  | Use Autodocs for stable component APIs and practical examples. Use MDX for a workflow, tradeoffs or fixture provenance. Enable the Code Panel where the story source helps a consumer reuse the component. [Autodocs](https://storybook.js.org/docs/writing-docs/autodocs), [MDX](https://storybook.js.org/docs/writing-docs/mdx), [Code Panel](https://storybook.js.org/docs/writing-docs/code-panel).                                                                                                                                                                                        |
| Index, tags and sharing                   | Use exact IDs from the index for links and sidebar names for browsing. Compose the shared UI catalogue, and share the revision, story, args and globals for a review. Include a design or embed link when it directly helps the reviewer. [Tags](https://storybook.js.org/docs/writing-stories/tags), [composition](https://storybook.js.org/docs/sharing/storybook-composition), [embedding](https://storybook.js.org/docs/sharing/embed), [design integrations](https://storybook.js.org/docs/sharing/design-integrations).                                                                  |
| `play`, Interactions and Vitest           | Test a concrete outcome using accessible locators, await user actions and assertions, and inspect their steps in Interactions. Use the addon to run selected stories in the browser. Compose a portable story when an existing outside test needs the same setup. [Interactions](https://storybook.js.org/docs/writing-tests/interaction-testing), [Vitest](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon), [portable stories](https://storybook.js.org/docs/api/portable-stories/portable-stories-vitest).                                                            |
| Accessibility, visual and coverage checks | Use the Accessibility panel and automated axe results, then exercise keyboard and focus behavior. Capture stable visual states at real browser widths. Use snapshots for small structural contracts and coverage to find paths the tests never exercise. [Accessibility](https://storybook.js.org/docs/writing-tests/accessibility-testing), [visual tests](https://storybook.js.org/docs/writing-tests/visual-testing), [snapshots](https://storybook.js.org/docs/writing-tests/snapshot-testing), [coverage](https://storybook.js.org/docs/writing-tests/test-coverage).                     |

Use the repository's [verification workflow](verification.md) to select and record browser, visual and native checks.
Add an external addon or service when a proven review or test requirement needs it.

## Scenario ownership

Start with the decision a reader can make, the interaction that changes the result and the owner that can
demonstrate it. Link the existing story from Overview when several journeys need the same destination.
A discovery Zone curates a field. A work encyclopedia has its own navigation and organizes a particular
fictional world. Both can refer to the same Subjects. Subject pages own shared facts and credits, a Realm
owns its discussions and Library owns personal progress. Preserve the issuing selection and return point
across these boundaries. A demo may combine these visits without copying the destination into every feature.

## Collection size and layout

Use a small cast of consistent records across the catalogue, details, search and signed-in views. Keep identity
and relationships in the shared fixture or recording. Derive each response at its existing contract boundary.
Choose enough distinct records for the visible layout, meaningful sort differences and reachable continuations.
For a page of N rows, N + 1 exercises overflow and a short last page. Use 2N + 1 when a full intermediate
page matters. A sparse page with a cursor and an exhausted page answer different questions. Exercise the
actual continuation and return control. Keep hundreds of rows for a specific scale requirement such as
virtualization, a distant cursor or compressed pagination. Generate those windows on demand in that scenario.

Reuse existing media or deterministic placeholders for ordinary rows. Reserve new assets for an observable
difference such as cropping, contrast or artwork inspection. Keep missing, unavailable and restricted media
distinct where the product responds differently. Review and regression stories must work with repeatable
inputs without depending on a random image service.

Use pagination or virtualization to bound rendered rows. Check the amount of data fetched and retained separately
from the number of mounted rows. A server cursor bounds a response. The consumer still decides whether each
response replaces or accumulates rows. A responsive layout should mount one copy of each visible data row.

Check the same story at 390 px and 1280 px. Verify page movement, reachable final items, keyboard focus and
horizontal page overflow. Cover sparse pages carrying continuation and empty results where the producer supports
both. Include filtering, selected values or retry when those interactions can cross a page boundary. Keep review
stories at rest and put automated multi-page walks in a separate regression story.

## Review publication cadence

Publish a buildable, committed development snapshot promptly so reviewers can use it. The publisher owns one build
and deployment at a time, returns the complete static artifact, and checks the public build revision and canonical
story index after deployment. Report the deployed revision, changed canonical links and known missing or broken
paths. A successful build alone is not a published result.

Run the six smoke scenarios, interaction, accessibility, visual and native journey checks asynchronously against
their exact source or deployed revision. Retain their existing owners and report failures into the next repair;
do not wait for the complete browser matrix, all fixtures or native activation to publish a useful review snapshot.
Unfinished verification remains explicit. Development Storybook publication is not product release approval or
completion of the Goal's acceptance. Private data and money authorization retain their existing boundaries.

## Preview navigation

For complete-page review, mount the application's actual route tree, shell and providers with fixed, coherent data
at existing request or provider seams. `PageStory` keeps product links, queries, fragments and browser Back/Forward
in the application's memory router. A supported destination such as Rezics Home can load inside the active canvas
while the browser stays at the Storybook URL. Use this for destinations that belong to the same reader journey.
Populate each reachable fixture destination, including covers and domain relationships. Contract-shaped synthetic
fixtures are allowed and labelled; recorded responses and native execution remain different evidence.

The toolbar sets the starting language. An in-page language change goes through the real router and its draft
guards. On browsers with the Navigation API, the preview accepts the approved document URL into memory history,
switches the frame locale and remounts the routed surface. The recording and query client survive that change.
Use the real page's language control and verify the destination, including Back, in the same canvas.

For a jump to a separately maintained example, link to its canonical story. A story jump starts the target story's
fixture and interaction setup. Use `LinkTo` or `linkTo` for a preview control, `withLinks` for elements explicitly
annotated in a story, or `hrefTo` to supply an anchor URL. Preserve opening in a new tab.
[Storybook Links addon](https://storybook.js.org/addons/@storybook/addon-links)

A Zone reference example can point to `/?path=/story/pages-discovery-home--signed-out` as a catalogue link. A
Zone-to-Home navigation test uses the Home route within `PageStory`. Keep story selection in story controls or an
opt-in preview adapter. Match named destinations explicitly and verify each target in `/index.json`.

Ordinary review entries open in their named state and leave navigation, viewport and theme to the reviewer.
Keep automated multi-tab, history and viewport walks in separately named interaction stories or the verifier;
loading a review entry must not run through other pages before settling. The same canonical review URL supports
manual phone/desktop and theme changes.

## Publication transport

The publication program builds one committed snapshot without waiting for review tests, then returns one
publication archive through the ordinary check-artifact boundary. The embedded manifest records the exact revision,
relative member paths, byte lengths and SHA-256 digests. Publication accepts at most 16,384 ordinary files and
240 MiB including a manifest of at most 4 MiB. The receiver verifies all members and the built revision before
atomically replacing the local deployment directory. Generic check-artifact file and byte limits remain unchanged.
The focused boundary regression is `apps/web/tests/storybook-archive.test.ts`; successful transport does not establish
native product acceptance or visual review.

The [Deploy Storybook workflow](../../.github/workflows/storybook-deploy.yml) publishes on pushes to `dev`. It checks
out the triggering commit, runs publication on the GitHub runner and verifies the live commit and all six public
catalogue indexes. Publication retries the live revision read while the new Worker version propagates. Runs publish
one at a time. If several pushes arrive, a newer pending run can replace an older
one. The workflow can also be started manually on `dev` with `dry_run` to validate the build and static Worker packaging with `cf`.

The full build retains the native Storybook output, including extraction diagnostics and each catalogue's
`manifests/components.html`, in the local or CI cache under `.temp/storybook-artifacts/<identity>/site`.
[Publication](../../apps/web/scripts/storybook-metadata.ts) prepares a separate copy for Workers Static Assets.
It drops the debuggers and diagnostic fields from component and story records, including unlisted stories.
A short warning marks incomplete snippets. Authored examples, imports, story IDs, Docs and MDX remain available.
Keep service references relative so the same catalogue works at the root, under `/ui/`, under `/launcher/`, under `/vault/`, under `/account/` or under `/browser/`.

### Component API ownership

- Use `meta.component` for a reusable component and `meta.subcomponents` for associated APIs. A single
  group documenting an export owns it automatically. When several groups document the same source file
  and export, add `'api-owner'` to the **meta tags** of exactly one group. For example, Subject Page / Overview
  owns SubjectPage. Differences in props, subcomponents or Controls block publication until the groups agree.
- Pages, journeys and regression examples remain discoverable by ID. Groups without an extracted component
  and helper components under a `stories/` directory publish story documentation alone. Use `api-owner` to
  identify a deliberate component API defined there, such as Calendar. Reserve `!manifest` for exclusions
  from discovery.
- Resolve API data through `components[id].docgen.$ref` when present. Several IDs can reference one API.
  Read each group's own `stories.$ref` for examples. The built-in Controls and Docs clients load their
  own group ID directly, so those service snapshots retain their native `argTypes` even when the full
  React API lives elsewhere. Local MCP uses Storybook's on-demand providers.

### Publication checks

Before replacing the output and when reusing an existing site, check every JSON reference in both manifests,
including its target within the shard. Require extracted props in every catalogue and a story record for
every manifest-tagged story in its index. Warn at 20 MiB per public file and reject files above the
[Workers Static Assets limit](https://developers.cloudflare.com/workers/platform/limits/#static-assets) of 25 MiB.
The build sets `REZICS_STORYBOOK_STATIC_BUILD=1` so the pinned core patch skips recursive file watchers during
one-shot extraction. On Linux, recursive docgen watchers can exhaust inotify while catalogues share a checkout.
The same patch uses Storybook's on-demand import and tsconfig checks there. Vite still watches for preview edits.
Restart the dev server after adding a tsconfig or files discovered only through its include patterns.

The Web and composed UI builds give content-hashed assets a one-year immutable browser cache. The Storybook
[static headers](../../apps/web/.storybook/public/_headers) apply only to the Vite asset and manager chunk
directories. Keep mutable output such as entry HTML, catalogue indexes and build metadata under the default
revalidation policy.

A preview can open during publication or outlive it. All six static catalogues install a recovery script
before the entry module. A missing entry, stylesheet or [lazy import](https://vite.dev/guide/build.html#load-error-handling)
starts recovery. Leave application errors to Storybook.

Check the fresh preview HTML and its entry, runtime and styles. Reuse cached bodies for these hashed URLs.
Refresh known failures with GET before reloading. A temporary 404 can carry the same immutable headers as
a successful response, and a HEAD can hit another publication. Use real HTTP caching to reproduce this.
Check up to eight assets at once and keep repairing later batches when an early file is missing.

For the same entry module, include every known failed import and preload. A replacement can reuse a
failed lazy dependency absent from its HTML. Each catalogue publishes its own list of JavaScript and CSS
filenames in `preview-assets-<artifact identity>.json`. Fetch that list only when a changed entry leaves
failures unresolved by its links. Repair the shared files and ignore retired ones. An ordinary visit
needs no inventory request.

The original module can recover immediately if the first check succeeds. After any failure or change,
require two consecutive successful checks of the same module. Schedule up to ten checks in a 30-second
window, with waits capped at four seconds. Let the last scheduled check finish and confirm a viable
candidate once more even if the window expires. Keep the story address, query and fragment. Reload
automatically at most once per minute for that address. Offer manual retry if
storage is unavailable or the problem persists. Recheck the story and user activity after network waits.
Keep running work in place and cancel a pending manual reload if the user resumes editing.

Publication and status compare the artifact identity in each live preview with `build.json` and request
the matching JavaScript entries, preloaded iframe runtimes and stylesheets. A matching commit alone can
appear while assets are still propagating. These probes verify startup resources from the caller's location. They do not
exercise individual Stories.

GitHub Actions installs dependencies from the lockfile and builds the Vault worker before caching the static
Storybook artifact by build identity and toolchain. On a clean local checkout run `rustup target add wasm32-unknown-unknown`
and `bun run --cwd packages/vault wasm` before building the full catalogue. The build includes the generated worker
in the artifact identity, checks that identity before reuse and records the triggering commit in the published
`build.json`.

Use the [static Worker release procedure](README.md#static-worker-releases) for credentials and routing.
The [catalogue configuration](../../apps/web/.storybook/cloudflare.config.ts) targets `rezics-storybook`.
The workflow publishes the version and verifies the existing domain.

For a manual publication, run `bun run --cwd apps/web storybook:deploy` from the selected clean snapshot. The
program builds, returns the archive, deploys and checks the live revision. Keep one publication process at a time
and retain its terminal result. Smoke, interaction and visual checks run independently after deployment.
`bun apps/web/scripts/storybook-smoke.ts` runs the retained smoke scenarios.

## Agent access

Describe the intended effect in [UI Overview](https://storybook.rezics.com/ui/?path=/docs/overview--docs)
or search the same choices from the repository root. Start with the task before browsing package exports.

```sh
bun run guide
bun run guide --path apps/web/src/feeds/new-filter.tsx
bun run guide select --path apps/web/src/feeds/editor.tsx
bun run guide pager
bun run guide LayoutSelect
```

A comparison links to the rule, alternatives, public entries and example IDs. A caller shows the
decision in context. A null caller identifies a package example without a product use. A path alone
finds recorded examples in the same directory. A query that only finds an import identifies a place to investigate. To inspect
all exports, use `bun scripts/storybook/ui-inventory.ts` for the [full inventory](../../packages/ui/README.md#inventory-and-local-review).
A package entry gives the source and a companion file when available. A task gives example IDs, usage and
the source of Web compositions. Check the target catalogue’s `index.json` for visible IDs, including stories
without an extracted API. The [Web guide](../../apps/web/.storybook/README.md#ui-library) explains how to
maintain these links.

Use your worktree's local Storybook for uncommitted changes. Storybook 11 supplies the `component-docs`,
`write-stories`, `test-stories` and `ui-review` skills. Read the installed skill for the task and apply it to the
repository's catalogue and fixture conventions. The CLI and MCP expose the same workflows. From `apps/web` or
`packages/ui`, run the installed CLI to discover the available commands and options.
[Storybook 11](https://storybook.js.org/blog/storybook-11/),
[agent setup](https://storybook.js.org/docs/ai/connect).

```sh
./node_modules/.bin/storybook skills write-stories
./node_modules/.bin/storybook tools --help
./node_modules/.bin/storybook tools docs list
./node_modules/.bin/storybook tools stories changed
./node_modules/.bin/storybook tools test run --changed
```

Use `docs show` or `docs show-story` with returned IDs to inspect APIs and usage. Check that change discovery
includes the affected stories. Use `stories find-by-component` or a targeted file when changes to a fixture, token
or shared helper cannot be traced automatically. Tests can run by story ID or file. Follow the repository's
browser verification workflow for recorded acceptance.

Direct Vitest runs in Web and Account Web cover both browser widths. The Storybook Test panel and CLI target one project per config directory
and default to `desktop1280`. Set `STORYBOOK_TEST_VIEWPORT=phone390` before launching the preview or running
the CLI to select the phone project. The shared UI and Editor test configuration accepts the same selection.

Use `stories preview` on a running worktree catalogue for a direct canvas link. Use `review create` to group
affected components and their page callers for human review. Give these commands the exact worktree server port.
Use a browser to verify the actual rendered state. Prefer `apps/web/scripts/screenshots.ts` for retained captures.
A published catalogue may serve read-only documentation through `@storybook/mcp`.

For a focused local capture, pass the running Web Storybook origin and an indexed story ID. The receipt records
the observed viewport, PNG dimensions and render outcome for each capture. With `--origin` and `--receipt`,
each successful visit retains both the visible screen after interaction (`*.screen.png`) and the full page.
The visible screen preserves scroll position, fixed navigation and overlays before full-page preparation.
Use [interface review](interface-review.md) to compare matching views.

```sh
bun run --cwd apps/web screenshots --operator --origin http://127.0.0.1:16497 \
  --story pages-library-collection-presentation--ordered --locale zh-Hant --theme light \
  --width 390 --width 1280 --receipt --out .temp/review/library
```

Share a loopback server only when reviewing the same source. For edits, point at the server running from
the edited worktree. Record its revision separately. The receipt identifies the origin, not its Git state.
Use a fresh output directory per run and select the locale and theme explicitly to avoid the full matrix.
On Linux, live commands wait up to eight minutes for the same port before starting Chromium. Each command
uses one page at a time. Keep batches small so the next owner can start. Separate ports run independently.
Check the exit status, failures and unmatched selectors before inspecting images. Diagnostic PNGs preserve
failed renders for investigation. Only review successful captures and exercise the mounted story separately.

Use the full Web catalogue for canonical review links. For joint Zone review, keep stories, fixtures and assets in one
integration worktree with one full Web process. A scoped configuration can shorten an isolated check. Reuse preview
annotations, assets and request stubs, then verify canonical links in the full index.
For Zone visual review, capture the named routed story in Storybook at desktop and phone sizes. Inspect the page
and its navigation at both sizes before sharing the captures.

The full index includes all configured stories and docs. Vite transforms preview modules on demand. Track indexing,
first canvas load, manifest extraction and static build costs separately. `task storybook` defaults to manual review
for the Web catalogue. It keeps native Controls, the full index and Vite live updates while skipping Storybook's
background dependency crawl for Git change status. Use `STORYBOOK_REVIEW=0 task storybook` to enable that crawl.
[Vite dev server](https://vite.dev/guide/why)

Web Storybook development prebundles explicit browser dependencies. Web and Account Web each serve translation
calls from their own generated message modules.
When changing a prebundle dependency, verify a cold preview alongside the index and check the server log for
dependency-triggered reloads.

Start each catalogue from the worktree root on its own unused exact loopback port. The servers default to
`127.0.0.1` without a tunnel. When composing custom ports, set Web's `STORYBOOK_UI_URL`,
`STORYBOOK_LAUNCHER_URL`, `STORYBOOK_VAULT_URL`, `STORYBOOK_ACCOUNT_URL` and `STORYBOOK_BROWSER_URL` to the corresponding origins in the same worktree. Web also works on its own.

```sh
CACHE_DIR="$PWD/.temp/storybook-cache/web" bun run --cwd apps/web storybook --host 127.0.0.1 --port 16497 --exact-port --ci
# Or inspect the shared UI catalogue, using its own unused port:
CACHE_DIR="$PWD/.temp/storybook-cache/ui" bun run --cwd packages/ui storybook --host 127.0.0.1 --port 16498 --exact-port --ci
# Or open the standalone Launcher renderer:
CACHE_DIR="$PWD/.temp/storybook-cache/launcher" bun run --cwd apps/launcher storybook --host 127.0.0.1 --port 16499 --exact-port --ci
# Or use the Vault manager with fictional device data.
CACHE_DIR="$PWD/.temp/storybook-cache/vault" bun run --cwd apps/vault storybook --port 16500 --exact-port --ci
# Or inspect the standalone Account Web pages.
CACHE_DIR="$PWD/.temp/storybook-cache/account" bun run --cwd apps/auth storybook --port 16501 --exact-port --ci
# Or explore REZICS Browser workspaces and the Connect and Scripts extensions.
CACHE_DIR="$PWD/.temp/storybook-cache/browser" bun run --cwd apps/browser-extension storybook --port 16502 --exact-port --ci
```

All six catalogues configure `@storybook/addon-mcp`. Connect using Streamable HTTP to the same worktree catalogue's
`/mcp`, for example `http://127.0.0.1:16497/mcp`. Initialize, list tools and read their installed descriptions.
Check each readiness boundary on that server. CLI startup establishes listening and `/index.json` lists
the canonical stories. Call `docs-list` with `withStoryIds: true`, then pass the returned IDs to `docs-show`
and `docs-show-story`. Check the component props and a story example. Use `storybookId: "local"` when the
tool exposes it. The focused regression is `apps/web/tests/storybook-local-manifest.test.ts`.

All six catalogues use Storybook's native React docgen server with TypeScript 7.1 or newer. Development
resolves metadata on demand. The JSON manifest endpoints return 404 during development. Inspect the local
debugger at `/manifests/components.html` or follow the references in a static build's `manifests/components.json`
and `manifests/docs.json`. The full manifest format is owned by Storybook. Keep one source of API documentation
for a shared component ID and follow [component API ownership](#component-api-ownership).
[TypeScript integration](https://storybook.js.org/docs/configure/integration/typescript) and
[Storybook manifests](https://storybook.js.org/docs/ai/reference/manifests).

Keep one server per catalogue, one outstanding request per endpoint and matching MCP, story and source identities.
Use a different unused port for a separate check. Keep owned handles, logs, endpoints and terminal results in `.temp/`.
After a read timeout, inspect the terminal error and existing server log before another request. An empty response
leaves readiness unknown. JSON-RPC errors and `isError: true` are tool failures even with HTTP 200.

The default web preview uses `connectedStoryProviders` from `apps/web/src/stories/support/connected-story.tsx`.
It supplies a missing QueryClient for connected regions such as local search history and imported subject scores.
Each selected story owns its fallback client, retains it during rerenders and clears it on unmount or story change.
Existing ancestor providers are reused; nested providers such as `PageStory`, `PatternStory` and per-story clients
keep control of their prepared data and deliberate error states. The fallback does not catch errors or replace
kernel responses. Locale, theme and viewport remain globals on the same canonical story IDs.

The focused provider regression composes the actual named stories with these default providers, without a native
service: `bun test apps/web/tests/story-provider-composition.test.tsx`. This covers rendered local history and
imported score content, independent story clients and preservation of story-owned clients.

Web, Account Web, Launcher, UI and Editor pin the same Storybook and addon release. They also pin Vitest and its Playwright provider
to the same stable version within addon-vitest's peer range. Local MCP initialization and manifest reads do not
establish compatibility of browser story tests.
