# Read a work or a recording using its released fields

[Subject pages](README.md)

Use the same Subject route and its released profile. Missing specialized data
leaves the ordinary public reader available. [Overview](overview.md) governs
shared controls. A specialized reader still needs the admitted evidence for
every relation, credit and release.

## Work tag reading

The [catalogue reader](../catalogue/work-tag-reading/README.md) owns projection and paging. The Subject slot
passes its admitted read and matching release. A tag name opens the original Concept with the statement's
property and supported spoiler qualifiers. The Concept visit owns source inspection and membership filters.
Use the same slot in standalone examples and on the composed page.

A local return preserves the validated Subject address, including its locale, Realm, view, node and opaque cursor.
The fragment names a statement, property and spoiler preference. Restore the tag link on the relevant page only
if the current read still supplies that assertion at the same preference. A lost target restarts at the section
heading. Replacing the read or changing preferences cannot replay an already consumed return.

## Manga reading

Present only released Manga part semantics through the ordinary Subject and existing contents/edition views;
use generic facts/relations when a specialized chapter structure is unsupported. No new chapter
type/property/profile is adopted by this interface.

The Manga reader is a public projection of the current composed Subject page. It groups admitted membership
and edition rows by their native relation property, direction and statement identity, keeps source order,
and links to exact disclosed subject IDs. Partial dates stay with the existing generic Subject fact and
heading readers; relation summaries do not supply dates. The existing contents/edition views own their
bounded windows and continuation. A current `via` address preserves the same localized subject, context,
view and opaque window on a deliberate part visit. Public relation counts remain separate from private
progress, copy ownership and parent state.

The existing generic facts, contents, editions and Relations readers remain reachable when specialized
chapter configuration is unavailable. The reader does not infer a parent from a title or a row position,
request each target, or read private session state for public presentation. Existing Manga correction and
configured Library controls keep their owners.

## Recording reader

