# Create, edit and publish a Zone

[Zone routes](README.md#routes-and-native-declarations) · [Page paths](reading.md#page-paths)
· [Configured examples](examples.md) · [Trash and restoration](lifecycle.md)

## Configuration, publication and Access

Create the resource under `zone:create` on Global Context. The [native command](../../../services/kernel/src/zones/resource-commands.ts)
validates the configuration and current Collection mounts, then creates the routed identity,
primary-owner metadata and `semantic.zone.owner` role. The role includes `zone:read`,
`zone:configure`, `zone:publish`, `zone:delete`, `zone:restore` and `access:grant`.
Creating a Zone grants no right to change a different site.

- **Private** requires a current grant. **Unlisted** permits an eligible direct visit.
  **Public** also permits discovery under [directory rules](README.md#public-directory).
- Current Access and the ordinary owner role govern owner-only operations.
  `ownerId` supplies attribution, owner indexing and cleanup evidence. Never infer permission
  from it. No owner-transfer operation is exposed.
- A delegated editor needs explicit grants. Configuration access alone cannot authorize
  publication, restoration or mounted content. Claiming a site name such as `z/night-train`
  requires the current owner role, configure access, an active writable Zone and a live owner.
  This is separate from changing an authored page path.

A save replaces the current configuration and mounts. On a public or unlisted site, the change
is visible immediately. Switch the site to private first if edits must stay private. **Publish**
changes the saved visibility, including a return to private. Neither command edits the underlying
Collection, membership or grants.

## Find or start a site

Use the locale-prefixed `/my/zones` for My Zones, `/my/zones/new` to create and
`/my/zones/{id}/edit` to edit. Open My Zones from Account tools. Start a site from the
Create menu or owner directory. The create and edit pages return to My Zones under the
same unsaved-change guard. **Write a guide** in My Zones selects Simple page directly.
It opens the private naming step. **Create Zone** still offers every starter.

- **Active** and **Trash** each show one native owner window. Web sends `limit=20` and
  `deleted=false` or `true`. Kernel accepts 1–100, default 20. Keep the opaque `next`
  with the current account, purpose, filter and limit. A filter change starts over.
  Malformed or rebound cursors return `400 invalid_cursor`. Stale positions return
  `409 stale_cursor`. Offer a first-page link in either case. An empty window describes
  that page only. For an active owner browsing an empty window, follow up to three
  supplied successors while visible and online. Replace the empty addresses, keep
  the admitted cursor on editor links and stop for a repeated cursor, an error, a
  pending command or a lifecycle result. Never derive totals or list delegated grants here.
- **Active** rows show the saved version, visibility, disclosed page count and first
  three paths. Include the Zone ID for missing or ambiguous names and paths. The title opens
  the editor. **View site** checks independent reader authority. Carry the source ID and
  version into duplication and Trash confirmation.
- **Trash** omits editor and reader links. Show the visibility that restoration will reinstate
  alongside the original deadline. A successful restore links to the recovered editor. Keep row actions after the name on narrow displays. Keyboard retry returns to
  the first available action on that page.
- On a later Active page, preserve `listCursor` when opening the original or copied editor.
  Return under fresh owner admission. Omit the private position from reader and preview links.
  Cancelling departure keeps the draft and returns focus to the initiating control.

The starter picker is available before sign-in. Only a known starter ID can be carried through login
in the creation URL. Names stay out of URLs and can be entered after sign-in. Returning selects the
starter without submitting anything. The list and existing-site editor require sign-in before loading.
Group Simple page and Two-page guide separately from catalogue starters. List each starter’s pages before selection.
Distinguish catalogue pages with a configured list from those that start with introductory text alone.
A saved scope does not imply that every page contains a list.
Before the name fields, the starter picker announces Home and the selected starter’s exact page paths
in order. Pair each bundled path with a localized label. Books also explains which works and versions
each page shows. These labels describe the starting outline. Opening saved pages requires a confirmed creation
and an independent reader check. Changing starters keeps authored names and translations. Duplicating an
owned layout keeps its source revision and starts with empty names, without a starter choice.

Simple page starts with an empty Home, no mounts and no saved scopes. Owners can write a plain title
and text directly on an empty or simple page. These fields edit ordinary Heading and Text blocks.
Opening **Edit blocks** keeps each untagged title or paragraph in its original text field. Choose its
original language to add translations. Changing the interface or site name language never tags existing text.

**Two-page guide** starts with Home and `/guide`. A local Section on Home links to the second page.
Write the introduction and the reading order in **Writing language**. Switching languages opens the
selected translation or blank fields. Clearing a translation leaves other languages intact. Saved reader
links use the interface language. Renaming the second page also updates the local link when saved.

Each creation makes an independent private Zone with its own ID and ordinary creator grants.
Two teachers can choose this starter and use the same paths. One teacher’s edits and access grants
stay on that teacher’s site. Publishing applies to both pages. Check [guest access](#check-a-whole-guide)
on the saved pages before sharing. Choosing a starter never reads or copies another author’s site.

Check every page of the admitted configuration, up to 16, when deciding whether to start with writing.
For plain sites and linked guides with compatible translations, read just the configuration and viewer
actions. A guide can end Home with a local Section link with no child blocks. Other layouts, saved
scopes and Collection mounts open the full editor. **More site settings** opens paths, names,
appearance, blocks and source choices. Keep the selected page and unsaved text across that
same-revision read. Choosing a starter supplies no persistent editing mode.

Catalogue starters copy `packages/definitions/presentation/*/zone.json` into an ordinary
private create with saved pages, saved scopes and empty mounts. Later releases leave the
saved site intact. Never synthesize names, translations, source data or grants. On confirmed
creation, open the new editor unless the owner has deliberately left the form. Check
[admission](README.md#public-exposure-boundary) separately for each source-dependent page.

### Give a catalogue its own sidebar

Choose **Assets** to start a [creative asset catalogue](../../products/guides/creative-assets.md).
The starter supplies ordinary pages, lists and sources. An owner can change which pages are present
or add the same blocks to an existing Zone. Choosing a starter never binds the site's public address.

In the full editor, open **Images and navigation** and choose **Use the Zone sidebar**.
Save to put the Zone's pages in the desktop sidebar and a separate navigation drawer on phones.
This works on an existing guide, book catalogue or game site too. Clear the option to keep the
site's pages in the header. This is the default for pages without an override.

Open **Page navigation** on an individual page to override either side independently.

| Setting | Choices |
| --- | --- |
| Navigation | Use the Zone setting, keep pages in the header, show pages in the sidebar, or include categories with those pages. |
| Contents or filters | Open as needed, or keep the page's contents or catalogue filters on the right when space permits. |

These choices travel with the document in `root.props.panels`. Omit either side to restore its
default. The [reader](../../../apps/web/src/zones/panels.ts) uses existing links and readable list
selections. A page without categories, filters or contents has no empty panel. On narrow screens
the left and right controls open independently. The site menu is always available.

The optional boolean `sidebar` travels with the [configuration](../../../packages/composition/src/zone.ts).
A missing or withheld choice uses the header. Only disclosed routes supply sidebar links.
[Web navigation](../../../apps/web/src/shell/README.md#zone-navigation) reuses those links for search.

### Extend a guide

In **Write your page**, open **Add page** and enter a path such as `01-arrival`.
The new page opens for writing. Save once for all your changes. For a linked guide,
continue in the selected writing language. The existing link on Home still points to
the same destination even if another page sorts ahead of it.

Choose the order with the paths. For example, use `01-arrival`, `02-walk` and
`03-return`. The editor, [reader navigation](reading.md#reading-a-site) and guest
check use primary paths in the same order. The limit is 16 pages including Home.
To move a page, select it and open **Page paths**. Renaming keeps the old saved
address as an alias. Keep that alias for people returning through a shared link.
[Path changes](#rename-or-remove-a-path) apply when saved.

## Duplicate a layout

`POST /v1/zones/{id}:duplicate` takes new `labels` and a supported `primaryLanguage`, with the strong
`If-Match` of the current source. In Web, choose Duplicate layout for an active entry in My Zones, then
name the new Zone. The command checks Global creation authority and locks the source in the same command
partition. It requires current Zone read authority, an active source owner account and the ordinary owner
role on the source. The source must be active and readable, with neither a write fence nor a pending purge.

The copied layout keeps the Zone-local page IDs, paths and documents using Stack, Section, Columns, Heading,
Text and Slot, plus disclosed header and sidebar settings. A withheld part of a page or any other component
makes the layout ineligible. Copies start at revision 1 with a fresh ID, private visibility, empty scope
and mounts, and ordinary creator grants. Names come from the submitted fields. Introductions, presentation
media, source grants, history and other source state stay with the source. The new Zone uses the existing
creation receipt and event, with a request digest that includes the source ID and revision.

## Name the Zone

Supply a supported `primaryLanguage` and the name in that language. Other translations
are optional. Each present name must be nonblank safe plain text of up to 80 Unicode code points.
Keep authored text across interface language or primary language changes. Selecting a new
language with no name opens a blank required field. Only nonprimary translations can be
removed. Identify each invalid field with localized text linked by `aria-describedby`,
opening its translation section when necessary.

Use `pickZoneName` over the disclosed map. Prefer the requested name, then the declared
primary. If the primary has been withheld, the public shell carries `primaryLanguage: null`.
A readable requested translation can still win. Otherwise leave the name absent. Never infer
the hidden language from another translation or the private configuration.

Include the primary language on every create and replacement, even when all eight names
are present. Choose it when copying a definition starter into a saved configuration.
An empty disclosed name map remains valid. Introductions have [separate limits](README.md#public-directory).

Before saving a site rename, show the changed names by language, including removed translations.
For a saved multilingual site, group interface languages by the name the reader resolves from the
admitted Zone. Inspecting these names leaves the interface language and authored page text unchanged.

## Web configuration interface

Read the selected configuration and current `viewerActions` independently. Kernel binds
`zone.get_configuration`, `zone.configure` and `zone.publish` to `semantic.zone` in the
request snapshot. Check the exact requested keys and native account fences. Active private
Zones still require explicit access. Deleted, purged, wholly withheld, absent and
inactive-owner resources are unavailable through this action metadata.

If the action read fails, disable writes and show its status and problem code. Preserve the
actual distinction between session loss, denial, absence and temporary failure. A readable
configuration cannot establish configure or publish permission.

Show the saved name and visibility above the draft. In the full editor, provide direct keyboard jumps
to the page selector, sources, save and visibility controls, and saved preview. Images, sidebar and header
settings open together under Pages. Keep deletion at the end. After deletion, replace all reader links
and editing actions with the Trash state, including the audience after restoration, deadline and Restore.
Read current configuration and authority again after restoration.

The common Puck editor applies the shared composition registry and appearance tokens.
Order pages by primary route. Offer released saved filters and the reader’s paged Collection
choices. Keep an unavailable selection identifiable and removable. The server selects the
compatible release when saving. The editor never submits a release pin.

### Select the content

For a book feature, search by title and choose a Work. Choose or change the optional Collection
from the public book directory, or paste its public link. Filter by the selected Work to narrow the
directory. Switching that filter starts at the first page and clears a pending choice. Cancelling leaves
the existing Collection in place. The public directory and title lookup use no private owner access.
The saved configuration keeps exact references. Expand **Identifiers** for manual correction. An
incomplete chapter pair or a repeated featured Work opens those fields for repair.

In **Edit page composition**, select a TypeList and open **List conditions**. Choose an item property
from the selected types’ released facets, then choose an exact Subject. For example, filter Games
by a distribution platform, Book works by the Light Novel form Concept, or editions by a publisher
Organization. The picker uses Search’s released target types. Only the chosen Subject ID enters the
statement. Opening the control again resolves current labels by ID. An unavailable label leaves the
selection intact for retry, replacement or removal.

Each addition requires another match alongside the existing criteria, list types and Zone sources.
Replace and Remove affect one direct, single-item condition at a time. Groups, multiple values, qualifiers
and other expressions remain in the advanced filter. A malformed expression must be corrected there
before adding a condition. Each choice is one undoable field edit. Save the configuration before
previewing it. Under **Saved lists and filters**, Edit returns to that block’s list conditions.

Add **List tabs** to offer [two to eight choices](../../../packages/composition/reads.md#list-tabs-and-work-filters)
in one place. The initial pair copies the types and conditions of the first standalone list without
a location filter and orders them by name and public Collection count. With no such list, the editor
starts with the first type shortcut. Edit each child independently, name the group and choose its
default. Readers load one child at a time. Keep geographic lists outside tabs. A book feed still
needs a separate Work-only source on this page.

The complete saved definition contains at most 16 pages including Home, 16 saved scopes and
16 distinct Collection mounts. Each document admits 65,536 canonical UTF-8 bytes, 256 nodes,
depth 8, 16 distinct reads and cost 128. Use the [shared composition registry](../../../packages/composition/README.md)
and active saved-filter vocabulary. Store the release digest on the server. A later incompatible
release makes the scope unavailable until an owner saves against a compatible release.
Recheck mount authority and revision before commit. Do not hold a Zone transaction across a
foreign checkout. A later withdrawal changes disclosure without rewriting the configuration.

### Add an event timeline

Keep Home readable as a static introduction. Open **More site settings** if needed, choose
**Add page**, enter `timeline` and select **Add event timeline**. On pages with a custom
layout, insert the same block in **Edit page composition**. Use one list per timeline page.

Choose an **Event source**. Both kinds can live on separate pages in one Zone.

- **Saved filters** takes Events matching any saved Zone filter. For a mathematics wiki,
  choose `event/all` and use **Related subjects** to require the Mathematics topic on this
  page. Future Events with that topic become eligible without manual additions.
- **One Collection** requires exactly one Collection mounted in the Zone. Choose this for a
  curated history. Only its eligible Events appear. Every reader needs access to the Collection.

Under **Time scale**, choose **Calendar dates** for historical dates or **Story timeline**
for events in a particular Work or series. For the latter, select the Work, progress unit
(episode, chapter or part) and last available number. Readers start at one. Use the unit in
which the Events record their first disclosure.

Set up to six fixed relationships from the released vocabulary. For a participant, an optional
role must belong to that participation. Topics and event kinds can include narrower Concepts
in a chosen scheme. For editorial facts and approved local terms, enter the **Editorial Context ID**.
Check reader access to that Context. These conditions narrow both sources. Readers can add
conditions but cannot remove the editor's requirements.

For example, in the full configuration sent to `POST /v1/zones` or
`PUT /v1/zones/{id}/configuration`, include this block in the page's `document.content`.
Set `configuration.scope` to `["event/all"]` and replace the example ID with the local topic.

```json
{
  "type": "EventTimeline",
  "props": {
    "id": "math-history",
    "source": "scope",
    "scope": {
      "axis": "calendar",
      "relations": [{ "property": "wdt:P921", "in": ["018f0000-0000-7000-8000-000000000001"] }]
    },
    "limit": 10
  }
}
```

Save, preview and [check a reader's timeline](reading.md#event-timelines). For working examples,
see [Mathematics](../../../apps/web/src/stories/zones/discovery/mathematics.stories.tsx) and
[A Certain Magical Index](../../../apps/web/src/stories/zones/encyclopedia/a-certain-magical-index.stories.tsx).

### Rename or remove a path

Compare the draft to saved pages by [page ID](reading.md#page-paths). Changing the primary
keeps its old saved value as an alias. Owners can remove individual aliases and promote
another to primary. Saving updates matching local Section and LinkGrid references. Use the
namespace manager for external names.

Open **Guide links** beside the page controls when local links exist. The count covers
other pages linking to the selection, including repeated occurrences. Before removing
a page, inspect the warning and cancel to repair its incoming links first. **Review
links** beside Save opens local issues. These advisories never prevent narrowing the
audience of the saved site.

Choose **From** or **To** to follow a specific page. Each menu puts the selected
editor page first. **To** includes self-links and aliases resolving to that page.
Search words across the label, path, heading and block ID. Each choice counts all
occurrences matching the other filters. An alias can also have a missing heading.
**Text changed only** compares the displayed label with the saved grid slot at the
same address and language, excluding pending path rewrites.

Open several rows to compare destinations and guest checks. Each row closes independently.
You can inspect another link while editing one. **Change link** moves the editor to that row.
Apply your edit to the draft before switching editors, changing filters or leaving the current
window of eight links. Use Up and Down across windows or Home and End for the first and last
match. Repairing an issue leaves the next match in its place when available. **Clear filters**
returns to the entire list.
[How to distinguish similar links](../../research/product-visits/linkdeskcheck.md)

Match a Section’s continuation or a LinkGrid address under this exact Zone ID.
A Section needs another page’s non-Home main path. Use the source path, label, block
ID and grid position to distinguish occurrences. **Change link** selects a primary
page and, for a grid link, optionally a heading from the reader index.

Compare **Link text** with **Destination**. Keep meaningful custom wording,
type a new label or choose **Use destination name** for a one-time copy. Grid
labels accept 1–60 plain-text characters. A plain label serves all languages.
For translated labels, only the displayed language changes. A Section’s title
belongs to its content. Repeated text helps locate other occurrences and is
never a reason to replace them together. [Why keep a different label?](../../research/product-visits/guidewords.md)

**Replace link in draft** applies one edit. A text-only change keeps the exact
address including alias, query and fragment. Cancel keeps the original. Save
separately and check again. Each new target leaves authored wording alone.

The [draft review](../../../apps/web/src/features/zones/editor/guide-links.ts) indexes
the admitted paths, aliases and reader headings once per edit across at most 16 documents.
Each has at most 256 nodes and a grid holds at most 12 links. Match exact section
and level-two heading fragments and simple heading `focus` locators. Other suffixes
can remain unconfirmed. Skip personal slots, subject routes, unrelated Zones and
external URLs. No URL is fetched for this review. An omitted saved navigation entry
cannot establish guest access. [Why check both paths and references?](../../research/product-visits/guideimpact.md)

### Save and recover

The first revision is `"1"`. Save, publish, delete, restore and withholding changes advance
it once. Use the current strong quoted decimal `ETag` as `If-Match`. The same rule applies
to the source revision when duplicating. Missing, malformed or wildcard preconditions fail
with `400 invalid_request`. A stale revision returns `412 precondition_failed`. New creation
takes no prior Zone revision. Platform hold and purge commands serialize against the latest head.

Every write needs its own quoted `Idempotency-Key`. Commit the change, grants, receipt,
session basis and outbox in one partition. Exact retries use the original operands, headers
and key. After current actor and action admission, replay returns the original response and
revision even if a new mutation would be stale. A changed request with that key returns
`422 idempotency_conflict`. A denied request cannot read back an old receipt.

Show the saved Zone name, revision and current visibility with Save and its result. When there
are several saved pages, identify them at the audience decision. Visibility applies to the entire
site even when the author is preparing a link to one page. A selection
alone changes no access. For a narrower selection, block Save until a publisher applies it or
the editor explicitly returns to the current audience. Public to unlisted removes discovery
but still allows visits by link. Either can become private. Apply the change only to the
saved version. Keep the configuration and mounts in the draft for a separate Save against the
returned revision. An editor without publish permission can save for the existing audience.
If edits need a smaller audience, ask a publisher to change it first and refresh the editor.

Unsaved edits disable saved preview and widening visibility. Save for the current audience
before explicitly widening it. Preserve local edits on failure and read the current head
before retry. If a visibility change cannot be confirmed, wait for a successful read before
offering writes. Keep independent local changes on a same-revision refresh. A changed head
or 412 requires an explicit decision. Ask before discarding changes on departure and preserve
focus on cancellation. Closing or reloading uses the browser's unsaved-changes prompt.
A changed reader or session must start a fresh authorized visit.

For text edits to an existing simple guide, [review changed pages](../../research/product-visits/guideconflict.md)
against the revision this draft started from. Compare that original with the working copy and
the newer authorized read. Identify each page by stable ID. Keep each independent change once.
If two edits match, use the saved result. If they differ on the same page, inspect both and
choose a whole page including all translations. Copy wanted text from the other version first.
**Use reviewed pages** prepares a draft against the displayed revision. It clears preview and
guest checks. Check the result in the editor before saving. A further concurrent save requires
another decision against the new base.

When another visit [appends pages](../../research/product-visits/guideappend.md) to a private
guide, open **Review pages**. Read the new paths and text alongside the earlier edits.
Cancel leaves the original draft and conflict intact. Applying carries the selected text onto
the latest private guide, including every added page exactly as saved. Inspect the result
under Selected page. Save privately when ready.

The [planner](../../../apps/web/src/features/zones/editor/guide-conflict.ts) requires unchanged
ordered IDs, paths, aliases, navigation, block structure, continuations and shared settings on
the original pages. Only the newer saved version may extend that sequence. Both reads must
be private for this exception. Check the same owner, current configure permission, exact
navigation for each page list and the complete configuration including path collisions.
For other structural changes, copy needed text, reload and edit the current guide. Reload discards
the draft. Reapplying the whole draft can remove pages created elsewhere. Show that difference
before the owner chooses. Both draft recovery paths retain a narrower audience when the new
version is more widely visible. Save separately with a fresh key.

### Preview what a reader sees

Render unsaved Heading and Text content locally without a source request. The ordinary inline
preview instead requires a clean saved draft. Pair each visible TypeList or Members block with
its read key and filter, separately from Zone-wide choices. One read can serve several blocks.
On return, select the original block when available or restore the initiating control.

The linked saved page title opens the reader in a new tab. An inline preview renders the saved content,
including admitted source windows, and its appearance inside the editor. The editor keeps its own
navigation and search scope. Show saved filters by localized name and identifier alongside mounted
Collections. When a timeline needs a saved filter, offer `event/all` first. Keep other available
filters in the expandable list until the new version is saved.
Show the saved visibility alongside the link even while a different visibility is selected. A private
link still requires access. For public and unlisted pages, a successful preview also checks that route
once without credentials. Report whether the page opened, was inaccessible or could not be confirmed.
The preview itself uses the editor’s access. Other readers can see different content. Offer public or
unlisted link copying only after a successful guest check for that saved page in this visit. Private
links are labelled separately and still require access. Editing text and switching pages clear the
displayed preview but preserve the individual guest results. Recheck after a write or reload. A
different revision withholds the outdated destination across
page selections and edits until the editor can reconcile the saved version.

Preview sends the saved route and languages to the ordinary reader. Under current credentials,
distinguish missing, denied, preparing and unavailable. Retry a preparing preview with its opaque
continuation only for the same reader, revision and route. The guest check sends no credentials,
follows no continuation and returns only its outcome and local reader locators. An unsaved path has no reader link.
Open, Copy and Share use the localized saved address without private return state, draft,
selection or cursor. Follow applies to the Zone.

### Check a whole guide

After saving a public or unlisted guide with multiple pages, choose **Check all pages as
a guest** in **Preview and share**. Compare the outcome beside each saved title and path.
The writing and full editors offer this for prose, sections, link grids and layout
blocks without scopes or mounts. Choose **Review guide links** to compare the
saved destinations with the guest document. **Review main path** selects the
primary page for a separate preview using your own access. Only an opened primary
page enables copying its guest address. An alias cannot confer that permission.

A link can fail even if every main path opened. The [guest check](../../../apps/web/src/features/zones/editor/server.ts)
uses the reader’s visible headings in this locale. Confirm the source block,
grid position and local destination on the guest page too. A link absent there
cannot earn a successful result. A plain destination needs an open path. A simple
`?focus=node`, `#section-node` or `#zone-heading-node` also needs that exact
locator. A trailing `#` means the page top. Other suffixes stay unconfirmed. A missing heading
can coexist with a heading visible to the editor. Follow a confirmed address
to open it in a separate tab with your current access. **Change link**
repairs one occurrence in the draft. Choose **View source page** for a
checked grid link. Compare its words with the destination in context.
The check can confirm reachability while guest wording
remains uncertain. The confirmed count requires both. **Guest review needed**
includes unchecked links. Filter by unavailable path, missing guest link or heading,
unconfirmed read or uncertain wording to investigate. An edit retires guest results.
Save and check again. See [the bus stop example](../../research/product-visits/zoneanchors.md).

The [editor session](../../../apps/web/src/features/zones/editor/model.ts) checks a saved page
only after Preview or Check all. Check all includes the saved primary paths and the
distinct retained aliases referenced by their local grids. It works serially through
batches of 16 while visible and online, with at most 272 paths in the configured
guide. Skip undisclosed pages and unrelated addresses. Never follow a redirect,
query, fragment or result window to discover another page.

Each path starts with one signed-in preview and at most one anonymous read. For
a genuine `202`, wait for the native delay and follow up to four preparation steps
on that same path. Keep signed-in and anonymous cursors separate. Each such step
uses at most one signed-in preview and one anonymous read for the saved page
comparison on the server. The ordinary anonymous stale-cursor restart policy can
add one fresh request. A repeated preparation cursor or exhausted allowance
does not confirm access. A service wait stops the guide pass and disables retry until
its deadline. Stop keeps completed checks and ignores late results. Continue resumes
the remaining work. Restart explicitly to recheck finished paths.

The pass keeps outcomes and locators for this visit. A guide can have 16 pages,
each with a main path and up to 16 aliases. Only primary pages supply
source occurrences. Alias reads contribute destination locators. Compare the
localized text of each locator across both reads on the server. Return only
the locator and whether its wording agrees. Editing or previewing
one page retires the link results. Writing, reloading or encountering a different
version, audience, navigation or page identity clears the pass. Refresh the saved
version before retrying a changed guide. Making the site private clears guest
checks and preserves unsaved work.

### Design references

- [GitBook publishing](https://gitbook.com/docs/publish/publish-a-docs-site) offers a visitor
  preview before launch. Its [redirects](https://gitbook.com/docs/publish/site-redirects)
  preserve old links across moves. REZICS keeps the former saved path on the same page.
  It starts private and distinguishes a local draft from a guest read of a saved address.
- [Notion Sites](https://www.notion.com/help/public-pages-and-web-publishing) publishes subpages
  by default and describes independent link access after unpublishing. REZICS shows the whole
  saved audience at publication and checks each destination separately. Removing directory
  discovery alone leaves an unlisted site accessible by link.
- [MkDocs navigation](https://www.mkdocs.org/user-guide/writing-your-docs/#configure-pages-and-navigation)
  supports inferred and explicit order. Its [navigation builder](https://github.com/mkdocs/mkdocs/blob/1.6.1/mkdocs/structure/nav.py)
  derives adjacent pages from the ordered list. REZICS reuses the saved order for review and
  page turns. A separate editable outline would introduce a second order to reconcile.

## Verify the change

Compare the [saved head](../../../services/kernel/src/zones/resource-reads.ts), fresh owner and
guest reads, then withdraw editor authority before a retry. Check both a competing edit and
an uncertain response. Include disambiguation of similar names, multilingual disclosure,
recovery of the correct owner-list page and independent source revocation. Use the
[Web acceptance cases](../../areas/web.capabilities.md#zones-as-routed-sites) for the mounted path.
