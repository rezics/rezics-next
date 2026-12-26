# Provider source statistics

[Kernel Rating](../README.md)

Use [source statistics](../source-statistics.ts) for provider-specific figures. For the precise state of a missing or changed observation, [inspect the protected record](source-observations.md).

- `GET /v1/subjects/{id}/source-statistics` returns an array of at most two independent current figures,
  ordered by provider, under the Subject's read rules. An absent, cleared or fenced provider has no row and no
  invented total. Each row retains provider, exact source record, effective fence alias, scale, mean, count,
  as-of date, licence and attribution. Figures never enter native votes, means, priors, rankings or ballots.
- `PUT /v1/subjects/{id}/source-statistics/{source}` publishes one positive observation. The strict JSON body
  contains `sourceRecordId`, `scale`, `mean`, positive `count`, `asOf`, `licence`, `attribution`, optional
  `sourceAlias`, optional `figures` and optional `expectedObservation`. It requires `Idempotency-Key` and the shared
  `source_statistic:write` authorization on Global Context, checked before every receipt lookup, including replay.
- `POST /v1/subjects/{id}/source-statistics/{source}:clear` accepts only `sourceRecordId`, `count: 0`, `asOf`,
  optional `sourceAlias` and optional `expectedObservation`, returning 204. Missing aggregates do nothing;
  zero count is an explicit empty observation, never a mean of zero. A clear can remove a fenced figure.
  A different tuple binding is a receipt-backed no-op. A clear of an empty slot retains a tombstone so delayed
  positive refreshes cannot resurrect it; an identical repeated clear has no additional effect.

The closed profiles live in [source-provider.ts](../source-provider.ts). `vndb` retains its existing record-key and
caller-supplied scale contract (integer endpoints within 0–4096); the current converter sends `v123` and 1–10.
`bangumi` admits only canonical positive safe-integer subject IDs (`123`, never `00123`, `v123` or a URL), and
exactly the provider's 0–10 aggregate scale. Zero means within scale are valid with positive counts.
No normalization or native source revision is inferred. The Bangumi inventory's 1–10 score buckets and official
aggregate score field inform that profile; an aggregate zero remains representable on its own source scale.
The source inventory explicitly omits Bangumi ratings from current imports: this capability grants neither
licence nor adapter approval. Imports still omits `score`, `score_details` and `rank` until separately admitted.
Profile policy does not depend on alias spelling. Other providers remain rejected in mounted strict parameters,
response/event schemas, native types and database constraints.

Native provider projections always retain and expose their stored unversioned observation digest.
A missing stored identity requires explicit maintenance; consumers never infer it from mutable statistics.
Both write operations accept `sourceAlias` using the existing fence grammar (`^[a-z][a-z0-9_-]{0,31}$`).
Omission and the explicit provider ID bind the same tuple and preserve existing VNDB receipt digests. Aliases
select the facts-fence home, never a provider profile. A custom alias is retained in responses. There is one
current slot per `(route, subject, provider)`, so independently eligible Bangumi and VNDB rows cannot overwrite
one another. Different record/alias bindings require explicit CAS provenance before replacing that slot.

## Provider distribution and rank figures

Bangumi figure encoding v1 uses ascending original 1–10 bins with explicit complete/partial coverage
and optional subject-rank population; omitted figures or denominators remain absent. Scalar DTOs and hashes
stay compatible. This is a native encoding version, never a provider revision.

The existing positive body and response accept optional `figures: SourceFigures`, exported by
[source-figures.ts](../source-figures.ts). The [shared observation contract](../../../../../packages/definitions/src/source-statistic-observation.ts) owns the wire shape and digest used by Rating and Importer. `createSourceStatisticCommands({pool, routeKey, clock?})` still exports
`write`, `writeCommand`, `clear`, and `read`; `SourceStatistic` is now an exported additive DTO. The mounted
GET/PUT/clear routes, registered change event and default Kernel composition remain the same producer. The
source schemas for existing `rating.source_statistics_get` and `rating.source_statistic_put` operations declare
this optional object. Neither source requests nor native vote commands acquire another endpoint.

```json
{
  "schemaVersion": 1,
  "distribution": {
    "unit": "ratings",
    "completeness": "partial",
    "bins": [{ "score": 10, "count": 17 }]
  },
  "rank": { "unit": "subjects", "position": 3, "population": 100 }
}
```

The object is closed, requires at least one supplied figure, and is admitted only for the Bangumi provider,
regardless of its fence alias. `distribution` and `rank` are independently optional. Bins use original integer
keys 1–10, strictly increasing and unique; their counts are nonnegative safe integers. A complete distribution
has all ten keys and sums exactly to the included rating count. A partial distribution supplies one to ten
known bins, whose sum must not exceed that count. A present zero is a supplied zero; a missing bin is unknown.
Even ten supplied keys do not upgrade partial coverage. No means are reconstructed or checked against a
weighted sum: the importer contract does not promise the rounding precision needed for that comparison.

Rank position is a positive safe integer; a supplied population is a positive safe integer at least as large
as position. Its unit is subjects, independently of the aggregate's rating count and the distribution's ratings.
Population omission means no denominator is known. No percentile, popularity score, inferred population,
normalized bins or cross-provider ordering is returned. An omitted figure stays omitted on read, including for
old VNDB and scalar-only Bangumi observations. The containing provider row supplies each figure's provider,
original record, effective alias, as-of date, observation digest, licence and attribution. Age is computed from
that source date by the existing Web consumer; no server clock is presented as source freshness.

