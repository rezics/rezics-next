# Open, inspect and navigate a story

[Storybook catalogue](../storybook.md)

Use the [catalogue](../storybook.md) to locate a journey. Keep its canonical story ID when sharing a URL.

## Preview navigation

For complete-page review, mount the application's actual route tree, shell and providers with fixed, coherent data
at existing request or provider seams. `PageStory` keeps product links, queries, fragments and browser Back/Forward
in the application's memory router. A supported destination such as Rezics Home can load inside the active canvas
while the browser stays at the Storybook URL. Use this for destinations that belong to the same reader journey.
Populate each reachable fixture destination, including covers and domain relationships. Contract-shaped synthetic
fixtures are allowed and labelled; recorded responses and native execution remain different evidence.

Use the preview for ordinary Back and Forward visits, including focus return. To review a draft's Stay and
Leave choices, follow a routed link while the draft is dirty. The preview bridge calls `go` on memory history,
which can bypass navigation blockers. For guarded Back, Forward or unload, use an independent Web visit with
browser history and the preview bridge disabled. Record the trigger and history type alongside the outcome.
On Stay, check that the draft, history key, index and forward destination survive.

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

## Agent access

For a complete reader task, expand **Journeys** in Web or search
[All journeys](https://storybook.rezics.com/?path=/docs/journeys--docs) from Overview.
Run `bun run guide journeys` for the same topics, tasks, ordered steps and links. Use a topic ID to
open its guide, or search by task, Chinese terms, story ID or a pasted link. Each story starts with its own sample
data. Stay in one preview to follow a write through to its result. Back returns to the filtered task.

[Large collections](https://storybook.rezics.com/?path=/docs/journeys-capacity--docs) collects the
tasks with an explicit [capacity boundary](../feature-design.md#research-and-capacity). Use
`bun run guide capacity` to find the same examples, the first omitted item and the expected outcome.

```sh
bun run guide journeys library
bun run guide journeys time loop
bun run guide journeys 复杂评分
bun run guide journeys review 表单
bun run guide journeys 標籤投票
bun run guide journeys pages-work-tag-reading--time-loop-vote
bun run guide journeys 'https://storybook.rezics.com/?path=/story/book-works-ratings-and-reviews--answer-narration&globals=locale:zh-Hans'
bun run guide capacity
bun run guide capacity ratings --path apps/web/src/features/pages/review-section.tsx
```

Describe the intended effect in [UI Overview](https://storybook.rezics.com/ui/?path=/docs/overview--docs)
or search the same choices from the repository root. Start with the task before browsing package exports.

```sh
bun run guide
bun run guide --path apps/web/src/feeds/new-filter.tsx
bun run guide select --path apps/web/src/feeds/editor.tsx
bun run guide pager
bun run guide ViewMenu
bun run guide LibraryRailGroup
```

A comparison links to the rule, alternatives, public entries and example IDs. A caller shows the
decision in context. A null caller identifies a package example without a product use. A path alone
finds recorded examples in the same directory. A query that only finds an import identifies a place to
investigate. Use `bun scripts/storybook/ui-inventory.ts` for the
[full inventory](../../../packages/ui/docs/maintenance.md#inventory-and-local-review).
A package entry gives the source and a companion file when available. A task gives example IDs, usage and
the source of Web compositions. Check the target catalogue’s `index.json` for visible IDs, including stories
without an extracted API. The [Web guide](../../../apps/web/.storybook/README.md#ui-library) explains how to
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
Use [interface review](../interface-review.md) to compare matching views.

Routed Web captures wait for the router’s loading placeholder to clear. A successful render can still
show a partial page. If the decision depends on later content, use a passive `play` to await the exact
heading, item or action in that fixture. Leave the action for the reviewer. For intentional route loading
use the [prepared shell examples](../../../apps/web/src/stories/site-shell/recovery/prepared-route-states.stories.tsx).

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
for a shared component ID and follow [component API ownership](publication.md#component-api-ownership).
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
