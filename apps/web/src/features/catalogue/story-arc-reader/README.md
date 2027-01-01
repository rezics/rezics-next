# Story arc reader

The ordinary Subject overview offers this public reader for `wd:Q2620972` and for works whose current
composition discloses `rezics:storyArc` slots. With an empty preview and no public total, an admitted work
offers a closed Story arcs disclosure. Opening it or returning to a statement reads one native window.
A known zero with an empty preview offers no entry. It complements the existing narrative Summary and Details;
those components retain document language, partial precision, source association and spoiler controls.
The [Subject owner](../../../../../../docs/capabilities/catalogue/book-editing.md#read-a-story-arc) owns composition;
[native relations](../../../../../../services/kernel/src/semantic/docs/relations.md) own stream meaning,
ordered slots, qualifiers, disclosure, freshness and opaque continuation.

The current immutable Release admits each direction separately. Work → arc memberships, arc ← work memberships,
other directed containment and narrative sequence stay distinct streams. Native order is retained verbatim;
positions, first/last parts and sources stay with the exact holder and statement. No date/title chronology,
transitive membership, recursive graph expansion, replacement writer or character hydration is introduced.

An arc's disclosed inverse member-work row can open one bounded `schema:character` forward window on that work,
filtered by this arc only when released `wdt:P518` filtering is admitted. Unqualified appearances never substitute
for that window. Missing configuration offers an explicit unsupported state and the existing Details path.
Within the chosen arc and stream, a caught-up empty page can follow up to three
[advancing cursors](../part-windows.ts). A return or Previous reads just its exact address.
Empty, withheld and unavailable readings remain distinct. A failed continuation retains the previous window
and retries the same address; concealment or invalidity removes it. A missing page never establishes an arc's end.
A repeated cursor, duplicate assertion or mismatched holder/statement/target/filter makes the window unavailable.
Rows without native assertions disclose no context because their spoiler qualification cannot be evaluated.

The entire assertion, title, navigation, qualifiers and sources stay behind its spoiler gate. Every successful
window replacement resets reveal consent. The narrative Summary remains the existing composition component.
All windows and controls retire on viewer/session/exposure, subject, Context, Realm, locale, settings replacement, source
observation, Query provider or lifetime replacement; late responses cannot restore them.

Decision: unresolved display preferences project the safe defaults without adopting them as prepared settings.
The first defined settings, including default-valued settings, are preparation of this same native reading.
Adopt them without replacing its lease, page, stream, cursor, eight-address page trail, failed exact-address
retry or pending request. Equal setting values remain the same observation. Once prepared, any different settings
(or a return to unresolved settings) retire the whole reading permanently, including A/B/A changes; only a fresh
source starts a new reading. Preparation never overrides another retirement reason.

Preparation immediately reprojects every retained row. Local reveal consent belongs to its spoiler level;
changing that level drops consent for assertions still above it. A newly concealed assertion loses its selection,
member window and link destination. Equal levels retain explicit reveal consent. Content which remains visible,
including a revealed member now admitted by preferences, keeps the same mounted child and native read.
Keyboard return uses the surviving visible link or current heading, and intervening focus/pointer activity
cancels that intent. Shared SpoilerBlur keeps the same visible child mounted when preferences lift the gate.
The arc checks its current reading on activation. A reader can hide a revealed row again. Hiding a work
unmounts its appearances, including any revealed character and related sources.

The arc overview leads with Works in this arc. A member work leads back through Story arcs. Other selections
use their released labels. Pair the title with a range only for a single unambiguous text value at each end.
An open, repeated or unknown endpoint keeps the original separate facts. Positions follow the supplied data.
Never reinterpret a part as an available chapter or a route to the reader. The destination work owns reading
and Contents. Public links carry a validated same-tab return to the native stream, cursor and assertion.
A character link also identifies its member work assertion and filtered appearance window. Return reads that
window again, restores focus only for a still-disclosed row and otherwise leaves the heading available.
The catalogue reader lists ordered direct arc parts separately from work memberships and P518 filters.

On a book's arc page a disclosed Character row can also open a [chapter trail](../../../books/reader/contents.md#character-trails-and-catch-up)
in that book. The trail searches the book for its own evidence. An arc appearance alone can leave
that search empty. The return keeps the work membership, filtered window and appearance assertion.

**Connection details** shows the holder, direction, remaining qualifiers and grouped references from
the current page. Open several rows independently, including rows within the character list.
Hiding a spoiler closes the details for that row.

**Characters** opens one appearance window filtered to this work and this arc. Opening another work’s
characters replaces the window and leaves the work details open. Close or Escape returns to the same
Characters control. Each accepted replacement resets the affected page’s details, disclosure and child
state even for an equal response. Changing stream closes the child immediately. Existing correction and
classification owners retain edits, ballot state, unknown-command and review recovery.

On a multipage list show all admitted rows before the page numbers. Only a single-page list can start with a
five-row preview. Connection details remain available on every page.
A numbered choice reopens that accepted address or requests the single offered continuation.
Page one clears the trail on success. Keep Start while the first page is catching up. Paging returns focus to the list heading
unless the reader has moved on. Keep alternative relations after the paging controls.

Choose one recovery for the failed read.

- An interruption retains the current page when present. Identify the failed action and keep Retry bound to
  its exact address. Ordinary navigation through earlier admitted pages remains available.
- A refused or invalid listing removes all rows and targets. Both native listing endpoints report a rejected
  cursor as HTTP 400. Open the current list asks the Subject for the available streams again, without the
  rejected cursor or stream. It preserves the exact arc filter in a member window.
- If the base read itself is refused, offer the current Subject loader or let the reader close the child.
  Unsupported definitions lead to the existing Details path. A retired reading can only reload its Subject.

Keyboard opening focuses the child only while the original opener still has focus; pointer opening and read
settlement do not move focus. Close checks the original child lease before changing selection or restoring its
current opener. Hiding its spoiler gate retires that child. Removed current content can fall back to the current
heading only while focus remains unclaimed. Tab-return intent is cancelled by intervening focus/pointer activity.
The cache observer records authority changes in-stack and publishes to React after that stack.
The address lease fences equal-success session,
exposure, source, prepared-settings, Context, Realm, locale and page-departure replacements. Retired readings offer a fresh
Subject load; they cannot be revived by Retry or a matching payload.

## Cost

Each deliberate first/next/previous/retry/restart/stream read costs one exact Subject read, the existing active-definition
and immutable Release pair, and at most one relations/links page. Opening a member's appearances repeats this plan
for that exact work and arc filter. There are no per-row reads, target hydration, polling, prefetch, writes or
session/exposure reads. Display preparation adds no native or preference requests, hydration or retained history/payload.
At most one request per window is pending. One outer and one optional member window are
retained, each with at most 20 rows, 128 KiB per native row and a 2,686,976-byte page cap; Subject input is capped
at 4 MiB. Definitions retain the existing 4 MiB/1,024-Type/4,096-property limits and at most 64 streams. Cursors
retain at most 4,096 UTF-16 units. Old windows replace rather than accumulate. Each window also retains at most eight prior bounded addresses,
evicting oldest first, plus one accepted and one pending address. Addresses carry only Subject/Context UUIDs,
an optional arc UUID, one stream key (at most 256 UTF-16 units) and one cursor (at most 4,096 UTF-16 units).
The two trails therefore retain at most 16 address records (about 142 KiB of UTF-16 string contents at the caps,
plus object overhead); no prior row bodies, source objects or reveal consent are cached. Admission temporarily serializes
input; normalized JS objects and transport overhead add to these serialized bounds. Projection and rendering
are O(admitted bytes + rows), independent of total arc size.

The routed Manga visit follows The Observatory Line to an exact volume or character and back in the same tab.
Recovery stories split those volumes into two native-shaped pages and interrupt the first continuation once.
The isolated reader exercises independent spoiler gates and missing configuration. These are synthetic reads.
Focused tests use generated native client seams and mounted keyboard, spoiler and retirement journeys.

Preparation regressions extend `story-arc-reader-view.test.tsx` (first default/non-default settings, equal observations,
visible child identity, concealment, keyboard return, pending continuation and later A/B/A retirement) and
`story-arc-reader-recovery.test.tsx` (eight-address page, exact failed Retry, retained selection and pending child).
Existing replacement, withheld/invalid, stream and departure assertions remain in place.
