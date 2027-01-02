# Sources and citation coverage

Start with a displayed value. Which numbered references support it? Which other values depend on that same
entry? Which facts show no citation? Follow the exact use before proposing a change.

[Catalogue guide](README.md) · [Citation coverage](#citation-coverage) · [Why this value?](#why-this-value) · [Provider evidence](imports.md) · [Correction review](corrections.md)

## Selected-fact sources

Overview and Details each end with one shared Sources section for the current reading. Keep only groups with content, in this order.

- **Notes** gathers footnotes from the displayed prose, explanatory notes attached to specific facts and
  standalone editorial notes. A fact note names its field and value. A standalone note can cite its own evidence.
  An authored footnote marker opens the shared document disclosure and offers a return to the same occurrence.
- **References** groups sources in first-use order. Preserve every use and its own page, chapter or timecode.
  Share a row only when the complete ordered source parts agree after removing locators and include a work,
  external identifier or source URL. Withheld parts, different editions and matching titles alone stay separate.
- **Further reading** offers explicitly selected works and reading URLs. **External links** offers the subject’s
  own web addresses, descriptive pages and identity links. Keep a supplied title, host and language visible.
  A purchase destination stays with its listing. A link becomes evidence only through an explicit citation.
- **Credits and licences** lists image rights and reviewed provider records independently, including when their
  addresses also appear in References. Keep the exact attribution and licence of each occurrence.

A video may cite its own viewing address. Show that URL as text wherever the same address or provider
video appears in evidence, including a shared bibliography row or an identity link. Keep independent
sources actionable. The [player](../../../apps/web/src/video/resolve.ts) checks current access and consent
before offering a provider action. A citation cannot grant playback or supply a public identity link for that video.

In Details, a letter such as `[a]` beside a value leads to its explicit explanatory note. A number such as
`[1]` beside an authored field’s heading cites the whole passage. Preserve the scope of the supplied citation.
Keep ordinary structured values free of citation markers. Number references in reading order and link only
to entries present in the preview. A note or an expanded reference use can return to the exact displayed
value, including when several values share a field. Keep the full list available through Sources.

The preview uses existing admitted Subject data with no per-entry requests. Show up to five entries in each
bibliography, editorial notes and navigation preview. Retain all uses within the selected preview and all
referenced footnotes of the displayed document. Leave the full reader reachable even without citations.
It offers views by fact and by source when citations exist. Opening a use moves focus to the exact value.
The return control restores the same citation disclosure. A general visit with `#references` starts by source.

In **By fact**, choose **Cite in a private note** beside a public Global statement to
[cite that assertion in Knowledge](../knowledge/references.md#cite-a-catalogue-fact). A translator credit
on one edition keeps its own statement identity even when several credits share the same bibliography entry.

### Find a reference use

Open **By source** on a general visit. With more than one use, search these references by title,
address, identifier, field, displayed value or locator. For example, two catalogues called *Harbour
Press annual register* both cite page 47. Search `47` to see the conflicting page counts beside
their source paths. Add `revised` to select the revised catalogue. Each term must occur in the source
or the same use. An illustrator on page 102 cannot satisfy a search for that name together with 47.

Results keep first-use numbers. A reference can occur on two result pages. **View fact** opens the
whole statement. When several citations appear, mark the selected occurrence even when another
page from the same source shares its number. **Back to reference** restores the search,
page and focus on the exact use. Clear a failed search to restore all references. Changing the reading
or leaving this view ends the search. Fields without references remain available through **By fact**.

**Evidence for this choice.** [Wikidata's book guidance](https://www.wikidata.org/wiki/Help:Sources#Books)
distinguishes a work from the edition used as evidence. Its
[statement view](https://github.com/wikimedia/mediawiki-extensions-Wikibase/blob/1ff17e0f079be8b2ed0e83230d9f110114e46c26/view/resources/jquery/wikibase/jquery.wikibase.statementview.js#L298-L330)
manages references on each statement. [OpenRefine's reconciliation guide](https://openrefine.org/docs/manual/reconciling)
shows how candidate previews help distinguish similar names. Its
[reconciliation menu](https://github.com/OpenRefine/OpenRefine/blob/21858b2a556e83dbed89da52a4a62aa405abd4e9/main/webapp/modules/core/scripts/views/data-table/menu-reconcile.js#L464-L575)
separates filters for name, type and score from the action that accepts best matches. The
[candidate renderer](https://github.com/OpenRefine/OpenRefine/blob/15d3b47a3b82906f1bfa671ee72272f98e17f506/main/webapp/modules/core/scripts/views/data-table/cell-renderers/recon-renderer.js#L90-L159)
initially shows three candidates and offers different actions for one cell and similar cells.

Here the reader needs to see the particular statement and passage together on touch and keyboard.
Show matching uses directly. A title match cannot merge editions or resolve a conflict. No score,
hover panel or automatic judgment is needed. A matching external address alone cannot establish that
two records describe the same edition.

### Citation coverage

On a general Sources visit choose **Coverage** or open `/subjects/{id}/{slug}/sources#coverage`.
For example, a recording's booklet names a performer on two pages. Both uses count once for that credit.
If the booklet and the album catalogue both identify the composition, each counts the composition once and neither
is its only reference. Open **Values** for either entry, **Only reference** for a smaller set citing that
entry alone, or **No citations shown** for gaps. **View fact** opens the exact selected value with its locators.
**Back to coverage** returns to that value in the popover. In **By fact**, the field finder gives
the cited fraction for fields with a mixture of cited and uncited values.

This [analysis](entity-analysis.md) counts displayed statements in this Subject reading, including separate
values of the same field. It uses the numbered bibliography above. Reference counts may overlap, and
different entries can describe the same source. Count only citations attached to a value. A cited work,
provider credit, or external link cannot support a statement just by appearing on the page. No citation
shown means the reader sees none here. Visibility and source quality cannot be inferred from these counts.

Use the current reader, language, Context, rank and spoiler selection. Start in field order and stop before
a value would exceed 100 values or 200 displayed citation parts in total. Mark a partial comparison, or
show an unavailable comparison if the first value cannot fit. **By fact** keeps the full reading. Reuse
the existing bibliography to populate the current popover without further requests. A new reading
retires the comparison and its return target. Focused synopsis visits keep their own evidence.

Keep the selected synopsis separate from a general Sources visit. Only the active disclosed passage can publish
its statement, footnotes and correction controls to this Subject’s footer. Switching languages or candidates,
hiding the passage or replacing the reading retires the previous selection. The [exact reading](#exact-selected-synopsis-sources-contract)
checks the original binding again and returns to the selected version in Sources.

When a synopsis fact has no disclosed excerpt, link to the reading beside its citations. In general
Sources, open the current synopsis section in the same Realm or Global reading and preserve the return
to the reading position or shelf. Only a matched exact visit can restore a specific version. Reuse its
protected return link. Leave the text and the decision to reveal it to the Subject reader.

On the general Global reader, offer **Cited by** for a work when the matching released vocabulary declares
the inverse of `schema:citation`. Open the existing paged inverse relation reader. Count only explicit citations
from one work to another. A reference attached to a catalogue fact, an outbound URL or a related work supplies
no such edge. Keep Realm visits and focused synopsis visits within their own scope.

### Open and retry Sources

The Sources entry on either page opens `/subjects/{id}/{slug}/sources`, a companion reader outside the
Composition view template. It uses the ordinary anonymous `GET /v1/subjects/{id}` with the existing language chain,
current disclosure and one-hop merge handling. Stale identities redirect to the current subject and retain the
query and fragment. Missing and hidden subjects use the same concealed not-found state. Denied, invalid, changed
selection and unavailable responses remain failures; retry reads the same address again. Unsupported and concealed-missing
responses offer no Retry.
Only an explicit keyboard Sources retry from the focused Retry button keeps focus on that surviving control or
moves it to the current Sources heading when the control disappears; pointer retry performs the same read quietly.

Use the focused Retry click's zero detail to admit keyboard intent; moving away and back, Tab, window blur,
a later pointer press, navigation, locale or Context-reader changes retire that intent, and pending retries issue only
one read.

The page groups the currently disclosed selected facts by field, using emitted property labels and released Type
labels with the existing locale fallback. It follows the overview's selected rank, summary-language and safe spoiler
rules. Citation parts belong to the individual selected value; a citation is supporting material, not a verification
badge. Values with no citations remain visible with an explicit notice. Related values use only supplied public
labels, with no per-field target reads. Document and media locators are reading pointers, never rendered IDs, prose
or externally fetched images.

The overview opens the bibliography with the route fragment `#references`. Keep the overview preview
collapsed. If the full reader has a single reference, show its uses immediately. **View fact** focuses the
selected value and **Back to reference** returns to that exact use. The linked subject title returns to
the same edition. Keep the dedicated return for an exact synopsis or a different reading position.
Use the overview's localized dates at their declared precision in the fact list, notes and reference
uses. Retain the full notation for uncertain dates and unsupported calendars. The preview can show a named source’s host beside
its title. Keep the path visible on untitled citations and in **By source** so two titled references on
one site are distinguishable before opening them. Retain the full admitted destination on each link.

Reuse the existing Sources presentation for any actually returned reviewed provider name, URL, licence and
attribution and for separate cover credit. Provider metadata remains subject-level metadata, never evidence of a
particular field's support. Missing metadata and unknown cover rights are explicit; a structured-data licence does
not license authored text or images. This reader does not create a metadata producer or infer provider identity from
a citation URL.

## Why this value?

In Sources, **Why this value** opens the Subject’s `/value` route for a scalar statement, addressed by the exact
property and statement ID. A fresh, authorized current Subject read establishes its value, selected rank, qualifiers,
references, actual Context and statement release/revision. The latest subject revision and acceptance alone never
establish selection. A changed selection, unresolved reading, suppressed field, concealed read, denial and failed read
remain distinct from native unknown-value and no-value assertions. Metadata keeps its actual language and fallback.

The page reuses the ordinary value and document renderer. Only an authorized document representation in the current
response can supply text; a locator is unavailable text. Citations are supporting material, with no verification or
rights badge. Sources, Changes, existing review and the current reader remain available as navigation.

Review metadata comes from the exact emitted slot. Keep only metadata of the selected statement.
When a current page omits that statement but returns a continuation, follow it in the same visit.
Each turn reads at most four pages of 20 candidates, including the requested page. Each page
rechecks access and selection. During continuation keep the admitted value and citations visible
and explain which decision is still being checked. Stop on a changed selection, missing access,
failure or repeated cursor. Pause follow-up reads while hidden or offline. At the limit show
that this decision was not returned and offer another turn if the server provided a continuation.
An absent row never establishes rejection or erased content. Emitted relation metadata is required
to address relation slots; without it, review information is unavailable. A link carrying another Context cannot
silently fall back to Global; the existing Realm resolver still owns that native binding.

The session BFF preserves caller authorization and continuity and marks responses private/no-store. The existing
safe change-detail adapter can explain the selected statement’s exact revision when supplied and matched; its
generated native binding validates the exact Subject/revision and supported closed response before explaining it.
Concealed, denied and unavailable detail stays explicit. No historical snapshot or write authority is assumed.

Each value loader result starts a read episode; the browser rereads under its observed current reader before displaying it.

With a Realm and a non-Global Context, the loader returns only a visit marker. The observed reader requests one
current Realm overview. Its selected population, Context and planned Subject must all match before the value
reader can render the exact top-ranked statement, qualifiers and grouped citations. A changed selection clears
that evidence. A fallback to Global cannot answer this request. The reader preserves the Realm on Subject and
Sources links. It makes no candidate, history, sharing or correction requests and accepts no continuation.
The one ordinary signed-in preferences read still gates spoilers. Neither cost depends on other Realms.

In the by-fact view, **Why this value?** opens the selected statement in its observed Global or matching Realm
Context with a return to Sources. Keep focused synopsis visits separate. Offer a correction for an eligible
value only with current permission. A signed-out Global visit uses the anonymous loader result directly.
Only a current member reading with admitted proposal advice can expose the correction or comparison links.
Show member permission problems alongside the contribution controls after the evidence.
A supported descriptive field links to the existing Details candidate
comparison with `candidateField` selected.
The private review remains explicitly opened after session preparation and uses its existing CSRF-protected BFF;
no candidate or authenticated overlay enters the public sources response. Back to subject returns to that same
public subject. Relation-edge slots continue through their existing target-aware readers.

Unavailable value-explanation reads offer Retry this page with the exact attempted cursor and the producer's
returned session, or the attempted session when no page returned; Back to first page deliberately abandons the
continuation. Denied, missing, invalid or changed readings retire recovery. A new turn hides the previous explanation.
A changed transport or locale rereads from the first page unless it also supplies a new initial reading.
Recovery stays inside the existing viewer/session and visit lifetime; saved controls belong to the read that offered them.
Explicit More, exact-retry and reload results focus the mounted “Why this value?” heading with a visible focus ring
when the same focused keyboard action still owns the read and current result and its opener has disappeared; a surviving
meaningful opener keeps focus. Pointer activation, background/resume work, intervening pointer, Tab or focus movement,
movement away and back, window blur, and retired reads remain quiet; initial and hydration reads do not move focus or add
a completion announcement.

## Sources correction visit

Follow the [released citation properties](../../../packages/definitions/docs/evidence.md#subject-reading-and-citations)
for work relationships, explanatory notes and reading links. Offer only properties admitted for this Type.
In the statement editor, keep a source’s work or edition, title, URL, archive, retrieval date and passage
locators in one reference group. Give each independent source its own group. The work picker uses public
suggestions and the current released targets. Native proposal validation still decides admission.
See [Sources presentation](#selected-fact-sources) for how readers inspect each use.

Sources keeps selected evidence, reviewed source-record attribution and licence, authored-text rights and
cover rights separate. A visible fact, validation result, citation or historical revision grants neither
correction authority nor provenance. Current native subject:propose action is the only mutation authority;
missing action data is unavailable, while a confirmed empty action set refuses correction. Private action
data is never emitted by SSR.

Correction eligibility is limited to the exact currently disclosed own scalar evidence allowed by the native
action projection. Selected or historical evidence does not establish a writable candidate. If the selected
Context or Realm is unsupported, the page explains that scope and drops its unsupported intent. A
Global-only correction requires an explicit fresh Global choice before the existing editor mounts; the
editor then reacquires the current Global Subject and action advice, and commands reauthorize.

Exact selected-synopsis Sources follows the [synopsis owner contract](#exact-selected-synopsis-sources-contract),
including independent document admission and the final selected-slot check. Correction inspection uses that
same native query through the existing authored editor and creates no draft. Document-property admission is
a shared leaf so Person biography does not import the authored editor. General Sources remains independent;
its facts, citations and locators do not establish selected admission. Identity never comes from an href,
spelling or locator; the existing Sources reader owns return and focus. Focused selected-synopsis Sources,
retry A-B-A/focus, publication current-read and discovery cases remain the written pins; no extra tests for
this query-mapping boundary.

The destination rereads current admission and selection. Proposing or accepting a candidate never injects it
as selected support. Reader replacement retires pending reads; retries retain their exact command custody.

### Inspect selected evidence and current correction entry

- Touches: one bounded selected Subject read, reviewed metadata and native correction-action preparation; comparison uses its existing page cap.
- Bound: existing evidence/reference budgets, one deduplicated native Global action resource, no per-citation permission reads or remote body fetches.
- Reference lookup: the first ambiguous case is two same-title entries on one host. Previously a reader
  expanded entries individually. On the first query, normalize the admitted bibliography text in memory,
  keeping source text separate from each use. Scan that text once per term (160 input characters at most)
  in reference and occurrence order. Keep ten matching uses per page and count all matches, including the
  eleventh. A new query restarts on page one. The index grows with displayed evidence only. No additional
  read, raw document search, background fetch or persisted query. [Synthetic editions](../../../apps/web/src/stories/subjects/sources/reference-finder.stories.tsx)
- Growth: unrelated sources, candidate history and authority history do not grow selected evidence bytes or the fixed comparison handoff. Native action preparation includes current authority and disclosure work.

## Upstream updates on Subject Sources

On the ordinary Global Sources visit, current readers can open the exact evidence URL and source date from the
most recent upstream reports for the displayed Subject. The report list uses a separate current native read.
The page keeps selected facts and their existing correction actions available when the report read is unavailable.

Signed-in readers with current Global permission for `subject.report_source_update` can submit the public
evidence URL and the date shown there. A submission records an observation. Catalogue corrections still use the
ordinary cited proposal and adoption journey. The author sees success after a native receipt, and the report
list uses a fresh native read. An unconfirmed submission can be retried with its original URL, date, and key
during the same visit. Changing the Subject, locale, or reader retires that visit. Exact synopsis evidence and
Realm Sources keep their own scope. [Native report contract](../../../services/kernel/src/semantic/docs/editing.md#external-source-update-reports)

## Choose a supplied work synopsis

The Description for games and visual novels, movies, video works, episodes, series, books, chapters,
document works and software shows only disclosed best-rank `schema:abstract` assertions. Document languages stay
separate; fallback selects the initial choice without changing interface locale or implying source language,
authorship, verification or translation. Person/Character readers stay unchanged.

Keep each selected document bound under statementDocument to Subject, candidate, document ID/digest, exact
language and availability. A filled body needs no request; selecting a missing body or retrying makes one
readPublicSubjectDocument request whose fresh result repeats the binding. Empty is success; unavailable
references, missing bodies and failed reads stay distinct. Short-description fallback stays labeled.
Qualifiers/references stay with the assertion, never a page source record; text and evidence share the
whole-association spoiler gate.

Summary Retry owns an AbortSignal. Reader/session, Subject, Context/Realm, release, locale, selection,
navigation or unmount retires the attempt; unique identity blocks A/B/A revival and late results even if
abort is ignored. Same-language candidates stay separate in native order unless disclosed citation metadata
distinguishes them. General Sources and authored-field correction retain only selection, expansion, safe
focus and bounded via intent for the current candidate, digest, language, Subject Context, Realm, locale and
observed release: at most 2,048 characters and UTF-8 bytes. Store no prose, body, credential or editor
state; restore only an exact current candidate. General Sources is independent; exact selected-synopsis
Sources carries the original selection through native admission and the mounted Sources visit below.

### Exact selected-synopsis Sources contract

The optional `selectedSynopsis` query on the existing Subject operation compares the original locator
through Content admission and a final Semantic selected-slot pass. Its closed result is `matched` with one
redacted fact, Context and release, or `changed`, `missing`, `unsupported`, or `unavailable`. Sources
carries the original validated synopsis return intent through its loader and current-session refresh; the
authored correction inspects the same query and creates no draft. Deliberate general Sources visits remain
independent. The native projection and mounted consumer use this contract together; integration acceptance
verifies their combined behavior.

Unsupported exact Context/Realm visits stop before Global resolution (native HTTP 409; the Web reader names
the unsupported scope). Each mounted request owns a new attempt identity, including A/B/A refreshes. Active
term-head and bounded slot probes preserve original support; the existing 256-related-target refusal now
precedes Access preparation. The date story fixture supplies its Gregorian calendar explicitly, preserving
the existing publication-date assertion. Broader native/browser acceptance runs after integration.

The optional selected-synopsis query composes with all existing review-identity sources, including
cross-media sources; the HTTP schema retains those source variants.

Sources loader data carries only a fingerprint of its original visit, never the comparison operands. The
mounted attempt privately retains and verifies that visit before refresh. The existing return anchor keeps
synopsis intent in its activation closure; its DOM href names only the current reading section. Ordinary
activation rereads and restores the exact current binding; modified activation opens a fresh reading without
saved selection. Subject-scoped native fixtures explicitly grant the reader and proposer permissions they exercise.

The comparison binds one original tuple: Subject and holder, schema:abstract, statement, resolved Global
Context, Subject release, Content document ID/digest, exact supplied language and observed page
release/Realm constraints. Fresh native rank/adoption and Subject currentness must admit that tuple. Never
substitute a sibling/preferred assertion, replacement document, merged holder or language. The request is
intent, not authority.

The producer compares the tuple, Content independently admits the exact document under current rights/source
fences, and Semantic revalidates the selected slot before serialization. Return one redacted fact plus
admitted Context/release. Keep document operands, body, identity locators, native revisions and fence
evidence server-side, out of DTOs, DOM, accessible names, telemetry and errors. Qualifiers/references come
only from the matched statement; admitted empty citations stay empty. Attach no page sourceRecords or
sibling citations. Citation does not grant body rights.

Only exact Global selection is supported; non-Global Context/Realm is unsupported before Global resolution.
Malformed input is invalid, concealed absence missing, changed binding changed, denial denied, and
timeout/dependency failure unavailable; none reveals tuple details. Rank change, retired assertion,
replacement digest/language/document, merge, withheld body or erasure cannot bind another row. If a rank
change still admits the same row, run native evaluation again. Final Content reference/fence checks remain.

The installed explainSubjectSources projection uses the independently admitted selected fact before ordinary
language preference, including a non-default language choice. Its closed native result preserves exact empty
citations and omits the document comparison operands. Before Sources or authored correction uses a matched
result, the Web consumer compares it with the same current Subject statement: candidate ID, current document
locator, best rank, qualifiers and exact references must agree. The mounted consumer also binds this result
to its original visit and reader attempt; general Sources continues to project current facts independently.

Phone and desktop selected-synopsis Sources retry and authored current/candidate comparison stories consume
recorded native selected-slot responses, keep those exact citations, and return keyboard retry focus to the
surviving opener or heading. Source observation on Sources uses the installed KernelClient observations GET.

The authored fixture answers the optional `selectedSynopsis` query with the closed native component only for
the exact statement, document, digest, language and Subject release, and returns `changed` for any other
operand, so selected authored cases exercise the native contract rather than an unchanged read.

### Cost and acceptance bounds

Keep selector admission at 512 entries/262,144 UTF-8 bytes; never drop a choice to fit. Native definitions
allow 104 properties/Type, 32 slot entries, 16 qualifiers and 16 references of 16 parts. Exact lookup
examines at most 32 current slots and emits one fact; one statement has at most 273 snaks and 256 unique
related targets. Charge the full exact component, labels included, against 262,144 bytes. Body limit remains
2,097,152 bytes; imported source references remain capped at 128.

Each exact attempt uses one Subject operation, one internal Content document admission and one final
selected-slot validation, with no per-reference calls or alternative search. readPage stays within 16 native
reads, cost 128 and 15 dependent documents; exact lookup cannot use those 15 to search alternatives.
Definitions use at most two uncached pointer/release reads. SSR and hydration are distinct; together the
exact path makes at most six external native requests. Pool concurrency is one. Attribute Source records to
actual proof points; infer no universal 32/128 cap or broader Sources byte limit.

Growth checks use 64/512/4096 irrelevant same-Subject candidates, slot/revision history and source records
while selected fact/document/evidence stay fixed. Require fixed rows/bytes, constant examined
rows/statements, logarithmic blocks across native Access/Content/merge homes, and measure removed rows.
Repair exercised history, merge support and target fanout within existing authority or refuse before
over-budget fanout; do not raise caps.

### Selected synopsis correction visits

Correction retains the exact validated via locator through authored addresses and refresh/review as intent
only. Inspect the current Global best-rank assertion after matching active release and exact
candidate/document/digest/language. Explain unsupported Context/Realm before Global labels or editor reads;
an explicit fresh Global visit drops selection. Inspection creates no draft/action. Authoring owns current
advice, proposals, confirmation and uncertain-result recovery. Replaced visits, including A/B/A, retire
payload/focus; return rereads and restores only an exact current match, otherwise announcing
changed/unavailable. Retained authored search stays within 2,048 characters and bytes; metadata remains 512
entries/262,144 bytes and summary fragments 2,048 characters.

The return reading focuses the current synopsis when its saved binding changed. The spoiler gate controls
whether Sources can show correction and sign-in for that association. Imports owns Sources/editor
integration, Web owns mounted lifetime/navigation, Semantic owns exact public fact meaning, and Content owns
document admission, erasure and publication.
