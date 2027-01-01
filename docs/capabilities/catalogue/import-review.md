# Provider review queue

Open **Catalogue review** from Staff tools or visit `/imports/review` with an admitted account.
This private workspace concerns suggestions for the catalogue. Personal Library imports stay in Library.
Use **Provider suggestions** for one source, or **Compare people across sources** to check two identities.

1. Choose a provider, Global or a named current editorial Context, and a review status. Use **Filters**
   to change them after loading a page.
2. Compare the selected values with the suggestion. Expand each side’s sources to check the evidence.
   **Import details** identifies the original provider record and converter. **Review proposal** opens
   that exact field and suggestion in the subject editor.
3. Check the suggestions you intend to decide on this page. Review the values again before confirming.
   Accepting a suggestion does not select it. The result shows whether the latest reading includes its
   statement in this Context. If that reading fails, **Refresh results** checks again without sending a
   decision. Retry an uncertain decision separately with its original command.
4. With selection access, **Review public selection** opens an accepted suggestion in the editor. Check
   the full replacement and confirm separately. **Back to catalogue review** rereads the original page.
   A selected or otherwise moved suggestion may no longer match its filter.

Bangumi music and live-action subjects enter the queue as MusicAlbum, Movie or TVSeries records with
ordinary source provenance.

## Review an Open Library Edition page-count refresh

Capture the previous provider record and incoming record with `rezics-import preview` against the same
importer baseline. Use the previous capture on the left and the incoming capture on the right.

```sh
rezics-import compare --left <previous-preview-dir> --right <incoming-preview-dir> \
  --record /books/OL7353617M --state <importer-sqlite-path> --api <kernel-https-origin>
```

The review gives each provider observation its configured source, exact Edition key, source revision, digest
and converter revision. It separately rereads the public Global selection on the native Edition bound to that
key and API origin. It reports editorial or provider provenance when the selected statement is visible in the
bounded native candidate page. It preserves quantity bounds and explicit unknown or no-value selections.
An unavailable or ambiguous selection is reported as such.

The optional read is for a single Open Library Edition and its released page-count property. It uses anonymous
GETs, with at most one Subject read and one candidate page, and refuses to follow canonical redirects. The
SQLite binding and destination are read together without mutating the ledger. The current observation is
refreshed every time the review is opened, including when reopening a retained comparison. Without `--state`
and `--api`, comparison runs offline. The refresh submits proposals. An independently adopted correction
stays selected. Provider-owned candidates can be superseded as their source evidence changes, and selecting
the new candidate requires separate authorized acceptance and adoption.

## Cross-media dump seed

`scripts/datasets/cross-media-seed.ts` imports the Steins;Gate, Clannad and Fate families from extracted native
Bangumi and VNDB dumps. Title matching locates franchise entry works; family membership then follows mapped source
relations, capped at 256 works per franchise. Collaboration, catch-all related-to, other character appearances,
staff credits, episodes, releases and `chars.main` / `releases_supersedes.rid` endpoints stay referenced rather
than expanding through unrelated filmography. A synopsis mentioning another franchise does not elect a work. The
command consumes dump records; it does not replace them with live API records or fabricated catalogue examples.

Status, episode-kind, tag, trait, staff-role and appearance-role values resolve only through exact source taxonomy
and code with caller-supplied released Concept and Scheme identities. Missing bindings produce field-specific gaps.

Decision: seed each provider under separate `cross_media` source aliases, match franchise titles only, and report
unmapped source rows as explicit gaps without merging identities by name.

Decision: Bangumi type 3 maps to MusicAlbum and type 6 to Movie or TVSeries by pinned platform ids 0/1/2/3/6001–6004,
type/type_cn/alias and TV/realMovie templates via `liveActionWorkType`; archive integer platforms stringify; unknown
live-action platforms stay exact `/platform` gaps.

