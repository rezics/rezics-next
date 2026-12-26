# Importer

Importer lets a contributor, script or personal agent acquire an external record and submit a cited REZICS edit. The catalogue, provenance, candidate review and selection live in Kernel. [Conversion](../../packages/conversion/README.md) owns pure provider mappings. The provider-dump CLI and development fixtures are tools for explicitly chosen jobs.

## On-demand contribution

In [Encyclopedia](../../apps/web/src/features/catalogue/encyclopedia.tsx), submit an ISBN or an
`https://openlibrary.org/isbn/{ISBN}` link. Web uses only the checked ISBN for a public lookup. Open
**Current facts** on each possible edition to compare its printing and source information. Choose the
target before proposing a correction. For other public sources, find the entry by title and cite the
source in the editor. **Upstream updates** lets a contributor inspect reported URLs and add one as an
editable reference. Verify the source yourself. The reported date is independent of the proposed value.
**Proposal status** opens the exact revision with the current visitor’s visibility.

Use `@rezics/importer/on-demand` in a workspace script, or run the on-demand CLI from the repository root. Acquisition reads one HTTPS URL or one local regular file and returns the UTF-8 text, citation and SHA-256. A file needs an explicit public evidence URL. Acquisition uses no REZICS credentials. Apply the source's access and reuse terms to the chosen evidence and any copied content.

```sh
bun services/importer/src/on-demand/cli.ts acquire --url https://publisher.example/works/novel
bun services/importer/src/on-demand/cli.ts lookup --api https://api.rezics.example --isbn 9780140328721
bun services/importer/src/on-demand/cli.ts inspect --api https://api.rezics.example --subject <rezics-subject-uuid>
bun services/importer/src/on-demand/cli.ts prepare --subject <rezics-subject-uuid> \
  --statement <statement.json> --cite https://publisher.example/works/novel --key <idempotency-key>
bun services/importer/src/on-demand/cli.ts submit --api https://api.rezics.example --proposal <proposal.json> >receipt.json
bun services/importer/src/on-demand/cli.ts status --api https://api.rezics.example --receipt receipt.json
```

Inspect the acquisition before constructing the native statement. Save the `prepare` JSON output, then pass that file to `submit`. Set `REZICS_IMPORTER_TOKEN` in the caller's environment for authenticated operations. The caller selects the exact Subject UUID. ISBN lookup offers Edition candidates. Compare the records with `inspect` before choosing, especially when titles coincide. Check the ISBN, work and publication details against the source. A partial list cannot rule out another match. If the identity moves, repeat the lookup. Other records can use a Subject selected by the caller after an ordinary catalogue search or read. The proposal includes a grouped `schema:url` reference and retains the caller's key. A successful response identifies the proposal at submission. Keep that receipt for follow-up. Use the same prepared artifact, API origin and caller if delivery is uncertain. Editors can inspect the candidate under ordinary policy and separately accept and select it.

Use `status` with a saved statement or image receipt and the same API origin. It reads the exact proposal
revision, verifies the Subject and candidate, and returns the current Global decision, selection and rank.
An accepted proposal may still be unselected. An unavailable read gives no verdict. Compare the public
statement ID with the receipt candidate using `inspect` when checking publication. Both reads are anonymous
and do not retransmit the proposal or contact the external source.

Source update reports are independent of candidate submission. An authorized contributor can use `POST /v1/subjects/:id/source-updates` to report the date displayed at an external evidence URL. A later contributor can read the reports with `GET` and decide whether to propose a change. The [Source contract](../kernel/src/semantic/README.md) owns the report. Scheduled retrieval and synchronization belong to an independent Task Hub when adopted.

### Propose a sourced image

For an existing Subject, use `submitImageProposal` from `@rezics/importer/on-demand` or the equivalent CLI.
Supply a [MediaImportRequest](../../packages/definitions/src/media-import.ts) file with the exact Subject UUID in
`containerId`, a source image on a permitted HTTPS host, independent image credit and licence, and the original
source provenance with `field_group: "cover"`. Include an HTTPS `schema:url` reference for the evidence. The
following example shows the shape. Replace the example identifiers, credit, licence and source digest with
verified values.

```json
{
  "containerId": "019a1b2c-3d4e-7f00-8a00-ed170e000001",
  "sourceUrl": "https://studio.example/lantern/preview.webp",
  "credit": {
    "rightsHolder": "Lantern Studio",
    "via": { "name": "Lantern Studio", "url": "https://studio.example/lantern" },
    "license": "CC-BY-4.0",
    "obligations": ["cc:Attribution"]
  },
  "provenance": {
    "source": "lantern_studio",
    "external_id": "lantern/preview",
    "record_revision": "1",
    "converter_revision": "1",
    "digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "field_group": "cover",
    "references": [
      { "parts": [{ "property": { "id": "schema:url" }, "value": { "type": "value", "content": "https://studio.example/lantern" } }] }
    ]
  }
}
```

```sh
bun services/importer/src/on-demand/cli.ts image-submit --api "$API" \
  --request .temp/lantern-preview.json --property schema:image --key lantern-banner-v1 \
  --role banner --ratio 3:1 --focus-x 75 --focus-y 40 --zoom 110
```

