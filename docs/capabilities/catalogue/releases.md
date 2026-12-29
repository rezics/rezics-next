# Publications, releases and file evidence

An ISBN can identify an edition, while a release can have several files or a release group. Compare like
identities. Keep file metadata, possession of a private copy and permission to download separate.

[Catalogue guide](README.md) · [Work and edition](books.md) · [Games and add-ons](games.md) · [Distribution platforms](media.md#browse-a-distribution-platform) · [Identifiers](imports.md)

## Add an edition or release

The work's Editions view and a work header that supports Editions offer
`/{locale}/catalogue/publication?work={id}`. The editor requires the exact readable existing work; missing or hidden
work is concealed, and a merged identity is not silently substituted. Discovery opens the existing search page
before creation. A separate confirmation identifies an independent publication: a file, language/format combination,
personal Library Copy or distribution event alone does not establish this grain.
Publication independence uses a native checkbox button so validation links focus the visible control.
Explicit keyboard Retry or definitions Refresh preserves a surviving meaningful opener (still inside the
visible article, not an old error boundary's hidden button) or focuses the current form/review heading,
unsupported-profile state or failed-read recovery; pointer, automatic, moved-focus and retired recovery
intent stays quiet.

Only emitted profiles and effective fields are offered: Book editions use `bf:Instance`, video works use
`rezics:AnimeRelease`, and software/game works use `wd:Q20631656` where the released work target permits it.
`schema:exampleOfWork` identifies the work; the released AnimeRelease `bf:hasPart` means an included work instead.
These are separate native relations, not an invented anthology Type. Definition labels follow the interface locale;
the entered name's data language is independent. Optional ISBN, identifier, date, publisher, language and page facts
use their released schema. ISBN text is retained without guessed normalization, date precision and quantity units
are explicit, and publisher selection uses existing discovery summaries and real subject IDs. An entered citation
supports the work link and entered facts. Work credits, word count and progress are never copied.
Creation error links address exact current scalar parts and the editable citation; unsupported or retired addresses
remain general diagnostics.
Populated optional publication facts require local removal confirmation with Cancel; empty scaffolding may
remove immediately, Cancel restores trigger focus, and confirmation focuses the next usable control or a
preceding survivor while preserving sibling facts, publisher summaries, terms, independence and the shared
citation under the current command lock.

The form uses the same generated `POST /v1/subjects`, session BFF and CSRF path as generic creation. Native creation
selects initial facts in Global; it is not a proposal-only result. Success reads the exact returned UUID through the
ordinary current reader and opens its canonical address. A concealed or unavailable reader offers only a read retry.
Definite refusal preserves the draft and key until an explicit edit; uncertain delivery freezes the original command
for exact retry. A conflict requires explicit review before a new request. Rejected values refresh current definitions
without discarding the draft. After a definite definitions refusal, keep the exact staged relation and all facts
visible; validate them against the producer's current profile and schema, including selected publisher targets.
Keep the original labels of staged choices when their definitions disappear, with exact property/value details for inspection.
Unsupported choices require explicit change or removal, and a separate review starts a new command/key only after
requirements reload successfully. A missing profile keeps the draft inspectable until a supported profile returns.
The private editor is noindex and does not infer ownership or media permissions.

## Independently identified publications

`/{locale}/catalogue/publication?work={id}` starts from an exact readable work. Book works use the released
`bf:Instance` grain, screen works `rezics:AnimeRelease`, and software or game works `wd:Q20631656`, only when
those Types and the allowed work-linking relations are emitted. These are publication grains, never new work
identities, recordings, personal copies or Library entries. ISBN or title equality never infers an edition, and
the work's credits, labels, evidence and provider identity are not copied. The independent-identification
confirmation stays explicit. Creation eligibility is the current Global Context `subject.create` observation,
independent of this work, an accepted relationship suggestion, or the chosen work relation. Guest, confirmed
refusal and unavailable observation stay distinct from session availability; admitted public work reading remains
when creation is unavailable. Fresh creation still re-reads current eligibility, and the native create command
remains final. Independently identified publication creation eligibility is the current Global Context
`subject.create` viewer-action observation; a disclosed work cannot grant it, and guest is session-derived.

A dirty independent publication visit uses the same window beforeunload protection as recipe composition;
in-app leave still uses the router blocker.

The Books complete-zero ISBN handoff enters `/{locale}/catalogue/publication?isbn={isbn13}`. The contributor
chooses an existing Book explicitly. The receiver rereads that exact public Work and its current released profile.
Only a released `bf:Instance` profile with an editable ISBN field admits the checksum-validated URL value as an
editable initial fact. Sign-in returns to the same ISBN and retains a selected Work when present. The handoff
supplies no reference, while independent identification, current create eligibility, review and submission still
apply. An existing exact Edition takes its ordinary Identifier evidence path.

Show the selected Work as a linked title with its exact ID. Choosing another Work starts again from the
original ISBN and leaves the current draft under the usual exit protection. Check for existing publications
in a new tab, using the admitted publication Type and the first entered title or the Work title. Search
results never establish identity. Correct a match on its existing record. Show the confirmed publication
ID even when its reader cannot be opened.

The contributor enters multiple language rows with labels, descriptions and aliases using native initial-term
semantics. Duplicate languages and invalid language or term input are explained before sealing. Rows keep a
stable identity through removal and error correction; removing an entered row uses the same draft-loss treatment
as other catalogue creation. The existing work is shown as an immutable target; its evidence and admitted
qualifiers remain editable. Optional publication facts use complete statement holders with the shared value,
qualifier, grouped-reference and rank presentation, limited to the profile's emitted fields and native
multiplicity. Each assertion owns its references: a URL entered for one fact never cites another. Empty controls
produce no assertions. Initial publication facts use the same `normal` rank as other native subject
creation; preferred and deprecated ranks remain later correction.

Whole-publication review shows every language, the selected grain, the exact work link, facts, qualifiers, ranks
and grouped evidence with definition names and actual language attribution. Edit returns to the corresponding
stable holder. Confirm seals that reviewed item and the existing command key. Server-side creation rereads the
exact work, checks the allowed profile and relation, and uses the existing subject-creation authority on the
Global Context parent. Metadata
refresh reconciles only an unsent or definitively rejected draft. Native diagnostics map statement, qualifier and
reference pointers to the current holder; a removed holder leaves the diagnostic on the whole review rather than
a neighbour. The exact returned UUID is reread before offering the readable publication and an explicit return to
the original work. Unknown delivery retries the sealed body and key; a confirmed unread result retries only the
read. Returning or changing language after a confirmed result cannot create another publication.

The independent-identity confirmation sits with the selected grain, before the language rows. Review takes
focus. Editing the work assertion returns focus to that exact holder and keeps evidence on every other holder.
While the final eligibility read is pending, the reviewed values stay visible and cannot be edited or submitted
again. A refusal leaves the review intact. Field help keeps the canonical publication return with its exact Work
and optional validated ISBN.

### Observe current publication creation authority

- Touches: one disclosed work, independently bounded definitions, one Global Context `subject.create` action observation, and existing target/suggestion readers.
- Bound: one parent action observation; no permission request per field or suggested identity, history scan or polling. Retain existing field, statement, qualifier, serialized-command and held-retry caps.
- Growth check: hold the work, admitted profile and sealed command fixed while unrelated subjects, grants and suggestion history grow; account for native authority preparation with the existing publication native fixture.

Independent Publication recovery keeps local values visible but disables editing and creation while the current work
reading is unavailable. Refresh start hides the previous work title and links; only a fresh read for the same work
restores admission, and an unresolved command retries only after an explicit action with its original body and key.
After a current keyboard addition, focus moves to that admitted field's first value control (quantity amount, time
precision, otherwise its first edit control); rejected, stale and pointer additions do not redirect focus.

## Inspect an exact release and correct admitted metadata

`/{locale}/subjects/{id}/{slug}/release` is a private companion of an existing edition or release. The compact
subject frame's Contribute menu offers it for `bf:Instance`, `rezics:AnimeRelease` and `wd:Q20631656`. Subtypes
admitted by the current descriptor remain reachable at the same URL. The shared composition View enum and generic
`$view` route stay unchanged.

The page distinguishes the canonical work (`schema:exampleOfWork`) from this concrete edition: language, platform,
region, format, publisher, developer and identifiers stay on the release. A missing work link, a concealed related
work and an unreadable work identity are separate states. Work, edition, alternative release and provider file stay
distinct objects.

The exact release, catalogue file and domain profile readers present admitted source records through the same
list. It retains source order, renders licence and attribution independently, and links source names or licences
with absolute HTTP(S) addresses. Each reader supplies its own empty state and any links to expanded evidence.

Native `readCopyWorkDisclosure` is the completeness-aware copy/release-to-work batch; the ordinary
Subject relation adapter shows complete-empty and withheld work controls without leaking hidden members, and
Commerce keeps FullCopies and inventory adaptation. Unpublished merge mapping and mixed home cuts stay
`unavailable` on that batch; they do not leak a terminal or mixed membership.

Release date uses the released time property. Exact day, partial year/month, explicit TBA (`somevalue`), explicit
no-value, an absent statement, invalid concrete values and unsupported precision or calendars remain distinct. Only
`somevalue` is TBA. Signed and extended years retain their sign and digits without converting through a bounded Date.
Status and
region appear only when the current descriptor admits those properties; otherwise the page names them unavailable.

Missing release time calendars keep the existing Gregorian reading; explicit non-Gregorian calendars stay unsupported.
Admitted status is `schema:creativeWorkStatus` on the exact work or release holder; completeness of a particular
release for its work is the `wdt:P31` qualifier on `schema:exampleOfWork`. A status Concept is never used as a date.
Historical accepting meaning is the statement's pinned `rezics.release` digest, shown separately from the current
editor admission. An explicit correction review is required after configuration changes.

Directed release-to-release streams appear only for admitted item properties whose targets are released edition
types or descendants, including `wdt:P155` chronology and the native `rezics:releaseSupersedes` replacement relation.
P155 means follows; release replacement does not imply chronology. Work-targeted CreativeWork relations stay on the
existing relation editor. Unknown source codes stay visible as provenance on the
`schema:sameAs` qualifier of that follow as an exact http(s) URI; compact source codes are not URL values. Native edition
creation, source mapping and adoption remain with Imports. Missing producer capability is named unavailable; Web
does not fork native commands. One composed `POST /v1/pages:read` response carries selected facts with independently
cacheable public reads and private, no-store viewer/actions derived from native Access for the actual caller.
Catalogue file/group pages keep nested `viewer.actions.statementPropose`; other Subject pages return a kind-based
`viewer` and the existing viewer-actions envelope as top-level `actions`. Nested catalogue `viewer` and kind-based
`viewer` are never mixed on one response. Ordinary Subject `actions` reuse `POST /v1/viewerActions` rather
than a second Access check.

Correction reuses Subject facts and the relation editor for the exact selected assertion, then returns to this
release. Native-return links keep the work, existing publisher target selection, candidate reader and Changes.

VNDB `releases_supersedes.id → rid` maps to the native `rezics:releaseSupersedes` relation; P155 remains
chronology, and P1365/P1366 remain Organization replacement.

### Current release visits

The release companion accepts the public UUID `context` selector, defaulting to Global only when it is absent.
Malformed selectors and unsupported search intent are rejected. A `realm` address is explicitly unavailable to this
native reader; it is never treated as a Context or replaced with Global. Canonical identity reads use that selected
Context and preserve only validated review and return intent. The mounted caller session retains its original
admission, query key and retirement rules.

Identify the current release, work and date together. Show the relationship selector beside the related
releases and files, before supporting fact groups and sources. A current selection opens directly under
its occurrence, including on a phone. Close or Escape returns to the exact disclosed control if it survives,
otherwise to the relationship heading. An open correction keeps the existing draft protection.
A stale selection without a current row reports its status at the list boundary.

Explicit non-Global release visits offer other release companions in that exact Context; Work, File,
Sources and Changes visits are unavailable until those destination owners expose a compatible Context selector.
Their Global visits use the existing Subject `via` return facility. File and Changes routes expose that validated
single return link without changing their reader or command controllers. A missing target label is unavailable.

Beside the release facts, name the current release on the link to check dates and identifiers
in Global. A date missing from the selected Context says nothing about Global. Follow the link
to read the same release in Global. Open **Correct a current fact** there for the separate
[correction checks](../../../apps/web/src/features/catalogue/README.md#choosing-a-fact-to-correct).
The [return to the selected Context](../../../apps/web/src/stories/subjects/releases/release-fidelity-current-visit.stories.tsx)
uses the validated release locator. Related release links keep their own Context.

The installed release entry and editorial menu share one address description; an observed Subject Context
stays explicit in the release URL, and one same-locale, same-Subject public origin is attached through
validated `via` only when its Context matches. Menu collection adds no reads or selection identity.
`SubjectFrame` passes `context ?? frame.context` as the optional outer selector and the current pathname as
a candidate immediate origin. The shared release entry description uses `releaseSearch` and the canonical
`subjectHref` route; an absent selector remains absent for a legacy direct visit, while a supplied selector
is validated and retained. The origin is kept only after `subjectVisitReturn` accepts the same-locale,
same-Subject address with the same explicit Context and no nested `via` or other search intent. A malformed
selector never becomes Global. If the origin is invalid, incompatible or over budget, the release still
opens in its selected Context without a return link.
Release relations retain their released property and direction; qualified duplicate occurrences remain separate.
Work binding and exact association inspection include their supplied qualifier and reference parts and historical
release pin. File associations inspect that current row locally and restore its evidence control without reading the
File as a release detail; the File destination keeps its existing producer. Whole-association spoiler
controls cover labels, links and evidence.

One closed `#release-reading?visit=` locator identifies the original release UUID, Context, definition digest,
subject revision, current stream/cursor, exact holder/statement/target and statement revision, and intended focus.
Its complete address is at most 8,192 UTF-8 bytes, including escaping; it contains no evidence, credentials, native
session token, commands, arbitrary URL or nested return chain. It is validated by the existing Subject visit API.
An explicit return, browser history return or return from another tab performs a fresh native visit. Only an exact
current occurrence restores inspection and row focus. A changed release revision or definition discards the old
cursor; removed, concealed or repointed occurrences announce the change and focus the current association section.
No later page is scanned. Destination detail failure retains the independently admitted source reading. Missing
return intent starts a usable current stream. Restart discards the old locator and cursor history.

The reader retains one current projection, eight cursor addresses and one return locator. It preserves the 20-row
association request, native maximum of 100 and four installed visit components. Each release component has a Web projection
byte ceiling equal to the installed descriptor limit (4 MiB), subordinate to any tighter native limits. The complete
encoded payload, including summaries, qualifiers and references, is charged before expansion. Existing descriptor,
subject property, association and selected-detail row ceilings remain 1,024, 64, 20 and one. These ceilings describe
Web admission, not native database work; the visit adds no database operation or per-row hydration.

## Inspect catalogue file metadata and its release group

`/{locale}/subjects/{id}/{slug}/file` is the companion for an admitted catalogue file or release group. The frame
offers it for `schema:MediaObject` files and `rezics:ReleaseGroup` source groups when those exact type IDs are current.
`schema:MediaObject` is the file class; a second local file alias is not published. `rezics:ReleaseGroup` is the
distinct source-group grain and is not a file, release or personal copy. The page does not publish `wd:Q55327` as a
group type. Until Semantic publishes these types in the active release, the page names
the profile unreleased. Hashes, size, codec, language and quality are catalogue statements. They never prove the
viewer possesses, matched or consumed the file. A file is not an AnimeRelease. Group credits render independently
from creator credits. File association does not create progress completion. Web does not upload, scan, hash-match,
synchronize AniDB, download or store a private MyList.

The ordinary Subject overview also shows an admitted catalogue-file reader. It uses the same typed Subject read and
only relation rows already disclosed by that page. It groups identifiers, technical and language facts, generic facts,
group facts and qualified credits; it keeps file identity, release or episode associations, work identity and owned
copies separate. Statement version, qualifiers, references, exact units, unknown values and source records remain
visible. A concealed target stays concealed, and a retired relation cannot create a destination link. No target is
hydrated for this reader.

### Association and file evidence returns

Related episode, release, file and group links keep their admitted direction and kinds. They open the exact disclosed
ordinary Subject in the same locale and carry one validated `fileSource` identity with bounded local
evidence keys back to the reader. The
existing `/file` profile remains the correction path, with the exact selected assertion, revision recovery and a
return to that anchor. Correction is offered only for the currently admitted type in the existing candidate context.
Native subjects, links and candidates remain the implementation.

Use `schema:MediaObject` for catalogue files and `rezics:ReleaseGroup` for source groups; `wd:Q55327` is
Échevannes, France, not a release-group class.

A File target visit carries one local `#catalogue-file-reader?evidence=` receipt, never a nested visit stack
or arbitrary return URL. It retains the original source UUID and canonical slug, existing public `realm`
selector, resolved Context UUID, Definition digest, group and exact assertion key. Native statement ID,
release and revision remain part of that key; associations also retain direction, property and original
holder. Qualifier and reference item visits retain their local part index, return to their owning assertion
and focus that exact part only while its revision still matches.

The consumed entries are `subjectHref`, the ordinary Subject route's `realm` selection and current
`publicHref`, `CatalogueFileReaderOverview` over the current composed `SubjectRead` and finite
`profileRelationPages`, and `CatalogueFileReturnLink`. The Subject shell passes the current address and
reader spoiler level through; its Context link preserves this validated receipt without adding `via` or
replacing its source population. No shared return facility is introduced. The existing correction profile
and candidate Context admission retain correction ownership.

The existing `/file` correction receiver accepts one optional public origin containing the observed Subject
and Type, Context, Definition, selected Realm, exact optional property/statement/holder locator, and one
same-locale immediate public return. It treats that descriptor as intent only, runs the existing Global
native profile read and current advice, refuses selected Context/Realm explicitly, and offers a separately
named fresh Global visit that drops the selected intent and locator. `CatalogueFileProfileEntry` exposes
`origin?: { subject: string; type: string; context: string; definition: string; realm?: string; returnHref: string; selection?: { property: string; statement: string; holder: string } }`;
the File reader and outer Subject page owners pass their observed values and already validated current
return without synthesizing selection evidence. The receiving surface refreshes its current profile after an
acknowledged existing command; the reader re-reads the public return and focuses only a selection it still
admits. The mounted public File reader now supplies that origin from its current admitted reading under the
existing advice and Global-only entry policy. Overview invents no locator; only disclosed current
own-Subject scalar evidence in the producer's supported fields selects correction. Association and qualifier
returns remain public evidence only. Missing current address/Definition or an origin exceeding both producer
ceilings (2,048 characters and 2,048 UTF-8 bytes, encoded and decoded) reaches the existing restart state
without dropping into legacy Global correction. Return reuses the original one-attempt-per-address lifetime
and cancellable focus owner; connected visitor focus and reader retirement win. One origin adds no native
calls or wider stream/page/detail/cursor caps; correction and return retain their existing bounded reads. A
Realm in an origin must match the actual admitted public return Realm.

Returning enters the current Subject route and resolves the key against that read, not a retained response.
Only an exact current assertion in the same resolved Context and Definition restores inspection and focus.
Changed, missing, historical, concealed, unavailable and retired readings explain the outcome and focus the
current group or reader. The URL receipt is consumed once per address incarnation; session/cache/Context
replacement cannot replay it. Complete facts, associations and inspection evidence use the existing
`spoilerLevel`/`SpoilerGate` controls, with concealed association evidence unavailable rather than an
identifier fallback. Missing released labels stay unavailable.

## Catalogue file and release-group creation

`/{locale}/catalogue/file` creates one released catalogue file or release group. Generic catalogue creation
and the existing file/group companion entry link to this localized visit. Subject file URLs stay the
ordinary reader. The page reads one successful active immutable release and offers only Types admitted by
`isCatalogueFileType` or `isReleaseGroupType`, including emitted structural bases. A Type that matches both
is a file. Labels are not admission. An unavailable definition read is an error; a release with no admitted
Type shows that absence without inventing a profile.

The contributor chooses the file grain or the release-group grain and sees what that identity describes.
Public catalogue identity stays separate from a personal copy, ownership, download availability or a
verified physical file. The selected Type's exact emitted identifier, size, codec, language, quality and
other admitted properties, grouped by the existing fileGroups, drive initial statement controls. A published
hash remains an assertion with its own evidence.

For a file, asset or package, add a separate content URL for each source. Paste a published HTTPS location
or use the GitHub Release helper on an empty URL. Enter the owner, repository, release tag and exact
filename and review the generated address. Each URL keeps its own format, digest, size and references.
You can select a local file to compute its SHA-256 and byte count in the browser. Only the explicit add
action copies those two measurements into an unmeasured URL draft. The editor leaves existing measurements
intact. No upload, source fetch or Library write follows. Review the [source comparison rules](../../../apps/web/src/features/catalogue/catalogue-file-reader/README.md#open-and-compare-file-sources)
before reporting several mirrors of the same file.

Native editors keep nested type:value discriminators, date precision, quantities, languages, exact
relation-target UUIDs, qualifiers, independent reference groups and normal rank. Target-valued statements
use current allowed target Types and explicit readable UUID choices; titles, paths and neighbouring releases
never infer an episode, publication or group. Untouched scaffolds are omitted. A malformed entered value
remains an error. A reference group can be deliberately reviewed and copied to at most 16 eligible local
facts; the copy is independent evidence and grants no rights, identity, publication or acceptance. Terms and
aliases remain multilingual subject terms, separate from statement evidence.

Private term and fact drafts remain distinct by exact Type. A withdrawn fact stays visible until removed,
while a withdrawn Type remains available for deliberate whole-draft discard. Refresh never silently drops
entered evidence. The contributor reviews the prepared Type, terms, facts, targets, ranks, qualifiers and
every evidence part before confirming. A changed item or release requires a new review. Nested native
diagnostics map through captured holder identities, so removal never focuses a replacement row. The visit
returns current Global Context `subject.create` eligibility through the private BFF, independently of
definition success, and consumes that shared observation in the mounted controls. Guest, confirmed refusal
and unavailable observation stay distinct; admitted Types remain readable when creation is unavailable. A
stale allowed observation is not an authorization bypass: fresh submission re-reads current eligibility, and
the native create command remains final. The BFF rechecks current admission and forwards the reviewed item
through ordinary native subject creation with current authority. Unknown delivery retries the same bytes and
key; after acknowledgement, recovery reads only the returned UUID. The ordinary file/group reader supplies
the exact public identity. Creating one identity proposes no later relation, candidate selection or personal
ownership. Existing association, grouping, inverse paging and correction controls are unchanged.

File and release-group creation start with no data language selected; contributors choose each term language
independently of the route locale. Successful create returns to `/{locale}/subjects/{id}/{slug}/file`.

File and release-group creation observe current Global Context `subject.create` eligibility through the
shared private BFF; `CreateTransport.eligibility` stays optional for other specialist creators.

### Prepare a catalogue file or release-group identity

- Touches: one successful active immutable release, one current Global Context `subject.create` observation, ordinary native subject POST, and one created-identity read.
- Bound: retain existing field, statement, qualifier, serialized-command and held-retry caps; no permission request per field or suggested identity, history scan or polling.
- Growth check: hold one released File or FileGroup Type and one parent action observation fixed while unrelated Types, grants and identities grow; charge native authority preparation with Access.

## Release and file visit cost

One selected release or file/group visit uses C = 4 installed components: descriptor, subject, one association page
and at most one explicitly selected detail. Calls per visit are at most C. Web projection and retained response state
are O(∑ L_i + ∑ B_i) for that visit, independent of catalogue/file history N. Each continuation replaces its page.
Correction uses a fixed addressed native command/readback sequence.

The release entry address adds no producer read or SQL during rendering or editorial menu collection. Its complete
canonical local URL, including any percent-encoded `via`, is capped at 8,192 UTF-8 bytes; a retained origin also fits
the existing 8,192-byte release/Subject return bounds and the tighter installed route parsers. Over-budget origin
intent is omitted whole, never truncated, while the explicit release Context remains. Opening the link uses the
existing canonical route admission and current four-component reader.

The `/file` receiving visit adds no native read family: it reuses the existing profile window of one Subject
read, one immutable Definition read, at most one 20-row association page, and the existing optional
one-detail admission (2–4 profile requests). An exact admitted locator can open the existing candidate
review, whose `readSubjectCandidates` path supplies current release, candidate and authority reads without
target hydration. The existing statement refresh remains one Subject read, active Definition pointer,
immutable Definition and one viewer-action batch for its two resources. The Web retains at most the bounded
current profile window and a 2,048-character/UTF-8-byte origin descriptor; the native Subject and relation
byte ceilings remain unavailable as documented above.

A File evidence receipt occupies at most 4,096 UTF-8 fragment bytes, including percent encoding. Its local
key is at most 1,024 characters, slug 768 and Definition digest 128; UUID selectors are fixed width. For V
displayed target links and T inspection controls, local address/key storage is at most O(V × 4,096 + T ×
1,024) bytes plus one selected receipt; it retains no evidence body beyond the current page. One return adds
one current composed page read and a linear resolution over its already bounded facts and relation page,
with no per-row Subject reads, scans, document fetches, authority probes or polling. Related labels and
original evidence remain within that page's existing payload/stream bounds. No new engine path or
growth-dependent query is added.

The ordinary Subject file reader uses the current active descriptor already resolved by `POST /v1/pages:read`; the
response carries only the selected file/group Type and its admitted field and relation meanings. Its current viewer
and proposal action come from native Access under that caller and are returned with the page's private no-store
envelope. The Subject read and finite relation pages are reused from the page composition; the reader adds no
definition request, relation continuation or per-target detail reads. Its association rows are already included in the
ordinary page's composition bounds.

The following native caps remain producer-owned; the release companion additionally enforces the complete Web
component byte ceilings above. The File controller retains its existing admission.

| Component | L_i (rows) | B_i (bytes) | Source |
| --- | --- | --- | --- |
| descriptor | 1,024 types | 4 MiB | `RELEASE_LIMITS.types` / `RELEASE_LIMITS.bytes` in [definitions portable](../../../packages/definitions/src/portable.ts) |
| subject | 104 properties per type | unavailable | `RELEASE_LIMITS.propertiesPerType`; subject-read bytes have no delivered cap |
| association | 20 (native default; producer admits at most 100) | unavailable | Kernel relations/links `limit` default 20, max 100 |
| detail | 1 selected subject | unavailable | one `GET /v1/subjects/{id}` |

An absent byte cap is an unavailable receiving seam. The loader never preloads one detail per listed file, never
fans out per association row, and never substitutes elapsed time for this bound. Tests
`apps/web/tests/release-fidelity-profile.test.tsx` and `apps/web/tests/catalogue-file-group-profile.test.tsx` run
populations 32, 256 and 2,048 through the same loader at initial and deep keysets, with sparse concealed endpoints
and a selection replacement. Total work across k deliberate page visits is O(k times the per-visit sum).

This journey adds no engine query, command, projection or worker path. Existing native engines remain producer-owned.

Companion files follow the existing nested `$id_.$slug_.release.tsx` / `$id_.$slug_.file.tsx` route pattern.

Related destinations open the exact disclosed ordinary Subject in the same locale and carry one validated
`fileSource` identity and a bounded reader fragment back to the current reading; only the admitted
correction entry opens the existing `/file` profile.

Selected release detail and its correction-return receipt stay local to the admitted release visit. A
validated release locator revalidates the occurrence through a fresh native visit; without one, reload or a
new tab starts the current release without claiming restoration. Correction receipts and command payloads
never travel in the locator.

VNDB release completeness uses scheme URI `https://rezics.com/schemes/vndb/release-types` because the
importer does not declare a scheme URI for `releases_vn.rtype`; development status keeps `https://vndb.org/development-status`.