Extract a [Bangumi Archive](https://github.com/bangumi/Archive) release into a directory containing the original
`subject.jsonlines`, `subject-relations.jsonlines`, `subject-characters.jsonlines`, `subject-persons.jsonlines`,
`person-characters.jsonlines`, `person-relations.jsonlines`, `person.jsonlines`, `character.jsonlines` and
`episode.jsonlines`. Extract the licensed [VNDB database dump](https://vndb.org/d14) into a directory containing
its `db/` tables and matching `.header` files. Use the importer's pinned 2026-10-25 VNDB snapshot: its ordinary
source-statistic conversion uses that date. Retain the original archives, archive digests, README and licences.
Bangumi metadata uses CC BY-SA 3.0; VNDB distinguishes ODbL database terms and DbCL metadata contents. Neither
provider's metadata licence grants cover rights. The native Bangumi archive has no cover acquisition here.

```sh
bun scripts/datasets/cross-media-seed.ts \
  --bangumi .temp/dumps/bangumi \
  --vndb .temp/dumps/vndb \
  --state .temp/cross-media/importer.sqlite \
  --result .temp/cross-media/result.json \
  --api https://api.rezics.example \
  --auth https://auth.rezics.example \
  --account-key .temp/keys/importer.jwk \
  --account 6b147e8d-1762-4717-9a65-aeb435cb843e \
  --client rezics-importer
```

Use an ordinary provisioned automated account, first-party client, owner-only private JWK and the importer
permissions in the [importer runbook](../../../services/importer/docs/providers.md#authorize-and-submit), plus `subject:read`.
This command does not grant permissions or accept/adopt candidates. The existing importer owns private SQLite
state, source fences, immutable operation keys, metadata attribution, proposal reconciliation and VNDB statistics.
Equal-date VNDB observation corrections and rebinding stay in `run_aggregate_operations` until
`rezics-import observations --resolve`; exit 6 is that operator choice, and a successful clear keeps its native
head. Decision: observation-conflict is RunStatus plus CLI exit 6; CAS never overrides an older date.
All catalogue writes use the normal import transport. Dedicated `bangumi_cross_media` and `vndb_cross_media`
aliases keep this subset's membership independent of a complete provider import. Reuse the same state file for
idempotent retries; keep both extracted snapshots unchanged during selection. Missing input and invalid conversion
fail before API writes. A later API failure retains the ordinary importer's recoverable state and exits nonzero.

The JSON result includes franchise membership, native subject IDs, readable `/subjects/{id}/{slug}` routes,
per-provider work and entity run counts, actual `GET /v1/subjects/{id}` responses, source-file SHA-256 digests,
explicit `gaps` and resumable `unresolved` edges. Each gap retains its complete original row and names its exact
source columns in `fields`. Create bootstrap facts are selected; later relations remain proposed until an editor
with independent accept/adopt authority reviews them. The command never grants those permissions. `vn_anime.aid`
identifies AniDB; it cannot be treated as a Bangumi subject ID. Cited `bgm.tv` URLs bind VNDB records to Bangumi
identifiers; titles and names never merge identities. Reopening the same state resumes unresolved graph work and
does not duplicate accepted records or change selection.

Representable family relations, character appearances, qualified voice credits, staff credits, episodes, releases
and producer credits are written through ordinary batch APIs using `cross-media-entities@1` for non-work grains
and the existing Bangumi/VNDB work converters for types 1/2/4 and visual novels. Missing Concept/Scheme bindings,
omitted relation.3/6 and staff.3/6 inventories, unknown live-action platforms and missing target records stay
exact-field gaps or unresolved edges. The focused `specs/cross-media-seed.test.ts` cases use synthetic dump-shaped
input and an importer transport fixture to pin family election, explicit gaps, COPY decoding and idempotent reopen.
`specs/cross-media-seed-api.test.ts` drives the production seed through ordinary batch/read/accept/adopt personas.
Licensed-dump native acceptance remains deferred to integration.

The selection and incident-edge shape comes from `legacy-final:scripts/datasets/bangumi.ts` and
`legacy-final:scripts/datasets/vndb.ts`; COPY text decoding retains the latter's escaping behavior. Format
references read for this implementation are the official Bangumi Archive README and VNDB's grouped-table
contract already used by the existing converter and table reader.

## Provider queue

`GET /v1/review-candidates` has a closed query: required `source` (the native source-name grammar), optional
`context` (Global by default), `status` (`pending` by default or `accepted_unselected`), `limit` (1–100, default 20)
and opaque `cursor`. Its only successful page shape is
`{candidates:[{subject,candidate,adoption}],next,freshness}`. `subject` is the exact native UUID; `candidate` is the
existing subject candidate row, including statement, release, revision, decision/head, selected rank and source;
`adoption` is the existing `{mode,head}` or null. Source retains `source`, `external_id`, `record_revision`,
`digest`, `converter_revision` and `field_group`; references remain native statement references. Freshness is the existing eventual
projection `{consistency:"eventual",target_seconds:10,caught_up}` shape and Session propagation remains native.

The private BFF page's `actions` component is either explicitly unavailable or contains the current account viewer, exact
Context and allowed installed accept/reject/adopt operation IDs. Decision and selection authority are independent.
One generated `viewerActions` request invokes the shared native `readViewerActions` projection on the Context anchor
before native queue admission for the entire bounded page; commands
reauthorize independently. Missing action evidence leaves comparisons readable with refresh available and disables
fresh decisions. New page/head observations clear checkbox intent and invalidate unconfirmed review; sealed unknown
commands keep their original operands and keys for explicit retry.

`POST /v1/review-candidates:prepare` has the closed body `{source,context?,status?}` and returns
`202 {preparing:true}` with `Retry-After`. It authorizes current `context:accept` on the exact live Context and
atomically records derived preparation work through the kernel operational transaction and shared worker.
Preparation is idempotent and has no public operation identifier or domain receipt. GET never starts work.

Prepare 64 source homes per discovery step. One repeatable snapshot checks their
active epochs and probes 16 routes per home, at most one source candidate and one
unpublished key per route. Record the empty homes together at the receiving queue.
Process occupied homes through the native bootstrap and delivery steps with up to
100 raw records per page. Each step releases its source connection before the next
receiving command. The live source trigger and relay cover later changes. A delayed
step cannot lower a recorded epoch. A moved or missing home leaves completeness
unproved until the current epoch is prepared.

An unbuilt or unproved index without useful rows or progress returns the standard retryable 503. Current useful
rows may be returned while bootstrap is incomplete, with `caught_up:false`. A bounded raw discovery step that advances
without a useful page returns only `202 {next}`. A complete empty 200 requires completed source preparation and
current projection coverage. Continuations bind the current viewer, source, Context and status using the native
cursor codec; a continuation conveys no authorization. Neither operation grants Subject visibility or adoption.

The page distinguishes loading, missing preparation, preparing, complete empty, denied, invalid/stale and
unavailable/retry outcomes. An unproved read can also mean an unavailable source, so only
the reviewer starts the preparation command. Once accepted, follow the same scope with
read-only checks while visible and online. Honor the receipt's delay. A named readiness
wait after admission permits at most eight checks with backoff. An advancing preparation
or a page of deleted rows can use up to sixteen total checks per turn. Stop and resume
without resending the command. A repeated cursor, loss of authority, rate limit or
ordinary failure stops the chain. Keep an exact return where a suggestion disappeared
until the reviewer chooses to move on.
Authenticated queue data stays in the private session BFF and browser state, outside public SSR/query caches.
Rows use emitted definition labels and native values/evidence, link to the ordinary Subject journey and retain
the selected Context. The existing visible-row toolbar seals at most 20 explicitly checked suggestions; changing
scope clears selection while preserving earlier uncertain attempts. Decisions use existing endpoints, current
heads and original idempotency keys on uncertain retries. The mounted route reads the exact subjects under
the original Context before rereading the queue. Individual outcomes survive refresh failure. Selection
requires its independent `context:adopt` authority and exact slot workflow.

The queue keeps up to five opaque page addresses in the current private visit.
Preparation replaces the unfinished address, keeping Previous on the last usable page. Previous, next, retry-current-page
and start-over actions reread native twenty-row pages under the current session; older addresses are explicitly
truncated. Opening an exact candidate review keeps the source, Context, status, page and candidate address in
memory. Returning rereads that page and highlights the candidate only if it is still there. A moved candidate is
reported without cached row data. An expired continuation offers an explicit start-over action. Account changes
retire the visit, and cursors and session material are never placed in the URL or persistent browser storage.

Native exports belong to `semantic/provider-review-queue.ts`; route schemas and action/exposure metadata belong
to `semantic/http/provider-review-queue.ts`. Generated `KernelClient` endpoints are `review-candidates.get` and
`review-candidates.$prepare.post`. Registration alone does not establish running-worker availability.
The module exports `ProviderReviewScope`, `ProviderReviewStatus`, `ProviderReviewCandidate`,
`listProviderReviewQueue`, `prepareProviderReviewQueue`, `stepProviderReviewBootstrap`,
`providerReviewProjection` and `registerProviderReviewWork`; HTTP exports are
`ProviderReviewQuerySchema`, `ProviderReviewPrepareSchema`, `providerReviewSchemas` and `providerReviewQueueRoutes`.

The bounded index stores source/Subject/candidate keys, never statements or permission decisions. Native point
hydration groups Subject homes and releases them before Context, source fences and related homes; final guards
apply current disclosure, identity, lifecycle and account fences. Exact queue associations participate in existing
Semantic minimization and cannot restore an association after its native fence.

Post-integration proof is `bun run --cwd services/kernel check test/semantic/provider-review-queue.test.ts` and
`bun scripts/worker-check.ts --local -- bun test apps/web/tests/provider-review-queue.test.ts`. Native website
acceptance of the served `/imports/review` BFF is `apps/web/tests/native/catalogue-provider-review.host.test.ts`.
Story and visual review remain separate from source/type verification.

Use **Staff → Imports → Review Queue** in Storybook to
[compare a publication date](https://storybook.rezics.dev/?path=/story/pages-imports-review-queue--publication-date),
[recover a failed selection check](https://storybook.rezics.dev/?path=/story/pages-imports-review-queue--interrupted-read)
or [return from the exact proposal](https://storybook.rezics.dev/?path=/story/pages-imports-review-queue--exact-return).
These use the signed-in route and subject editor with recorded data. **Review Decisions** covers selection,
confirmation, partial results and explicit retries. **Person Comparison** follows Bangumi and VNDB claim choices,
independent evidence and reviewer consent. An admitted operation checks publication automatically, then verifies
both public records. Stop and resume these checks without issuing another merge. Use the locale toolbar to review translated
labels in the same canvas. The older locale-specific review links remain available for repeatable checks.