Use `schema:image` for Subject artwork. Without options it proposes a cover in the original proportions.
Each optional flag belongs to the proposed statement. Its role, frame, horizontal and vertical focus
and zoom stay independent from other uses of the file. The API takes these as strings in `role`,
`aspectRatio`, `focusX`, `focusY` and `zoom`. Each side of the ratio is an integer from 1 to 64.
Focus ranges from 0 to 100 percent and zoom from 100 to 300 percent. Use the
[image editor](../../docs/catalogue/create.md#choose-images-for-different-placements) for additional crops of
an existing image. For a gallery preview, choose `rezics:galleryImage` and omit frame options.

Both properties use the Content cover pipeline and require existing import and proposal permissions.
One invocation reserves a source image, polls its exact ID up to five times and sends a single candidate
command only after Content reports the matching image available. Use a fresh key for each distinct
intent. On `pending` or `delivery-unknown`, keep the same API origin, account, request file, property,
frame options and key for the retry. A rejected image produces no candidate. A successful proposal still
needs normal editorial acceptance and selection.
[Asset lookup example](../../examples/assets/README.md)

## File organization

| Path                        | Responsibility                                                        |
| --------------------------- | --------------------------------------------------------------------- |
| `src/on-demand/`            | Single-record acquisition, exact lookup and cited proposal submission |
| `src/cli.ts` and `src/cli/` | Retained provider-dump entry and CLI composition                      |
| `src/api/`                  | Authenticated API transport and request limits                        |
| `src/providers/`            | Registration, acquisition and dump readers                            |
| `src/runtime/`              | Bounded provider runs, staging, journals and record bindings          |
| `src/ops/`                  | Operator inspection, backup, retention and recovery commands          |
| `src/dev-fixtures/`         | Development seed, showcase and acceptance walk composition            |

## Sources, mapping and writes

| Provider     | Admitted input and grain                                                                        | Rights and exclusions                                                                       |
| ------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Bangumi      | JSONL native subjects; unsupported types remain skipped members.                                | Metadata and attributed summaries: CC BY-SA 3.0. Cover rights are separate.                 |
| VNDB         | Public COPY with genuine headers and grouped native keys; API tables retain response revisions. | Permitted metadata: ODbL 1.0 and LicenseRef-DbCL-1.0; no prose, posts, user data or images. |
| Open Library | Five-column TSV Work and Edition rows with distinct identities.                                 | CC0-1.0 bibliographic metadata only; no unknown-licensed prose or covers.                   |
| Wikidata     | JSONL Q-items with genuine revisions and exact claims.                                          | CC0-1.0 structured data only; no user text, unsupported claims or Commons images.           |

Registration owns rights and attribution; a dump field, alias or caller descriptor cannot override it. Metadata terms do not license creative text or images. Active revisions are Bangumi `bangumi@17`, VNDB `vndb@9`, Open Library `open-library@5`, Wikidata `wikidata-6`, and cross-media entities `cross-media-entities@15`; selected Bangumi entities compose `cross-media-entities@15+bangumi@17`. Vocabulary revisions belong to [Conversion](../../packages/conversion/README.md#package-api).

Decision: the released Book caller binds Importer metadata to `POST /v1/source-records:setMetadata`, forwarding the sealed command and serialized journal idempotency key through the same account/session transport; HTTP 200 and 201 return the full `ImportSourceRecordMetadataResult` separately from batch observations.

Decision: every cross-media seed logical write group uses `importCommandPages`, the same UTF-8 byte accounting as transport `batches`: at most 100 commands and 65,536 bytes including wrapper and commas, with existing smaller pressure/dependency pages retained. Partitioning preserves source keys, order and sealed command bodies; writers retain known acknowledgements and resume only pending vocabulary commands. `batch` still admits one native envelope. Request-start deadlines and subset retries remain transport-owned. The retained 99-proposal Bangumi group is 87,463 stored command bytes but 87,576 wire bytes; it splits into 74/25 commands (65,305/22,285 bytes). One mixed-size proposal fixture pins that envelope, byte/count splitting and acknowledged resume; existing retry/deadline assertions stay unchanged.

Decision: `importCommandPages` isolates every identity create in a singleton request, awaited before the next page across all seed vocabulary writers and transport `batches`. Native bulk otherwise runs eight partition groups concurrently; identity-terminal creation deliberately makes one native attempt, so different partitions can still return retryable `transaction_retry_exhausted`. The retained failure shrank from eight to six to five failed creates in 312/83/70 ms with zero native contention retries; it was not a byte or HTTP deadline failure. Proposals retain their existing byte/count pages. Exact keys, sealed bodies, acknowledged work, authorization and bounded transport retries stay unchanged. The focused native create case covers sixteen distinct partitions, an actual SQL 40001, exact-key retry and receipt replay; the VNDB journal recovery and mixed-page unit cases pin sequential admission and retained work.

Decision: ordinary provider CLI and VNDB statistics writes use transport `batches`, preserving the identity-create singleton boundary across the full caller. The VNDB archive CLI requests exactly the seven `VNDB_IMPORTER_SCOPES`; only source-observation resolution adds `subject:read` for current-head reads. Auth client allowlists may be broader, but importer credentials request only the scopes required by that operation and retain real Auth and Access checks.

Decision: bulk command problems carry the required retryability classification. The importer keeps successful receipts from validated pages, including when a later page fails at the HTTP boundary. Retry and reopen use only the unresolved keys and original bodies. Bulk request deadlines begin immediately before the first upstream API call, after body and account-token preparation, and each retry uses the remaining attempt, wait and time limits.

Decision: admitted provider registrations are declared typed values (`registration-contract.ts`). The ordinary CLI and fresh seed bind them through `bindSourceRegistration`; identity, revision, rights, bounds and converter references stay off acquisition and publication. Shared manifest, digest, empty-plan, limit, review-port and source-match values live in `showcase-contract.ts` so producer modules do not import the composing seed, manifest or publication. Acquisition wrappers take the seed function as an argument and are bound once in `selected-import.ts`. Composition regression is pinned by `tests/source-registration.test.ts`, `tests/showcase-registration.test.ts` and `tests/showcase-manifest.test.ts`; unchanged fixture comparisons keep existing importer and conversion cases.

Decision: Keep showcase-publication.ts as the composition facade; durable journal storage and replay belong to showcase-journal.ts, sealed adoption and recovery to showcase-adoption.ts, current candidate and public-read normalization to showcase-current-reads.ts, and shared publication shapes to showcase-publication-contract.ts. Seed, tag, credit and profile callers import those owner entries directly; replacement selection is built only from a terminal served candidate page.

Decision: intermediate seed publication uses `publishShowcaseVocabulary` with only that stage's requirements, including its Scheme dependencies. Indexed alias/external-ID journal reads retain every matching sealed command; the manifest checks selected owner membership without reconverting owner records. Repeated completed inputs still require fresh candidate, review and public reads for that vocabulary, while newly supplied requirements retain all publication work. An acknowledged action never certifies current publication. The final `publishShowcase` retains whole-selection recovery, capability checks and validation. `tests/showcase-publication.test.ts` pins scoped journal/read work on repeat, expanded requirements and missing public readback; the existing full-publication assertions remain unchanged.

Decision: a Book result combines planned gaps, seed gaps and the final independent creator binding read. A role Concept that loses its admitted evidence after seed publication adds `missing_concept`, keeps surviving current roles and identities, and makes the result `imported-with-gaps`.

Decision: a selected Bangumi synopsis is publishable only when its exact source record and document snapshot establish CC-BY-SA-3.0 for that same work; VNDB prose stays excluded by the source rights table, and a sibling Bangumi record cannot fill a VN's unavailable synopsis observation. Final publication replays exact selected proposal bodies for prepared commands and acknowledged proposals without a candidate ID or absent from a complete current listing, then rebuilds the artifact through current review, adoption and public reads.

Decision: selected Bangumi keywords recover their exact source candidate only from a complete, stable current candidate listing. The listing uses `readCurrentCandidatePages` and checkpoints pages and adoption heads in the selected showcase journal, so an interrupted scan resumes after rechecking page one. A partial or changed listing contributes no candidate acknowledgement; the sealed proposal and normal acceptance, adoption and independent public read remain authoritative. `source-claim-unavailable` is reserved for an absent or unbound exact source tuple; a failed current candidate read retains `reviewed-binding-unavailable` when that source claim is bound.

The durable source tuple is configured alias plus exact external ID. The alias is bound to one normalized API origin before effects; destination placement is not authorization. Source records cannot choose providers or converter revisions. Importer validates external records and provider responses at entry, then trusts internal types, callers and modules. Current permission and exact source/facts fences are checked before effects. No SQL writer, extra scope or grant is introduced.

Decision: cross-media seed stderr formats only locally registered operation diagnostics; generic error text and source URL credentials, query and fragment stay private ([diagnostic contract](seed-diagnostics.md)).

Decision: expose fixed seed/publication phases and their remaining eligible work on stderr through the existing
[diagnostic owner](seed-diagnostics.md). Acknowledged writes still require current publication reads and the result
handoff; a timeout alone does not justify replaying or changing completed journal work.

Decision: plan the book selection once before the first shared Bangumi generation and include its records and
members before source acquisition and sealing. The book stage retains the complete enriched Bangumi selection,
its admission options and Character bindings, while graph and creator-credit publication remain book-scoped.
A book-only replacement of that shared generation is correctly refused as mass disappearance; never raise the
threshold or replace journal keys to admit it. Reopen keeps exact identities and requires fresh current reads.
The pinned book case covers a preceding committed non-book generation, complete admission and journal reopen;
the failure case pins the retained disappearance refusal and private-cause redaction.

Decision: acquisition mode is generation-scoped. `complete` remains the default for declared whole-source input and
may classify omissions and advance the complete-alias comparison pointer. `selected` updates named records without
disappearance evidence or membership expansion and preserves that pointer and count. Admission stores the mode so
sealing and replay use the same intent; existing generations retain their prior complete-alias meaning.

Conversion maps one selected normalized record with current bindings and exact released descriptors. It does not acquire, resolve identities, authorize, accept, adopt or read public results. Importer records source and request journals, prepares ordinary create/propose commands and retains exact actor, destination, body, key and response through retry. A run stages and validates its admitted acquisition mode; only complete mode classifies omissions before sealing. Unknown delivery resumes the same sealed intent before source reacquisition; changed terminal receipts remain distinct. Retryable 429/503 stays bounded; authorization and fence refusals remain refusals.

Catalogue graph delivery replays exact prepared keys and bodies when a retryable 503 or a failed transaction commit leaves the effect unknown. Retry uses the existing page attempt and deadline budgets. A definite refusal or an exhausted recovery stops dependent publication.

Decision: a waiter for a staged same-run dependency owned by another active record yields its parent's write-admission slot and reacquires through the adaptive scheduler before continuing; a failed dependency leaves its parent unclassified for sealed replay. This keeps earlier effects and exact pending bytes intact at width one.

## Command line, metadata and recovery

Run `bun services/importer/src/cli.ts` with `--source`, `--dump`, `--state`, `--api`, `--account-key`, `--account`, `--client` and `--auth`. `--help` needs no credentials, SQLite or network. `--dump -` reads plain stdin. Compression is explicit: gzip for Open Library/Wikidata, zstd for VNDB/Wikidata; it is never inferred from names. zstd requires one local regular file and trusted executable. Decoded input defaults to 256 GiB with at most one-window overshoot. gzip is refused for VNDB/Bangumi and zstd for Bangumi/Open Library before credentials or state; canonical v1 dump-set members require explicit `none`/`gzip`.

An Open Library `--dump-set` names one local JSON manifest, with all author/work/edition families and at most 64
explicit regular-file members. Compression is mandatory per member and never inferred from a filename:

```json
{
  "version": 1,
  "source": "openlibrary",
  "members": [
    {"family": "author", "path": "authors.txt.gz", "compression": "gzip"},
    {"family": "work", "path": "works.txt", "compression": "none"},
    {"family": "edition", "path": "editions.txt.gz", "compression": "gzip"}
  ]
}
```

Relative paths resolve beside the manifest. Admission caps the manifest at 64 KiB and each path at 4,096 UTF-8
bytes; reserved paths, duplicates, URLs, expansions and symlink/special-file members are refused before capture.
The ordinary import and preview paths share this admission and read each member sequentially with the existing
whole-set decode budget, exact original-byte member digests, file-change checks and cancellation cleanup.

Single-source and batch CLI share one Import application. The process entry binds clock, fetch, stdin, progress,
identity and factories once per attempt. Batch uses the same single-source executor, and nested jobs keep the
supplied transport, cancellation, owner, credentials and seed context. `cli-contract.ts` owns pure options,
plans and results; `cli-host.ts` binds the process, SQLite, filesystem, network and clock; `cli-application.ts`
plans and executes commands. `ImportTransportError` and `formatImportTransportError` retain transport cause
and phase. Native and browser acceptance uses the
[operator and showcase qualification](../../docs/areas/imports.capabilities.md#operator-and-showcase-qualification).

Decision: Legacy-history fixtures review and declare their selected API origin through the ordinary `destination` CLI before import. Import admission remains strict: a configured `--api` never supplies historical origin evidence, and fresh sources still record first use through the normal importer application.

Decision: Every ordinary Bangumi alias admits pinned five-column PersonDetail TSV (`/type/person`, `person:N`, `unversioned`, cache ETag, JSON), retaining Person identity when careers disappear. Identity, type and the 64 KiB response cap are validated before Auth. ETags remain cache metadata. `--bangumi-person-career-bindings-file` supplies a finite JSON profile with `schemeId`, `schemeUri` (`https://rezics.com/schemes/bangumi/careers`) and up to seven `{code,id}` Concepts. These IDs are lookup hints: the existing mapper requires current native Scheme/Concept facts and released P106, with at most eight current reads per Person, including unchanged source refreshes. Missing bindings omit careers alone; unavailable reads retain the complete baseline for retry. Imports remain proposals pending independent acceptance and adoption.

Decision: Ordinary four-provider CLI and native cases consume the current registered converter exports; inspection explains classified new/changed/vanished records and pending pages without a generation-wide COUNT. Stored `kind_*` counters advance at classify; inspect reads those integers and never COUNT journal entries. Each current classification atomically increments its stored kind counter once; reopen and inspection do not reconstruct journal counts. Fresh schema includes skipped and diagnostic counters, acquisition mode, deferred-cover state and nullable reference signatures directly. Existing development state requires explicit one-time conversion before normal use. Seal retires staging-prefix rows by exact (source, run, ordinal) in pages of 100. Auth registration, media readiness and VNDB archive-delivery stalls name the producer phase that was actually reached (`stalledPhase` / `at phase`), not a hardcoded expected sequence. Cost retains bounded prefix-100 seal and stored classification counts. Focused inspect-cli and startup-phase cases describe persistence and reached-phase names; VNDB table admission, CLI checkpoint resume and three-scale grouping keep their assertions with explicit deadlines past bun’s 5s default. Native CLI/startup stay integration.

Preview, capture comparison, inspection, disappearance review, diagnostics, resume, retention, staging retirement, backup and snapshot validation operate on bounded exact generations or pages. Diagnostics do not publish or rewrite. Ordinary import discards interrupted unsealed staging. `rezics-import resume` finishes the existing sealed generation from its journal and does not open stdin, the dump or the archive. A rejected source is not silently replaced.

Checkpointed staging uses `--checkpoint-staging` and `--resume-staging --generation <id>` for one uncompressed
Bangumi regular file, one Open Library or Wikidata regular file (plain, gzip, or Wikidata zstd), or one Open Library
dump-set manifest. Both commands check the source-exact API destination before credentials or capture mutation.
VNDB COPY uses the separate `--checkpoint-acquisition` and `--resume-acquisition` path.
The canonical v1 staging identity records explicit input kind, ordered members with original-byte SHA-256 digests
and compression, and its whole decoded-byte budget. A plain file has one `none` member and budget zero because no
decoder is applied. Compressed files and dump sets retain the configured positive budget. File and member paths
are not identities.
Resume rehashes the original bytes and replays the decoder to verify the committed prefix before converting the
suffix. The SQLite checkpoint stores the complete input identity and completed-member count. The rolling digest
binds ordinal, member index, record key and converted digest. Each accepted record and its prefix cursor commit
in one SQLite transaction. Seal updates generation state and removes the checkpoint in the same transaction.
CLI, inspection and retirement read that same shape. Existing development checkpoints need the coordinated
one-time conversion before this reader is used; generation IDs, sealed requests and completed writes stay intact.

Use `observations` for VNDB source-observation conflicts. It uses stable operation IDs and retains observation
heads in `run_aggregate_heads` by source, subject and provider. The native read is
`GET /v1/subjects/{id}/source-statistics`.

Use `classifications` for source-classification conflicts. It uses stable operation IDs and retains classification
heads in `run_classification_heads` by source, subject and association. The generated `source-classifications` client
uses `$read`, `$put` and `$clear`, with reads at `POST /v1/subjects/{id}/source-classifications:read`.
For either command, name the exact `--operation` and supply `--resolve --reviewed-observation <digest>`.

`rezics-import retention` pages generation history and plans cleanup for explicitly selected superseded complete generations.
`rezics-import retire-staging` defaults to read-only review of one exact unpublished capture named by
`--source` and `--generation`. For either command, write the review plan with `--output`, then use
`--plan <path> --confirm <plan-id> --apply` to revalidate and apply that selection.

Built-in descriptors provide each provider's record URL, attribution and metadata terms. Only a complete validated sealed generation sends metadata through the public source-record API under current `subject:batch_write` authority and its exact source tuple. Descriptor size is at most 8 KiB; a run has at most one intent per bound record, or two when an unresolved intent precedes a change. Each coordinator attempt allows at most eight invocations and each HTTP call at most five. The immutable request/result journal uses no expected revision for first write and the last returned revision thereafter; response-loss replay uses the original bytes and key.

## Selected acquisition and publication

The selected publisher keeps bounded acquisition exclusions and unsupported source fields in the import report. Completion requires every selected manifest identity, exact acknowledgement, admitted dependency, review action and independent current public read. Missing native profile, property or qualifier admission still blocks completion when other facts publish. Metadata-only credit gaps require the selected credit draft, its current source mapping and exact native profile. These cover pinned BookSeries author/illustrator slots and edition publisher data on a Book work; optional malformed metadata requires an unmapped source field. A proved absent source image remains a reported omission without requiring a Media reservation. Available source images whose admission or publication is pending still prevent completion. Transient Media admission resumes the original sealed intent through the existing cover coordinator and its deadline. Exact graph command receipts use indexed key reads beside the bounded historical journal page, and candidate reuse retains equivalent command keys while the manifest counts each native candidate once.

External files and third-party responses enter through provider-specific bounded acquisition. Preserve exact response identity, source revision, digest, citation and source snapshot; malformed or unavailable input becomes a bounded omission. Graph traversal and identity resolution remain with their owners; importer does not search labels or infer identity from titles or URLs. The development VNDB acquisition uses the pinned November 4 archive, SHA-256 and TIMESTAMP in [local stack](../../docs/development/local-stack.md#cross-media-dump-cache); unpinned acquisition remains separate. The wrapper persists `sourceSnapshots` with publication results, including incomplete runs, without exporting private persona data. Decision: ordinary VNDB archives admit one bounded, calendar-valid UTC TIMESTAMP and retain it with an ordered member-content digest before tables become ready. Without it, emit neither positive nor zero-vote observations. Seal observation bodies with the normalized projection; replacement input cannot change an unfinished generation’s date. Re-read reviewed binding inputs on unchanged source before retaining candidates.

The common showcase journal records create/proposal bodies before send and native IDs only after acknowledged responses. Unknown sends retain exact command/key/body; reopen replays them before reacquisition. Current source and tuple-home fences apply before replay and publication. `publishShowcase` performs separately authorized candidate acceptance and exact Global adoption, preserves other selected candidates, then independently reads the current subject, adoption head, selected candidate/rank and complete public statement. Retryable outcomes resume; 401/403 and fence refusals stay terminal. Unavailable, refused or fenced publication is not success. Candidate preparation alone never means publication. Fresh publication targets recover from exact create acknowledgements and native ID/type reads (at most one per selected missing target); current identity consumers require adoption. Acceptance and adoption receipt keys bind target and body; explicit 422 refusals can replace collided keys. Each replacement records the refusal and both keys in a separate `showcase_action_decision` row (`ShowcaseJournal.actionDecisions`). Unknown delivery retains its sealed key. Journal tests pin key replacement and sealed unknown review replay. Native dependency refusals retain a server-side cause without changing public problem responses. Source/publication journals retain original proposal and adoption identities through reopen, and finite source selection retains exact identities. Focused importer tests pin sealed cover resume, recorded 422 replacement, served-variant currentness and collection phase reporting; existing showcase cases keep unchanged assertions.

Decision: seed fixtures return the exact current VNDB Person identifier; only the existing common publisher plus authorized review, Global adoption and independent readback qualify showcase publication.

Decision: publish a selected synopsis only when the anonymous current Subject read supplies its exact Global abstract tuple and a separate no-store `selectedSynopsis` read matches the redacted current statement, including rank, qualifiers and source citations; absent operands, changed fields, concealed Content or unavailable reads withhold publication until a later current match.

Decision: current review and anonymous publication reads use `no-store`, including canonical redirects.
The anonymous reader shares the 1 MiB Importer response bound and one deadline across the original request
and its single native canonical hop. A second redirect requires a fresh read of the original identity. Selected-synopsis Sources sends the original Subject release and optional page release as `sha256:` digests through the generated Subject operation; Content admission and the final selected-slot check remain producer-owned. After Global adoption, publication independently rereads that selected slot and withholds the record when the current comparison is not a redacted match. Empty citations belong to the selected fact. Discovery acceptance uses native Search and its released count-free facet continuation rather than asserting retired population counts.

The catalogue serves the current adopted facts of canonical REZICS Subjects. External records contribute facts and citations, and their keys support durable source binding, refresh and recovery. [Semantic owns canonical Subject identity](../kernel/src/semantic/docs/canonical-identity.md#canonical-identity-boundary).

Person source matching uses exact identifier facts on the REZICS Subject: Bangumi `person:N` uses `wdt:P6298=N`; VNDB `sN` uses `wdt:P3180=sN`. A current read must show one exact identifier on a Person before dependent credits publish. Missing, conflicting, wrong-type or unreadable source binding withholds only dependent credits; independent source facts remain eligible. Durable bindings and citations retain original provider keys through a merge. Names and overlapping credits are discovery evidence, never identity proof.

Decision: combined Person credit readback keeps each current statement's own Character, credited name and citations together, retaining original provider bindings and resolving only a one-hop redirect to the canonical survivor.
Decision: selected non-Person seed identities share one importer-local classifier. Only exact provider values at normal or preferred rank certify Work and Release identities; each path retains its current canonical-redirect policy, and Bangumi BookSeries and Organization retain exact source-tuple identity. Person identity remains on `observePersonIdentity`.

Decision: after the final showcase publication adopts the exact Bangumi `person:1916` and VNDB `s224` identifiers, one paired merge is sealed as an `expectedIdentity` body and idempotency key before send. A resumed run replays that intent without reading the originals or sending a second merge. Observe the native operation for up to two minutes, then read both original IDs through the public reader up to ten times; publish only when both reads resolve to one survivor carrying both exact identifiers. The exact `semantic_not_ready` 503 is observed again within that bound; any other 503 or read failure ends the attempt. Pending, unconfirmed or withheld outcomes remain `imported-with-gaps` for the next journaled run to complete.

Native current canonical publication is independent of proposal admission: a reviewed merge is observed through its native operation and public readback, not through the acceptance of any proposal. Dependent credits keep their durable original endpoints. The merge moves their links to the survivor, and each credit publisher records the current canonical Person beside its binding (`canonicalPersons`). After a published merge, the seed rereads original Person bindings through `rereadCanonicalPersonIdentities` and overlays `canonicalPersons`, then independently rereads adopted Character fields and combined Angel Beats/CLANNAD credits. Merge HTTP 403 is `merge403`; the exact Subject GET `semantic_not_ready` 503 is `readiness`; any other Subject GET 503 is `SubjectGET503`. Composed acceptance is named in [Imports capability acceptance](../../docs/areas/imports.capabilities.md#composed-person-and-character-acceptance).

Decision: a refused command inside a successful batch response is a reviewed seed failure. Seeding stops before its journal acknowledgement and names the seed key and native problem. Seeded VNDB browser walks verify independent current reads after authorized publication.

Bangumi Character fidelity reads current Character/work identities and Concept bindings in ordered groups of at most
four before starting its import generation. A non-404 failure prevents subsequent groups and is reported unchanged;
request deadlines and retries remain owned by the existing import transport.

The vocabulary reseed finishes any cover-only generation using its baseline registration before converting with
current bindings. A pending cover leaves that generation open. Resolved records retain their receipts through
continuation. The Work owns each appearance proposal, and the proposal carries its exact `subject-characters` row
digest and citation. The seed failure line records the generation, Importer phase, key digest and the observed cover
state or native refusal when available.

Decision: Bangumi Character and non-Person creator endpoint reads count exact identifiers, Scheme URLs, Concept URLs
and `skos:inScheme` values only at normal or preferred rank, scanning every statement so deprecated history cannot
hide a later current match. Deprecated-only evidence withholds only dependent relationships; current evidence restores
them through unchanged refresh. Canonical Person observation and Organization/BookSeries source-tuple identity keep
their existing paths.

Decision: shared showcase dependency evidence accepts exact native value statements and citations only at normal or
preferred rank. Every row is scanned; unreadable dependencies preserve managed selections, observed retirement is
reconciled through native adoption refresh, editorial selections survive, and unchanged input recovers when evidence
returns.

Decision: Import transport failures retain a bounded redacted method, API origin/path, failure phase, HTTP status and public problem code, network code and correlation ID where available; the error keeps its original cause in memory, and the seed CLI prints only this safe envelope. A fetch that throws before returning a Response has no HTTP status; retain its network phase and exact cause.

Decision: A 401 requests one fresh token through the declared optional-refresh provider, independent of function arity; the same sealed request and original deadline are retained, and only the upstream response determines whether it succeeds.

The selected bridge is Bangumi `person:1916` and VNDB `s224` (Jun Maeda), supported by the independent [CDJournal profile](https://artist.cdjournal.com/a/maeda-jun/842760), which corroborates birth date 1975-01-03, Mie birthplace, legal name and Key affiliation. Preserve original records, digests, UUID bindings and source facts: Bangumi `麻枝准`; VNDB preferred alias `28069` (`前田 純`, `Maeda Jun`) and credited alias `386` (`麻枝 准`, `Maeda Jun`). Pinned files are Bangumi `dump-2026-10-20.210332Z.zip` (`9fe8de272398ff4bd12994b73e25aac37cca631372383f6aadc503528623aa93`) and VNDB `vndb-db-2026-11-04.tar.zst` (`fadbe611c4d6475ef63a0c1861512bc9ff64d21c6c9804a988522c7c65f6fa85`). Selected rows include Bangumi `person:1916` and Angel Beats `subject-persons (1851,1916)` at positions 32/31/10/6/3/1, plus VNDB `s224`, aliases 386/28069 and CLANNAD `vn_staff (v4,386)` for scenario/music/staff. Preserve the scenario note `Common route, Nagisa, Fuuko, Tomoyo, Misae, first half of Yukine, After Story routes`. Selection compares records only; it does not merge identities. Acceptance and adoption are distinct native actions; independent reads verify identities, endpoints, statements, qualifiers and citations. See [Person review acceptance](../../docs/areas/imports.capabilities.md#bangumi-people-works-and-games).

The development seed uses the private VNDB list preview through the authenticated generated Kernel client and common journal. Missing private input is unavailable; report only the actual upload UUID and row count, never export contents or inferred activity.

The personal caller also exposes explicit generated review/apply methods with stable intent IDs and the existing
private journal. Retry sends the original operands even if a form changes, and a deadline resumes the same selection.
Current preview and FULL Library reads always go to their native owners; journal acknowledgements supply no current
facts. [Personal VNDB import](../../docs/library/import-vndb.md) owns matching, consent, privacy and native admission.
Each invocation adds one addressed native request, bounded by the existing eight-row page/action limits; each command
adds one exact intent key containing its bounded original body. The journal retains private command operands under its
existing private-run retention and cleanup policy, independently of the native upload's 24-hour lifetime.

Decision: `showcase-personal-list.test.ts` is the importer pin for sealed preview/review/apply, reopen, changed
reimport, Progress, cancel/delete and the independent FULL Library read with explicit language and no-store.

Selected Bangumi synopsis uses its exact source record and document snapshot, `und` language, CC-BY-SA-3.0 attribution and ShareAlike obligations. It stays private until the matching candidate is accepted and selected for Global; independently reread the subject, candidate, rights, citation, public statement and authored document. The retained doctor case uses original Bangumi bindings/citations, an adopted synopsis, and an unadopted private control for anonymous and member readers; repeat runs preserve that control and add no source facts.

Selected Bangumi Game publication adopts the acknowledged provider identifier through a separate reviewer before reopening the unchanged import and checking public readings. A source claim alone does not admit a current public identity; date adoption and source-fence assertions remain separate. Decision: fewest Game/VNDB/work-graph pins stay bangumi@17, run-scoped Concept rereads, separate identity adoption before public Game reads, shared WorkClient pool lifetime, exact sealed graph replay, and no extra retract on unchanged work-link reopen.

Creator/voice candidates retain exact source relationships, Person identity, role qualifiers and citations. VNDB credited spelling comes from the exact `staff_alias` selected by `aid`; relationship notes remain source provenance and never become P1932 names. Source weights, votes and ranks are not native votes, confidence, acceptance, adoption or publication. Ordinary imports only propose; selected showcase runs reuse the same converter, publisher, resolver and journal. Facts fences apply to unchanged and cached records too. `task seed:dev` reports complete only after shared publication is current and published. Its report retains source keys, Subject IDs, candidate IDs, Global head/rank and exact statement readbacks. The [capability acceptance](../../docs/areas/imports.capabilities.md) owns the full native, browser and independent-page scenarios.

Decision: anime 233's Work journey checks episodes through inverse `schema:isPartOf`, voice cast through `wdt:P725`, and staff through released Bangumi credit properties; every displayed endpoint keeps its exact current identity, source citation and return address. Both BookSeries journeys check their publisher links, while series-grain author and illustrator facts remain exact `property_not_admitted` gaps. The journey runs as the command of `dev-stack.ts walk`, which owns its bounded slot, ports, database, search and attempt cleanup. The stack starts the issuer and Pages with the workflow worker, waits for that DBOS initialization before Kernel, then starts Web after Kernel readiness. The driver runs `persona` and `scripts/datasets/cross-media-seed.ts --dev`, then asserts public reads of anime 233, BookSeries 499 and 2815 and volumes 26, 5329 and 10862, including current `wdt:P179`, publisher and `rezics:crossMediaCounterpart` links plus exact `und` aliases on phone and desktop. Its target list is `journeyTargets`; a missing or duplicated published target fails before any browser effect.

The [operator and showcase qualification](../../docs/areas/imports.capabilities.md#operator-and-showcase-qualification) uses the same admitted stack.

```sh
bun services/auth/scripts/dev-stack.ts walk --import-catalogue -- bun services/importer/src/dev-fixtures/walk/imports-public-journey.ts --scope operators
bun services/auth/scripts/dev-stack.ts walk --import-catalogue -- bun services/importer/src/dev-fixtures/walk/imports-public-journey.ts --scope catalogue
```

Omit `--scope` or use `--scope all` for I01–I12. The catalogue reads and mounted visits use the first published
`--dev-catalogue` result. Append `--reopen-seed` to the catalogue or whole-walk command to exercise composed replay
on the same journals after those observations. Return the private `.temp/imports-walk` evidence with the original
selection, revision, seed results, row observations and any shared failure.

A refused graph proposal with PostgreSQL `53200` retains the classified resource and, when recognized,
the enclosing SQL function in `remaining-request.json` under `kernelFailure.postgresFailure`. The
request ID and command index select the private Kernel event. The SQL function identifies the caller
that encountered pressure. Other transactions can hold the resource.

For a scoped native probe of VNDB release `r27673`, use the admitted catalogue stack with its ordinary
database settings, Search worker and source fences. The published manifest for that release identifies
four graph assertions with the same source tuple. The failed request identifies the holder and batch
index but omits the property. The probe fits on one graph page.

1. Select the release, its work `v2002` and producers `p102`, `p42`, `p146` from the pinned VNDB dump.
   Bind these five records through ordinary record import. Keep only their four `releases_vn` and
   `releases_producers` edges in the graph journal. Use the probe's own native Subject bindings.
2. Pass those edges through `CrossMediaGraph.deliver` once. Observe the one batch page containing the
   publisher, example-of-work and two developer proposals. Record its receipts, or the first refused
   index and correlated resource classification. Any receipt recovery uses the same actor, sealed bytes and key.
3. To distinguish concurrent holders from the failing writer, take a lock snapshot during the in-flight page and one on return.
   Left join `pg_locks` to `pg_stat_activity` by PID, group by holder, lock type, mode and relation,
   and retain the eight largest counts and transaction ages. Include `SIReadLock` rows with no active PID.
   For a heap refusal, read the database container's memory peak, limit and OOM-event counters before teardown. A successful page establishes only that
   these four proposals finished under the observed load.

### Reviewed catalogue

Definitions owns the released reviewed inventory as public data (`@rezics/definitions/reviewed-vocabulary`, revision `reviewed-vocabulary@2`). Importer planning, binding and native review live in one application (`reviewed-catalogue-application.ts`) behind a vocabulary port. The request/result, ledger, receipt and pure seed helper vocabulary is the import-acyclic `reviewed-catalogue-contract.ts`; the compatibility facade re-exports it and delegates to the application. The ordinary CLI, resume path, operator seed CLI and development seed bind the released vocabulary with live transport and the run ledger; they do not import Definitions private JSON or construct native review at module load. Complete inventory preflight, source/revision/digest, Bangumi scheme bindings, source fences and owner identity stay exact. Acceptance and adoption remain separate authorized operations with independent current reads.

Decision: `createReviewedCatalogueApplication({ vocabulary })` is the application boundary; the operator CLI constructs it directly with the released vocabulary and its supplied transport, while the compatibility facade delegates seed, binding lookup and current-read operations.

Decision: a refused native batch command keeps its sealed journal bytes and idempotency key and does not ACK. Recovery for retryable contention is Kernel Core retry of that same propose until the original request deadline, actor and capabilities; an added importer retry count is not that recovery. Importer `http.ts` projects the safe RFC9457 status, public problem code, correlation, operation, partition and transaction phase into its operator envelope, with the seed key; it never prints problem JSON, titles, details or bodies.

Decision: fewest tests pin public-vocabulary preflight, VNDB development-status group membership from the bound inventory, composition install of vocabulary without a ledger, proposal RFC9457 envelopes without problem JSON, sealed-journal resume after retryable 503, and the operator CLI diagnostic line; native/browser/growth stay integration.

### Selected VNDB releases

Selected VNDB release preparation reads development-status and released-state codes from the same bound vocabulary, not from a module-load snapshot of private JSON. Release group requirements, source fences and owner identity stay exact. The seed host installs the released vocabulary before `prepareShowcaseVndbReleases` / `seedShowcaseVndbReleases`. This migration adds no providers, inferred mappings or discovery admission.

Decision: `readVndbReleaseBindings` accepts Scheme URLs, Concept URLs and `skos:inScheme` only from current `normal` or `preferred` value statements. Deprecated-only evidence retires that exact binding on the next read; independently current taxonomy and sibling Concept bindings remain usable, and restored current evidence restores the same ID binding without changing source bytes.

### Cross-media work graph

Only selected direct relations with current exact endpoint identities enter publication. Use typed Bangumi/VNDB relations, preserve source direction, citation and qualifiers, and visit both endpoint directions where the source requires it. VNDB `side` and `par` use released `wdt:P144` direction; reciprocal rows coalesce into one directed assertion with both source citations. Both endpoints require current identities and facts fences. Decision: a VNDB work endpoint is current only by its own `wdt:P3180` identity on a `wd:Q689445` visual novel; a Bangumi identity never certifies it. Do not turn similarity or adaptation into equivalence, invent reciprocal edges, or publish unsupported codes. Exact reopen, reciprocal/reversed rows, cycles, missing or differently reviewed endpoints, current facts fences and managed retirement retain one durable graph. Overflow and unselected endpoints remain bounded gaps. Relation contracts and user-visible cases are in the [capability acceptance](../../docs/areas/imports.capabilities.md#vndb-facts-tags-and-relations).

Current Work reads follow native canonical redirects only while the exact provider identifier and native Type remain current. Native fixtures locate unreviewed endpoints from the exact submitted identity proposals, independently accept and adopt them through the public API, then replay unchanged input to establish current graph readings. Keep original claim, proposal endpoints, candidate and adoption ownership; use the independently read canonical Subject for navigation. Selected VNDB website evidence proposes released `rezics:crossMediaCounterpart` between separately retained VNDB and Bangumi claims after both identities are independently adopted and current. It never asserts Bangumi P5732 on a Visual Novel. Reopen retains previously sealed `vndb-work-links@1` invalid identifier bytes for inspection without resending the natively unsupported assertion. The original URL stays cited; complete selected link snapshots retire only managed counterpart candidates, through current endpoint/facts fences and exact sealed replay.

### Reviewed VNDB tags and character vocabulary

Tags require current exact Scheme/Concept bindings and source identity; labels do not bind providers. Source parent edges keep child/parent, category, source path and `main`; malformed, cyclic or cross-category ancestry withholds dependent memberships. Publish each admitted `tags_parents` edge as a cited ODbL `skos:broader` candidate on its current child Concept, then separately accept, adopt and independently read it before work-tag membership. Retire only VNDB-managed parent/member selections for a complete current inventory or exact unresolved associations; preserve editorial facts and source fences. `main` is source bookkeeping, not a native qualifier.

Decision: Keep source-specific reviewed Schemes and Concepts, independently adopt parent and work-membership candidates, and reread their current native identities on unchanged input. Parent references include the exact VNDB `tags_parents` row fragment beside both dictionary URLs. ODbL evidence is native source-record metadata; facts proposals omit summary-only bulk `rights`. Parent output `vndb-public-tag-vocabulary@2` preserves sealed `@1` requests and replaces managed current adoption even when source bytes are unchanged. Refresh retires only managed selections using their original source tuples; independent editorial selections survive with their exact `normal` or `preferred` rank, while newly selected candidates default to `normal`. Rejected `deprecated` rows remain available for review and never enter the effective adoption selection. Current candidate-page reads use the native `accepted`/`rejected`/`abstained` verdicts, including the parent receiving helper; a rejected candidate cannot be accepted again by publication. Accept-action receipts remain `decision: accept`. Parent citation checks keep the `tags_parents` row URL beside both current dictionary URLs. Candidate-page fixtures include retracted, retraction, release, revision and rank so they match the current native page; they do not change those verdicts. The existing explorer and return-state contracts remain the receiving surface.

Decision: Only a reviewed-subject 404 is treated as an absent binding; authorization refusals and other read failures stop the import before dependent work tags can publish.

Decision: Character trait, appearance-role and blood-type readback counts only `normal` or `preferred` native statements and scans every value; a deprecated-only URI, `skos:inScheme` membership or `skos:broader` edge withholds only dependent bindings, preserving current siblings for unchanged-source recovery.

Decision: Reviewed VNDB tag and staff-credit bindings scan every native statement and accept only exact matching value statements ranked `normal` or `preferred`. Deprecated-only URIs or `skos:inScheme` memberships withhold only their binding; current siblings remain usable and recover when matching evidence returns on unchanged input. Import proposals, acceptance, adoption and public readback remain separate.

VNDB weights need the exact current Kana `/vn` response for the same selected work/tag, retaining decimal rating, endpoint and response digest. Exclude user IDs, notes and votes; COPY aggregates never supply weights or statistics. Character traits and appearances use the exact selected rows, source-supported parents and separate taxonomy Schemes. `lie=true`, unsupported role codes, unavailable parents or missing current identities cannot fabricate shared Concepts or memberships. Preserve VNDB spoiler levels and character roles as distinct qualifiers. The one mapper/publisher remains the shared vocabulary flow.

### Dated VNDB Work-tag observations

The [capture contract](../../packages/definitions/src/vndb-work-tag-snapshot.ts) accepts an explicitly supplied
anonymous public Work-tag aggregate. Supply version `1`, the exact Work ID independently selected for intake,
the Work Tags URL, the calendar date of the capture and the licensed VNDB attribution. The result carries an
immutable evidence digest and the `captured` provenance state. The digest identifies the supplied document.

`capture: "display"` retains the source's three ordered spoiler modes and exact positive-ballot counts. A direct
row's visible weight may round to `0.0`. `capture: "primary-tree"` accepts a complete ancestor closure with explicit
primary parents and exact direct aggregates from the same capture. It retains direct scores, uses the mean of
immediate child scores for inherited branches, and applies spoiler visibility after scoring. Counts belong to
direct source rows. The public catalogue entity importer continues to use the separate current Kana weight
contract. The archive and Kana API do not expose VNDB's exact direct-cache positive-ballot count as an aggregate.
The reader uses one local JSON document and returns its dated Work-tag reading projection. [Data licence](https://vndb.org/d17#4)
and [source display rules](https://code.blicky.net/yorhel/vndb/src/commit/d6ed06b44589564426bd6f6ec40e86710793c6bb/lib/VNWeb/VN/Page.pm#L924).

```sh
bun services/importer/src/providers/vndb/vndb-work-tag-snapshot.ts v17 .temp/vndb-v17-tag-capture.json
```

### Bangumi facts, books and sites

For actual type-1 Persons, names use `und`; `name_cn` or exact PersonDetail infobox key `简体中文名` is `zh`. Biography, names, careers and credits remain separate source facts. Career proposals require the exact Person/source key, source-owned Careers Scheme and current bound Concept. Keep Chinese names beside careers and retain the independent evidence for each. TVAnime original-run conversion reads at most 64 infobox fields and emits at most three date/end-date/episode facts; no episode or broadcaster discovery. Website fields stay distinct: official TVAnime sites are `schema:url`, descriptive links are cited P973, copyright text grants no rights. Only an admitted source site containing a public Bangumi `/subject/N` URL supplies exact P5732; Person/Character URLs, titles and adaptations never resolve identity. Game environments, genres, websites and work links use released bindings and separate citations.

Selected Bangumi member kinds follow the converted native type, so Organization publishers use durable tuple/name identity through publication and credit preparation.

Selected VNDB staff rows that differ only in source grouping or other omitted metadata coalesce only when all admitted credit operands agree. The native source proof is the digest of sorted distinct whole-row digests, while one unchanged row keeps its original digest. Conflicting endpoints, roles or credited aliases remain an invalid-row gap. Edition-group IDs remain source metadata and never become order, part or edition identity.

Default staff vocabulary preparation covers the currently registered Book, anime and Game source types together, including exact codes 2001, 2004 and 2007. Scoped callers may select a subset, and the shared preparation retains its latest independently current publication for later calls.

Selected Book/BookSeries membership and creator rows require current exact endpoints and supported Organization roles; title text or editions do not fill missing publishers. A Book work keeps source publisher rows as edition metadata, including Manga rows registered as generic Book. Its publisher role Concept is still independently reviewed for the selected source code. A BookSeries admits publisher but not author or illustrator, so series-level individual credits stay exact `property_not_admitted` gaps. Emit each Book credit draft only from its individually admitted role/person source association; a valid identity does not admit a second role whose source type is unsupported. Bound Bangumi statements are sent only when the released profile of the record's native type admits them (`admitBoundProposals`, `source-registry.ts`); a BookSeries admits its `wdt:P5732` identity, source-precision `schema:datePublished` and Content-owned `schema:abstract` beside names, as a Book does. A BookSeries is still identified by its durable source tuple, as Organizations are: seed, credit and publication checks confirm it by the subject ID, and the bound identifier is an admitted statement on that subject. Membership refresh keys include the effective sourced ordinal: a conflicting sibling row withdraws the old position even when this volume’s own rows are unchanged; unknown ordinals use stable source-ID ordering without acquiring a position. Relation.1 remains the released neutral cross-media relation. Selected release dates/states remain on exact Work/Release identities; current development-status/platform/media Concepts are reread. Producer/parent links keep source direction.

Decision: every selected vocabulary reseed retains the same configured Game genre/environment inputs, source snapshot date and current credit readers. Independent unavailable lookups preserve only their owned properties while successful lookup references still convert. The selected CLI accepts `--bangumi-game-environment-bindings` (development seed: `REZICS_DEV_BANGUMI_GAME_ENVIRONMENT_BINDINGS`), a JSON array of at most 24 `{kind,item,conceptId,sourceUri}` entries, with `kind` platform or engine. A file is at most 64 KiB; duplicate source items and non-Bangumi HTTPS sources are refused before import effects. IDs are lookup hints, and each pass independently verifies the current native Concept and its exact source URI. No source mapping or identity equivalence is inferred.

Game environment current-read caching belongs to one importer run's signal. Reusing an importer rereads adopted Concept provenance on the next run, including unchanged source records; removing the platform's adopted source URL retracts its proposal without removing other independently verified platforms. The same lookup object handles dependency recovery and provenance removal, with one read per distinct Concept within each run. Focused Game and VNDB cases pin bangumi@17, run-scoped Concept rereads, separate identity adoption before public Game reads, and shared WorkClient pool lifetime. Fewest pins stay those focused cases plus bounded Game dependency reads.

Decision: Bangumi Game platform and engine bindings resolve independently from exact `schema:url` value statements at normal or preferred rank. An unreadable Concept read preserves prior proposals only for its property and still passes readable sibling references into refresh; observed withdrawn or conflicting current provenance retires or rejects that binding. Deprecated URLs do not certify a binding or veto current provenance; each new importer run rereads unchanged records and restores the same configured Concept when current evidence returns.

Decision: Bangumi Game genre validation follows the importer run signal and accepts exact Scheme URLs, Concept URLs and `skos:inScheme` memberships only at `normal` or `preferred` rank. Selected Games share bounded reads within a run; each new run rereads unchanged evidence and replaces its verified bindings, so deprecated or removed dependencies retire only their dependent genres, unavailable reads recover on a later run, and current evidence restores the same configured Concept.

### Cover acquisition and media

PersonDetail fallback requires matching ID/type and admits only `images.large` for selected Persons lacking an archive image. Characters lacking an archive image use `/v0/characters/N`; ID/type must match, and only `images.large` is admitted. Blank, placeholder and non-large images are omitted. Content owns image rights, processing, identity and serving ([Content covers](../kernel/src/content/media-contract.md#covers)); metadata licences never grant image rights, so require rights-holder/via-source credit. Dev seed sends bytes through Content API/shared worker, then separately accepts/adopts and rereads public facts and decoded variants. Fences/takedown block restoration; replay reuses sealed intent/keys; unavailable media is not adopted.

A selected cover whose sealed media journal is not final resumes before its outcome is recorded: a prepared request replays its exact bytes and key, and an accepted reservation polls its own Media ID (`resumeSelectedCover`, `cross-media-covers.ts`). A final journal costs no media call. A public cover publishes only when the public subject's `summary.cover` names the exact selected media (`servedCoverVariants`, normalized to width then format, not refused for order) and the Kernel's served-variant decision for each admitted format at its smallest width names that format's image type with a non-empty byte count (`authorizeMediaVariant`, `servedVariantDecisionCurrent`). The importer checks the decision without reading or decoding the bytes; pixel decoding stays with the native media test. Otherwise the image is withheld as `cover-variant-unavailable` and the media stays recoverable. Focused importer tests pin sealed cover resume and served-variant currentness.

Decision: Keep exact Character provider keys, appearance rows and units; omit unsupported VNDB gender variants; portraits use separate rights-credited media.

## Native execution boundary

Kernel owns runtime, authorization, command execution and native reads. Importer does not add privileged writes, acceptance shortcuts or SQL adoption. Decision: ordinary four-provider CLI identity uses the current Auth host account-operation ports, independent account-management reads and native Access grant commands on the Global Context; concurrent setups in one process take turns on the process-wide Auth workflow runtime. Isolated media workers inherit the check SQL analysis, start after that Auth executor is down, wait until MEDIA_READY, and parallel check files take turns launching one worker. A private no-preload child installs the existing native History composition (`composition/preload.ts`, the same hook as `test/support/native-history-composition.ts`) after that SQL loader and before Work modules; it keeps the actual Pool and WorkClient through teardown. CLI native runtimes wait for MEDIA_READY before further identity work; root governance bootstrap never runs in the media worker. A later identity in the same process relaunches Auth against its own database after the previous host's teardown turn. The ordinary account-key client includes `subject:read` so Bangumi CLI sign-in matches the scopes it requests.

Native account commands reuse one idempotency key in their body and HTTP header. The API runtime grants its importer `statement:propose` on Global independently of `subject:batch_write`, through the ordinary grant API; its management credential includes that exact action so the grantor holds the permission it grants. The identity-only fixture retains its minimal admission scopes.

Native selected-family checks register the six frozen VNDB statistics cases in the admitted test process, preserving each case's 120-second deadline and direct failure output. Isolated media workers compile SQL through Reylo's synchronous jest adapter and append each new compilation once, transferring the compiled map at process handoffs; serializing the growing map for every imported SQL module makes startup cost quadratic. An asynchronous onLoad makes those modules async, which Work's require() of native adapters cannot load. Readiness failures retain child output and release the owned compiler files after process exit.

Native seed fixtures configure dedicated receipt keys on every command pool before setup and grants. Isolated workers and the full native worker share the exact enrolled WorkClient/Pool pair, as selected Work composition requires. Each isolated runtime owns a process group. Initialization cancellation starts a five-second termination deadline before waiting for its host, and parent cleanup kills remaining compiler descendants before draining pipes. A focused lifetime case pins the concrete stalled-bootstrap case: both parent and compiler ignore SIGTERM while the compiler retains stdout. Statistics fixtures stream setup phase starts, durations and worker errors as they occur. Persona collections report the reached step as `collections.<view>.<phase>` with the failing state and code; focused importer tests pin this phase reporting.

Decision: review exact original `bangumi_cross_media`/`vndb_cross_media` claims through the released asynchronous merge contract; retain sealed intent and original bindings while observing native operation completion and separate public canonical reads. Client binds these exact methods while whole-Kernel declaration publication is pending. HTTP 202 is admission; HTTP 200 merge or an application reread is not completion. Current Person identifiers exclude deprecated rows and require every remaining value to agree. Native redirects resolve reads on the same API; manifest assertions and dependent credits keep original source ownership. Credits wait for current canonical delivery, not another binding or publisher.

Existing franchise, work-links, publication, focused Game and VNDB cases remain the acceptance pins; no extra tests. Native Game publication current-read, VNDB release seed/reseed and VNDB statistics Auth-registration stay named capability repairs. Native transaction retry for ordinary bulk propose is delivered: Core retries contention until the original deadline; identity-terminal single-attempt remains on create capture only. Decision: Kernel typecheck repairs retarget stale `history/contracts.ts` and `history/record.ts` imports to the released History contract and application entries; Zones keep History enrollment through those public entries. Kernel callers take `ACCOUNT_ROLE_BITS` and `declareCommandHistory` from the released History contract and application entries. History adapters load the Semantic record-source-set owner from `../../semantic/record-source-set.ts`. VNDB table admission and three-scale grouping keep explicit deadlines past bun’s 5s default. Native CLI/startup stay integration.

A reviewed VNDB Work can import 256 distinct direct Concept associations. Repeated COPY ballots occupy one association slot. Each admitted Kana weight has its own candidate and exact sealed response citation. The Importer freezes the complete record plan before dispatch, keeping the 100-command and 64 KiB limits on each native envelope. Publication reviews and adopts by Concept target, then follows public relation pages to recover the exact adopted assertions. An association cut off by the source limits withholds that Work's refresh. An incomplete Kana acquisition withholds only its weight refresh. Both cases preserve the corresponding previously acknowledged source candidates. Other producers' candidates and the Work's independent facts remain writable. Development data created with the superseded property-only slots must be rebuilt from the reviewed source.

Decision: shared reviewed Bangumi/VNDB tags finish as one journaled flow with separately observable proposal, authorized acceptance, adoption and independent current Scheme/Concept/membership reads. Native tag callers consume Accounts' shared Auth producer (`createSemanticDriver` fixtures) instead of registering a second Auth host; service rate tier and 503 retry sit on that caller. Refresh retires only importer-owned candidates through original source tuples, preserving editorial selection. Bounded candidate pagination follows `next` until the listing ends. Changed refresh seals a distinct intent; unknown delivery replays the original sealed request after journal reopen, including concurrent head movement. HTTP 409/412 reread current heads and editorial selection instead of skipping as complete. A prepared same-intent adopt resumes its original sealed body before a later editorial candidate can hash a new request; child and parent must share one admitted Scheme, not merely each belong to some admitted Scheme. Membership waits for canonical Scheme/Concept types, inScheme and cited same-Scheme parents. An unavailable Scheme withholds Concept and membership reads until an independent recovery on unchanged input. Decision: genre and keyword membership page independently from native `/links` at the Concept view (20 rows / 1 MiB / 4,096-byte cursors); exact empty requires caught-up exact-zero evidence; membership types and work hrefs compose at that root so explorer/reading membership modules do not import graph-browser, each other, or subject-href. Durable adopt resumes pending original body keys, including the previous intent/body format and identity-bound prepared generations past 32, before matching acknowledgements or empty generations. Identity-bound pending lookup recovers generation 32 after close/reopen even when the recorded lookback has moved on; unrelated pending actions cannot hide that lookup. Each invocation stays within 32 steps; unknown delivery keeps the sealed key and body across reopen and later head changes. Fewest tests: existing m1-cross-provider-tags, vndb-public-tags and showcase-tags native scenarios plus importer unit cases (paginated journaled caller with lost-ack reopen and extra editorial; two-Scheme parent withholding; unavailable Scheme recovery; previous-key/later-prepared resume, continuation past 32 generations, and a dedicated unknown generation-32 close/reopen with a later recorded window, changed head and another property's pending prefix) and explorer/reading membership assertions; phone/desktop stories cover current and unavailable membership and retained weight-scale bounds. Native/browser/growth acceptance stays deferred.

Decision: reviewed Bangumi binding recovery treats only native normal/preferred statements and candidates as current evidence. Deprecated source equivalence and alternate candidates remain history and do not block or certify a separately selected exact mapping.

Decision: VNDB tag parent limits apply to the closure of selected works, independent of the size and order of the public `tags_parents` inventory. The imported COPY table is replayable. A frontier scan retains only selected children and runs at most nine times, including a final read to distinguish roots from over-depth paths. The existing 512-Concept and 1,024-edge limits remain. Malformed, conflicting, incomplete or over-depth parent evidence withholds dependent associations. Unrelated table rows never enter the closure, evidence gaps or work publication.

The reviewed VNDB work-tag flow holds an incomplete Work's refresh when its selected source rows exceed the 64-association Work budget or when its rows are dropped at the shared COPY projection limit. Distinct qualifying source tag IDs count before narrowing to already reviewed Concepts. Existing importer-owned tag candidates retain their ownership and current selection until a complete refresh is available. Other facts retain the ordinary importer path. This admission budget is separate from Semantic's 32-candidate property-level adoption limit for `schema:genre` and `schema:keywords`. Larger native selections require a classification slot or publication contract change in Semantic.

Decision: selected Bangumi staff Scheme and role Concepts certify exact source URI, identity and Scheme membership only through independently read native normal or preferred statements. Scan every statement so deprecated alternatives cannot hide a current exact binding; deprecated-only evidence is history for both recovery occupancy and final creator readback.

Publication reads derive the selection from live candidate ranks, adoption mode/head and deletion tombstones.
Checkpoint accepted pages in the publication journal. On reopen, match the first page and adoption head before
resuming the cursor. Replacement requires the complete listing through its terminal page.

## Deletion

Vanished source fields retract only matching importer-owned candidates through ordinary APIs. Subjects, adoption and unrelated statements survive. Current source/media fences prevent refresh from restoring withdrawn facts; see [deletion](../../docs/deletion.md).

Graph proposal delivery sends ordered pages of at most 32 under the existing native request deadline. A native
200 receipt that reuses an already owned candidate with the same semantic statement identity seals the new exact
request without allocating a second candidate or changing the original attachment and citation. The extra pending
candidate reservation is released; mismatched identities or duplicate 201 receipts still fail. When multiple
acknowledgements name the same candidate, showcase prefers the one matching its exact current native source and
statement, reusing the bounded read page for normal validation. Other request receipts stay in the journal.

Bangumi staff vocabulary sends one identity create at a time and up to four citation-bearing proposals per request.
The writer checks each exact command key in the journal. Its first public read of a new Scheme or Concept uses
the acknowledged UUID. The transport retries confirmed admission refusals within the original deadline.
A command refusal retains the source identity and native problem for the seed report. Reopen uses the sealed keys
and bodies, and dependent proposals require the current Subject ID and type.

Decision: reconcile typed Bangumi and VNDB work relations against separate complete selected-source snapshots. A newly resolved endpoint cannot publish an absent edge without a sealed command; sealed proposal and retraction intent replays exactly through current endpoint and facts fences. Incomplete snapshots retire no additional candidates. VNDB relation snapshots retain at most 32 rows per selected owner and one ordered digest; they do not change provider identity or infer a cross-provider merge. Complete selected link snapshots retire only managed counterpart candidates, through current endpoint/facts fences and exact sealed replay.
When an entity is refreshed, a current candidate with an exact sealed graph command remains under graph
reconciliation. The record-level disappearance path still owns withdrawal of the vanished record's facts.

## Cost

Bounds below describe importer-owned logical work, not PostgreSQL physical visibility/vacuum work. Indexed point reads use exact primary/owner keys and O(log R) or O(log B) navigation; keyset pages examine their bounded output plus navigation, never OFFSET or history scans. `R` is retained source/run records, `B` binding/journal rows, `M` one record/request/response bytes, `r` page/batch rows, `q` commands per record, `C/U` compressed/decoded bytes, `S` supplied records, `D` dependencies, `H` retained generations, and `K` concurrently active records. Transactions add BEGIN/COMMIT (or rollback); connection schema/PRAGMA work is excluded. Kernel internal cost belongs to Kernel.

### Media and recovery costs

A final selected-cover journal adds no media call.

- Media resolution snapshots and validates at most 64 assets, each ≤65,536 bytes, depth ≤32 and 65,536 nodes, before effects. Cover prepare/accept/observe use exact owner/media keys and at most 4/3 point statements plus fixed controls. Recovery reuses the original sealed descriptor, request, response and own keys; no duplicate send follows a known exact ACK. `tests/media-resolver-outcomes.test.ts`, `tests/bindings-growth.test.ts`, `tests/showcase-media.test.ts`, `tests/showcase-publication.test.ts`, and `services/kernel/test/imports/showcase-media.test.ts` cover durable outcomes, recovery, current reads, served variants and takedown.
- Run-store and resolver descriptor validation examines O(K) caller-supplied own keys, independent of stored history. External records are ≤1 MiB (256 KiB default), API responses ≤1 MiB, public envelopes/binding snapshots ≤65,536 bytes, and private record plans ≤2 MiB. Direct in-process callers pay for input objects they build. Resolver provider-call bounds apply per invocation; repeated run calls have no lifetime cap.
- Selected graph caps are 8,192 edges, 8 MiB total and 1 MiB per edge. Bangumi website/person details admit ≤64 people or organizations per provider, ≤320 sequential requests/outcomes, each response ≤1 MiB and combined sealed evidence ≤1 MiB. Work/graph joins are selected only; no catalogue scan.

### Source-feature costs

- Personal-list explicit match and current Library return: selecting a different target adds one authenticated Entry
  point read, and saving its review adds one retained-page read of at most eight rows. The independent current Library
  page is one FULL read of at most eight rows; it supplies status, Progress and counted votes with no per-row request.
  Each invocation adds one addressed native request, bounded by the existing eight-row page/action limits, and each
  command adds one exact intent key containing its bounded original body. Reopen reuses the original upload and sealed
  review/apply commands. These reads write no votes and renew no source
  retention. `tests/showcase-personal-list.test.ts`, `apps/web/src/library/personal-list-import/transport.test.ts`,
  `reopen.test.ts` and `apps/web/tests/m1-vndb-library-return.test.tsx` cover bounded receiving;
  `services/kernel/test/library/list-import-vndb-http.test.ts` covers the native score choice, Progress readback and
  changed-export Library return.
- VNDB tag seed: ≤96 selected works, 512 dictionary tags, 256 associations, 1,024 parent edges, 8 closure steps, 512 vocabulary records and 64 KiB per selected-work record. Kana reads ≤512 bound tags, each ≤64 KiB, 6 MiB total, 3.5 seconds/request and 120 seconds/run; pending replay adds no request. Growth/native evidence: `tests/showcase-tags.test.ts`, `tests/showcase-cross-provider-tags.test.ts`, `tests/showcase-publication.test.ts`, `services/kernel/test/imports/m1-cross-provider-tags.test.ts`, `services/kernel/test/imports/vndb-public-tags.test.ts`.
- Dated VNDB Work-tag observations accept one explicitly supplied public aggregate JSON object for an independently selected Work. The reader caps input at 160 KiB and each of the three displayed spoiler modes at 512 rows. It checks the exact official Work Tags URL, capture date, contributor attribution and ODbL/DbCL terms. Individual ballot and user records are outside the input contract. [Capture contract](#dated-vndb-work-tag-observations)
- VNDB work links/franchise relations: at most three families, 256 works/family and 32 links/owner (`W≤768`, `L≤32`); selected joins/candidates are O(W×L), dictionary work O(selected keys). No extra per-field permission queries. `tests/showcase-work-links.test.ts`, `tests/showcase-vndb-work-relations.test.ts`, `tests/showcase-franchise.test.ts` and `services/kernel/test/imports/showcase-work-links.test.ts` cover exact joins, typed reciprocal provenance, limits, adoption, reopen and facts fences.
- Selected VNDB release dates/states: ≤64 releases, 64 vocabulary rows, 300 candidates; one date/state per Release and one status per Work; supersession depth 8 and ≤128 relation rows. `tests/showcase-vndb-releases.test.ts` and `services/kernel/test/imports/showcase-vndb-releases.test.ts` cover changed classification, retraction, reopen and reads.
- Bangumi book seed: input passes cap at 1,000,000 relation, 1,000,000 subject, 3,000,000 subject-person and 150,000 person rows (512/1024/256/128 MiB). The pinned October 20 snapshot has 697,963 subjects (990,267,761 bytes), 2,232,175 subject-person rows and 104,055 Persons. Keep ≤32 members/family, 16 creators and 64 selected credits; excess or ambiguous source rows become gaps. `tests/showcase-book-series.test.ts` and `tests/showcase-books.test.ts` cover order, roles, endpoints, adoption and reopen; `tests/showcase-bangumi-genres.test.ts` covers complete selected-keyword recovery across a reopened paginated listing. Decision: development publication explicitly includes both independently selected book families alongside its finite cross-media selection; ordinary selected callers remain opt-in.
- Decision: the two development BookSeries records follow released slots: publish publisher credits at series grain, retain author/illustrator rows as `property_not_admitted` gaps, and invent no volume credits.
- Current-list recovery: pagination restarts at page one on an adoption-head change. Generic, parent-edge and tag-weight candidate acceptance allows at most three sends and three refreshed candidate listings per candidate and invocation, plus applicable prerequisite reads. A known 409/412 permits a changed-body decision only after current ownership, statement, fences, dependencies and editorial state are reread; the journal retains the original request and replacement keys. Unknown delivery replays the original sealed body and key. Authorization refusals and current rejection remain terminal for that invocation; exhausted recovery leaves publication incomplete and resumable.
- Native import HTTP acceptance reports at most 32 failed requests per runtime, retaining method, bounded URL, elapsed time, last reached boundary phase, request ID, public problem code and request-signal cancellation. Credentials, request bodies, SQL and private exception text are excluded.
- Selected Bangumi Game environment: at most 24 configured bindings and 24 exact native Concept reads per seed pass, cached across selected records; each file is at most 64 KiB. No lookup examines unrelated catalogue or import history. `tests/bangumi-game-current-dependencies.test.ts` exercises 1/8/64 selected records and current dependency recovery; native release CLI acceptance verifies independent adoption and refresh.
- VNDB credits/character vocabulary: at most 8 admitted credit works, 64 credit rows, 511 role Concepts plus one Scheme, 512 vocabulary rows, 100 commands and 65,536 bytes/record. Character traits use ≤512 traits, 256 parent edges and depth 12; appearances ≤64 selected work rows, role vocabulary stays in its own Scheme. `tests/showcase-vndb-credits.test.ts`, `tests/showcase-character-vocabulary.test.ts` and native seeded acceptance cover selection, source identity and withheld dependents.
- Bangumi Episodes: ≤64 per parent. Decision: retain exact `subject_id` membership, source `sort` and kind, and qualify valid ordered memberships with dense one-based `schema:position`; do not infer Season identity or Episode cover because the admitted Bangumi Episode source supplies neither. VNDB releases: ≤64; titles ≤64 rows/64 KiB per Release; language/barcode at most one fact per Release. Character names/aliases ≤64 each, 4 KiB/1,500 codepoints, 64 KiB input and 257 proposals. Minimum-age diagnostics ≤32 characters. Producer/subsidiary rows are O((V+P+R)log S). Websites ≤32 links/owner and 64 KiB projection. Selected VNDB contributor names ≤64 values/65 commands. `tests/showcase-bangumi-episodes.test.ts`, `tests/showcase-vndb-releases.test.ts`, `tests/showcase-character-vocabulary.test.ts`, `tests/showcase-work-links.test.ts` and their native cases cover these bounded paths.
- PersonDetail name acquisition selects ≤64 Persons/responses, bodies ≤65,536 bytes, two name proposals/Person and 16 diagnostics; it adds no graph roots or identity lookup. Bangumi Character names use ≤16 preferred names, 64 aliases, 85 commands, 32 KiB infobox, 64 fields/depth 2 and 16 diagnostics. Open Library Work first publication uses one optional scalar ≤1,500 characters, five-column TSV and 2 MiB normalized projection, one proposal, no Edition lookup/extra read; author/work point reads are ≤64/record.
- Scalar imports consume supplied input once under registered byte/field/page/command limits. zstd uses ≤256 KiB parent windows, ≤8 KiB stderr and 128 MiB child memory; default decoded ceiling is 256 GiB. Interrupted acquisition performs one cleanup and stops reads/writes. Partial-reduction review pages ≤100 records and ≤300 candidates/record. Adaptive writes keep active/paused records at K≤64 (default 16); each logical write allows ≤8 coordinator invocations. Credentials renew at most `ceil(T/240s)` over duration T plus one renewal per 401.
- Fresh publication targets: at most one native ID/type read per selected missing target, after its exact create acknowledgement.
- Source statistics clear at most once/record/run. Fenced refresh keeps ≤3 omission groups and adds no SQL, fence read or statistic write. Open Library Edition counts use one five-column TSV row, 256 KiB input and 2 MiB projection. Wikidata time/quantity uses one JSONL record ≤128 KiB, 64 statements, 100 commands, 15 references/claim and 16 snaks/group. Erasure adds one indexed acknowledgement within 11 fixed participants and never reads or mutates importer SQLite.

### Operation bounds and growth evidence

Acquisition and staging are linear in input bytes. Selected records, keys and commands bound conversion and publication. PK means exact primary-key or owner-key access.

| Operation                     | Touches and bound                                                                                                                                        | Growth evidence                                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| CLI/preflight                 | O(A+K), A and owner key ≤16 KiB; one owned stream, no full-file materialization.                                                                         | `tests/cli-outcomes.test.ts`, `specs/imports-cli.test.ts`, `tests/diagnostics-cli.test.ts`, `tests/cli-application.test.ts` |
| gzip transform                | Member-framed CRC/ISIZE/EOF; concatenated members; O(C+U), 256 KiB windows, one-window overshoot under 256 GiB default.                                  | `tests/compressed-dump-growth.test.ts`, `tests/compressed-dump.test.ts`, `tests/compressed-dump-cli.test.ts`                |
| zstd transform                | One trusted child, O(C+U), parent windows ≤256 KiB, stderr ≤8 KiB, memory ≤128 MiB.                                                                      | `tests/zstd-input.test.ts`, `tests/cli-zstd.test.ts`                                                                        |
| Dump parse                    | One bounded line at a time; O(M), live input O(window+record).                                                                                           | `tests/dumps-growth.test.ts`                                                                                                |
| Pure conversion               | One record, O(M), no SQL/network/file I/O; Bangumi/VNDB 64 KiB, Open Library 2 MiB, Wikidata 128 KiB.                                                    | `packages/conversion/tests/{bangumi,vndb,open-library,wikidata}-growth.test.ts`                                             |
| VNDB COPY chunks/archive      | Full backing admitted first; row ≤65,536 bytes, 1 MiB hard chunk ceiling; ≤32 spooled rows.                                                              | `tests/vndb-chunk-growth.test.ts`, `tests/vndb-tables-growth.test.ts`, `tests/vndb-archive-limits.test.ts`                  |
| VNDB validate/project/cleanup | PK keyset pages ≤32 plus bounded terminal ranges; work follows selected keys, no history scan.                                                           | `tests/vndb-tables-growth.test.ts`                                                                                          |
| Conversion diagnostics        | Exact generation/record/phase keys; ≤4 statements per record plus 2 transaction controls.                                                                | `tests/conversion-diagnostics-growth.test.ts`                                                                               |
| Retire complete generations   | Indexed source/run prefix, pages ≤100, ≤100 explicitly selected generations.                                                                             | `tests/retention-growth.test.ts`                                                                                            |
| Retire unpublished staging    | One exact generation, indexed cleanup pages ≤100, O(D) cleanup for selected rows.                                                                        | `tests/staging-retirement-growth.test.ts`                                                                                   |
| Diagnostic/binding inspection | Exact source/generation/owner points; keyset P≤100, diagnostic lookahead P+1, bounded request.                                                           | `tests/diagnostics-cli-growth.test.ts`, `tests/binding-inspection-growth.test.ts`                                           |
| Fetch request                 | Exact request/response bytes; 3 attempts default, ≤5, unsafe writes once; O(aM) transmitted.                                                             | `tests/import-fetch-growth.test.ts`, `specs/imports-cli.test.ts`                                                            |
| Run controls/disappearance    | Indexed generation/lease, ≤3 statements/control; disappearance exact header and L≤101 including continuation.                                            | `tests/run-store-growth.test.ts`, `tests/disappearance-review-growth.test.ts`                                               |
| Stage one record              | Exact generation/entry/member keys; ≤5 point statements plus 2 controls (duplicate ≤3).                                                                  | `tests/run-store-growth.test.ts`, `tests/record-caps-growth.test.ts`                                                        |
| Run pages/projections         | Keyset r≤100; ≤2 statements/page and bounded lookahead; VNDB public pages ≤16, internal ranges ≤32.                                                      | `tests/run-store-growth.test.ts`                                                                                            |
| Classify/prepare/omit         | Exact generation/entry/command keys; ≤14+7q statements and ≤15+7q point touches plus controls.                                                           | `tests/run-store-growth.test.ts`                                                                                            |
| Recover classified kinds      | One generation; keyset page r≤100 of `(source,run,record_key)` with `kind IS NOT NULL`; one UPDATE of counters and cursor. Inspect remains a point read. | `tests/inspect-cli.test.ts`                                                                                                 |
| Acknowledge/finalize          | Ack ≤1+8r point touches; finalize ≤r+4; no COUNT; response envelope ≤65,536 bytes.                                                                       | `tests/run-store-growth.test.ts`                                                                                            |
| Record store                  | Exact source/record PK; get/count one row, page r rows, put 2–3 point operations.                                                                        | `tests/sqlite-growth.test.ts`                                                                                               |
| Bindings/candidate pages      | Exact source/external ID/journal/group keys; candidate pages ≤100 and projection bounded by M.                                                           | `tests/bindings-growth.test.ts`                                                                                             |
| Binding writes/takedown       | Exact owner/media/group keys; receipt/candidate mutations bounded; prepare ≤4 points, accept/observe ≤3 plus controls.                                   | `tests/bindings-growth.test.ts`                                                                                             |
| Media journals/resolver       | ≤64 assets; each snapshot ≤65,536 bytes, depth ≤32 and 65,536 nodes.                                                                                     | `tests/bindings-growth.test.ts`, `tests/media-resolver-outcomes.test.ts`                                                    |
| Staging checkpoint resume     | Hash complete local bytes; indexed prefix/checkpoint per accepted record; replay follows bytes and keys.                                                 | `tests/staging-checkpoint.test.ts`, `tests/staging-checkpoint-compressed.test.ts`                                           |
| VNDB table resume             | Hash the original regular file. Accepted COPY, spool and header effects resume in pages of 32. Growth evidence covers table operations only.             | `tests/vndb-acquisition.test.ts`, `tests/vndb-tables-growth.test.ts`                                                        |
| Coordinator                   | Acquire/convert/stage once to EOF before effects, seal with prefix pages of 100, then keyset reconcile: O(input bytes+S log R).                          | `tests/importer-reconciliation-growth.test.ts`, `tests/importer-growth.test.ts`                                             |
| Session ownership             | Exact source lease; acquire ≤2 point statements, busy ≤1 plus transaction controls.                                                                      | `tests/importer-reconciliation-growth.test.ts`, `tests/import-session.test.ts`                                              |
| Kernel writes/fences          | Per record q≤300; envelopes ≤100 commands/65,536 bytes; planning/dispatch bounded by q and exact tuple fences.                                           | `tests/import-fetch-growth.test.ts`, `tests/importer-growth.test.ts`                                                        |

### Geographic place proposals

Use the ordinary on-demand tool with one explicit Subject and one Wikidata item.

```sh
bun services/importer/src/on-demand/cli.ts place-acquire --item Q733748 --languages en,ja > .temp/tokyo-dome.json
bun services/importer/src/on-demand/cli.ts place-submit --api https://api.rezics.example \
  --subject <place-subject-uuid> --snapshot .temp/tokyo-dome.json --key <stable-request-key>
```

The authenticated submit command requires `geo:import`. A receipt supplies the exact candidate
ID for an independently authorized `geo:manage` reviewer. A candidate is eligible for selection
only on the explicitly corresponding Subject. Retry the same retained snapshot and key against the
same API origin when delivery is uncertain. Retain the same language profile across refreshes.

The input is [CC0 structured data](https://www.wikidata.org/wiki/Wikidata:Licensing) from
[Special:EntityData](https://www.wikidata.org/wiki/Wikidata:Data_access/en). Each snapshot retains
the exact item, revision, SHA-256 of its input bytes and pinned citation. The converter keeps source
language for labels, aliases and street addresses, separates country claims from immediate
administrative parent claims, and preserves Earth point claim identifiers for the reviewer. Omitted
qualified, historical or conflicting source claims in the review gaps do not change the adopted
version. A postal code is indexed only when explicitly asserted. The fixed review input is
[`wikidata-gazetteer.jsonl`](tests/fixtures/wikidata-gazetteer.jsonl). Its lines are field excerpts
from the cited revisions for controlled verification.

A licensed MLIT N03 municipal boundary travels separately from the Wikidata name and address snapshot.
Use [the MLIT boundary extractor and fixed captures](src/dev-fixtures/geo/fixtures/README.md), then submit
one retained boundary to the exact REZICS Subject.

```sh
bun services/importer/src/on-demand/cli.ts place-boundary-submit --api https://api.rezics.example \
  --subject <administrative-subject-uuid> --snapshot .temp/boundary.json --key <stable-request-key>
```

The importer receives a boundary candidate ID. A manager verifies the exact municipality correspondence
and adopts it with `geometry: {boundaryCandidateId}`. Adopted MLIT polygons have a separate source fence
and identify the archive, reference date, municipal record, and SHA-256. Attribution and coordinate
processing are recorded with the fixed capture.
