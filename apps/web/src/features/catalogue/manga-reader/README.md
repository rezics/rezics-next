# Manga part reader

The ordinary Subject remains the identity for each Manga series, volume and disclosed part. The reader presents only
current composition rows whose relation definitions admit membership or edition meaning. It preserves the native
statement association, direction, source order, disclosed labels and qualifiers. Partial dates stay with the generic
Subject facts and heading because relation summaries do not supply them. Each link uses the exact target Subject ID.
The shared catalogue Contents reader admits direct chapter memberships on a Comic Series and on each
Publication Volume. A chapter can occur in both orders with independent positions and one Subject identity.
Switching to that volume from the chapter selects its own order. A serialization-only special needs no volume.
Hosted reading has its own tab and is optional for every catalogue chapter.

The existing `pages:read` composition supplies the Subject and bounded relation rows. The initial projection adds no part lookup,
definition fetch, progress overlay, write or private session read. `WORK_PARTS_PAGE_CAP` bounds rows at twenty. The
current return address carries the locale, selected Realm, view, node and opaque cursor; no previous windows or
whole-work membership set are retained. A source, release, locale, context, viewer, selected view or page-window
replacement retires the captured visit and offers an explicit current-page recovery link.

## Series and published volumes

Comic Series and Publication Volume use the Book overview and its shared work actions. The volume jump appears
only for a disclosed group of inverse published volumes. It selects Overview and moves focus to that group, even
from another inline tab. Show the entire admitted overview window in source order. A cover and caption open the
exact volume. The shared Cover handles admitted art, suitability and title fallbacks. A caption can omit the
literal series name before a separator. Keep the full accessible name and keep the order qualifier visible when
the caption does not already give its number. Never derive identity or progress from the title, order or index.

The information button opens the occurrence evidence on demand. A same-Realm series opener that identifies
the current volume supplies one Back to the series link in the lead. Read still selects the volume's own chapter
or checkpoint. Exit returns to that same series occurrence in one hop. A standalone volume keeps its ordinary
work return and any disclosed parents. Contents keeps its separate chapter disclosures and opaque continuations.

## After the anime

Open **After the anime** on a series or volume Overview. A reader can take a direct route or read
selected chapters first. For example, pick a serial-only extra, then choose a collected volume and its
own starting chapter. Changing the picker leaves the earlier choices in their original editions.
For a manual choice beyond the series preview, open that volume’s Overview.

### Find the source chapter

The [comparison study](../../../../../../docs/research/product-visits/adaptation.md) follows a
season that moves backwards in the source. Offer labelled, disclosed screen targets of the
[other-medium relationship](../../../../../../packages/definitions/catalogue/core.yaml).
This symmetric link alone establishes no direction. Use the selected series or season's
current inverse `schema:isPartOf` statements. A membership position identifies a place in
that parent. Show the selected episode's own numeric `schema:episodeNumber` separately.
Never manufacture numbers from list order.

For the selected episode or film, [read a window](adaptation-read.ts) of forward
[`rezics:featuresWork` statements](../../../../../../packages/definitions/catalogue/parts.yaml).
Show each non-deprecated use of an exact Chapter with one explicit `rezics:workUse` of
`adaptation` and a web citation on the statement. Keep each assertion separately selectable.
Leave part-specific and version-constrained uses to the source record. A numeric chapter
locator can label the choice. It cannot identify a chapter in another publication.
Missing evidence, an empty window and a failed read permit manual planning. None proves
an anime-original installment, a skipped chapter or a chapter adapted in full.

[Compare publications](episode-comparison.tsx) through the selected Chapter's inverse placements,
including holders beyond the shelf. Choose an occurrence, then read that publication's language
statements and [seek its exact forward entry](chapter-picker.tsx) by position, target and
statement. A missing entry cannot authorize its successor. Each publication retains its own
language set or explicit unknown, independent of title language.

**Language for this entry** requires an exact published language tag. The selector offers the
current publication's tags, interface languages and generic Chinese. It retains the request when
switching holders. An unconfirmed tag disables both actions. **Any** leaves the tag open.
[The language reader](../publication-languages.ts) supplies the statement for the chosen holder.
Save that fact with each pick. Changing this field leaves earlier picks unchanged.

**Start with next entry** uses the second row of the exact forward window while the first,
cited placement is selected. Show the actual position. A missing second row, failed link or
unconfirmed requested language gives no shortcut. This adds no reads. It never crosses a volume
boundary or derives a position by adding one. Review earlier chapters in reverse contents
order or return to the cited entry. The reader selects any gaps and the
direct continuation. Group picks from one episode under that episode. For mixed plans keep the episode with each
comparison. Both preserve the cited starting point after another lookup. Opening the sources reveals the screen link and citation URLs.

