# Acceptance for external contributions

Start with [one correction](#on-demand-contribution-acceptance). The
[Imports brief](imports.md) separates this public path from authorized provider jobs.
Use the same question at every boundary. Can another person identify the same record,
understand the evidence and tell which change reached the reader?

## On-demand contribution acceptance

Use two printings, a source URL pointing to one of them and a second contributor with
independent credentials. Keep an existing selected value as a control. Repeat with the
source offline once the evidence has been recorded.

| Action | Decisive observation |
| --- | --- |
| Acquire the source | Read one chosen HTTPS record or regular local file. Compare the UTF-8 text, digest and citation. Preserve the URL fragment for the citation. Send no REZICS credentials upstream. A file needs a public evidence URL. Reject oversize or unsuitable input without exposing local paths. |
| Choose the destination | Look up the ISBN directly and through its Open Library URL. Compare printing, language, publisher and Work. Partial results cannot rule out another match. A moved identity requires a new lookup. Nothing is proposed merely by opening an edition. |
| Report a change | Record a valid source date and URL on the Subject. A different reader sees both and the recording time. The selected value, revisions and candidates stay unchanged. An exact retry returns the same receipt. Changing the date under the same key fails. Invalid dates, credentials in URLs and unauthorized callers create nothing. |
| Propose a value | The second contributor checks the evidence and can reuse the URL as an editable reference. Inspect the exact pending candidate, its grouped reference parts and the actor behind each operation. A report is optional. The proposal can exist without either automatic adoption or another upstream lookup. |
| Recover the receipt | Lose the response after submission. Repeat the same prepared change, account, destination and key. Find one proposal. A confirmed refusal, an unavailable read and an uncertain write require different recovery. A revoked caller cannot use a saved receipt to retrieve a protected result. |
| Check publication | Open **Proposal status** for that exact Subject, candidate and revision. Compare undecided, accepted but unselected, rejected and selected states. Read the current Global decision, rank and selected statement independently. A different proposal for the same property cannot satisfy this receipt. |
| Recheck disclosure | Hide the Subject or withdraw evidence between visits. Reopen the reference, proposal and selected fact as a guest and as each contributor. Recheck current authority on read, retry and correction. Never show a cached private value or infer zero from concealed evidence. |

Use the [tool and CLI cases](../../services/importer/tests/on-demand.test.ts),
[two-actor native case](../../services/kernel/test/semantic/source-update-reports.test.ts)
and [Web recovery examples](../../apps/web/src/features/catalogue/source-update-reports.test.tsx).
On the mounted [Sources visit](../catalogue/sources.md#upstream-updates-on-subject-sources),
a lost receipt allows an exact retry. A later list failure after acknowledgement allows a reread
without another write. Check the independent visit with a reader who can see the report but
cannot add one.

### Check a sourced image

Give one image two proposed placements. The file retains one source, rights holder, licence,
via credit and source digest. Each statement retains its own role and frame. A gallery entry
rejects frame options. Metadata permission cannot substitute for image rights.

- An accepted reservation (HTTP 202) alone produces no candidate. Poll the exact reservation
  within the [on-demand bound](../../services/importer/README.md#propose-a-sourced-image).
  A pending or uncertain result resumes with the same account, API origin, key, source file,
  property and framing. A rejected or mismatched file creates no statement.
- Only the matching available image can be proposed. Check independent selection, Content’s
  re-encoded served variant and credit, then takedown and reuse in the second placement.
  The journal cannot restore a withheld variant.

### Trace the observation

Open [Coverage](../catalogue/sources.md#citation-coverage) for the corrected edition.
Two locators for one publication can explain a value without proving two independent checks.
A newly reported source date does not increase the support for a selected fact. When the
correction is selected, follow its citation back to the same printing and return. Keep page
counts, Work word counts and the number of bibliographic entries in separate units.
[Semantic acceptance](semantic.capabilities.md) owns the selected evidence and Context behavior.
[Search acceptance](search.capabilities.md) owns what a disclosed page can show.

## Operator and development acceptance

Use this section for an explicitly authorized source, converter change or development fixture.
An operator run grants no public scope. Use permitted, pinned input and the ordinary account-key
client. Separate pure [conversion](../../packages/conversion/README.md#source-mappings-and-rights),
proposal delivery, independent review, selection, current reads and served navigation.
Keep the registered source revision, converter revision, exact source tuple, content digest,
native binding, selected candidate, rank and citation together for each claim.

## Ordinary import and recovery acceptance

For each adapter, compare a first import, unchanged reopen, supported change, disappeared
field, denied or unavailable dependency and a corrected reimport. A change in a reviewed
dependency can alter the result even if the source bytes are identical.

1. Inspect the planned new, changed, vanished and omitted records. Preview changes no public
   state. Malformed, truncated, cancelled and mass-loss inputs preserve the last complete
   baseline. A subsequent valid input can still proceed.
2. Observe the sealed command before simulating lost delivery. Require the same actor,
   destination, body and key under current authorization before replacing an effect. Distinguish
   a known conflict, a terminal refusal and an unknown outcome. A transport success with a failed
   command inside a batch remains a failure.
3. Check current ownership, dependencies, editorial selection and source fences at both
   the Subject and source tuple, including on unchanged and cached results. Remove only proposals
   or selections managed by this source. A withdrawn record, independent correction, rejected
   candidate or takedown must survive a refresh.
4. Apply the same checks to a source-only revision. Compare the [current evidence](../../services/kernel/test/imports/source-only-provenance-refresh.test.ts)
   with the prior citation even when its displayed value is unchanged. Preserve exact cited
   external identifiers when a related target cannot be resolved.

## Source-specific outcomes

### Bangumi people, works and games

- Keep identity, names, biography, career and credit independently observable. The Type 1 name
  uses `und`. Only `name_cn` or the exact PersonDetail key `简体中文名` supports `zh`.
  Ambiguity withholds that name alone. A career needs the current Person, key, careers Scheme,
  bound Concept, released `wdt:P106` and exact citation. Pure conversion cannot establish an
  occupation or equivalence. See [names](../../packages/conversion/tests/bangumi-person-names.test.ts)
  and [career publication](../../services/importer/tests/showcase-bangumi-person-careers.test.ts).
- Verify [official websites](../../services/importer/tests/bangumi-official-websites.test.ts),
  descriptive links, copyright notices and [work evidence](../../services/importer/tests/bangumi-work-evidence.test.ts)
  as distinct facts. A malformed neighbor must leave a supported fact intact. A Game needs
  independent adoption of its identifier before public readback. Compare [names](../../services/importer/tests/bangumi-game-names.test.ts),
  [publication dates](../../services/importer/tests/bangumi-game-publication.test.ts), platforms
  and genres before following [credits](../../services/importer/tests/bangumi-creator-credits.test.ts).
- For anime 233, follow the current Episode membership and order, staff, voiced cast and
  Characters. Check `schema:isPartOf`, `wdt:P725` and `schema:character` endpoints.
  Only `wd:Q95074` is a Character. Each appearance has an exact source row and supported role.
  Voice credits keep the `wdt:P453` qualifier. Return to the issuing work on phone and desktop.
  Preserve `und` aliases and citations. Episode membership alone cannot establish a Season or cover.

### Bangumi light novels and anime counterpart

Compare BookSeries 499 with volume 26 and BookSeries 2815 with volumes 5329 and 10862.
Check the durable tuple and current ID and Type for each, the exact `und` aliases,
`wdt:P179` memberships and series publisher. Follow the second series to anime 233 through
`rezics:crossMediaCounterpart`. The series and adaptation retain distinct identities.

Series-level individual credits 6023 and 5839 on 499 and 1466 and 1467 on 2815 are
`property_not_admitted` gaps. The series profile also excludes the Bangumi identifier, date
and summary. Check the exact diagnostic before submission. A volume can retain its own admitted
facts but cannot gain an invented credit. The series binding uses its tuple and Subject ID.
[Admission](../../services/importer/tests/bound-admission.test.ts) ·
[Publisher](../../services/importer/tests/showcase-books.test.ts) ·
[Native readback](../../services/kernel/test/imports/showcase-books.test.ts) ·
[Served journey](../../services/kernel/test/imports/showcase-books-journey.ts)

### Composed Person and Character acceptance

Keep the original Bangumi `person:1916` and VNDB `s224` claims. A matching name or credit
is insufficient. Review the [independent evidence](../../services/importer/README.md#selected-acquisition-and-publication)
and select both identifiers separately. With the required merge grant, submit the reviewed pair
once. A 202 needs the correct operation Location. Observe publication, then read both originals
through the public reader. Both must lead to one canonical Person with both identifiers.

- Reopen a lost acknowledgement, refusal, pending operation and withheld original. Follow the
  sealed journal without a second merge. Separate admission, completed operation and independently
  visible survivor. Check [replay](../../services/importer/tests/showcase-person-merge.test.ts)
  against the [native merge](../../services/kernel/test/imports/identity-person-merge.test.ts).
- Follow the Angel Beats 1851 and CLANNAD v4 credits. Both cite their original endpoints and
  resolve to the current Person. Inspect each relation’s original ID and `related[id].redirect`
  alongside the survivor’s summary. A credit locator still works with empty relation groups.
  [Original endpoints](../../services/importer/tests/showcase-person-identity.test.ts) ·
  [Person visit](../../apps/web/src/stories/subjects/people/person-credit-visit.test.ts) ·
  [Redirects](../../services/kernel/test/semantic/merges.test.ts)
- Independently reread selected Character names, traits, measurements, appearances, performer links
  and the credited image. A change requires evidence for each changed value. Keep the performer
  separate from the role. Check the [composed example](../../services/importer/tests/showcase-person-character-credits.test.ts),
  [media receipts](../../services/importer/tests/showcase-media.test.ts),
  [native Character facts](../../services/kernel/test/imports/showcase-bangumi-characters.test.ts)
  and [work visit](../../apps/web/tests/character-work-visit.test.tsx).

### Open Library Work publication date

Take matching Work and Edition records from the five-column TSV. Only the Work’s optional
`first_publish_date` supports its independently cited `schema:datePublished`.
Compare source precision, malformed and missing dates, digest changes and the Edition’s separate
`publish_date`, ISBNs and page count. Check [conversion](../../packages/conversion/tests/open-library-first-publication.test.ts)
and [adoption and public reads](../../services/kernel/test/imports/open-library-first-publication.test.ts).
Exclude unlicensed text and covers.

### Open Library Edition page-count correction

Use Edition `OL7353617M` with an independently adopted correction. Compare retained revision 28
with a synthetic competing revision 29 in [refresh review](../import-review.md#review-an-open-library-edition-page-count-refresh).
Keep both source observations and a fresh Global selection visible. Commit the incoming proposal,
lose the response and submit the same request again. Independently read the separate Work, the
unchanged editorial selection and one competing candidate.
[Native Edition and media case](../../services/kernel/test/imports/openlibrary-cli-edition-media.test.ts)

### VNDB facts, tags and relations

Check genuine COPY headers, native keys, exact table origin, source revision, null and empty
values, Release names and aliases. A [credited name](../../services/importer/tests/showcase-vndb-credits.test.ts)
must come from the selected alias. Relationship notes cannot supply that spelling.
Exclude user lists, notes, votes, prose and images from the catalogue import.

- **Relationships.** Verify the directed `wdt:P144` assertion for `side` and `par`.
  Reciprocal rows contribute both citations to one directed assertion. Check reversed rows,
  cycles, unselected endpoints and retirement of managed links. Each endpoint needs its own
  current identifier, Type and facts fence. A valid public Bangumi link can support a counterpart
  between VNDB v2002 and Bangumi 3154 without merging them. Reopening unchanged input cannot
  retract another link. [Work graph](../../services/importer/README.md#cross-media-work-graph)
- **Vocabulary.** Check current Scheme, Concept and parent membership independently. A label,
  deprecated-only URI or invalid ancestor cannot admit a tag. Withhold only affected dependents
  when a binding disappears and recover it on unchanged source after restoration. Select the
  cited parent before its work membership. Preserve category, role and spoiler level. Use the
  exact current Kana Work/tag response for weights. COPY aggregates cannot replace it.
  [Tag evidence](../../services/importer/README.md#reviewed-vndb-tags-and-character-vocabulary)
- **Continuation.** Keep genre and keyword streams independent on one handle. Distinguish
  exact zero from unknown. Recover an uncertain adoption at generation 32 across reopen, a later
  lookback, head changes and another property’s pending prefix. Replay the prepared keys before
  matching acknowledgements. Stay within 32 steps per invocation. Merely advancing past page 32
  does not exercise lost delivery.
- **Scores.** Separate [provider statistics](../../services/kernel/src/rating/README.md#provider-source-statistics)
  from a [private vote](../library/import-vndb.md#native-score-review). Require a current question
  and vote, explicit per-row consent and exact native units. Distinguish zero, clear, absence and
  no votes. Compare unchanged, changed and failed refresh, exact replay and reduced or revoked
  authority. [Statistic cases](../../specs/imports-vndb-statistics.test.ts) ·
  [Native wrapper](../../services/kernel/test/imports/vndb-statistics-outcomes.test.ts)

### Wikidata and media

Use item JSONL with genuine revisions. Preserve time precision, timezone, before and after,
including explicit zero. Keep absent fields absent. For quantities, check the exact amount,
bounds, unit and qualifiers. Unsupported or narrowed qualification withholds the whole
measurement. [Conversion](../../packages/conversion/README.md#exact-quantity-handoff) ·
[Native quantities](../../services/kernel/test/imports/exact-quantity-qualifiers.test.ts)

Apply the [image checks](#check-a-sourced-image) independently to providers that admit images.
A structured-data import confers no Commons or cover rights.

## Native command acceptance

Use real Auth, Access, API and media-worker paths for these observations. The
[operator contract](../../services/importer/README.md#command-line-metadata-and-recovery)
owns invocation, journal formats and limits. Keep denial, pending delivery, omission,
unavailability and confirmed effect distinct.

| Risk | What must be observable |
| --- | --- |
| Unsafe input or lost baseline | Exercise [all four formats](../../services/kernel/test/imports/cli-file-admission.test.ts), [scalar feeds](../../services/kernel/test/imports/provider-cli-native.test.ts) and [cancellation](../../services/importer/tests/cli-upstream-cancellation.test.ts). Reject malformed replacements before new Auth or publication effects. Cancellation cannot seal an empty generation. Show valid successor and mass-disappearance refusal. |
| Incomplete generation | [VNDB materialization](../../services/importer/tests/vndb-materialization.test.ts) stages a complete set and publishes in pages of 16. Advance the complete pointer only after required members and effects are durable. A changed pending archive, invalid record or mass loss cannot replace it. Continue selected metadata from the last consumed offset. A stalled page is a gap. |
| Ambiguous ownership | [Concurrent operators](../../services/kernel/test/imports/concurrent-cli-owners.test.ts) refuse a second writer for one alias before effects. Check independent aliases, cancellation and exact reopen. [Mid-run revocation](../../services/kernel/test/imports/cli-midrun-authority-resume.test.ts) stops replay without destroying sealed work. Restore the grant and resume the same intent. |
| Uncertain delivery | [Lose a bulk acknowledgement](../../services/kernel/test/imports/cli-ack-recovery.test.ts). Preserve the original sealed bytes and key, prior selections and complete baseline. Confirm receipt before successor work. Compare [ordinary provider restart](../../services/kernel/test/imports/cli-sealed-source-resume.test.ts), where VNDB validates replacement input and Wikidata drains sealed work before replacement stdin, with [explicit sealed resume](../../services/kernel/test/imports/cli-sealed-resume.test.ts), which needs no replacement input. |
| Mixed batch results | Force a retryable 503 inside a successful HTTP response. Observe reduced pressure and bounded retries using the same prepared request and original deadline. Preserve the first unresolved command on exhaustion. A typed refusal is never counted as an effect. [Backpressure](../../services/kernel/test/imports/cli-native-backpressure.test.ts) · [Proposal diagnostics](../../services/importer/tests/reviewed-catalogue-proposal-diagnostics.test.ts) |
| Cover refusal | [Reject a cover](../../services/kernel/test/imports/cli-rejected-cover-recovery.test.ts). The same source retains that terminal result. A changed source uses a distinct request. Independently verify availability, review, adoption and served variants before claiming recovery. |
| False progress | Compare stored classification counts with the committed prefix and pending pages across reopen. [Inspection](../../services/importer/tests/inspect-cli.test.ts) reads bounded state without a generation-wide count. A stale receipt, command preparation or expected startup phase cannot stand in for the operation actually reached. |

## Receiving, browser and growth acceptance

**Publication.** Check [ordinary API outcomes](../../services/kernel/test/imports/api-outcomes.test.ts)
with the installed identity, History, Access and Content bindings. Review new, changed and vanished
provider records through the [review queue](../import-review.md#provider-queue). Keep the exact candidate
and return to the issuing queue after a decision. A different reviewer can compare current Global and
Context selections independently of the submitter.

**Sources.** Read the [exact selected synopsis](../catalogue/sources.md#exact-selected-synopsis-sources-contract)
from the current Subject. Match the property, statement, citation, rights and authored document.
Exercise unchanged, replaced, erased and inaccessible selections. Switch between two Subjects and back
during retry. A stale result cannot replace the active visit or steal focus after another action.
An empty successful deletion response has no JSON body. Separately check concurrent erasure and identity
contention with Semantic and Content. A sequential deletion cannot establish that race.

**Discovery.** Follow admitted Work, Edition and Release facts through proposal, acceptance,
selection and [independent discovery](../../services/kernel/test/imports/discovery-user-cases.test.ts).
Check the applicable Search facets, Collections, Zone sources and TypeLists under their own grants.
Repeat as guest, editor, two independent Library owners, delegated or reduced-scope caller,
suspended account and revoked caller. Hide a Concept, fence a source, redirect an original and
revoke access mid-visit. Membership, negation, order, counts and continuation must all respect
the change. A public facet can enumerate values without revealing a population count. A tag,
name or website alone cannot establish a platform, literary form or complete population.

**Private import.** The Library owner checks selected rows, partial application, retry and
confirmation in [retained metadata](../../services/kernel/test/library/list-import-metadata-coordinator.test.ts),
[entry values](../../services/kernel/test/library/entry-import-metadata.test.ts),
[VNDB](../../services/kernel/test/library/list-import-vndb-http.test.ts) and
[Bangumi](../../services/kernel/test/library/list-import-bangumi-http.test.ts).
Read the current Library independently. Retained progress cannot manufacture a consumption event.
Neither a catalogue publication nor a source statistic demonstrates private import.

**Growth.** At three scales compare conversion, staging, admission, API writes, interrupted
reconciliation, omission, retirement and current reads against the
[operation bounds](../../services/importer/README.md#operation-bounds-and-growth-evidence).
Record statements, rows, bytes, pages, fan-out and commands for the measured selection, including
negative and resumed cases. A bounded fixture or conversion run does not establish
[native growth](../../services/kernel/test/imports/growth-outcomes.test.ts).

## Operator and showcase qualification

The [combined driver](../../services/importer/src/dev-fixtures/walk/imports-public-journey.ts)
uses the [Importer’s scoped commands](../../services/importer/README.md#selected-acquisition-and-publication).
The operator selection uses four independent licensed fixtures. The catalogue selection uses
one fresh published development seed. The ordinary contribution path has neither prerequisite.

| Case | Required observation |
| --- | --- |
| I01 | Bangumi JSONL through the ordinary client, including independent cover rights, current facts and unchanged reopen. |
| I02 | VNDB COPY archive through current selection and source statistics, including receipt and refresh. |
| I03 | Open Library Work and Edition bound separately, adopted names, anonymous reread and reopen. |
| I04 | Wikidata claim with the correct native identity, cited name, anonymous reread and reopen. |
| I05 | Anime, Episodes, staff, cast and Characters have current public endpoints and reachable phone and desktop visits. |
| I06 | Read the Game, Release and counterpart as separate identities with typed, cited links. |
| I07 | Find both reviewed identifiers on one canonical Person and the original endpoints on the credits. |
| I08 | Traverse the typed franchise without collapsing distinct provider identities. |
| I09 | Read reviewed tags to continuation independently for each property on the same handle. |
| I10 | Inspect the exact selected synopsis and verify it against an independent Sources read. |
| I11 | Check series 499, volume 26, publisher and membership on the current reader and both screen sizes. |
| I12 | Check series 2815, volumes 5329 and 10862, publisher, membership and anime counterpart on both screen sizes. |

### What counts as evidence

- Use isolated current journals and real sign-in. The issuer owns Origin, audience and the JWKS URL
  even where native Auth supplies the transport. Test the ordinary Global owner-grant intent with
  stable request keys, including the 201 creation and 409 replay. A 403 cannot certify replay.
  A closed grant stays closed for every unrelated feature.
- Require a separate candidate, authorized acceptance and adoption, and independent current facts
  for each operator. Keep callers sharing a source or account serialized. The cover case runs before
  seed work can consume the same quota. The catalogue requires current publication before mounted visits.
- Compare the original publication with an unchanged whole-seed reopen when qualifying composed replay.
  The first publication remains the basis for native and mounted observations. Compare provider keys,
  exact types, bound and canonical IDs, statements, ranks, qualifiers, citations, rights and endpoints.
  A completed reviewed Person merge can explain different original and canonical routes.
- Keep private evidence by revision and selection. Record completed rows immediately. A shared setup
  or seed failure has one elapsed time and leaves dependent paths unreached. Unselected rows remain
  outside the selection. A completed mounted row needs every required visit. Preserve earlier results
  after a later browser failure. Leave an interrupted row’s unknown duration unknown. Report the
  denominator and slowest measured failure. Identify the last observed operation with safe diagnostics.
The combined walk on `86390907e16f` (2026-11-16) illustrates the distinction. Only I03 and I04
passed. I01 met a cover rate limit after 898 ms. I02 lacked a confirmed statistics write.
The shared VNDB seed failed after 930,227 ms before I05–I12 could run. The result was 2 of 12
with eight paths unobserved. A successful HTTP status alone cannot confirm the write. The seed
failure says nothing about what the eight readers would have seen.

[Observation and release rules](../development/verification.md) ·
[Source-specific fixture checks](../../services/importer/tests) ·
[Native receiving cases](../../services/kernel/test/imports)
