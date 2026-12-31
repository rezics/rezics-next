# Open, inspect and navigate a story

Share the canonical ID from the [Storybook catalogue](../storybook.md).

## Preview navigation

Use `PageStory` with the real route tree, shell and providers. Supply coherent data at request or
provider boundaries, including covers and relationships for reachable destinations. Distinguish labelled
synthetic fixtures, recorded responses and native execution.

| Review | Where to follow the action |
| --- | --- |
| Same journey | Use product links in the canvas. Memory history preserves queries, fragments and Back/Forward while the Storybook URL stays fixed. Check focus on return. |
| Unsaved draft | Use a routed link for Stay and Leave. The preview bridge calls `go`, which can bypass blockers. For guarded Back, Forward or unload, use Web with browser history and the bridge disabled. Record trigger and history type. Stay must preserve draft, history key, index and forward destination. |
| Language | Set the starting locale in the toolbar. Change language on the page and check Back. On Navigation API browsers, the router and guards approve the document URL before the preview updates memory history, switches frame locale and remounts the route with the recording and query client intact. |
| Another story | This starts a new fixture and interaction. Use [Links](https://storybook.js.org/addons/@storybook/addon-links) in story controls or an opt-in adapter. Use `LinkTo` or `linkTo`, opt in with `withLinks`, or use `hrefTo` for anchors. Preserve opening in a new tab. Match named destinations against `/index.json`. |

For example, `/?path=/story/pages-discovery-home--signed-out` shares a reference. To exercise Zone → Home,
navigate to the Home route inside `PageStory`.

Open ordinary review stories directly in their named state. Leave navigation, theme and viewport to the
reviewer on one canonical URL. Put automatic multi-tab, history or size changes in separate interaction
stories or the verifier.

## Visitor

Web and Account Web start **Signed in**. Choose **Guest** in the toolbar to reopen the same story
at its entry with fresh session and query state. The selected language, theme, viewport and story
arguments stay in place. Use the canvas for in-progress work before switching visitors.

Share `visitor:guest` in the URL globals, for example
[Book results in Chinese at 1280 px](https://storybook.rezics.com/?path=/story/discover-search-book-results--complete-book-list&globals=locale:zh-Hans;viewport.value:desktop1280;visitor:guest).
To exercise both visitors, omit `visitor` on `PageStory`, `PatternStory` and `ZonePreview`.
Use `useStoryVisitor()` when preparing a React fixture or `storyVisitor(globals)` in render and play functions.

Pin a required guest with `globals: { visitor: 'guest' }` or a required reader with
`globals: { visitor: 'member' }`. Keep permission gates, named actors, interrupted sessions and
authentication steps with their scenario. A visitor change cannot grant operations the story excludes.
Device and standalone component catalogues keep their own state.

## Agent access

Use Web’s **Journeys** or [All journeys](https://storybook.rezics.com/?path=/docs/journeys--docs).
`bun run guide journeys` searches the same ordered tasks by topic ID, task, Chinese terms, story ID or URL.
Back restores the filtered task. Each story has its own data, so follow a write and its result in one preview.

[Large collections](https://storybook.rezics.com/?path=/docs/journeys-capacity--docs) and
`bun run guide capacity` show the [first omitted item](../../design/README.md#research-and-capacity)
and expected outcome.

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

Find the intended effect in [UI Overview](https://storybook.rezics.com/ui/?path=/docs/overview--docs)
or search from the repository root.

```sh
bun run guide
bun run guide --path apps/web/src/feeds/new-filter.tsx
bun run guide select --path apps/web/src/feeds/editor.tsx
bun run guide pager
bun run guide ViewMenu
bun run guide LibraryRailGroup
```

A comparison gives the rule, alternatives, public entries and example IDs. Inspect real callers.
A null caller means package example only. A path finds directory examples. An import alone gives a lead.
Tasks identify Web compositions and usage. Entries identify source and companion files.
Check `/index.json` for all visible IDs, including stories without extracted APIs.
See the [Web guide](../../../apps/web/.storybook/README.md#ui-library) and
[full inventory](../../../packages/ui/docs/maintenance.md#inventory-and-local-review)
(`bun scripts/storybook/ui-inventory.ts`).

For edits, use the worktree catalogue. From `apps/web` or `packages/ui`, read the installed
[Storybook 11](https://storybook.js.org/blog/storybook-11/) skill for `component-docs`, `write-stories`,
`test-stories` or `ui-review`. Apply local fixture conventions with the CLI or
[MCP](https://storybook.js.org/docs/ai/connect).

```sh
./node_modules/.bin/storybook skills write-stories
./node_modules/.bin/storybook tools --help
./node_modules/.bin/storybook tools docs list
./node_modules/.bin/storybook tools stories changed
./node_modules/.bin/storybook tools test run --changed
```

Inspect returned IDs with `docs show` and `docs show-story`. Check change discovery, especially for shared
tokens, helpers and fixtures. Use `stories find-by-component` or target an ID or file directly.
Use the repository browser workflow for acceptance. Web and Account Web Vitest cover both widths.
The Test panel and CLI select one project per config. To switch from `desktop1280`, set
`STORYBOOK_TEST_VIEWPORT=phone390` before starting the preview or CLI. UI and Editor support this too.

### Inspect a capture

Use the exact server port for `stories preview` (canvas link) or `review create` (components and callers).
A published catalogue can offer read-only docs via `@storybook/mcp`. Inspect actual renders in a browser.

The [Web capture tool](../../../apps/web/scripts/screenshots.ts) takes an indexed story ID. With
`--origin` and `--receipt`, each success saves the visible screen after interaction (`*.screen.png`) before
full-page preparation, then the full page. The screen preserves scroll, overlays and fixed navigation.
[Compare](../../design/interface-review.md) matching views. The receipt records origin, viewport, dimensions and
outcome. Record Git revision separately.

Capture waits for the router placeholder to clear. For late content, use a passive `play` to await the
specific item, heading or control. Leave activation to the reviewer. Use
[prepared shells](../../../apps/web/src/stories/site-shell/recovery/prepared-route-states.stories.tsx)
for intentional loading states.

```sh
bun run --cwd apps/web screenshots --operator --origin http://127.0.0.1:16497 \
  --story pages-library-collection-presentation--ordered --locale zh-Hant --theme light \
  --width 390 --width 1280 --receipt --out .temp/review/library
```

Share a server only for identical source. Use fresh output directories and explicit locale and theme.
Linux waits up to eight minutes for a busy port, one page at a time. Keep batches short. Different ports
run independently. Inspect exit, failures and unmatched selectors. Failed PNGs are diagnostic. Exercise
the mounted story separately.

### Run a catalogue

For joint Zone review, serve stories, assets and fixtures from one integrated Web worktree. Capture routed
desktop and phone views and check navigation in both. A scoped config can reuse annotations, stubs and
assets for an isolated check. Verify canonical links against the full index.

Measure indexing, first canvas, manifest extraction and static build separately. [Vite](https://vite.dev/guide/why)
transforms preview modules on demand. Web’s `task storybook` keeps Controls, the full index and live updates.
Use `STORYBOOK_REVIEW=0 task storybook` to include Git dependency crawling. After changing explicit browser
prebundles, check the cold preview, index and log for dependency reloads. Web and Account Web generate
messages separately.

Use one unused exact loopback port per catalogue from the worktree root. Defaults bind `127.0.0.1`
without a tunnel. Web runs alone or composes local origins via `STORYBOOK_UI_URL`, `STORYBOOK_LIBRARY_URL`,
`STORYBOOK_VAULT_URL`, `STORYBOOK_ACCOUNT_URL` and `STORYBOOK_BROWSER_URL`.

```sh
CACHE_DIR="$PWD/.temp/storybook-cache/web" bun run --cwd apps/web storybook --host 127.0.0.1 --port 16497 --exact-port --ci
# Or inspect the shared UI catalogue, using its own unused port:
CACHE_DIR="$PWD/.temp/storybook-cache/ui" bun run --cwd packages/ui storybook --host 127.0.0.1 --port 16498 --exact-port --ci
# Or open the standalone REZICS Library renderer:
CACHE_DIR="$PWD/.temp/storybook-cache/library" bun run --cwd apps/library storybook --host 127.0.0.1 --port 16499 --exact-port --ci
# Or use the Vault manager with fictional device data.
CACHE_DIR="$PWD/.temp/storybook-cache/vault" bun run --cwd apps/vault storybook --port 16500 --exact-port --ci
# Or inspect the standalone Account Web pages.
CACHE_DIR="$PWD/.temp/storybook-cache/account" bun run --cwd apps/auth storybook --port 16501 --exact-port --ci
# Or explore REZICS Browser workspaces and the Connect and Scripts extensions.
CACHE_DIR="$PWD/.temp/storybook-cache/browser" bun run --cwd apps/browser-extension storybook --port 16502 --exact-port --ci
```

### Verify agent access

All six catalogues expose `@storybook/addon-mcp` over Streamable HTTP at `/mcp`
(e.g. `http://127.0.0.1:16497/mcp`). Check each stage on that server.

1. Confirm CLI startup and canonical IDs in `/index.json`. Initialize MCP, list tools and read their descriptions.
2. Pass `withStoryIds: true` to `docs-list` and the returned IDs to `docs-show` and `docs-show-story`.
   Use `storybookId: "local"` when supported. Inspect props and one example.
   See [manifest coverage](../../../apps/web/tests/storybook-local-manifest.test.ts).
3. Native React [docgen](https://storybook.js.org/docs/configure/integration/typescript) with TypeScript 7.1+
   resolves metadata on demand. Use `/manifests/components.html` in development, where JSON returns 404.
   For static builds follow Storybook’s [manifest](https://storybook.js.org/docs/ai/reference/manifests)
   references in `manifests/components.json` and `manifests/docs.json`.
   Keep [one API source](publication.md#component-api-ownership) per shared ID.

Keep one server per catalogue, one outstanding request per endpoint and matching MCP, story and source identities.
Use a different unused port for a separate check. Keep owned handles, logs, endpoints and terminal results in `.temp/`.
After a read timeout, inspect the terminal error and existing server log before another request. An empty response
leaves readiness unknown. JSON-RPC errors and `isError: true` are tool failures even with HTTP 200.

### Connected stories

[connectedStoryProviders](../../../apps/web/src/stories/support/connected-story.tsx) supplies a missing
QueryClient per Web story, retains it across rerenders and clears it on unmount or story change.
It reuses ancestors and respects nested `PageStory`, `PatternStory` and story clients, including prepared
errors. Kernel responses pass through unchanged. Locale, theme and viewport stay globals.
`bun test apps/web/tests/story-provider-composition.test.tsx` covers local history, imported scores,
isolation and story-owned clients without a native service.

Web, Account Web, REZICS Library, UI and Editor pin matching Storybook and addon releases and a shared Vitest
and Playwright provider version within addon-vitest’s peer range. Browser test compatibility requires
separate evidence from MCP and manifests.
