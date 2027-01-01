# Realm catalogue entry

The [Search owner](../search/README.md) retains authority over Search controls. This guide owns the community handoff implemented by
`RealmCatalogueCurrent`, `RealmCatalogueNavigation` and `realm-catalogue-entry` in the default
`RealmPage` composition used for both named and UUID Realm routes.

## A community visit

Home takes the catalogue choice from the current Realm head. A null Context leaves discussions,
membership, Realm following, About, Discussion filters and admitted Polls available under their own rules. Neither
address mounts scoped Search, its header preset, the reading preview, Publications or Catalogue types.
A direct catalogue link explains the missing configuration. Managers can open Settings with the
same public return address. An empty shelf alone says nothing about configuration.

Complete catalogue has one Browse all works link to Search. On Catalogue the shared top bar
opens the current Realm search with its readable name and Avatar. Both public addresses use
[contextual links](realm-page-lifetime.md#public-page-composition) to open Catalogue, Catalogue types and
Publications. The embedded page retains in-page section links and independent shelf positions.
The publication shelf retains its own editorial order and continuation. Search owns the full catalogue
and available rating options. Its embedded view uses the current Realm identity, released facets and
a single 20-row window.

On Main, Browse opens the localized Search page with the current Realm resource filter. The admitted home may
supply the [standard search preset](../search/header.md#page-presets) alongside that scope. Search owns the draft,
submitted address, conditions, facets, rating controls and recovery. Browse and header submission leave the
original history entry intact. Browser Back restores the Realm view, shelf cursor and section anchor.
An empty scoped query opens all matching works. Native Search checks reader access when executing the
query, including for verified anonymous readers.

On a [dedicated Realms site](../../docs/public-pages.md#product-addresses), Search belongs to another site.
With a current reader and [both Search gates](../search/advanced-admission.ts), Browse opens the Works heading
in a fresh local Catalogue visit. The header submits to the same named or UUID Realm with `view=catalogue`.
Its form keeps the complete membership filter. The tab stays outside the suggestion criteria. Applying a
filter keeps Catalogue open. If admission closes, Browse reports unavailability and the header keeps the
scope visible with submission disabled. Removing the scope explicitly starts a general search.

Subject links from scoped Search carry a bounded same-locale return through the existing
Subject `via` field. Browser Back retains the full visit when the return cannot be admitted.

Opening a subject from catalogue results retains the exact query, filter, facets, cursor and rating
selection in its Search return. The Subject Connections action restores the originating results.
Invalid, non-Realm, cross-locale, private or oversized Search URLs do not become in-page returns.

## Realm poll discovery

Polls appears with current `thread.list_polls` admission and uses the same Realm view on the Realm and canonical
Realm routes. The status and continuation use `pollStatus` and `pollCursor`. Opening a result lands at the existing
Thread poll. The Thread offers a return only when its current Board belongs to the directory Realm and the reader
retains the platform grant. That return restores the exact status and cursor. Catalogue Search uses its own return
allowlist and cursor.

## Realm discussions and categories

On Home and Catalogue types the heading of every current discussion preview links to
`/realms/{id}/discussions` in the same locale. The adjacent order menu opens that full list in the chosen
order even when the preview fits. The preview keeps its recent snapshot and disclosed pins. A complete, empty public home
can still suggest Catalogue types when the Realm has a catalogue. An unavailable preview makes no claim about the list.

The discussion page waits for the browser reader. It reads the active Realm identity and
`/v1/publication-places/{id}/threads?kind=discussion` with the same credential. A signed-in request must
match the prepared session subject. A guest uses anonymous reads. Global, a different Realm, a different
kind or a mismatched opening cannot supply a row. The page checks all rows before deduplicating pins and
makes at most one additional batch request for author identities. The first page admits up to five pins
and each window admits up to twenty ordinary discussions. The route retains only the current window.

Newest is the default. Hot, Latest visible activity and Oldest use native order. The Web selection
`sort=active` requests `sort=recent` on the publication-place API. The
[shared discussion filters](../threads/navigation.md#publication-reading-and-return) apply to this Realm alone.
Changing the order or filters resets the opaque cursor. A sparse window offers the next page and an expired
cursor requires an explicit restart with the same criteria. Reader replacement, departure and locale changes
retire the old result. The Thread breadcrumb can return to the same list window and row. Browser Back restores
focus to the admitted opener or the list heading if the opener has disappeared. A reader change or a new focus
choice cancels restoration.

A configured Realm offers **Catalogue types** from Home and its discussions. The directory at
`?view=categories` gives each category a purpose and up to three different names from the current Home
publication window. It makes no shelf reads. A missing example says nothing about how many entries
the category holds. The [native category contract](../../../../services/kernel/src/community/docs/publications.md#realm-home-publication-shelf)
determines which published entries belong here.

- **Characters** groups fictional characters. **Works** includes books, films, games and other released
  subtypes of CreativeWork. **Concepts** groups encyclopedia entries about ideas and topics.
- Each category opens its own [shelf](realm-page-lifetime.md#selected-shelf-return). Following requires
  the identity on that category's current response. A sparse window can still offer a continuation.
  The All categories link reopens the directory. Browser Back can restore the exact category link.
- A row opens the Subject discussion in this Realm. Open entry goes to the corresponding encyclopedia page
  in the same Realm. Both returns preserve the category, the native cursor that supplied this Subject and
  the row. Cover disclosure remains independent of navigation. Selecting a Concept here leaves discussion
  classification unchanged.
- Find an entry by its displayed title on the loaded shelf. A jump keeps the list, the next page and other
  same-name entries available. Copy link shares only the Realm path, category and heading. A visitor who
  opens the link reads the first page under their own access.

**Latest in this Realm** stays alongside the directory or the selected category and follows it on a
narrow screen. It uses the independent Home preview, including disclosed reply counts. An empty, expired
or unavailable category leaves those discussions usable. Neither list hydrates individual rows.

## Reading an entry with its community

The shelf uses the disclosed summary description to distinguish repeated titles. **Open entry**
binds the row to the current Realm ID before leaving its named address. The discussion link keeps
its own destination. Neither the place where a post appears nor the return link determines a fact.

On the Subject and in Sources, show a community name and any active address only from the
[current selected page](../../../../docs/capabilities/catalogue/context.md). The current statement supplies
its selection, language and references. A suppression can name a disclosed field without showing
the hidden text. A missing statement cannot establish inheritance. **Check source** points at that
value on a fresh Sources read. If it changed, the old locator cannot select another value.
The exact synopsis and citation actions retain their separate Global admission.

From the site reading of a work, **Compare community readings** opens the existing directory of
communities that adopted this Subject. Only this visit adds a shortcut to each Works shelf.
The destination must supply its own row. The [shelf return](realm-page-lifetime.md#selected-shelf-return)
retains the first shelf independently of the new community. A denied read offers a voluntary
site visit without naming a community or asserting why access changed.

## Linked discussion Subjects

**Discussion filters** opens `?view=classification` on either localized Realm address, with or
without a Realm catalogue. [Choose one audience](realm-community/classification-visit.ts) for
the entire visit. Prefer the private operation when admitted. Linked subjects require
`realm.discussion_subjects` and Realm classifications require `realm.discussion_classifications`.
A protected Realm requires a current signed-in visitor with private admission and access to that
Realm. Show the filters only to that visitor. A saved position belongs to the operation that read
its window. Keep a protected selection out of the composer and management return links until
the directory confirms the current read. In public Realms, the independent
[public opening](../../../../services/kernel/src/content/realm-discussions-contract.md#read-a-shared-discussion-link)
admits read-only browsing for a guest or a signed-in reader without that private operation.
Keep that visitor's actual credential. A refused read never falls back to another audience.
Reader replacement, locale changes, expired admission and denial retire the visible window.

**Linked subjects** groups current opening references by their exact type. A link indicates
what the author referenced. It provides no management confirmation. Pick a type to list its
values. For example, `?view=classification&type=schema%3ABook` lists books. Adding
`&subject=<uuid>` opens one book’s discussions. The Subject link opens the original record.
Copy link shares the Realm, type and Subject without private cursors or page filters. Recipients
start on the first page with their own access.

The directory shows up to six types or values in native order. Counts describe at least the
displayed number of current discussions. The selected list shows up to twelve discussions,
beside the directory on wide screens and above it on phones. Order by title applies to this
page only, with missing titles last and ties in native order. The shared header filters names
or selected discussion titles on the current page. Only **Find subjects across REZICS** sends
the phrase to global suggestions. Keep matching types and omit results already shown. Choosing
a suggestion asks this Realm for evidence. An unconfirmed match supplies no label, Subject link,
follow action or copy action in the discussion pane.

- Switching Subjects keeps `directoryCursor` and clears the discussion position and title filter.
  Choosing the active row focuses its heading. Back to subjects keeps this directory page.
  All types clears the selection. Browser Back restores the exact history entry and opener
  after reauthorization, including the local filter and title order. Suggestions are never replayed.
- Directory paging preserves `subject` and `threadCursor`. Discussion paging preserves the directory.
  Each list numbers its own retained positions and offers continuation even on an empty window.
  A direct cursor without a known page number keeps First and any visited previous address.
  A sparse selection can advance before a name is available. Incomplete coverage offers retry.
  Restart clears both cursors and preserves valid selection coordinates.
- The separate Realm catalogue retains its own search and return address. A hidden catalogue
  cannot take over the discussion directory's search field.

## Browse discussion fields

Choose **Browse fields** from Linked subjects or Realm classifications. On either localized
Realm path, `?view=classification&source=fields` opens the available fields. Add
`&field=<uuid>` for one field. The sidebar heading opens that same field. **Copy link**
keeps the path and directory selection. Each recipient opens it with their own access.

The [directory](realm-community/field-directory.tsx) requests only `fieldsOnly=yes` through
the same audience as the managed list. Show only fields with at least one complete visible
path. A missing or retired field offers an explicit return to the list. Reject repeated keys,
result filters and cursors on these addresses. A field can be the return from writing a
discussion. It supplies no initial option or Subject.

Show at most three examples per field from the disclosed paths. Use the shared header to
search field names, displayed paths and instructions across the complete directory or within
one field. Group cross-field matches by their field, including the approval explanation.
Read no other page and make no Thread request while searching. Keep the phrase in this
reader's history entry. The choice opens a fresh first result page
for that exact option. **Include child options** starts a separate search from a parent
with visible children. In an approval field the results require a confirmed opening link.
Offer **No value** only for a completely disclosed field. Public reads must additionally
supply `canFilterEmpty`. A missing path or an incomplete result list cannot establish absence.
Back rechecks access and returns focus to the original choice when it is still available.

## Realm classifications

Choose **Realm classifications** for fields the community manages. The
[address](realm-community/managed-address.ts) sets `view=classification&source=managed`.
Direct links select one option. The filter dialog combines options and offers a current
Subject filter. `filters` contains option IDs. `match=any` switches their intersection to a
union. `descendants=yes` includes child choices. `subject` carries one original opening
Subject and `emptyFieldId` identifies a fully disclosed field. Both remain required across
a union. `questionsOnly=yes` and the configured place's `answerStatus` are independent.
The sort menu offers publication order in either direction and latest visible activity with `sort=active`.
The Reply status control can select no visible replies, visible replies without a visible answer or an exact
accepted answer. Choose Questions only separately. A Realm can enable
[answer selection](realm-management/README.md#accepted-answers) and use these controls without any fields.
[Content resolves activity and incomplete observations](../../../../services/kernel/src/content/discussions-contract.md#visible-discussion-activity).

A row's latest reply time links to that visitor's current reply. The answered marker opens the selected
revision. Signed-in readers can check their explicit unread boundary without moving it. Follow the next
page even when the current window is empty. The Thread breadcrumb restores the private selection, cursor
and disclosed discussion row. A missing row returns focus to the results heading.

**Other questions in this list** reads the same filtered window from an open question. Page links open the full
list while keeping the Subject, answer filters and sort order. Only an admitted continuation carries its page
position to the matching directory. A direct cursor supplies no rank.

A submitted `query` matches a [literal phrase](../../../../services/kernel/src/content/managed-search.md)
in a visible title or opening. [Search replies](../../../../services/kernel/src/content/managed-search.md#search-replies-privately)
covers the full selection with a separate private phrase. Results open the reply in context or its
matched revision. The Thread return preserves the original list position and filters.
See [selection semantics](../../../../services/kernel/src/content/realm-discussions-contract.md#combine-filters).

The [list](realm-community/managed-discussions.tsx) shows the current filters above the
results, with a field directory beside them on wide screens and below them on narrow screens.
Show an option's local instructions in the directory, filter dialog and filing controls.
Repeat them for a single active choice above the results so a narrow screen does not
require a trip to the footer. Keep each row and removable chip short.
Choosing a directory option or following an unselected label in a result replaces its
own field, including a request for no value there. It keeps the opening Subject, text and
other conditions. Only an approval carries a manager's confirmation of the opening link. Use the dialog to
combine multiple options in one field. A dialog change stays local until applied. Changing criteria or
order starts on the first page. Keep the private cursor only on an admitted return to the
same scope. A shared address or sign-in destination carries the selection without a position.
An invalid address cannot broaden to all discussions. When coverage is incomplete, offer a
new observation. A sparse window can have another page. A failed read can still offer
an admitted visitor the other directory. Only carry a linked Subject back to the linked
directory when the managed read disclosed its type. Hide that switch on a denied visit.

On a Thread, public labels require the same opening revision. They link back to a single
filter without granting editorial access. The private view can additionally offer
**Edit classification** when `realm.discussion_classifications_set` and the current Thread
both allow it. A current participant can file their own opening. A
[delegate](../accounts/resource-access/README.md#delegate-discussion-filing) can also
file other participants' openings in that Realm. Both preserve reserved choices and
Subject approvals. Only a manager can change them.

Use the private read's `filingAs` capacity for the complete replacement. On a revision
conflict, read the current assignment automatically. Apply only the local additions and
removals to the proposed selection, preserving intervening changes to other choices.
Check the current rules and capacity before showing it. A changed proposal needs a
new Save. If the two selections cannot coexist, show the current choices for correction.
A definitive refusal discards the command and requires a new read.
On an uncertain response, check once for a later admitted assignment with exactly
the requested choices. A match establishes the current state. Otherwise retain the
exact original command for retry under the same capacity. If that capacity changes, discard the draft and any retry. A former manager
who can still file as author or delegate can start a new decision.
The [field editor](realm-management/discussion-fields/README.md)
manages the policy separately. Posting uses the destination's own form even when the private
directory is unavailable.

## Saved discussion views

In the private directory, combine **Bugs**, a tag and a Subject linked in the opening post.
Choose **Saved views** beside the heading, check **Current filters** and enter a private name.
The [dialog](realm-community/discussion-views.tsx) uses the applied selection and sort order.
It never sends a cursor, unsubmitted filters or a private reply search. Opening the name starts a
fresh directory read. The ordinary selection link carries no private name, view ID or subscription.

Suppose **Bugs** has a single child, **Translation**. After the manager moves that child,
an existing selection of **Bugs** with **Include child options** keeps the switch checked.
Changing just **Questions only** preserves the choice for future children. Clear the switch
or remove the parent to narrow the view. If the Realm turns answer acceptance off, a saved
accepted-answer filter needs a new selection. An empty list would incorrectly suggest that
the old question was still being asked.

To revise the view, apply the desired filters, choose **Update view** on its row and confirm the
name and replacement. Each save leaves the view unsubscribed. **Subscribe** enrolls that view
for the first match on each new Thread. **Unsubscribe** keeps the saved view. Neither changes your
account's notification settings.

If you subscribe while saved view notifications are off, the dialog confirms **Subscribed**.
The view stays subscribed and matches do not reach your Inbox through that
subscription. Choose **Notification settings** in the dialog to check the
[account switch](../settings/notification-target.ts) for all subscribed views. Switching it on
allows future matches. It does not replay earlier refusals.

Every valid saved selection supports subscriptions. For example, choose **Bugs**, an edition
linked in the opening post, **Questions only** and **No visible replies**. An opening has to
meet all four conditions. Choose **No visible accepted answer** instead to include questions
with visible replies that have no visible accepted answer. Sort order controls reading only.

Only Threads published after the subscription starts can qualify. A Thread can match at
publication. In the next 180 days, a reply, approval or accepted answer can trigger its first match.
The [native matcher](../../../../services/kernel/src/content/discussion-views.md#new-publication-alerts)
checks the complete selection under the recipient's current access. A Thread can generate at
most one saved view notification across all the reader's subscriptions. The notice opens the
Thread and leaves the reader's private view name and filters out of the Inbox.
[Discussion notifications](../threads/board-watch.md) remains an independent place watch.

The [account request](realm-community/discussion-view-transport.ts) reads up to 20 private views on
open. The directory shows only this Realm. Settings → Watches → Saved views covers all Realms.
A reader can still unsubscribe and remove a view after losing directory access. Confirm removal first.
An uncertain command keeps its exact operands and key across dialog dismissal in the same visit.
Retry it or check current state. A successful command rereads the inventory and shows the affected
view first. A later change or a conflicting revision requires a new decision.

## Rating meaning and unavailable actions

The Realm resource filter controls which works belong in the results. `ratingPopulation` independently
controls whose native ratings supply meaning, and `sort=rating` alone never adds membership. The
installed Search owner validates the chosen population and owns preparation, refusal and generation
change. This region supplies neither a numerical population nor a readiness badge. A Realm's
existence and the viewer's membership are not rating admission.

Browse selects membership alone. The separate [Top rated by this Realm](../search/rating-population.md)
action selects the rating population alone. On the Realms site, Home marks that action, My contributions
and the Realm galleries unavailable when their destination would discard the selection. Each label still
requires its original admission. The embedded catalogue cannot supply a ranking across the whole site.

An absent or unreadable Realm supplies no catalogue destination. The catalogue region can remain
visible without an action when an existing Realm has a malformed identity, a hidden presentation,
an orphaned owner or a withdrawn admission. A protected read without a ready signed-in reader cannot
render a catalogue destination, including during server rendering.

## Currentness and cost

The [Realm page lifetime](realm-page-lifetime.md) owns current-source admission, actual reader
origin, route aborts and query/session observations. Its private first-render and unobserved
credential-generation limitations remain unchanged. This navigation adds no authority token or
serialized private state and does not attempt to replace that host.

`RealmCatalogueCurrent` additionally gives the entry one local mount per page read, Realm reference,
pathname, locale, session tuple and availability state. Search cursor changes keep that mount and its prior row
window while the next read is pending or fails. Facets and counts require the new response's aggregate proof.
A replacement retires the old event source during
render, before successor controls appear. Unmount disconnects it. Links and the registered search actions
check that source and the host's current admission before acting. Removed or orphaned destinations release
the old scope and draft even if historical shelves remain readable. A subsequent current read may register
its own preset. Publication, claim, follow, membership and management lifetimes retain their own owners.

Local claim-read and container-restriction notifications advance a navigation revision before
scheduling their existing React state updates. Previous handlers compare that revision immediately,
so a late event is refused even before the replacement render commits. A successor render creates
a fresh entry source from the newly admitted state rather than reviving the previous draft.

The shared header accepts up to 512 UTF-8 bytes for the native Realm query. The catalogue entry supplies
the current Realm for the closed `{realm:{id}}` predicate. Search applies its existing query limit and explicit scope-removal behavior.

Encoding and validation are O(Q), with Q at most 512 UTF-8 bytes, and source identity is O(1).
The navigation reuses the current operation exposure and router. It retains no result page and makes no
additional page, row, population or command request.
It does not iterate publications. Existing twelve-publication windows and separate board limits and
native continuations remain unchanged.

The Search handoff performs no reads. Its source URL is at most 2,048 characters and is checked
against the installed Search schema and Realm scope before it is carried into a Subject link. Link
construction is bounded by the current URL length; returning reuses the existing `via` sanitizer
and restores the results anchor on the Search or embedded Catalogue page with the preserved query bytes.
Canonical Realm address redirects carry the query and raw fragment. Embedded Search uses its own cursor
beside the shelf cursor. Subject returns accept canonical Realm addresses with a Realm predicate.

The focused entry and navigation tests cover parser admission, the shared header and browse links, browser return,
replacement fencing, limits and supplied 1/6/12 publication windows. Focused Realm, scoped-reader and
recovery regressions pin the committed 20-row window, concealment and reader restart; no extra stories. Connected Storybook examples use
the production page and existing recorded native sources at phone390/desktop1280 in light/dark,
plus long labels and unavailable/query states. Their play assertions are authored; browser rendering,
visual inspection and frozen acceptance belong to the integration controller under this attempt's
verification policy. No new native capture or native evidence is claimed by those stories.
