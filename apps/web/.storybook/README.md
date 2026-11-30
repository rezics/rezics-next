# Storybook review builds

The published review site combines two Storybooks into one entry point. The web Storybook is at `/`; it lists the
product stories by area. The UI Storybook is built once into `/ui/` and composed into the same sidebar through a relative ref.
During development, the ref uses the UI dev server at `http://localhost:6007`.
Set `STORYBOOK_UI_URL` to the own-worktree UI origin when using isolated ports; Web's local source remains available
when the composed catalogue is offline.
Page-only acceptance sets `STORYBOOK_DISABLE_COMPONENT_REF=1`; it exercises the Web page catalogue without requiring
the separately served UI Library. Ordinary local review keeps the composed reference enabled.

For an isolated worktree dev server, its local `/mcp` connection and component manifest, follow
[Agent access](../../../docs/development/storybook.md#agent-access). The web preview supplies missing connected-story
query context while preserving page and per-story providers. Both catalogues use the alpha's React docgen manifest
generator with deferred prop extraction for selected components. Server startup, index readiness and manifest readiness are
separate stages; select canonical component/story IDs through the installed MCP documentation tools.

Both previews leave the initial viewport unset so Storybook opens at its responsive default. Viewport options are
manual choices; do not initialize an unregistered `responsive` option, which the installed Storybook resolves through
its first available device before clearing it. Normal story opening must not traverse phone sizes.

## Complex data review

Run `go-task visual-review` from the repository root to open the three production views with repeatable local sample
data. The same stories also appear in the full catalogue. Use the viewport, locale and theme controls on each scene.

| Scene                                                                                                               | What to try                                                                 |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Mixed Home feed](http://127.0.0.1:6006/?path=/story/pages-discovery-home-filter-context--mixed-reading)            | Scan the mixed entries and change the feed selection.                       |
| [Illustrated catalogue](http://127.0.0.1:6006/?path=/story/patterns-search-work-context--illustrated-catalogue)     | Compare similar works, then open one work’s context to inspect its credits. |
| [Monthly reading comparison](http://127.0.0.1:6006/?path=/story/pages-library-reading-insights--monthly-comparison) | Compare the months and open the exact counts for the selected year.         |

Run `go-task visual-review:gallery` to build and browse a snapshot of the full catalogue with local records
and illustrative states. The command prints a loopback URL. Choose another port with
`go-task visual-review:gallery -- --port 6010`. For live component edits, run `go-task visual-review:all`.

In **Site Shell → Navigation → Route Review**, enter an application path in Controls and choose a visitor.
For example, open `/orders` signed in to compare three payment states and follow an order to its receipt.
A direct iframe link can also provide the URL-encoded application path in the `entry` query parameter.
A route with no matching record shows its normal unavailable or empty state.

The connected views consume fixtures locally. Follow-up destinations and account writes use their normal product routes
in the application.

## Sidebar organization

Use the Web product areas to browse a page, site or workflow. Browse domain-specific shared components in the
feature that uses them, such as `Discovery/Directories/Discovery Card`. Browse general-purpose components
in the composed **UI Library**. `Overview` links to representative pages and their shared components.
[Storybook composition](https://storybook.js.org/docs/11/sharing/storybook-composition).

### Product areas

Use `Area/Feature/Surface`. A feature folder collects pages, connected regions and workflows that people look
for together. Name a leaf for what a person can inspect, such as `Collection Page` or `Collection Editor`.
Name its stories for outcomes, such as `Signed Out`, `Empty` and `Unavailable`. A feature with several surfaces
gives its landing page a leaf, as in `Library/Collections/Collection Directory`.

A concrete site uses `Realms/Realm - <public name>` or `Zones/<public name>`. List `Home` first, then the site's
destinations and meaningful viewer states under the same name. Use `Zones/Wiki - <work title>` for an encyclopedia.
A directory starts at its current public route. Put direct fallback and failure cases in the same directory feature.
Use the same fixture for related destinations and link to the shared component from the usage guidance.

```text
Overview
Library
  Collections
    Collection Directory
    Collection Page
    Collection Editor
    Collection Preview
    Collection Filters
    Collection Comparison
Discovery
  Directories
    Discovery Card
  Search
    Search Page
    Search Typeahead
    Search Refinement
Realms
  Directory
    Browse Realms
  Realm - Readers Across Languages
    Home
    Boards
    Catalogue
Zones
  Directory
    Browse Zones
  Game
    Home
    Catalogue
Community
  Boards
    Board Directory
    Board Directory Workflow
Account
  Sign Up
    Entry
    Return
```

Give each outcome its primary location. A catalogue correction belongs with Catalogue and the resulting subject
belongs with Subjects. Use links to connect those experiences and tags for filters that span folders, such as
`interaction`. Label the fixture provenance and any gated access in story guidance. Existing evidence for a
retired exhibit can keep its direct URL with `!dev`. Link it from the historical review and surface the current
route in the normal sidebar. See the [catalogue research](../../../docs/research/storybook-catalogue-discovery-codex.md).
[Storybook naming](https://storybook.js.org/docs/11/writing-stories/naming-components-and-hierarchy),
[Storybook tags and filtering](https://storybook.js.org/blog/storybook-tags).

### UI Library

In the UI catalogue, use `Category/Component` and group shadcn and REZICS components by their primary use. Keep Editor under
`Editor/Writing`, `Editor/Reading` and `Editor/Preferences`, with its existing overview as the entry point.

| Folder in UI Library | Use                                               | Examples                                        |
| -------------------- | ------------------------------------------------- | ----------------------------------------------- |
| Actions              | Invoke a command                                  | Button, Button Group, Content Actions           |
| Forms                | Enter or select a value                           | Input, Checkbox, Native Checkbox, Entity Picker |
| Navigation           | Move between destinations or views                | Breadcrumb, Pagination, Tabs                    |
| Overlays             | Open a temporary interactive surface              | Dialog, Drawer, Dropdown Menu, Report Dialog    |
| Data Display         | Read a record, list or value                      | Table, List Row, Meta Line                      |
| Feedback             | See progress, status or an outcome                | Alert, Toast, Skeleton, Shelf Empty             |
| Media                | Present images and covers                         | Cover, Cover Card, Media Image                  |
| Layout               | Arrange, divide or reveal content                 | Scroll Area, Separator, Accordion               |
| Editor               | Write or read a document and configure the editor | Rich Text Editor, Document Body, Presets        |

Give each component one location and use its recognizable name in the leaf label, such as `Alert Dialog` or
`Rich Text Editor`. Within a category, sort component titles alphabetically. For example, look for Button at
`UI Library → Actions → Button`, Cover at `UI Library → Media → Cover`, and Document Body at
`UI Library → Editor → Reading → Document Body`.
[Storybook's organization survey](https://storybook.js.org/blog/structuring-your-storybook/#by-functionality),
[Amsterdam Design System's component categories](https://github.com/Amsterdam/design-system/blob/develop/storybook/AGENTS.md#story-files).

### Sidebar changes

Set literal CSF `title` values and keep the sidebar order in `storySorts` in the [Web config](main.ts) and
[UI config](../../../packages/ui/.storybook/main.ts). Both catalogues alphabetize titles within their ordered
sections. The Web catalogue uses export order within a title. Set the explicit CSF `id` when a continuing
story moves to a different title. [Storybook 11 sorting](https://storybook.js.org/docs/11/api/main-config/main-config-story-sorts),
[Storybook permalinks](https://storybook.js.org/docs/11/configure/user-interface/sidebar-and-urls#permalinks).

Update current documentation links and affected [smoke selectors](../scripts/storybook-smoke.ts).
Use the [catalogue checks](../tests/storybook-catalogue.test.ts) to verify the new paths in the built indexes,
browse from Overview, search by a public name and open the representative canvases.

## Source layout

Find an isolated component story beside its implementation, using the same basename (`cover.tsx` and
`cover.stories.tsx`). This applies to app-local components, shared UI and shadcn primitives, and Editor components.
For a story that mounts a route or exercises several connected components, start from the owning product feature:
`apps/web/src/stories/<area>/<feature>/` for Web or `apps/auth/src/stories/account/<feature>/` for Auth. Shared
package workflows live in their owning package under `src/stories/<feature>/`. Keep page and connected examples
for the same feature together, including attached MDX and feature-only fixtures. Cross-feature preview helpers
belong in the owning catalogue's `src/stories/support/`. Share fixture data through plain modules such as
`fixtures.ts`; keep shared API recordings at their existing [Web fixture seams](../README.md#fixture-and-recording-workflow).

Use `kebab-case` for source paths and a recognizable subject for each `.stories.tsx` basename. In a feature folder,
`collection-page.stories.tsx` and `collection-editor.stories.tsx` identify different surfaces. Keep ordinary states
as named exports in the same file. See the [sidebar organization](#sidebar-organization) for display titles.

| Subject           | Target source path                                                       |
| ----------------- | ------------------------------------------------------------------------ |
| Collection page   | `apps/web/src/stories/library/collections/collection-page.stories.tsx`   |
| Collection editor | `apps/web/src/stories/library/collections/collection-editor.stories.tsx` |
| Sign-up return    | `apps/auth/src/stories/account/sign-up/sign-up-return.stories.tsx`       |
| Page heading      | `apps/web/src/shell/page-heading.stories.tsx`                            |
| Cover             | `packages/ui/src/components/cover.stories.tsx`                           |
| Button            | `packages/ui/src/shadcn/button.stories.tsx`                              |
| Rich-text editor  | `packages/editor/src/components/rich-text-editor.stories.tsx`            |

From the sidebar back to source, look up the entry's `importPath` in that catalogue's `/index.json` (Web) or
`/ui/index.json` (composed UI on the published site). For a new or relocated file, check its `stories` glob in the
[Web config](main.ts) or [UI config](../../../packages/ui/.storybook/main.ts) and confirm it appears in the index.
Storybook documents co-location and glob matching in its [story loading reference](https://storybook.js.org/docs/11/api/main-config/main-config-stories).

### Source migration

1. Move each feature's stories and attached MDX together. Follow [sidebar changes](#sidebar-changes) if a display
   title changes with the move.
2. Move the remaining stories by feature and update MDX imports, test imports, source-path assertions and the
   [page-story ledger](../../../docs/development/page-stories.md) where they reference moved files. Before expanding
   app globs, review files outside today's indexed paths. Switch callers of the Web `search-field.stories.tsx`
   compatibility entry to the indexed Header Search module and remove the re-export. Apply the
   [canonical outcome rules](../../../docs/development/storybook.md#catalogue-and-ownership) before publishing
   Auth route recovery, which currently has display-only exports.
3. For each batch, compare the affected IDs and `importPath` values in the built indexes. Use the
   [source and publication checks](../../../docs/development/storybook.md#catalogue-and-ownership) for identity
   and catalogue coverage.

## Build and review locally

From the repository root, run:

```sh
bun run --cwd apps/web storybook:build
```

The build generates web fixtures and route output, then builds both catalogues with the real CSS and generated
Paraglide output. It uses recorded or fake responses only. The accessibility probe remains excluded. The output is
`apps/web/storybook-static/`; `build.json` records the full commit SHA, Storybook version and UTC build time. The
manager title displays the short commit and build time. The build reports its total bytes and elapsed time.

The deployment command prepares and validates a single static artifact before uploading it.

```sh
bun run --cwd apps/web storybook:deploy
```

The independent smoke test opens a page deep link, a composed UI story, a Japanese dark-theme page and a page with
its recorded cover image. It checks for browser errors and failed story images. Before Wrangler runs, deployment
removes any leftover `apps/web/.cloudflare/output` directory.

## Publication and routing

Each publication uploads a Worker version, assigns it 100 percent of traffic and checks that
`https://storybook.rezics.com/build.json` reports the deployed commit. Manual publication applies the custom domain
with `wrangler triggers deploy`. CI uses `--keep-routing` to publish to the existing domain. The Worker has version
URLs disabled. Share review links on the custom domain.

To validate the local build and Wrangler config without publishing or changing the domain, run:

```sh
bun run --cwd apps/web storybook:deploy --dry-run
```

This runs Wrangler's local `deploy --dry-run` validation and prints that no version or domain changes will be made.

## Publishing after dev advances

GitHub Actions publishes the review site on pushes to `dev`. See the
[Storybook publication runbook](../../../docs/development/storybook.md#publication-transport) for CI credentials
and manual deployment. Check the review site against a local checkout with:

```sh
bun run --cwd apps/web storybook:deploy --status
```

Exit 0 means the site is current, exit 3 means it serves a different commit, and exit 2 means its revision could not
be read. Use `--force` with a manual deployment to publish the same commit again.
