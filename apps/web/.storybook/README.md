# Storybook review builds

The published site combines six independent catalogues.
See [media in Storybook](../../../fixtures/storybook/README.md) for external sources, credits and the Images toolbar.

Start each local server in its own terminal.
Web can run alone. Set the matching URL on Web when using a different loopback port for a child catalogue.

| Catalogue | Local command | Default port | Published path | Web override |
| --- | --- | --- | --- | --- |
| Web | `task storybook` | 6006 | `/` | |
| UI Library and Editor | `task storybook:ui` | 6007 | `/ui/` | `STORYBOOK_UI_URL` |
| REZICS Library | `task storybook:library` | 6008 | `/library/` | `STORYBOOK_LIBRARY_URL` |
| Vault | `task storybook:vault` | 6009 | `/vault/` | `STORYBOOK_VAULT_URL` |
| Account Web | `task storybook:account` | 6010 | `/account/` | `STORYBOOK_ACCOUNT_URL` |
| REZICS Browser | `task storybook:browser` | 6011 | `/browser/` | `STORYBOOK_BROWSER_URL` |

The full build uses relative refs and includes each index once. Each standalone server has its own preview,
styles, component metadata and local story IDs.

The Web manager forwards supported toolbar choices to each ready child preview, including on direct links.
In Web and Account Web, use the [Visitor toolbar](../../../docs/development/storybook/preview.md#visitor)
to start the same visit signed in or as a guest. Named access scenarios retain their fixtures.
Use the preview locale for interface copy. Keep authored content, explicit language examples and custom
control values intact. Scripted interactions that require a specific language can pin it in story globals.
The UI catalogue reads editor labels from Web message files at startup. Restart it after editing those files.

Privacy contact appears in the information sidebar on Home and Realm Home and under **Download my data**
in the Settings account handoff. The catalogue opens the standalone Auth preview in a new tab through
the exact `/auth/privacy-contact` redirect. It starts with an unavailable address. **Try again** simulates
a successful read with a reserved example address. Close the tab to resume the original selection.

Page-only acceptance sets `STORYBOOK_DISABLE_COMPONENT_REF=1` to exercise the Web page catalogue without requiring
any child catalogues. Ordinary local review keeps all references enabled.

For an isolated worktree dev server, its local `/mcp` connection and native docgen, follow
[Agent access](../../../docs/development/storybook/preview.md#agent-access). The web preview supplies missing connected-story
query context while preserving page and per-story providers. Use the installed MCP documentation tools
to check metadata readiness and select canonical component and story IDs.

The previews leave the initial viewport unset so Storybook opens at its responsive default. Viewport options are
manual choices; do not initialize an unregistered `responsive` option, which the installed Storybook resolves through
its first available device before clearing it. Normal story opening must not traverse phone sizes.

## Local CLI and MCP review

Run the pinned Storybook CLI from your worktree. Use your UI dev server's actual port in place of `16498`.
Read the installed skills with `storybook skills --all` or get the MCP version of a skill with
`storybook skills ui-review --mcp`. Use the repository's fake kernel, recordings and fixture seams
when a skill suggests a mock.

```sh
sb=./packages/ui/node_modules/.bin/storybook
"$sb" skills --cwd packages/ui component-docs
"$sb" skills --cwd packages/ui ui-review
"$sb" tools --port 16498 --attach docs list --withStoryIds
"$sb" tools --port 16498 --attach docs show --id actions-button
"$sb" tools --port 16498 --attach docs show-story --storyId actions-button--variants
"$sb" tools --port 16498 --attach stories preview --input '{
  "stories":[{"storyId":"actions-button--variants","globals":{
    "theme":"dark","locale":"fr","viewport":{"value":"phone390","isRotated":false}
  }}]
}'
"$sb" tools --port 16498 --attach review create --input '{
  "title":"Button examples",
  "description":"Compare the shared button variants and sizes.",
  "collections":[{
    "title":"Shared buttons",
    "rationale":"These examples show the available visual variants and sizes.",
    "storyIds":["actions-button--variants","actions-button--sizes"]
  }],
  "changedFiles":[]
}'
```

`review create` updates the active review on that local server. Keep the JSON inputs and the exact source revision to
recreate the review. For a change review, run `stories changed` after the final edit. Use
`stories find-by-component --input '{"componentPaths":["/absolute/source/file.tsx"],"maxDistance":3}'`
to trace a component left out of the result. For an offline UI lookup, run
`"$sb" tools --no-attach --cwd packages/ui stories changed --since <base-ref>` from the repository root with your
review's base ref. Web's fast `STORYBOOK_REVIEW=1` mode skips the live change scan.
Check the named consumer stories against the index when a graph lookup leaves gaps.

For MCP, initialize the same dev server's `/mcp` endpoint and run `tools/list`. The pinned addon advertises
`docs-list`, `docs-show`, `docs-show-story`, `stories-preview`, `stories-changed`,
`stories-find-by-component`, `review-create` and `test-run`. Tool discovery is separate from tool readiness.
Start the target child first. Check its `/iframe.html`, `/index.json` and a local `docs-show` call before
asking Web for composed docs. In a composed MCP response,
use the source ID returned by `docs-list` in the `storybookId` field for a follow-up read. The Web manager adds `ui_`, `library_`, `vault_`, `account_` or `browser_` to composed browser URLs.
Use the original story ID with the child CLI, MCP server and index.
For Web-only MCP reads, start Web with `STORYBOOK_DISABLE_COMPONENT_REF=1`. The development server generates
docs on demand and returns 404 for the static JSON manifests.

Use **Measure** and **Outline** for layout inspection, the **Accessibility** panel and vision filter for
accessibility review, and **Interactions** to inspect play steps. UI Docs show example source next to each
canvas. The **Code** panel is enabled on stories with a concise, authored snippet. The canvas background
follows the Theme global so reviewers see the application surface. Add a design link when there is an approved
reference for that story.
For sharing outside the active development server, use the published manager URL and record the commit from
Overview with any selected toolbar globals and steps to reproduce the state.

## Complex data review

Run `task visual-review` from the repository root to open Work Context. The links below open complete views in
the same catalogue with repeatable local data. Use the viewport, locale and theme controls on each scene.

| Scene                                                                                              | What to try                                                    |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| [Mixed Home feed](http://127.0.0.1:6006/?path=/story/pages-discovery-home--signed-in)              | Browse the feed and change its selection.                      |
| [Work context](http://127.0.0.1:6006/?path=/story/patterns-search-work-context--homonyms)          | Compare works with the same title and open one work's context. |
| [Reading insights](http://127.0.0.1:6006/?path=/story/pages-library-reading-insights--five-panels) | Compare reading progress and inspect the counts by month.      |

Run `task visual-review:gallery` to build and browse a snapshot of the full catalogue with local records
and illustrative states. The command prints a loopback URL. Choose another port with
`task visual-review:gallery -- --port 6010`. For live component edits, run `task visual-review:all`.

In **Site Shell → Review Tools → Route Review**, enter an application path in Controls and choose a visitor in the toolbar.
For example, open `/orders` signed in to compare three payment states and follow an order to its receipt.
A direct iframe link can also provide the URL-encoded application path in the `entry` query parameter.
A route with no matching record shows its normal unavailable or empty state.

The connected views consume fixtures locally. Follow-up destinations and account writes use their normal product routes
in the application.

## Sidebar organization

Web starts with its product areas folded. Keep new area IDs in [collapsedRoots](manager.ts).
Overview pairs each starting point with a task you can try. **Filter examples** matches words in the
guide’s group and link labels, including component names and their uses. Press Tab to reach the first match, then Enter to open it. Use
**Find components** in the sidebar to search the full catalogue. The link carries
the current toolbar choices into the composed story. Back returns through the visit to Overview.

Expand **Journeys** for a topic or open [All journeys](https://storybook.rezics.com/?path=/docs/journeys--docs)
from the Web row in Overview. Try a heading like `Find a long book`, `標籤投票`, a story ID or a pasted
Storybook link. Each step opens a fresh sample. Back restores the filter, task and selected step.
Open the guide beside a result for access limits and the walkthrough for its evidence.

Author each task once in [Reader journeys](../../../docs/journeys/README.md). Storybook and the
[repository command](../../../docs/development/storybook/preview.md#agent-access) read these
[blocks](../../../docs/journeys/discovery.md#try-find-books-by-tags). Leave one blank line between parts.

1. Keep a unique `<a id="try-task-key"></a>` across title changes. Follow it with the task’s H2.
2. Use `<!-- terms: alias | another alias -->` for additional searches, including local names.
3. Begin the scenario with the audience in bold, a middle dot and the reader’s goal.
4. Number visible story links from 1, one per line. Show the decision and result.
5. Say what should change and how to return. Optionally add a quoted paragraph starting
   `**Large collections**` for a [capacity boundary](../../../docs/design/README.md#research-and-capacity).
   Use `**Start with this large collection**` on the example to show first.
6. End with a relative link to the owner, a middle dot and a relative link to evidence.

Keep topic list entries on one line under **Choose a topic**. Match the topic H1 to its link
and its MDX ID to `journeys-<filename>` without the extension. The directory keeps `id="journeys"`.
Publish replacement examples before linking them and keep older targets through the transition.
Publication checks the kind and visibility of linked examples against the built catalogues.
Open the story and try the named action yourself before recommending it.

Child guides link to standalone examples in a new tab. The shared
[catalogue links](../../../scripts/storybook/overview-links.ts) handler forwards the current toolbar
choices from docs and from story directories marked with `data-catalogue-links`. Product links and
story-specific arguments stay out of this handoff. On the directory's `nav`, use
`ref={restoreCatalogueLink}` to return focus to the selected example on Back. This requires
a same-origin manager, tab storage and a Navigation API entry key.

- **Web → Write a chapter in Studio** opens the author’s saved chapter in the outline of The Last Ferry.
  Filter for **Studio** to find the book list, a new book and the release review.
- **Organize a library → Clear a shelf filter** opens a member's shelf with no planned titles. Clear the filter to find
  Kokoro, I Am a Cat and The Tale of Genji in the same list layout.
- **Account Web → Review app access** opens Connected Applications. Choose account-tools and inspect
  removing one permission. Cancel to return to that app. The read-only example is a separate authority.
- **Catalogue → Games → Edit Game Facts** lets you edit a cited language code or compare Japanese with
  a proposed French value. Changing the toolbar locale changes the interface language independently.
  Use the RTL examples to inspect the same controls in the other text direction.

For example, **Explore by task → Review corrections** opens a language selection across pages or a
comparison of two sources for the same title. Leave the choice to the reviewer. Keep scripted acceptance
in a separate regression. The [link resolver](story-link-redirect.js) sends earlier comparison links to
Subject Candidate Review. It restores the language of older editorial reader, Library selection, game,
manga, presentation and managed account links unless the URL already specifies a locale.
In Library → Entries → Selection Review, use the locale toolbar for the same five works. Status Unavailable
keeps its own example because the reader cannot change the selection's status there.

The global **Collapse all** command folds every root (including `Zones`), nested folder and composed Storybook
reference without changing the open story. Reopening a reference shows its folded roots. **Expand all** opens
the references and their trees. The [Storybook patch](../../../patches/storybook@11.1.0.patch) handles both
commands for the menu and keyboard shortcuts.

Use the Web product areas to browse a page, site or workflow. Browse domain-specific shared components in the
feature that uses them, such as `Discover/Components/Discovery Card`. Browse general-purpose components
in the composed **UI Library**. `Overview` links to representative pages and their shared components.
[Storybook composition](https://storybook.js.org/docs/11/sharing/storybook-composition).

[Account Web](../../auth/development.md#account-web-storybook) owns the account site, sign-in, registration, recovery,
security, connected applications, organizations, managed accounts and account lifecycle pages served by Auth.
Web keeps its own account menu, settings, inbox and site navigation. Older Web manager and canvas links for
the moved groups still open the matching Account Web story. Use the composed ID for new Web manager links.

### Shared interfaces across hosts

Review the Web pages that Electron loads through their Web stories. Use the same component story wherever its
rendering and interaction contract apply, with the toolbar for viewport, theme and language.
Give a host-owned interface a story named for its task, such as choosing a local file or recovering an
installation. Its story can render the UI with fixtures for the host API. Use the host's own checks for the
actual filesystem, window and system integration.
Find the Launcher installation review under `REZICS Library → Packages → Install Review`.
REZICS Library owns its renderer stories and in-memory host responses. Keep Electron integration checks in the host.
[Vault](../../vault/development.md#explore-vault-in-storybook) owns the manager and simulated client in
`apps/vault/src/stories/`. Use fictional input only.
[REZICS Browser](../../browser-extension/README.md#storybook) starts at **Workspace → New tab → Research Desk**.
Use [New tab workspace](http://127.0.0.1:6006/?path=/story/browser_workspace-new-tab--research-desk) from Overview
or filter for **Browser workspace** to find files, servers, agents and notes. **Connect** and **Scripts**
have separate extension groups. **Website integration** pairs each extension with a sample page.
The catalogue renders the installed components with simulated browser operations.
[Storybook toolbars and globals](https://storybook.js.org/docs/11/essentials/toolbars-and-globals),
[Storybook page stories](https://storybook.js.org/docs/11/writing-stories/build-pages-with-storybook).

### Product areas

Use `Area/Feature/Surface`. A feature folder collects pages, connected regions and workflows that people look
for together. Name a leaf for what a person can inspect, such as `Collection Page` or `Collection Editor`.
Name its stories for outcomes, such as `Signed Out`, `Empty` and `Unavailable`. A feature with several surfaces
gives its landing page a leaf, as in `Library/Collections/My Collections`.

Keep one source owner for each leaf and its component metadata ID. Put rendering helpers and data that serve
several outcomes in ordinary modules. Check the application route and mounted component when a Storybook case
exposes a defect. Fix it in the owning implementation and verify the same behavior through its normal entry.

Choose the site by its reader's task. A discovery Zone belongs in `Zones/Discovery/<field>`. A work
encyclopedia belongs in `Zones/Encyclopedia/<work>`. A community belongs in `Realms/Realm - <public name>`.
Start each site at Home. Use Catalogue for its index. Zones and Realms lead Discovery. The Books and Anime
catalogue links keep the earlier `Index` exports. Put the shared source availability and access outcomes
under `Zones/Reader/Routed Pages`. Keep a source-specific denial as a hidden regression if it checks
different source data or permissions. Review distinct configured sources under `Zones/Source Previews`.
Use [scenario ownership](../../../docs/development/storybook.md#scenario-ownership) to decide which site,
Subject or shared component should demonstrate a transition.
[Browse index research](../../../docs/research/engineering/storybook-browse.md).
The interactive reader map lives under `Book/Reader/Interactive Map/Harbor Lights`.
Discovery homes lead with an ordinary signed-in visit. Keep a separate Guest case for visitor actions.
The Zones and Realms homes sit with Software in Discovery. Keep the public route, full catalogue and fallback cases together.
Use the same fixture for related destinations and link to the shared component from the usage guidance.

| Area     | Where to start                                                                                                                     | Responsibility                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Zones    | `Zones/Discovery/Books/Home`, `Zones/Discovery/Anime/Catalogue`, `Zones/Encyclopedia/The Siltglass Meridian/Home` | Field discovery, a work’s encyclopedia and each site’s navigation. |
| Book     | `Book/Works/Dream of the Red Chamber`, `Book/Reader/Hosted Book Reader`                                                                         | Reader tasks across editions, series, ratings and reading formats.             |
| Library  | `Library/Shelf/Books and reading progress`, `Library/Continue/Continue Page`, `Library/Collections/My Collections` | Personal shelves, saved reading positions, progress and collection management. |
| Studio   | `Studio/Home`, `Studio/Books/Write chapters`, `Studio/Books/Outline` | Author’s books, chapter drafts, releases, replies and insights. |
| Feeds    | `Feeds/Home/Home Feed`, `Feeds/Items/Content Cards`                                                                                  | An evolving stream and its source, order, actions and page boundaries.                |
| Lists    | `Lists/Type Lists/Configured Preview and Continuation`, `Lists/Member Lists/Composed Members`, `Lists/Collections/Collection Page` | Configured result windows and ordered or curated occurrences.                         |
| Discover | `Discover/Browse by Type`, `Discover/Search/Results`, `Discover/Components/Discovery Card`                                                            | Search, query recovery, model benchmarks and the shared directory card.              |
| Realms   | `Realms/Realm - Readers Across Languages`, `Realms/Realm - Little Prince Readers`                                                        | Community visits, membership and reader destinations.                          |
| Subjects | `Subjects/Music/Overview`, `Subjects/Games/Works` | Complete work pages, followed by their sections and recovery examples. |
| Community | `Community/Discussions/Global`, `Community/Threads/Thread Page` | Find an open discussion, follow replies and participate. |
| Catalogue | `Catalogue/Encyclopedia` | Browse existing entries before opening correction and creation tools. |
| Commerce | `Commerce/Offers/Offer Review`, `Commerce/Orders/Order History`, `Commerce/Creator Offers/Offer History` | Buyer decisions and receipts, then selling and royalties. |
| Staff    | `Staff/Workspace/Overview`, `Staff/Moderation/My Tasks`, `Staff/Platform/Activity Log` | Authorized review, account intervention, catalogue operations, grants and platform changes. |

Keep reading a book, saving it and writing it in separate areas. Browse the public catalogue in
**Book → Catalogue**. Open **Library → Shelf** for the signed-in visit, followed by layouts and preferences.
Public collection filters belong beside the directory in **Discover → Collections**.

Use **Studio → Home** to start at [Studio home](https://storybook.rezics.com/?path=/story/pages-studio-entry--overview)
or [My books](https://storybook.rezics.com/?path=/story/pages-studio-entry--works). Open
**Studio → Books → Write chapters** for the [chapter editor](https://storybook.rezics.com/?path=/story/pages-studio-manuscript--placed-chapter).
Keep outline editing, chapter release, book release and editing permissions under Books. Gamebooks, drafts,
the shared editor, replies and insights are adjacent tasks in Studio. Keep the populated visit ahead
of first use, unavailable data and recovery.

Keep operator journeys in [Staff](../src/stories/staff/README.md). The affected reader's report or
appeal belongs in Moderation, the applicant's verification in Account and local Realm management in Realms.

Organize a full page around its reader or editor task. A Zone catalogue may contain a Type List. Give the complete
catalogue to the Zone and its reusable configured list to Lists. Give the public Collection directory to Discover, Collection reading to Lists and
the signed-in collection workspace to Library. Start Lists with Collection Visit, where a reader can follow
a work and return to the list. Collection Page compares visitor and owner views. Start Library collections
with a populated directory and keep Collection Editor beside it. Export checks and pin-count permutations
keep their direct URLs outside the sidebar. A catalogue correction belongs with Catalogue,
the affected book belongs with Book and a generic Subject reference belongs with Subjects. Link journeys across
these areas.

#### Shared result presentation

Feed, configured lists and search share the item presentation family in `@rezics/ui`. Use `ContentItem` and
`ListRow` for rows, `Cover` and List Presentation for subject display and `EmptyState` for status and recovery
presentation. Review each primitive once in UI Library. The Web-owned example under a product area exercises the
actual controls, data and navigation for that surface.

Keep item selection, admission, order, continuation and copy with the owning feature. Home uses its Feed envelope
and source states. A configured list uses its section and read window. Search uses its query, matching evidence and
scope. Group a Search hit and its evidence in one list item. Directory cards stay with Discover because Realm and
Zone both use the Web-specific adapter.

Use tags for filters across folders, such as `interaction`. Record fixture provenance and gates in story guidance.
A retired exhibit can keep its direct URL with `!dev`. Link it from the historical review and surface the current
route in the normal sidebar. See the [catalogue research](../../../docs/research/engineering/storybook-directory.md).
[Storybook naming](https://storybook.js.org/docs/11/writing-stories/naming-components-and-hierarchy),
[Storybook tags and filtering](https://storybook.js.org/blog/storybook-tags).

### UI Library

Choose **Find a component** on [Web Overview](https://storybook.rezics.com/?path=/docs/overview--docs).
[UI Overview](https://storybook.rezics.com/ui/?path=/docs/overview--docs) compares alternatives for a task.
Search by export, example or package path. Open a name for the live example and the adjacent source link
for its owner. In Web, filter **Shared components** by the same task to see the component in a product.
For example, search for “pager” and compare Games with the account directory.

Maintain the [task comparisons](../../../scripts/storybook/component-choices.ts) once for both guides and
`bun run guide`. Use `terms` for common task wording and `rule` for the owning Markdown section.
For package controls give `caller` as a repository path. Use `caller: null` for a library example with
no product caller. A matching directory makes the example discoverable through `guide --path` even
for a new file. Keep the criteria in the linked rule.
Use visible example IDs from each native index and the Web source for app-level components.
For a UI hook whose example lives in Web, use `webExample` to keep its package source and open the
real caller. For instance, `useContinuousList` opens the Home feed. If another UI story is the best
example of a secondary export, record its exact ID in `shownIn` in the same choices file. Check that
specific example, including any action needed to reveal the component.
The [package inventory](../../../packages/ui/docs/maintenance.md#inventory-and-local-review) reads export targets
at UI startup and joins them to the served story index. Restart the UI preview after adding or renaming
exports. Set the story's `component` when possible, and keep a companion file such as
`src/components/view-menu.stories.tsx` for a generic implementation that lacks a component path.
Check the comparison, ordinary caller and links at both widths after a move.

Open **Design Foundations** after Overview in Web for links to the shared examples and the pages that use them.
The interactive reference lives at **UI Library → Design Foundations → Overview → Foundations**.
Its [standalone story](http://127.0.0.1:6007/?path=/story/design-foundations-overview--foundations) and
[composed story](http://127.0.0.1:6006/?path=/story/ui_design-foundations-overview--foundations) share one source.

Group shadcn and REZICS components by their primary use under `Category/Component`. Related shelf components
share `Data Display/Shelves`. Keep Editor under `Editor/Writing`, `Editor/Reading` and `Editor/Preferences`, with its
existing overview as the entry point.

| Folder in UI Library | Use                                               | Examples                                        |
| -------------------- | ------------------------------------------------- | ----------------------------------------------- |
| Design Foundations   | Compare shared styles and interaction states      | Overview                                        |
| Actions              | Invoke a command                                  | Button, Button Group, Content Actions           |
| Forms                | Enter or select a value                           | Input, Checkbox, Native Checkbox, Entity Picker |
| Navigation           | Move between destinations or views                | Breadcrumb, Pagination, Tabs                    |
| Overlays             | Open a temporary interactive surface              | Dialog, Drawer, Dropdown Menu, Report Dialog    |
| Data Display         | Read a record, list or value                      | Table, List Row, Meta Line                      |
| Feedback             | See progress, status or an outcome                | Alert, Empty State, Toast, Skeleton             |
| Media                | Present images and covers                         | Cover, Cover Card, Media Image                  |
| Layout               | Arrange, divide or reveal content                 | Scroll Area, Separator, Accordion               |
| Editor               | Write or read a document and configure the editor | Rich Text Editor, Document Body, Presets        |

Give each component one location and use its recognizable name in the leaf label, such as `Alert Dialog` or
`Rich Text Editor`. Within a category, sort component titles alphabetically. For example, look for Button at
`UI Library → Actions → Button`, Cover at `UI Library → Media → Cover`, and Document Body at
`UI Library → Editor → Reading → Document Body`.
[Storybook's organization survey](https://storybook.js.org/blog/structuring-your-storybook/#by-functionality),
[Amsterdam Design System's component categories](https://github.com/Amsterdam/design-system/blob/develop/storybook/AGENTS.md#story-files).

### Finding a composed story locally

Search by the task or visible outcome. For “search history”, choose **Search History Page** for a synced visit,
**Local search history** for the isolated list, **Clear search history** for the completed action or
**Search history in site navigation** for the open header. In child catalogues try “Review app access”,
“Review package updates”, “Clip a Wikipedia passage” or “Deleted and withheld content”.

Start Web and the child catalogues in either order. If Web is already open when a local child starts,
reload the Web tab to include that child in **Find components**. Search for “Studio mail login” and
select the result under **Vault → Items → Logins**. Check the standalone sidebar if the child is missing.

### Vault

Start with [Studio mail in Vault](http://127.0.0.1:6009/?path=/story/everyday--studio-accounts)
or [the same login in Web](http://127.0.0.1:6006/?path=/story/vault_everyday--studio-accounts).
The Web manager prefixes the stable ID with `vault_`. Use the visible path **Items → Logins → Studio mail login**
when directing a reviewer. The Vault guide opens standalone examples in new tabs.
[Vault bookmark redirects](../../vault/.storybook/story-link-redirect.js) cover the split item, backup and
setup stories in both managers and standalone canvases.

- **Items** includes logins, saved recovery codes, folders and trash.
- **Authenticator** separates rotating codes across vaults from a login’s linked account.
- **Devices** includes sync conflicts, revision history and scheduled backup failures.
- **Access** separates sharing, profile setup, profile recovery and device approval.

### Sidebar changes

Use the words someone can see or act on in the product. Put the distinction early in the story name because
search shortens long breadcrumbs. When the same task has several examples, distinguish the page, the part
and the outcome. Keep the component name in its title for API lookup. Change the display name with CSF
`name` and keep the export that supplies the URL.

Set literal CSF `title` values and keep the sidebar order in `storySorts` in the [Web config](main.ts),
[UI config](../../../packages/ui/.storybook/main.ts), [Library config](../../library/.storybook/main.ts),
[Vault config](../../vault/.storybook/main.ts), [Account Web config](../../auth/.storybook/main.ts) and
[REZICS Browser config](../../browser-extension/.storybook/main.ts).
All six catalogues alphabetize titles within their ordered sections. Web uses export order within a title
unless the second sorter names starting examples for that title. Keep those labels in sync with CSF
`name` and check the first visible story after a rename. Set the explicit CSF `id` when a continuing
story moves to a different title. When splitting a file across components, keep the old prefix with
one owner. Route moved bookmarks through the [link resolver](story-link-redirect.js). Reusing a
component ID across files causes the manifest to publish only one file's description and props.
Keep the original IDs for Studio’s chapter selection and whole-book preparation examples. Their
historical size suffixes share one responsive story per outcome. Use the toolbar to change width.
[Storybook 11 sorting](https://storybook.js.org/docs/11/api/main-config/main-config-story-sorts),
[Storybook permalinks](https://storybook.js.org/docs/11/configure/user-interface/sidebar-and-urls#permalinks).

Update current documentation links and affected [smoke selectors](../scripts/storybook-smoke.ts).
Use the [catalogue checks](../tests/storybook-catalogue.test.ts) to verify the new paths in the built indexes,
browse from Overview, search by a public name and open the representative canvases.

## Source layout

Find an isolated component story beside its implementation, using the same basename (`cover.tsx` and
`cover.stories.tsx`). This applies to app-local components, shared UI and shadcn primitives, and Editor components.
For a routed or connected example, start from its product feature in
`apps/web/src/stories/<area>/<feature>/` or `apps/auth/src/stories/account/<feature>/`. Keep the story,
its attached MDX and the data only this feature uses together. Web's catalogue entry and shared page shell
stay at `src/stories/`. Put cross-feature helpers in `src/stories/support/`. REZICS Library keeps stories
beside the renderer or plugin that owns the view and shares temporary desktop responses in
`apps/library/src/renderer/stories/`. Shared package workflows live in the owning package under
`src/stories/<feature>/`. Keep shared API recordings at their existing [Web fixture seams](../docs/storybook.md#fixture-and-recording-workflow).

Use `kebab-case` for source paths and a recognizable subject for each `.stories.tsx` basename.
[Books](../src/stories/zones/discovery/books.stories.tsx) shows the reader’s Zone.
[Book editorial](../src/stories/zones/discovery/book-editorial.stories.tsx) shows how to select its featured works. Keep ordinary states
as named exports in the same file. See the [sidebar organization](#sidebar-organization) for display titles.

| Subject           | Target source path                                                       |
| ----------------- | ------------------------------------------------------------------------ |
| Anime discovery | `apps/web/src/stories/zones/discovery/anime.stories.tsx` |
| Work encyclopedia | `apps/web/src/stories/zones/encyclopedia/the-siltglass-meridian/siltglass.stories.tsx` |
| Personal shelf | `apps/web/src/stories/library/shelf/library-entries.stories.tsx` |
| Studio home and My books | `apps/web/src/stories/content/studio/studio-entry.stories.tsx` |
| Write chapters | `apps/web/src/stories/content/studio/studio-manuscript.stories.tsx` |
| Installed games | `apps/library/src/renderer/library/shelf/installed-games.stories.tsx` |
| Vault device sync | `apps/vault/src/stories/sync.stories.tsx` |
| Browser new tab | `apps/browser-extension/src/stories/workspace.stories.tsx` |
| Connect side panel | `apps/browser-extension/src/stories/side-panel.stories.tsx` |
| Scripts manager | `apps/browser-scripts/src/stories/manager.stories.tsx` |
| Collection page   | `apps/web/src/stories/lists/collections/library-collection.stories.tsx`   |
| Collection editor | `apps/web/src/stories/library/collections/collection-editor.stories.tsx` |
| Sign-up return    | `apps/auth/src/stories/account/sign-up/sign-up-return.stories.tsx`       |
| Page heading      | `apps/web/src/shell/page-heading.stories.tsx`                            |
| Cover             | `packages/ui/src/components/cover.stories.tsx`                           |
| Button            | `packages/ui/src/components/shadcn-button.stories.tsx`                   |
| Rich-text editor  | `packages/editor/src/components/rich-text-editor.stories.tsx`            |

Find a story's `importPath` in `/index.json` (Web), `/ui/index.json`, `/library/index.json`, `/vault/index.json`, `/account/index.json` or `/browser/index.json`. For a new or relocated file, check its `stories` glob in the
[Web config](main.ts), [UI config](../../../packages/ui/.storybook/main.ts),
[Library config](../../library/.storybook/main.ts), [Vault config](../../vault/.storybook/main.ts), [Account Web config](../../auth/.storybook/main.ts) or
[REZICS Browser config](../../browser-extension/.storybook/main.ts) and confirm it appears in the index.
Storybook documents co-location and glob matching in its [story loading reference](https://storybook.js.org/docs/11/api/main-config/main-config-stories).

Keep a feature's stories and attached MDX together when moving them. Update the affected imports, review links
and [page-story ledger](coverage/README.md). Compare the resulting IDs and `importPath`
values in the built indexes.

Web and Account Web each index their own `src` tree. The closed Achievement trial uses
`apps/web/.storybook/private/achievements.stories.tsx` and loads with `STORYBOOK_PRIVATE_ACHIEVEMENTS=1`
in local dev. See the [catalogue checks](../tests/storybook-catalogue.test.ts) for publication coverage.

## Build and review locally

From the repository root, run:

```sh
bun run --cwd apps/web storybook:build
```

The build generates web fixtures and route output, then builds all six catalogues with the real CSS and generated
Paraglide output. It uses recorded or fake responses only. The accessibility probe remains excluded. The output is
`apps/web/storybook-static/`; `build.json` records the full commit SHA, Storybook version and UTC build time. The
manager title displays the short commit and build time. The build reports its total bytes and elapsed time.

Each catalogue publishes its v1 manifest and referenced service files. Follow the
[component API ownership rules](../../../docs/development/storybook/publication.md#component-api-ownership) when adding
a group for an existing component. Read the full manifest debugger locally
at `/manifests/components.html` on the corresponding dev server or in that catalogue's raw build cache.
[Publication checks](../../../docs/development/storybook/publication.md#publication-transport) apply to cold and reused builds.

The deployment command prepares and validates a single static artifact before uploading it.

```sh
bun run --cwd apps/web storybook:deploy
```

The independent smoke test opens a page deep link, a composed UI story, a Japanese dark-theme page and a page with
its recorded cover image. It checks for browser errors and failed story images.

## Publication and routing

Each publication uploads `storybook-static` from the [catalogue Worker project](cloudflare.config.ts).
It assigns the uploaded version 100 percent of traffic and checks that
`https://storybook.rezics.com/build.json` reports the deployed commit. The CLI runs from `.storybook` to keep
the catalogue independent of the Web server configuration. Local and CI releases preserve the existing domain.
Share review links on the custom domain. Version preview URLs are disabled.

To build and preview the upload without changing the active version or domain, run:

```sh
bun run --cwd apps/web storybook:deploy --dry-run
```

## Publishing after dev advances

GitHub Actions publishes the review site on pushes to `dev`. See the
[Storybook publication runbook](../../../docs/development/storybook/publication.md#publication-transport) for CI credentials
and manual deployment. Check the review site against a local checkout with:

```sh
bun run --cwd apps/web storybook:deploy --status
```

Exit 0 means the site is current, exit 3 means it serves a different commit, and exit 2 means its revision could not
be read. Use `--force` with a manual deployment to publish the same commit again.
