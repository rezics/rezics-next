# Storybook catalogue

## Catalogue and ownership

See [sidebar organization](../../apps/web/.storybook/README.md#sidebar-organization) for browsing and display titles
and [source layout](../../apps/web/.storybook/README.md#source-layout) for story placement across Web, Auth, UI and Editor.

Pages show route-level states in the full site shell. Connected compositions show regional states from the
same recorded or fake data without the shell. Page stories cover populated states when the page frame differs by
viewer, plus empty, unavailable and error outcomes. Name stories for persona and outcome (`Signed out`,
`Owner, empty`, `Filter sheet open`). Keep every distinct required state visible. Regression stories carry the
`!dev` tag. Cross cutting exposure views use the `exposure` tag in the page they cover.

Locale and theme are Storybook globals. Review the same canonical IDs at `phone390` and `desktop1280` using the
viewport toolbar, with locale and theme globals; do not create width or theme behavior variants. Keep a locale fixture only when its admitted data or authored interaction differs,
and name that distinction explicitly. Stories
must leave viewport and theme free for the toolbar. Use Controls for behavior or layout options independent of device
width. Run browser coverage at desktop and phone widths by selecting viewport globals in the runner.
Do not encode a viewport in a story ID or retain a size-only export as a hidden alias. Keep distinct behavior
under an outcome name and exercise it at supported widths on the same URL. Do not use the removed
`parameters.viewport.defaultViewport` setting. The preview canvas uses white in light mode and black in dark mode;
shared application colors remain unchanged. Project defaults belong in `initialGlobals`, so reviewers can override them.
Previously published size-specific Web links can resolve to the canonical outcome in the manager and direct preview.
Their saved size is a toolbar selection, and their former IDs stay out of the catalogue index.

Decision: publish one behavior URL per admitted fixture outcome, including recovery, language and viewer differences;
retire every display-only URL and hidden size alias. The recovered comparison is
`pages-library-collection-comparison--recovered-comparison` at both toolbar sizes. Preserve Current Book editor's
`pages-catalogue-book-and-book-series-work-editor--current-book` identity. The responsive navigation family uses
`patterns-shell-navigation`; product phone navigation and credential-device labels retain their semantic meaning.
An explicit sheet presentation is a component behavior fixture, independent of preview width. Shared `PageStory`
and `PatternStory` remain the production composition owners; story wrappers must inherit theme and available width.
Source identity coverage is in `apps/web/tests/storybook-identities.test.ts`; publication coverage checks both built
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

## Collection size and layout

In the default browsing story, populate the ordinary visible shelves, grids and lists with distinct records.
Give each overflowing shelf enough items to reach its continuation at the supported desktop width. Show empty
and sparse collections as separate states. For a collection that grows with account activity, membership or
catalogue size, publish a sparse scenario and a large scenario in the same story family. Choose hundreds of distinct records for the large scenario and exercise
several real page boundaries. Use the normal route or component and a contract-shaped producer fixture. The
producer returns the requested window and a working continuation. Include varied row text, long identifiers,
optional fields and the partial final page when those states affect the layout.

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
out the triggering commit, runs publication on the GitHub runner and verifies the live commit and both public
catalogue indexes. Publication retries the live revision read while the new Worker version propagates. Runs publish
one at a time. If several pushes arrive, a newer pending run can replace an older
one. The workflow can also be started manually on `dev` with `dry_run` to validate the build and Wrangler packaging.

The Web and composed UI builds give content-hashed assets a one-year immutable browser cache. The Storybook
[static headers](../../apps/web/.storybook/public/_headers) apply only to the Vite asset and manager chunk
directories. Keep mutable output such as entry HTML, catalogue indexes and build metadata under the default
revalidation policy.

A Web preview tab can outlive a publication. If its Vite bootstrap or a lazy Story fails to load, the preview
checks the HTML for the same Story address with a fresh HTTP request. It reloads the same Story once when the
deployed bootstrap module has changed. Same-build failures keep Storybook's error, and the retry guard
prevents reloads from looping during propagation. [Vite load error handling](https://vite.dev/guide/build.html#load-error-handling)

GitHub Actions installs dependencies from the lockfile and caches the static Storybook artifact by build identity and
toolchain. The build checks the artifact identity before reuse and records the triggering commit in the published
`build.json`.

Store the dedicated Cloudflare `CLOUDFLARE_API_TOKEN` as a secret in the repository's `storybook` GitHub environment.
Allow deployments to that environment from `dev`. Grant the account token **Individual Workers Editor** on
`rezics-storybook`. CI deploys new versions with `--keep-routing` and verifies the existing custom domain.
Wrangler reads the account ID from [`storybook.wrangler.jsonc`](../../apps/web/storybook.wrangler.jsonc).
[Cloudflare Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/)

For a manual publication, run `bun run --cwd apps/web storybook:deploy` from the selected clean snapshot. The
program builds, returns the archive, deploys and checks the live revision. Keep one publication process at a time
and retain its terminal result. Smoke, interaction and visual checks run independently after deployment.
`bun apps/web/scripts/storybook-smoke.ts` runs the retained smoke scenarios.

## Agent access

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

Direct Web Vitest runs both browser widths. The Storybook Test panel and CLI target one project per config directory
and default to `desktop1280`. Set `STORYBOOK_TEST_VIEWPORT=phone390` before launching the preview or running
the CLI to select the phone project. The shared UI and Editor test configuration accepts the same selection.

Use `stories preview` on a running worktree catalogue for a direct canvas link. Use `review create` to group
affected components and their page callers for human review. Give these commands the exact worktree server port.
Use a browser to verify the actual rendered state. Prefer `apps/web/scripts/screenshots.ts` for retained captures.
A published catalogue may serve read-only documentation through `@storybook/mcp`.

For a focused local capture, pass the running Web Storybook origin and an indexed story ID. The receipt records
the observed viewport, PNG dimensions and render outcome for each capture.

```sh
bun run --cwd apps/web screenshots --operator --origin http://127.0.0.1:16497 \
  --story pages-library-collection-presentation--ordered --width 390 --width 1280 --receipt
```

Use the full Web catalogue for canonical review links. For joint Zone review, keep stories, fixtures and assets in one
integration worktree with one full Web process. A scoped configuration can shorten an isolated check. Reuse preview
annotations, assets and request stubs, then verify canonical links in the full index.
For Zone visual review, capture the named routed story in Storybook at desktop and phone sizes. Inspect the page
and its navigation at both sizes before sharing the captures.

The full index includes all configured stories and docs. Vite transforms preview modules on demand. Track indexing,
first canvas load, manifest extraction and static build costs separately. `task storybook` defaults to manual review
for the Web catalogue. It keeps the full index and Vite live updates while skipping per-module prop extraction
and Storybook's background dependency crawl for Git change status.
Use `STORYBOOK_REVIEW=0 task storybook` to enable inferred Controls for component API review.
[Vite dev server](https://vite.dev/guide/why)

Web Storybook development prebundles explicit browser dependencies and serves known Web and Auth translation calls
from their generated message modules. Its pinned React docgen importer skips the generated `m` namespace during
prop inference. It previously traversed the entire generated message index looking for that runtime namespace.
React docgen uses Babel's binding analysis to skip assignment scans for constant bindings. If inference exceeds
the parser's call stack, the builder logs the module and Vite continues compiling it.
When changing a prebundle dependency, verify a cold preview alongside the index and check the server log for
dependency-triggered reloads.

Start each catalogue from the worktree root on its own unused exact loopback port. Both launchers default to
`127.0.0.1` without a tunnel. When running both catalogues, set Web's `STORYBOOK_UI_URL` to the same worktree's UI
origin before starting Web. Web remains usable when the ref is unavailable.

```sh
CACHE_DIR="$PWD/.temp/storybook-cache/web" bun run --cwd apps/web storybook --host 127.0.0.1 --port 16497 --exact-port --ci
# Or inspect the shared UI catalogue, using its own unused port:
CACHE_DIR="$PWD/.temp/storybook-cache/ui" bun run --cwd packages/ui storybook --host 127.0.0.1 --port 16498 --exact-port --ci
```

Both catalogues configure `@storybook/addon-mcp`. Connect using Streamable HTTP to the same worktree catalogue's
`/mcp`, for example `http://127.0.0.1:16497/mcp`. Initialize, list tools and read their installed descriptions.
Check each readiness boundary on that server. CLI startup establishes listening, `/index.json` establishes index
readiness, and a JSON manifest with local components, props and canonical stories establishes metadata readiness.

```sh
curl --fail --show-error --max-time 120 http://127.0.0.1:16497/manifests/components.json
```

The canonical story index is at `http://127.0.0.1:16497/index.json`. For metadata, call `docs-list` with
`withStoryIds: true`. Pass returned IDs to `docs-show` or `docs-show-story`. If supported, use
`storybookId: "local"` for local component and story reads.

Web and UI enable `componentsManifest` and use `docgenServer: false` with an explicit `react-docgen` dependency.
Storybook 11 no longer installs builder docgen by default. The pinned renderer is patched to resolve JSX imports first,
then extract props only for the selected component and declared subcomponents. Other JSX imports remain available
for source examples without generating unused API payloads. This retains the complete catalogue, source imports,
stories and docs. The JSON manifest reports `meta.docgen: "react-docgen"`.
When multiple files share a canonical component ID, its API still comes from Storybook's selected file; the patch
also merges the other files' story examples under that ID instead of dropping them. Canonical IDs stay unchanged.
The patch is registered in the root `patchedDependencies`; remove it when upstream defers incidental JSX prop
extraction and retains every source file's stories for shared IDs. The focused default-composition regression is
`apps/web/tests/storybook-local-manifest.test.ts`.
Do not enable `experimentalReactComponentMeta` with the pinned TypeScript 7 package: it lacks the legacy compiler
API (`ts.sys`) required by the pinned component-meta generator, which otherwise returns component errors without
props. Neither server-side docgen nor that experimental flag provides a working substitute with these pins.
A pinned Storybook core patch completes legacy manifest writes before the static preview that consumes them.
The static Web preview reuses those extracted props for its declared components rather than traversing all
Vite modules with builder-side docgen. The screenshot test build skips component manifests and prop extraction because
it captures the rendered stories. Builder-side docgen is deprecated for Storybook 12; revisit these flags when upgrading.

Keep one server per catalogue, one outstanding request per endpoint and matching MCP, manifest and source identities.
Use a different unused port for a separate check. Keep owned handles, logs, endpoints and terminal results in `.temp/`.
After a read timeout, inspect the terminal error and existing server log before another request. An empty response
leaves readiness unknown. JSON-RPC errors and `isError: true` are tool failures even with HTTP 200.

The default web preview uses `connectedStoryProviders` from `apps/web/src/stories/connected-story.tsx`.
It supplies a missing QueryClient for connected regions such as local search history and imported subject scores.
Each selected story owns its fallback client, retains it during rerenders and clears it on unmount or story change.
Existing ancestor providers are reused; nested providers such as `PageStory`, `PatternStory` and per-story clients
keep control of their prepared data and deliberate error states. The fallback does not catch errors or replace
kernel responses. Locale, theme and viewport remain globals on the same canonical story IDs.

The focused provider regression composes the actual named stories with these default providers, without a native
service: `bun test apps/web/tests/story-provider-composition.test.tsx`. This covers rendered local history and
imported score content, independent story clients and preservation of story-owned clients.

Web, UI and Editor pin the same Storybook and addon release. They also pin Vitest and its Playwright provider
to the same stable version within addon-vitest's peer range. Local MCP initialization and manifest reads do not
establish compatibility of browser story tests.