The chapter picker uses the same viewer, Context, spoiler threshold and
[chapter window](../../../books/reader/catalogue-chapters.ts) as Contents.
Use numbers and identity hints until the reader requests episode and chapter titles.
Distinguish ambiguous entries by statement.
A jump is a search starting point. Never select a neighbour for a missing chapter.
Keep the holder and exact placement with each pick. Reorder or remove catch-up steps independently.
The chapter opens in a new tab through the ordinary [placement return](../../../books/reader/catalogue-contents.tsx).
A neutral slug keeps titles out of the plan and its copied links. The destination resolves its current
canonical title and rechecks access. Its Contents link returns to that placement.

Closing the disclosure preserves the draft for that visit. Leaving or replacing the reading clears it.
Copying produces plain text with the reader's optional screen selection and note, uncertainty,
direct link and ordered detours. A failed copy leaves selectable text.

[Reading plan](../../../library/collections/README.md#chapter-plans) offers a separate private
save or a file. Read the chosen catch-up entries in order before the direct continuation.
The optional viewing note and revealed titles stay out of both. Preserve the cited episode
only on an occurrence of its actual Chapter. A neighbouring Chapter can be a deliberate
choice without any evidence of adaptation. When a reader chooses two editions of the same
Chapter, keep both placements. The episode checklist and reading history remain independent.

### Why offer both routes?

- [Where Does the Anime Leave Off?](https://wheredoestheanimeleaveoff.com/about-where-does-the-anime-leave-off/)
  explains its editorial goal. Its [Kaguya-sama guide](https://wheredoestheanimeleaveoff.com/where-does-the-kaguya-sama-love-is-war-anime-leave-off-in-the-manga/)
  distinguishes season and film stopping points and recommends an earlier start after substantial skips.
  Keep the choice. A single chapter number loses that distinction and cannot identify another printing.
- Mihon's [TrackChapter](https://github.com/mihonapp/mihon/blob/2c2122124d5d33981833919a424ca022a1afdfce/app/src/main/java/eu/kanade/domain/track/interactor/TrackChapter.kt#L29-L68)
  skips tracker updates at or below the recorded chapter number. That makes sense for advancing a
  tracker. An earlier omitted chapter would disappear under that rule, so a plan preserves deliberate
  order and never marks anything read.

## Cost

The manual picker reads one holder and a forward window. Each series, season or episode
selection or continuation adds one Subject read and one native relation page of at most
20 rows and 1 MiB retained input. The 21st episode requires a cursor. A selected Chapter
reads one inverse window, then a chosen publication costs one Subject read for languages
and one forward window. Earlier, a position jump or Next reads one Chapter window of at
most 24 placements. The 25th requires continuation. Retry keeps the failed request.
Neither operation scans other publications. Retain one window per active step, up to three
screen steps, one inverse window, one forward comparison and the manual picker, one
direct choice, up to 12 ordered detours and a 128-character note. At the detour limit,
remove one to add another. Identity comparisons stay within these bounded sets.
Chapter destinations independently recheck access.

- **Touches:** one bounded ordinary Subject composition per selected window, using already supplied definitions and native relation summaries. Preparing the domain projection adds no per-part network reads, public-to-private overlay or history enumeration. A deliberate next window performs one existing page-bound request; exact-part navigation starts that destination's existing reader, not a prefetch of all parts.
- **Bound:** reuse `WORK_PARTS_PAGE_CAP=20` and current composition/cursor byte caps. The model retains only the admitted current subject, bounded rows/qualifiers, one continuation and return address, with work O(current page fields + rows + admitted bytes). Do not retain old windows, whole-work membership sets or all release history in a new cache.
- **Growth check:** use the actual projection/loader at a fixed 20-row window while independently varying unrelated parts, selected-subject relation history and 1/10/100 sequential windows/retirements. Count dispatched composition/native calls, materialized/retained bytes and active controllers for populated, empty, sparse, withheld, unavailable and same-cursor retry. Assert fixed page-bounded work, no point-read fanout and no old retained windows. Existing native relation physical-plan acceptance stays Semantic-owned.

## Inspect one native occurrence

Web owns the selected Manga occurrence, its existing part/holder correction visit and deliberate return. Literary
stream discovery, franchise grouping and outer Connections returns keep their existing owners. The selected row is
identified by native node, direction, property, original holder, assertion ID and target. Repeated targets and
separate composition nodes remain separate choices. Selection retains one locator, never a copy of the evidence
or a previous page. A replaced read collapses inspection and permanently retires the preceding callbacks, including
equal successful replacement, account/credential, release, Subject, Context, Realm, locale, address and A/B/A changes.
Reader changes retire the visit after preferences bind. The two ordinary Subject composition query options disable
structural sharing so an equal successful response still establishes a new source incarnation. Browser pagehide also
retires it; BFCache cannot revive the old reading.

Decision: only the shared `defaultReader` object means unresolved preferences. The first actual Reader, including
equal default values, binds both spoiler level and suitability within the unchanged admitted reading. It applies
current native disclosure without replacing the window or an admitted exact selection. A concealed selected occurrence
loses its presentation; a pending explicit occurrence return resolves once actual preferences arrive, without taking
claimed focus. Equal actual values preserve the visit; later changes to either field, or a return to unresolved
preferences, retire it permanently. First preparation never excuses a source or authority replacement.

Each relation window keeps its own heading, admitted count, rows and continuation.
In Contents, the title and cover open the exact volume. Chapters expands its contents in place. Each group
shows up to eight rows and can reveal another batch in place. Each appended native window retains its
own cursor for returns. Show less discards appended windows and restores the first eight rows. Counts are omitted if any row
is concealed. Overview offers one link for each available destination. Escape closes the inspector and restores its row control.
The inspector identifies the original holder,
relation and direction. It renders the assertion through the ordinary value surface. The known Subject or row label
can name that assertion's exact endpoint when the related summaries lack a label. Qualifiers keep their supplied
order. References remain separately grouped, including explicit empty groups. Absent groups take no space. An
inverse row belongs to its supplied `subject`, while a forward row belongs to the current composition's Subject.
Neither a target's general facts nor public counts can replace membership evidence. Missing assertions keep inspection
and correction unavailable. Malformed or over-bound assertions make that window unavailable rather than trimming its
evidence. Spoiler admission applies before projecting either the summary or the complete selected assertion.

Decision: the public return fragment carries one six-field occurrence locator; holder correction opens the existing
relation editor with that locator only inside `via`, so its own fresh holder admission and unsent/uncertain commands
remain authoritative. No editor property, slot, candidate or write operand is inferred from browsing intent.

Decision: Manga occurrence evidence renders values through the catalogue-owned `WorkReadingPort`. Page composition (`work-reading-binding.tsx`) binds the live `CandidateValue` adapter and the reader-owned section class; the reader no longer imports `pages/data` or `overview.sectionClass`.

`MangaReaderEntry` receives the actual ordinary Subject address and existing route session identity. ContextLink
preserves the already validated occurrence opener, locale and Realm through the actual part and relation-editor
routes. Deliberate return rereads the supported view/node/opaque cursor, selects only an exact re-admitted occurrence,
and focuses the volume link on the overview, the chapter disclosure in Contents or the inspection control
on a generic row only if focus is otherwise unclaimed. A missing occurrence announces the
change and uses the current region heading; it never scans other windows. Canonical/new-tab links retain normal
browser behavior and the native editor retains its existing departure protection.

Retired recovery and unavailable-window Retry are ordinary document links: they obtain a new admitted page before any
controls reappear. No click clears the retirement latch against old windows. Retry retains the exact supported node
and cursor; explicit Restart removes only its cursor and returns to the region. Sparse continued, terminal empty,
withheld and unavailable windows remain distinct. Overview enters the full Contents/Edition view afresh, since a
preview node cannot supply the full view's continuation. A full-view Next uses its exact supplied native node/cursor.

### Retained disclosure bounds

Each supplied window still admits at most `WORK_PARTS_PAGE_CAP=20` rows. Each retained assertion admits one main Snak,
at most 16 qualifiers, 16 reference groups and 16 parts per reference: at most 273 Snaks. Each row's related projection
admits at most 256 native summary entries, retaining only matching disclosed IDs. No per-target read, definition fetch,
private overlay, new producer ABI or browser refill is added. Labels for values and evidence properties come from the
current supplied summaries and released property labels; unavailable labels are never resolved by title.

For `W` supplied relation windows, the conservative composed retention bound is `20W` assertions, `320W` qualifiers,
`320W` reference groups, `5,120W` reference parts, `5,460W` total Snaks and `5,120W` related-summary slots. These are sums,
not a new traversal allowance. The installed composition's 16-read bound gives at most 320 rows, 5,120 qualifiers,
5,120 reference groups, 81,920 reference parts, 87,360 Snaks and 81,920 related slots. Native producers may disclose
fewer distinct related summaries across a response; this conservative row-slot bound does not claim additional reads.
The selected inspector adapts at most its one row's 256 labels and retains one origin fragment of at most 2,048
characters inside the existing 32,768-character Subject return-address cap. Node, property and assertion locator fields
are bounded at 64, 256 and 128 characters; holder and target retain native UUID identity. Existing 8,192-character
opaque cursor, composition byte limits and producer response limits remain unchanged. There is no new assumed whole
page byte ceiling. Work is linear in the current supplied windows and admitted evidence; retirement releases its old
source reference, and sequential visits do not retain prior bodies.
