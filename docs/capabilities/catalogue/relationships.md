# Add a relationship, part or classification

To correct a translator credit, start with the Edition that names the translator. For a novel’s genre,
start with the Book. Each relationship has a holder, a property and a target. Keep its qualifiers
and citations together when [reading it from either end](connections.md#relations-characters-and-credits-on-pages).

[Catalogue guide](README.md) · [Read a connection](connections.md) · [Check release identity](releases.md) · [Credits](credits.md) · [Assess a classification](scores.md#classification-assessment-on-pages)

## Current relationship authority

Suppose two sources classify a novel as **hard science fiction**. Distinguish three identities
before changing the evidence.

- The **Concept** identifies the genre. Use its ID even when two Concepts have the same name.
- The **slot** groups candidates for one selection. For this genre it is the Book, `schema:genre`
  and that Concept. Using the same Concept as a keyword addresses a different slot.
- The **candidate** identifies one assertion in the slot. It has its own ID, release, revision,
  qualifiers and grouped citations. Two sources can support one assertion. Two proposals can
  also cite different evidence for the same genre.

To correct a citation, propose a new candidate in that slot. To change the genre to another
Concept, review both slots. Adding the new genre leaves the old one in place. To change only
which assertion a shared catalogue uses, open [Context review](context.md#context-review).
An [assessment](scores.md#classification-assessment-on-pages) cannot transfer to a replacement
even when it carries the same label.

The [relation editor](../../../apps/web/src/subject/relation-candidates.ts) and provider review share the
[action reader](../../../apps/web/src/subject/candidates.ts). Proposal authority comes from the Global Context.
Semantic checks disclosure for the holder, target and any item qualifier used as a slot key.
Reading them grants no write permission. Show the authenticated viewer state and distinguish
denial from an unavailable check.
Keep comparison available while retrying the check. Concealed participants stay unreadable.

Before proposing, refresh the Type definition, slot and actions. A changed release requires
another review. [Confirm the proposal, verdict and selection separately](#compare-and-decide-an-exact-slot).
After a confirmed proposal, retry a failed read. For uncertain delivery retain the original command
and key. Missing identities require their own confirmed creation before use.

### Add an artist or correct a credit

From a work’s **Credits** directory, open **Edit this relation** beside the exact role.
The editor checks that public statement in its own slot, including credits past the preview.
If the public read cannot confirm the selection, reload before adopting. The private review
rank alone cannot establish public selection. Return to Credits keeps the directory window,
sort and statement. If the statement disappeared, check the current role before continuing.

For a game port or software release, check the release description, platform, distribution
service, version, date and short identifier when available. The same release remains the
holder when comparing or confirming a credit reached from the contributor’s Works page.
The credited person or studio appears with the proposed role.

For a disputed translation, open the exact Edition’s **Sources → By fact → Translator**. Choose
**Why this value? → Compare candidates → Open relation editor**. Check the printing before using
**Edit this relation**. Correcting the credited name of the same person keeps the original citations.

Before proposing any relationship, attach a typed **Citation URL** with **Add citation** or clear it.
An existing source cannot resolve a second URL. Newly attached URLs remain editable and removable in
the draft. At sixteen groups, remove an added group before attaching another. Leave the published
sources intact. Review the ordered groups with the proposed relationship before submitting.

Searching keeps the current target. Choosing another person or clearing a populated target asks before
discarding the draft. Compare the short identifiers when names match. Cancel to keep the edits and any
unattached URL. **Start a new draft** keeps the Edition and property. Enter the new target’s own qualifiers
and add its supporting citation. A proposal for another person leaves the existing credit in place.

**Add artist** beside an album’s existing credits opens its Global relation editor in another tab with
`schema:contributor` selected. The original tab keeps any edits already in progress. Start the new credit
in the relation editor. Search within the field’s released targets before paging suggestions. Distinguish
namesakes with compact IDs and let the contributor inspect and copy the exact ID.

For a missing artist, the People creator receives a private, reader-bound draft through a local token.
Return without creating restores the artist search, role, qualifiers and citation. After creation the
contributor can use the returned identity in the empty draft or skip it. Neither choice proposes a credit.
A stale reader, context, release or target definition cannot restore a different draft or authorize a write.
Only after participant disclosure can the comparison use picked labels absent from the work’s public reading.

Display Role next to Artist when the released contributor field uses `wdt:P3831`. Compare current values
only for that artist and role. A performer credit leaves the same artist’s composer credit intact.
Album creation also offers Role directly and keeps credited name, position and part under More details.
Choosing no role adds no qualifier. Keep the stored qualifier order and evidence intact.

For [Bangumi Archive staff](../../../services/importer/src/dev-fixtures/showcase/bangumi/bangumi-creator-credits.ts),
`position` identifies a role. It supplies no display order. Keep missing music roles and live-action
bindings as [provider gaps](import-review.md#cross-media-dump-seed).

### Prepare a qualified relationship correction

- Touches: the source Subject, immutable admitted descriptor, at most two addressed participants, one exact candidate
  slot (20 candidates per page), current selection, and one native Context/Subject action and disclosure projection per page.
- Bound: at most four deduplicated native resource references before hydration, 64 action entries and 256 mounted
  operation bindings per resource; only the four applicable operations reach the page. Existing statement admission,
  qualifier/reference and serialized request limits apply. Native execution reauthorizes, including exact-key replay.
- Growth check: the existing native relation fixture fixes participants and slot while independent relation/history
  populations grow. Native Subject points and Context anchors use their existing partition-leading indexes; target
  disclosure preparation and decision/selection readback are part of the work, not just rendered candidate rows.

## Reading work relationships

Every returned admitted work relation stream has its own released forward or inverse label, bounded preview and
exact Connections continuation. Reverse rows retain the original holder and assertion, including qualifier values,
Context, revision, release and citation groups. Evidence supports that assertion alone. Targets, artwork, evidence
and accessible names remain inside its spoiler gate. Empty requires a current complete native window; refused,
concealed, unavailable, unsupported and truncated readings stay distinct. Reading never grants curation authority.

Allocate at most twelve preview assertions overall, round-robin across returned streams with at most three
per stream; return from evidence, Sources or a target to the admitted overview row, then continue its exact stream.

The projection examines only G already returned windows and their native capped rows and B response bytes, renders
at most min(12, G × 3) originals and their admitted Q qualifier/reference parts, and never fetches targets or cursors.
The producer retains native caps, admission, currentness and growth obligations. A truncated or locally omitted row
always exposes continuation, without a total, chronological ordering or complete-franchise claim. The no-window
compatibility preview uses the same total cap. Existing Connections owns its native projection and pagination.

## Missing related work

From a released work relationship, search the current target range first. **Create a missing entry**
starts a name-only visit for catalogue parts, placement, usage and ownership links. A matching title
alone cannot establish identity. A specialist profile remains available for detailed data. The handoff
admits the actual new Type and its released bases against the original property. Keep people, credit
roles and classifications in their own editors. When the evidence identifies no target, store a sourced
editorial note and leave the connection unasserted.

The visit is a private in-memory handoff bound to the source subject, property, optional slot, pinned release,
current reader, and an immutable copy of the editable draft (qualifiers, grouped references, rank, and qualifier
holder identities). The URL carries only a local token. Cross-reader, expired, changed-property, and arbitrary UUID
tokens cannot establish a relationship or authorize a write.

Creation explains the intended relationship and source work as context only. Multilingual terms are
ordinary creation input and never copy source names, credits, dates, citations, or provider identity. Confirmation
uses the sealed generic create command. Unknown delivery retries the same body and key; a confirmed but unread
identity retries only the read. Cancellation returns to the preserved relationship draft through an explicit
decision and sends no relationship command.

Return shows the created readable target and requires **Choose this work** before replacing the unchosen draft
target. Changed metadata or an unavailable created target explains the block without discarding entered
qualifiers or evidence and without creating a second target. A sealed or already consumed handoff is not mutated.
Successful target creation is not identity matching and does not prove the asserted adaptation, sequel, or other
work relationship.

The contributor then reviews the restored relation, may correct evidence, and proposes through the existing
relation writer. Candidate acceptance, Context selection, and the current source-subject read remain independent.
Unknown relation outcomes keep their own sealed body and key. A failed relationship never offers Create again as
recovery. Target creation, relationship proposal, acceptance, and Context selection remain distinct actions.

For **Add chapter**, choose the exact chapter first. **View existing relations** compares that chapter
on the current work without requiring a citation. This comparison is optional. Cite the checked table
of contents with its source location when offered, or [attach a URL](#add-an-artist-or-correct-a-credit).
**Preview proposal** checks the target
and permissions again. Cancel keeps the chapter, position and sources. Only **Submit proposal** sends
the placement for review.

## Work parts

The Contents view links to `/{locale}/subjects/{id}/{slug}/work-parts`. This private, noindex editor reads one
bounded native part stream at a time, with its own opaque continuation, current count semantics and projection
freshness. Rows retain native stream order; neither a first page nor its array indices describes a complete
composition. Use the emitted canonical relation for each list, including scenes, game parts, programme entries,
usages, steps and gallery works. The selected forward stream enters the same position editor. A missing
relation profile or qualified assertion stays unavailable for editing.

For Work Parts, Producer history and Character Relationships, follow an empty native page
only within the admitted stream. A turn checks at most four pages of twenty rows including
the requested page. Pause further reads when hidden or offline. Stop on a readable row,
exhaustion, a repeated address, changed stream, lost permission or failure. A read limit keeps the
server's continuation. Back returns to a prior visible page. Keep the actual failed address and
the session that admitted it for deliberate retry. Never use another window to prove an exact
correction or to replace a missing saved assertion.

The entry retains the current native Context and Realm address. The Work Parts editor accepts
only a Global visit without a Realm. Explain an unsupported visit before opening any Global
composition. [Context review](context.md#context-review) handles local selection separately.

Inverse rows belong to the individual part, not the displayed parent. Corrections keep that exact holder,
property, target or external address, and optional native slot key. The existing relation editor supplies target
discovery, citations, native validation, exact-slot competition and explicit decision/selection controls. Only an
admitted `schema:position` on a relation declaring position order is editable; all other qualifiers remain intact.
An emitted relation without that qualifier remains readable without an invented order field. Choosing a new
containment target opens its separate slot and does not remove the original assertion.

When that emitted membership admits `schema:position` and position order, the loaded page also offers a bounded
position workspace. Contributors stage at most sixteen readable assertions already present on the current page;
selecting does not fetch another page or imply missing members. Positions stay native strings: the contributor
enters each replacement, and the workspace clones the original assertion through the existing relation draft,
replacing only the admitted position part. Other qualifiers, citations, rank and source meaning survive. A
forward relation is written on the container; an inverse relation is written on the actual member holder. If
position is itself the native slot key, the review shows the original slot and the new-slot proposal separately.

The position field and review name other visible members that would share the proposed position after all
included changes on this page. Moving 5 to 6 shows the member still at 6. Moving that member to 5 clears the
hint. Repeats can be intentional and never block a proposal. Compare the exact supplied position within the
same list, part, version and branch. Keep seasons separate from episodes. Track order uses the release position,
independent of printed disc labels and placement keys. The hint cannot check withheld entries or another page.

The changed-set review lists only actual changes and explains that each membership is an independent native
proposal. Confirmation reuses the existing relation writer, sealed body and idempotency key per holder. A later
failure does not resubmit a successful sibling or abandon an uncertain command; refused rows need a new explicit
review. After candidate selection, a current reread of the original stream highlights holders still present and
explains absent ones without scanning another page. The workspace composes `RelationTransport.propose`
per holder and mounts the existing relation editor only for explicit candidate review.

Relation fields and qualifiers come from one exact descriptor for the authorized Subject Type, with its release
digest retained. Missing or incomplete descriptors stay unavailable and recover in place with drafts intact; stored
candidates keep their own immutable release pins. An uncertain proposal retries with its original command key and
payload, leaving current authorization and validation to the native command.

Each opened assertion retains an independent draft and native idempotency key. Proposing creates a candidate;
acceptance and selection are separate explicit actions. No atomic composition save, automatic adoption, identity
merge or work/edition/release conversion exists. Selection rereads the actual current stream; an incomplete or
uncaught-up result remains labelled. Denied or failed page reads conceal the previous page while retaining mounted
drafts for recovery. Ordinary forms send statement references, never ingestion Source metadata. These controls do
not infer rights or replace the existing disclosure and source-or-consent rules.

A current TVSeries parts view offers **Create an episode of this series**. That private Screen form locks the
Episode type, carries the exact series UUID as a suggestion, and reads current series and emitted `schema:isPartOf`
metadata before offering membership. The contributor explicitly confirms the admitted belongs-to target and may
enter an optional native position string; the address never infers membership, season identity, credits or an
ordinal. Confirmed admitted membership may enter the sealed `POST /v1/subjects` body. Otherwise the existing
relation proposal, review and selection complete the link after the exact created ID is reread. A failed
relationship is never reported as linked, and a retry does not create a second episode.
On return with a created episode or season, look for the exact ID in current inverse
`schema:isPartOf` pages, within the same four-page budget. Keep earlier populated pages
reachable. Highlight the matching entry, or retain its direct link when the admitted page
does not include it. Do not infer a membership from the return address. A separately selected
stream takes precedence. Standalone Screen creation remains unchanged.

Confirmed admitted series membership may enter Episode POST; a failed or omitted relationship is completed
through the existing relation proposal and never reported as linked from the create response.

### Chapter annotations and reading links

Open **Edit chapters** from the Chapter records or Read online tab of a Global table of contents. **Add chapter** searches
existing Chapters and offers the missing-work creation flow. Choose a type for this placement, enter the
printed position independently and cite the source. A contributor can also open an existing Chapter and
use **Edit chapter** to correct its tags, appearances or reading links.

For a long work, jump to a printed number and select up to sixteen entries across the bounded pages.
Review one change across that selection. The current public Chapter type choices come from
`GET /v1/subjects/chapter-kinds`. The reviewed [vocabulary](../../../packages/definitions/src/reviewed-vocabulary.json)
links each choice to a disclosed Concept. **Unclassified** removes the optional qualifier.

- A type correction replaces only `rezics:chapterKind` on the holder's `rezics:chapter` statement.
  Each placement keeps its `wdt:P642` discriminator, `schema:position`, other qualifiers and evidence.
  Two uses of one Chapter can have different types.
- A tag or appearance proposes `schema:keywords` or `schema:character` on the Chapter itself.
  Pick the spoiler level and, for an appearance, optionally add a role. Repeated uses share one proposal.
  A previously occupied slot requires a separate correction against the current selection.

Each reviewed command rechecks its exact slot before the first write and uses its own retry key.
A lost acknowledgement replays the same body. If the read failed before the write, retry repeats that read.
The [chapter editor](../../../apps/web/src/features/catalogue/chapter-annotations.tsx) retains outcomes per entry
and opens the existing candidate comparison for an acknowledged proposal. Reviewers accept and adopt
separately. The placement list rereads after selection. Drafts and proposals have no public filter effect.

For an unlinked Web reading, copy its exact link in the reader. Open the matching entry from the chapter
editor or add it first. On **Edit chapter** choose **Link a reading** and verify the displayed publication
title. Explicitly select the matching table-of-contents entry to include its statement UUID as
`rezics:chapterPlacement` on `rezics:hostedChapter`. [Link a reading](../../../apps/web/src/books/reader/contents.md#chapters-and-online-reading)
requires confirmation when the Chapter occurs more than once or the available window cannot establish
a unique placement. Switching entries requires a fresh confirmation.
Current Content disclosure determines whether the exact reading is available. Publishing it and proposing
a catalogue correction require separate permissions.

## Relation contributions

The relation editor starts with its Subject and the admitted return. A signed-out visitor can sign in and come
back to the same editor. Review names the selected relation, target and role when disclosed. Technical details
retain the exact slot. Returning to the draft moves focus without changing the comparison or sending a command.

Work Parts and Character Relationships keep each open draft independently reachable by a local number.
Numbers are private to that mounted page and never become route operands. Work Parts links the current list
to its addition form and active position review. The Character editor groups its selector by appearances,
relationships and cast credits. After a group change, only the successful current stream supplies corrections.
Unavailable fields stay in a separate disclosure. All existing holder, consent and command checks still apply.

### Preserve the observed Context

The public relation entry carries one closed `origin` observation with the admitted Subject, actual
Context, optional admitted Realm, locale and one immediate public Subject return. It is visit intent only. The route
checks its complete address against 2,048 characters and UTF-8 bytes, using the installed Subject return validator;
malformed, conflicting, foreign, wrong-locale, wrong-Subject, recursive and oversized input is refused without
truncation. The generic observation stays separate from `realm`, `via`, `creditHandoff` and `relatedWorkHandoff`;
mixing it with a specialized handoff is invalid. The menu retains its existing no-Realm eligibility and sign-in
handling.

An observed non-Global Context or Realm stops before Subject, page, label, editor or session reads and offers its
compatible public return plus a separately named general public Subject visit when the route cannot represent that
Context. A fresh Global choice drops the observation and keeps only the validated public return before using the
existing current Global read and advice. Direct Global and existing via-only visits retain their contract. Return and
browser history reacquire the current public reading; this entry carries no assertion locator, so only the current
Subject heading can regain focus. The local guard adds zero native requests; chosen Global sessions and public
returns use their existing bounded reads.

The canonical Global overview links to `/{locale}/subjects/{id}/{slug}/relation-edit`. The route keeps the
subject's canonical identity and shared frame; Realm readings do not expose a Global writer. There is no browser
Context override.

### Choose a target and stage qualifiers

After session preparation, choose a released relation and an existing Subject in the picker or edit
a disclosed relation. For classifications, follow the
[selection rules](../../../packages/definitions/docs/relations.md#ordering-filters-and-repeated-roles).
Genre, keywords and occupation use target slots. Other classifications use a shared descriptive
field. When replacing a game release’s platform selection, include every platform to keep.

Qualifiers use released property meanings and item pickers for roles and declared
keys. Admitted relation fields come from the exact Type descriptor; qualifier definitions missing from that
projection are filled from the same pinned release. Existing qualifiers, original names and reference parts survive
replacement proposals. Citations are attached
to the immutable statement submitted through native candidate proposal, not to a presentation document.
Relation draft edits synchronously retire their callback lifetime before advancing its revision; retained
target, qualifier, staging, citation and consent callbacks cannot restore a replaced property/source or
removed qualifier, while current callbacks keep editing mounted controls.

Removing a populated qualifier or replacing a populated relation draft uses an in-form cancellable decision; blank
scaffolding stays immediate, Cancel preserves values, sources and consent, and confirmation is valid only for the
current editor, reading and field. Restore focus after resolution only if it has not moved outside the decision.

### Compare and decide an exact slot

Review addresses exactly the property plus target, or an existing unresolved `sameAs` IRI, and the declared item
qualifier key when present. Target and `sameAs` are mutually exclusive. Twenty candidates and their continuation
belong to that address. A failed candidate read retries its exact slot, cursor and session token; a separate
restart opens the first page. Starting a read retires the previous comparison as decision authority, and changing
slots retires the retry destination and late results. Follow supplied continuations when a page is empty or the
requested proposal is absent, up to four pages in one turn. Stop on a repeated address, failed read or lost
disclosure. At the limit offer the next unread page.

Candidate More, exact failed-page Retry and explicit Restart/Reload orient only the same admitted focused
keyboard intent; preserve a surviving focused opener, otherwise use the current page, empty or failure
boundary. Pointer/background reads, movement away and back, Tab, window blur and replaced or retired reads
cancel orientation permanently.
Initial standalone or embedded keyboard Open focuses the admitted property control,
or the truthful empty, unsupported Context or failed/denied boundary; pointer opening, automatic reads, moved focus
and retired intent stay quiet. Composition opening and mutation readbacks retain their existing focus behavior.
The comparison shows the public selection for that slot, proposed qualifiers, evidence,
source details, decision and selected rank. Unresolved references remain unresolved; unavailable summaries never
become invented identities. Related labels come from supplied summaries or the existing bounded suggestion response.

Accept and reject use the observed candidate decision head. This editor uses the observed adoption
head to select one candidate with normal or preferred rank for this slot. Retracted and deprecated
suggestions are ineligible. Each confirmation has its own idempotency key. Uncertain retries keep
the exact request and key.
A definite conflict or invalid request closes the old confirmation, keeps the draft and rereads the affected
slot. Show the outcome beside the new comparison. Any new request needs a fresh confirmation. Current denial
removes review data from display. Missing or hidden values remain concealed.

An Edition date's rejected Global proposal can supply a fresh correction draft once its exact contribution
lifecycle confirms the original author. The draft copies the submitted date and citations beside the current
selection, and the rejected decision remains in its original review. Sending requires the changed-set review.
A newer Subject revision or changed date slot refreshes that comparison and requires another explicit review
while preserving the author's draft.

Successful commands reread the ordinary public subject with session continuity. The new comparison keeps the
same suggestion in view for a separate decision and uses the current permissions and heads. Only the exact
candidate in that slot at an admitted selected rank confirms public selection. A committed adoption with no confirmed public result
stays pending. The canonical reader is refreshed and linked after confirmation; private proposal JSON never replaces
its data. The editor's page stories use the shared shell and locale/theme/viewport globals.

### Open and close a part correction

Work Parts explicit keyboard opening focuses the admitted private editor heading, including an already open
draft; pointer opening, moved focus and retired opening intent stay silent.
Work Parts lets contributors close one opened correction or staged addition while other private drafts stay mounted.
Cancel preserves picker summaries, statement, citation and focus; confirmed close returns focus to its source action,
and reopening starts a fresh editor from the admitted reading. A changed correction requires confirmation; an
untouched staged addition also confirms because its selected target is authored input, while an untouched correction
closes directly. A submitted, uncertain or stale command and an already proposed relation cannot be discarded here.
Composition Close and Cancel settle only the current question for its original draft holder; cancellation,
confirmation, draft replacement and reading replacement retire that question synchronously, and stale
callbacks neither close a draft nor dismiss a later question.
Work Parts More, Restart, Reload and explicit read retry orient only a still-current focused keyboard intent: preserve a
surviving meaningful opener; otherwise focus the count-bearing current slice (including empty/no-stream) or the visible
failure alert. Movement away and back, pointer or Tab interaction, window blur, replacement reads and retirement cancel
orientation permanently; independent corrections and exact unresolved commands remain intact. A read action attempted
while busy cancels pending orientation without starting duplicate transport; retired reads stay silent.

For affiliations, parent companies, producers or succession, use the
[organization history](people.md#ordinary-organization-history) of the exact Subject.

## Missing classification concept

Character, Screen, Add-on and StoryArc share a classification editor. Album and Manga keep their own workflows.
Show each field once. An existing selection leads with its name and a compact ID. One selected source needs
no second selector. With several sources the user chooses which statement to edit or proposes another value.
An edited statement keeps its original rank. A new statement starts at normal rank.

An editable, unsealed draft can search for a subject by name. When the field admits a released Concept Type
and the target is empty, **Create a concept** opens the Concept creator. Name the source and field together.
Carry only the local token in the URL. The private handoff binds the reader, source, property, stable holder,
original statement, release digest and unchosen target to the draft, including rank, qualifiers, grouped
references and inclusion. It copies no labels, facts, aliases or evidence into the new Concept.
A different reader, expired or reused token, changed property or arbitrary UUID cannot authorize a return or write.

After creation, lead with the readable name and return action. Keep the exact Type and bases available for
inspection. On return, place the new Concept in the empty field’s position with **Use in draft** and **Skip**.
Keep authored evidence visible. When names coincide, show the current selection alongside the offer. Supply
the other disclosed IDs to the shared identifier control so matching ends remain distinguishable. Inspection
and copy always use the complete ID. Choosing fills only the private draft. Skipping or cancelling restores
the picker without proposing anything. An edited target, sealed, succeeded or uncertain draft, withdrawn
metadata or newly inadmissible Type blocks a fresh write and preserves entered evidence.

Compare current and proposed values side by side where both fit. Keep qualifiers, citations and exceptional
ranks with their value. Evidence alone keeps a draft in the comparison, with submission blocked until the
contributor supplies the missing value. Returning to the field requires another review. Each proposal has its own result.
Selection and publication remain separate actions. Revisit **Missing keyword draft** and **Same name keyword**
in the Concept creation catalogue with the name Night.

## Concept and scheme creation

`/{locale}/catalogue/concept` creates one released Concept or ConceptScheme. Generic catalogue creation links to this
localized entry. The page reads one successful active immutable release and offers only Types admitted by
`conceptTypeAdmitted`, including emitted structural bases. An unavailable definition read is an error; a release with
no admitted Type shows that absence without inventing a profile or seed. Search of existing targets is ordinary
bounded identity intake before deliberate creation; a matching title is not identity.

The selected Type's exact emitted properties drive initial fact controls. `skos:inScheme`, `skos:broader`, `foaf:focus`
and `skos:closeMatch` stay distinct; no inverse edge, hierarchy copy, or closeMatch-as-equivalence is inferred. Image
is omitted where unsupported. A ConceptScheme admits its actual emitted fields (currently terms plus
`schema:url` and `schema:sameAs`); the form does not invent statements to fill gaps. Terms remain multilingual subject
terms, separate from statement evidence. Concept creation reuses the existing CreateSubjectForm identity
search and review seams rather than a second writer.

Generic Type-directory handoff prefers `/catalogue/file` for admitted file or release-group Types, then
`/catalogue/concept` for admitted Concept or ConceptScheme Types.

A direct visit ends at the ordinary Concept reader. A classification-return caller may offer an explicit return; the
creator never writes a parent-work classification or grants adoption. Unknown delivery retries the same bytes and key;
after acknowledgement, recovery reads only the returned UUID. Creating a concept proposes no vocabulary release, source
licence, provider claim, equivalence mapping, or ballot.

A detour acknowledgement retains only its exact UUID in a bounded, same-reader session record separate from the
expiring classification draft. On remount the visit restores the UUID before offering submission and retries only its
ordinary exact-ID read. A failed read keeps the UUID and retry useful. Return rereads the UUID and requires current
Concept Type and structural-base admission; stored labels or Types never stand in for that disclosure.

The visit returns current Global Context `subject.create` eligibility through the private BFF, independently of
definition success, and consumes that shared observation in the mounted controls. Guest, confirmed refusal and
unavailable observation stay distinct; admitted Types remain readable when creation is unavailable. A stale allowed
observation is not an authorization bypass: fresh submission re-reads current eligibility, and the native create
command remains final. Identity search, definitions and authority stay independent; a matching title is not identity
and confers no create grant. An expired or mismatched classification handoff cannot authorize a return or a write, and
it does not discard a known create result.

Keep only an acknowledged Concept UUID in a bounded 24-hour, same-reader session record separate from the
expiring classification draft; require a fresh exact-ID read and current Type/base admission before return.

Concept creation observes current Global Context `subject.create` eligibility through the shared private BFF;
definitions, identity search and authority stay independent.

### Prepare a catalogue Concept or ConceptScheme identity

- Touches: one successful active immutable release, one current Global Context `subject.create` observation, ordinary native subject POST, and one created-identity read.
- Bound: retain existing field, statement, qualifier, serialized-command and held-retry caps; no permission request per field or suggested identity, history scan or polling.
- Growth check: hold one released Concept or ConceptScheme Type and one parent action observation fixed while unrelated Types, grants and identities grow; charge native authority preparation with Access.