On a Subject page, keep recording values, credit qualifiers and related destinations in reading order.
Use the shared credit labels, show the role first and keep a distinct credited name. Preserve the order
that distinguishes repeated credits. Album and edition entries use their own disclosed role targets.
An unavailable label carries no link. Keep native wording and order available in the recording inspector.
Use the [shared Sources section](../../../../../docs/capabilities/catalogue/sources.md#selected-fact-sources) for notes,
evidence and verification. A return to a recording statement locates its row without opening an inspector.

In the standalone Recording reader, keep one inspector immediately after the selected statement’s Evidence
control in Details, Contributions or Associations, following the shared
[local detail and focus rule](../../../../../packages/ui/src/components/list-presentation.mdx#member-reading).
Opening preserves focus and viewport; the next Tab reaches Close before the supplied actions. Close and unhandled
Escape return to the captured live opener with `preventScroll`. Replacement and unmount retire obsolete focus.

The ordinary Subject overview may mount the Recording reader only for `schema:MusicRecording`. It reads the exact
immutable release named by the current Subject read, and uses only that type's admitted properties and each
relation property's admitted qualifiers. Property labels and direction come from that release; relation targets
remain the exact disclosed Subject ids from the current read. Credit-group properties keep each statement's own
role, time, order and other admitted qualifier values. Work, album and release identities stay separate Subject
destinations.

If the exact release has no Recording definition, the overview gives an unsupported state and keeps Details and the
existing facts/correction controls available. A missing or mismatched release gives an unavailable state. The reader
does not infer predicates or hydrate private or historical evidence. A bounded association page links to the ordinary
Relations view, and a validated single-hop `via` address provides the return to the source page.

Recording rows use the shared reading date at its supplied precision. Inspecting a fact keeps the full calendar
and precision alongside the statement-specific value explanation. The bounded window notice and the final
navigation share one Relations destination.

Selection names an immutable statement id, independently of equal scalar values or repeated target Subject ids.
Evidence always comes from the current visit. Correction and related destinations carry that exact statement's
current localized address, retaining the admitted context and single-hop return intent. A deliberate return selects
the same current statement in place; it locates the statement only while focus is otherwise unowned. A removed
statement offers restart after admission succeeds. Pending, failed and unsupported reads retain no evidence body.
The first successful session lookup prepares the existing public reading without discarding its immutable release
or rereading it. Subsequent session, credential, locale and source replacements retire the old selection without
replaying its locator.

Use a keyboard and pointer to exercise repeated credits, Close and Escape,
correction and exact return. Recheck unavailable definitions and release recovery
before treating an example as a usable page.

### Recording cost

- **Reads:** One installed `definitions.releases` operation for the Subject read's exact immutable release. The
  existing Subject page read supplies facts, qualified values and disclosed relation targets. The separate
  [music reader](../catalogue/album-track-reader/README.md) reads one bounded inverse page to show which
  albums and editions list this recording. The player loads audio only on request.
- **Rendering:** The reader visits only the current Subject statements whose property ids appear on the admitted
  Recording type. It retains no source registry, private state, historical snapshot or local continuation. An
  incomplete native relation window links to the ordinary Relations view without refill or cursor rewriting.
- **Return:** Only the route's validated same-locale single-hop `via` address is retained in page props and propagated
  to Recording relation destinations and finite-view links. Invalid, nested or cross-locale addresses are omitted by
  the existing return-address validator.

## Work characters

The [overview](work-character-preview.tsx) gives up to six appearances from the installed forward
`schema:character` preview. Open a character by portrait or name, or the complete directory by its heading.
The directory remains reachable when all the characters fit in the preview. An inverse list of roles
on a performer's page has a different purpose. See the [public reference review](../../../../../ref/web/work-characters.md).

The [directory](character-directory/view.tsx) keeps each admitted appearance statement. The imported
`wdt:P3831` labels `main`, `primary`, `side` and `appears` correspond to protagonists, main characters,
side characters and appearances. Keep the source order within each group. Other roles keep their
released names and destinations. A work with no named roles needs no group headings. Missing portraits
leave room for text. Distinguish namesakes using only disclosed rows of this page.

On supported books, editions and series the disclosed row starts a [chapter trail](../../books/reader/contents.md#character-trails-and-catch-up)
in this work. A level-zero appearance on a direct chapter holder can also start **Catch me up**.
Both links return to the selected appearance and page. Chapter search checks the work's chapter
assertions independently of the cast and its character profile.

Read the portrait, names, performance, short biography, physical facts, aliases, traits and family
links together. A recurring birthday shows month and day. A profile's stated age and an appearance's
recorded age in years have different labels. A compact list keeps identity and performances together.
On longer pages search this window by names, performers or values of disclosed facts. A compact result
keeps its matching fact. Changing the spoiler choice or advancing to a new page clears the query.
Advancing in place keeps the selected layout and spoiler preference. Never derive the displayed total
from a higher disclosure level. Use the prepared reader preference on entry. Malformed spoiler levels
stay hidden. The signed-in reader's initial preference read settles before the page offers spoiler
choices or release filters.

The [projection](character-directory/model.ts) joins only native cast statements on this work and
Context with an explicit `wdt:P453` that matches a character on this page. Preserve the actor or voice
role, language, part and credited name. Where both sides specify parts, they must overlap. Apply each
performance's spoiler level independently of the appearance. The work preview can be incomplete,
especially for a large cast. When the work has a cast and offers Credits, link to its voice or acting
stream beside the directory heading. Credits owns its own continuation. Never infer a performance
from a different adaptation, release language or character profile.

The [loader](character-directory/read.ts) uses the admitted overview in the Subject and Zone. It
reads at most 24 distinct character profiles from one native page, with six concurrent slots and
a shared 2.4 second deadline. Each profile has at most 1.2 seconds. A continuation without a work
can spend one slot and up to 900 ms rereading it in the same Context. An unavailable profile leaves
the appearance usable. Keep the selected facts and a statement-bound document excerpt with inline
spoilers removed. The character's own Subject route holds its full reading. Native visits use no
external character service.

RelationStream owns paging, retry, stale visits and Context changes. Characters, performers and linked
facts open in the same tab. Keep the native page, exact appearance and optional performer and credit
statement in the [return address](../../../../../docs/capabilities/catalogue/connections.md#return-to-a-works-characters). Restore
focus only while the same destination remains visible. A fresh visit starts from reader preferences.

The attributed Ever17 Storybook recording preserves the 8, 10 and 16 visible character records at
the three source preferences. See [fixture provenance](../../stories/support/vndb/README.md) for
the database metadata and locally written descriptions.

## Inspect complete routed examples

[Storybook](../../../../../docs/design/detail-page-story-acceptance.md#routed-subject-examples)
uses synthetic examples. Verify actual native admission and visual behavior separately.

### Routed Anime reading

`Subjects/Screen Works/Film and TV` uses the actual `PageStory` route tree and the installed Subject shell and presentation profile.
The canonical synthetic production is shared by the page composer, Screen profile and inverse membership reader;
seasons and episodes keep their own identities, assertions, references, position strings and private Library state.
The main entry is a stable page with manual tabs. Contents, Characters, Credits, Relations, Reviews, Discussion,
Lists and Details use their released read plans; they do not substitute a bespoke Anime renderer. Each related
identity and community thread resolves through the same transport. One-hop Episode return retains the exact Season
window, selection and Context; the installed visit controller owns focus, receipts, currentness and continuation.

The first season spans a 20-row native window and a two-row continuation. The second has six episodes. The third
has only a title and Series membership: missing cover, dates, staff and episode population stay unknown. Series,
Season and Episode dates and duration retain released precision and units. Spoiler-qualified appearances stay gated.
Private member progress remains an independent scalar session in the existing Library destination; three episodes
of progress neither names completed episodes nor changes parent state. Synthetic Season inverse assertions illustrate
the installed read seam and do not establish native Season creation or membership write admission.

### Routed Game reading

The Game showcase uses the same generated `PageStory` route tree and provider boundary. `game-overview.ts` admits
the planned inverse release window through the game work component.
An unavailable release section retains work facts and its exact retry address, while withheld admission removes both.
Its independent synthetic fixture family supplies every internal catalogue destination and exact release return.