Figures are immutable payload fields in the existing canonical observation hash and receipt digest. Same-time
figure corrections, record replacement, stale writes and clear tombstones use the same locked provider head and
CAS as scalars. A scalar-only refresh intentionally replaces prior figures with absence; historical payloads
retain the supplied original figures. Removing a current row removes all its figures atomically. Hydration reads
only current slots, never the immutable history. Before/final Subject and tuple-fence disclosure checks cover
the entire containing row, including replay. A changed figure between the local binding reads fails closed.

There are at most ten bins, 4,096 serialized figure bytes, 32,768 observation bytes and 65,536 list-body bytes.
The command validates closed cardinality before serializing; database constraints bound stored JSONB bytes
(including JSONB whitespace), and the reader repeats the closed semantic decoder and body-byte check.
Unknown versions or corrupt figures fail unavailable rather than becoming a scalar-only success. The current
row stores the optional object next to the scalar fields so no per-bin query or head/history hydration is needed.
The existing primary-key prefix `(route, subject_id, source)` covers exactly the two admitted source slots;
immutable head lookup uses all four observation primary-key columns.

[Web](../../../../../apps/web/src/features/pages/subject-ratings-view.tsx) presents provider attribution,
bin counts and shares, partial coverage, and rank even when the denominator is unknown. Imports owns
fetching, conversion and licence admission. Supporting an encoding does not authorize an adapter.
Include nested identity and authority work when measuring statements and bytes.

## Observation and repair contract for Imports

`source_statistic_observation` retains each accepted immutable payload, and `source_statistic_head` indexes one
current digest per subject/provider, including clears. Neither read hydration nor refresh scans this history.
`sourceObservation(subjectId, provider, value)` defines the content address: SHA-256 of RFC 8785 canonical JSON
`["source-statistic-observation.v1", subjectId, provider, payload]`. Payload is the exact supplied positive or
empty observation, with effective `sourceAlias` present and `expectedObservation` excluded. The date is an
observation date, not a native revision. Metadata is `{kind: "unversioned", digest: <64 lowercase hex>}` in the
optional response `observation`; licence and attribution remain caller-supplied provenance, not profile defaults.
Legacy VNDB receipts keep their existing request-digest algorithm. A legacy current row is adopted with its
original payload when first changed; migration invents neither time nor revision. Its expected digest can be
computed from its current GET row using the same helper (exclude response `source` and `observation`).

An older `asOf` conflicts (409), including against a cleared head. An equal-date identical digest is harmless.
An equal-date different observation, or a different alias/record, requires `expectedObservation` equal to the
current digest; otherwise it conflicts. A supplied expectation always compares with the head (`null` means
no head/current statistic), except an identical digest is already satisfied. A newer observation of the same
binding can omit the expectation, preserving ordinary legacy VNDB refreshes. CAS does not override date order.
A matching clear obeys the same date/CAS rules; a delayed empty refresh cannot remove a newer positive row.
After a clear, the importer knows the new head digest from the exact clear payload even though HTTP returns 204.
Corrections with no provider revision use CAS plus content digest; they must not invent a revision or average
conflicting records. A receipt replay returns its original effect and must still pass current disclosure.

## Current disclosure and actual consumers

The producer and mounted binding remain [source-statistics.ts](../source-statistics.ts) and
[http/kernel.ts](../../http/kernel.ts). Both commands use the actual shared Global writer helper. Mounted publication
and read resolve the current Subject before/final disclosure; original redirected records are never copied or
combined into a terminal statistic. Pending identity mappings are unavailable. Existing
[merge-job.ts](../merge-job.ts) and [identity-repair.ts](../identity-repair.ts) reconcile votes only.
Original observations stay with their Subject. A terminal Subject requires its own published statistics.

Every positive publication and list read checks the exact `(effective alias, sourceRecordId, facts)` fence in
released anchored before/final observations. A VNDB facts takedown hides only its row; a Bangumi alias cannot
bypass that provider's ID/scale rules. Summary and cover fences are independent. Local current binding is reread
before serializing. Unavailable tuple homes fail closed, without a stale-fact fallback or cross-partition join.
Clear checks tuple-home availability before/final publication but remains permitted behind a facts takedown.
Committed responses concealed later retain `effect_status: not_applicable`, including receipt replay.

The existing VNDB callers are `services/importer/src/api/import-client.ts` (`writeSourceStatistic`,
`clearSourceStatistic`), bound by `services/importer/src/runtime/importer.ts` and `cli.ts`. Their ordinary newer same-record
writes retain wire compatibility; equal-date corrections and record rebinding now require the additive expectation.
Imports owns adapter integration, credentials, licences and refresh by digest. A provider profile alone
does not establish a successful import. [Subject ratings](../../../../../apps/web/src/features/pages/subject-ratings.ts)
loads provider figures separately from native figures, preserving provider, alias, record, scale and as-of date.
Imports reads the protected observation inspection response, preserving empty, published and cleared states
without deriving identity from the positive-only public statistics list. A transport missing inspection is
unavailable; a locally retained digest cannot substitute for a current native head.
