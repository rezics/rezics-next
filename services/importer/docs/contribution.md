# Propose a cited edit

Start with a public record, a specific REZICS Subject and permission to reuse the relevant evidence.
[The on-demand CLI](../src/on-demand/cli.ts) and the [script entry](../src/on-demand/index.ts)
submit individual proposals without a dump or local run database.

## Choose the Subject

In [Encyclopedia](../../../apps/web/src/features/catalogue/encyclopedia.tsx), submit an ISBN or an
`https://openlibrary.org/isbn/{ISBN}` link. Web uses only the checked ISBN for a public lookup. Open
**Current facts** on each possible edition to compare its printing and source information. Choose the
target before proposing a correction. For other public sources, find the entry by title and cite the
source in the editor. **Upstream updates** lets a contributor inspect reported URLs and add one as an
editable reference. Verify the source yourself. The reported date is independent of the proposed value.
**Proposal status** opens the exact revision with the current visitor’s visibility.

From the repository root, set `API` to the REZICS origin and `ISBN` to a normalized ISBN-13.
Use the actual evidence URL. For each result set `SUBJECT` to its Edition UUID and run `inspect`.
These reads need no account token.

```sh
tool=services/importer/src/on-demand/cli.ts
bun "$tool" acquire --url https://publisher.example/editions/42
bun "$tool" lookup --api "$API" --isbn "$ISBN"
bun "$tool" inspect --api "$API" --subject "$SUBJECT"
```

[Acquisition](../src/on-demand/acquire.ts) returns the record ID, UTF-8 text, citation and SHA-256.
Use one HTTPS URL or `--file PATH --cite HTTPS_URL` for one regular file. The limit is 1 MiB.
Public acquisition, lookup, inspection and status reads keep cancellation and the 120-second
request deadline active through the last response byte.
The public citation must omit credentials and fit 1,500 UTF-8 bytes.

Compare work, printing and publication details. Leave `SUBJECT` set to the chosen Edition.
If `complete` is false, other matches may exist. [Inspect](../src/on-demand/lookup.ts)
requires the original identity. Repeat the lookup if it moves. For another kind of Subject, choose it
from an ordinary catalogue search and verify the current facts.

## Prepare and submit

Build one native statement from the evidence. For example, a source explicitly identifying Japanese
as the language can support this input in `.temp/statement.json`.

```json
{ "property": { "id": "schema:inLanguage" }, "value": { "type": "value", "content": "ja" } }
```

[Prepare](../src/on-demand/proposal.ts) adds the exact grouped `schema:url` citation if missing,
validates the statement and retains the supplied key. Set `KEY` to 1–255 printable ASCII characters
with at least one non-space. Use a fresh key for each intent. The prepared file must fit 1 MiB
including its newline. Supply the Account bearer as `REZICS_IMPORTER_TOKEN` only to authenticated commands.

```sh
bun "$tool" prepare --subject "$SUBJECT" --statement .temp/statement.json \
  --cite https://publisher.example/editions/42 --key "$KEY" > .temp/proposal.json
bun "$tool" submit --api "$API" --proposal .temp/proposal.json > .temp/receipt.json
bun "$tool" status --api "$API" --receipt .temp/receipt.json
```

Inspect the prepared JSON before sending. Save a `proposed-awaiting-review` receipt. On
`delivery-unknown`, reuse the original prepared file, caller and origin. Preserve any prior receipt.
A rejected key or conflicting Subject requires investigation before another submission.

`status` accepts statement and image receipts. It checks the exact revision, Subject and candidate,
then reports the current Global decision, selection and rank. An accepted candidate can remain
unselected. An unavailable read supplies no verdict. Compare the public statement ID with the saved
candidate through `inspect`. Neither read authenticates, resubmits or contacts the provider.

[Source update reports](../../kernel/src/semantic/docs/editing.md#external-source-update-reports)
record an external date and URL independently of a proposal. A contributor decides whether a change is needed.

## Propose a sourced image

For an existing Subject, use [`submitImageProposal`](../src/on-demand/image.ts) or the equivalent CLI.
Supply a [MediaImportRequest](../../../packages/definitions/src/media-import.ts) file with the exact Subject UUID in
`containerId`, a source image on a permitted HTTPS host, independent image credit and licence, and the original
source provenance with `field_group: "cover"`. Include an HTTPS `schema:url` reference for the evidence. The
request must fit 64 KiB with at most 16 references of up to 16 parts each. The candidate command
including its wrapper, key, citations and framing must independently fit 64 KiB. The tool checks
both before reserving an image. Correct a local input error before submitting again. Replace the example
identifiers, credit, licence and source digest with verified values.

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
      {
        "parts": [
          {
            "property": { "id": "schema:url" },
            "value": { "type": "value", "content": "https://studio.example/lantern" }
          }
        ]
      }
    ]
  }
}
```

```sh
bun services/importer/src/on-demand/cli.ts image-submit --api "$API" \
  --request .temp/lantern-preview.json --property schema:image --key lantern-banner-v1 \
  --role banner --ratio 3:1 --focus-x 75 --focus-y 40 --zoom 110 > .temp/image-receipt.json
```

Use `schema:image` for Subject artwork. Without options it proposes a cover in the original proportions.
Each optional flag belongs to the proposed statement. Its role, frame, horizontal and vertical focus
and zoom stay independent from other uses of the file. The API takes these as strings in `role`,
`aspectRatio`, `focusX`, `focusY` and `zoom`. Each side of the ratio is an integer from 1 to 64.
Focus ranges from 0 to 100 percent and zoom from 100 to 300 percent. Use the
[image editor](../../../docs/capabilities/catalogue/create.md#choose-images-for-different-placements) for additional crops of
an existing image. For a gallery preview, choose `rezics:galleryImage` and omit frame options.

Both properties use the Content cover pipeline and require existing import and proposal permissions.
One invocation reserves a source image, polls its exact ID up to five times and sends a single candidate
command only after Content reports the matching image available. Use a fresh key for each distinct
intent. On `pending` or `delivery-unknown`, keep the same API origin, account, request file, property,
frame options and key for the retry. A rejected image produces no candidate. A successful proposal still
needs normal editorial acceptance and selection.
[Asset lookup example](../../../examples/assets/README.md)

## Geographic place proposals

Use one verified Subject UUID and one Wikidata item. Set `PLACE` to the Subject UUID, `API` to the
REZICS origin and `PLACE_KEY` to a new key for this intent. Each
[place or boundary submission](../src/on-demand/place-proposal.ts) must fit 1 MiB including the wrapper.

```sh
bun services/importer/src/on-demand/cli.ts place-acquire --item Q733748 --languages en,ja > .temp/tokyo-dome.json
bun services/importer/src/on-demand/cli.ts place-submit --api "$API" \
  --subject "$PLACE" --snapshot .temp/tokyo-dome.json --key "$PLACE_KEY"
```

The authenticated submit command requires `geo:import`. A receipt supplies the Subject and `candidateId`
for an independently authorized `geo:manage` reviewer. A candidate is eligible for selection
only on the explicitly corresponding Subject. Retry the same retained snapshot and key against the
same API origin when delivery is uncertain. Retain the same language profile across refreshes.

The input is [CC0 structured data](https://www.wikidata.org/wiki/Wikidata:Licensing) from
[Special:EntityData](https://www.wikidata.org/wiki/Wikidata:Data_access/en). Each snapshot retains
the exact item, revision, SHA-256 of its input bytes and pinned citation. The converter keeps source
language for labels, aliases and street addresses, separates country claims from immediate
administrative parent claims, and preserves Earth point claim identifiers for the reviewer. Omitted
qualified, historical or conflicting source claims in the review gaps do not change the adopted
version. A postal code is indexed only when explicitly asserted. The fixed review input is
[`wikidata-gazetteer.jsonl`](../tests/fixtures/wikidata-gazetteer.jsonl). Its lines are field excerpts
from the cited revisions for controlled verification.

A licensed MLIT N03 municipal boundary travels separately from the Wikidata name and address snapshot.
Use [the MLIT boundary extractor and fixed captures](../src/dev-fixtures/geo/fixtures/README.md), then submit
one retained boundary to the exact REZICS Subject. Set `MUNICIPALITY` to its UUID and
`BOUNDARY_KEY` to a fresh key.

```sh
bun services/importer/src/on-demand/cli.ts place-boundary-submit --api "$API" \
  --subject "$MUNICIPALITY" --snapshot .temp/boundary.json --key "$BOUNDARY_KEY"
```

The receipt identifies the Subject and its `boundaryCandidateId`. A manager verifies the exact municipality correspondence
and adopts it with `geometry: {boundaryCandidateId}`. Adopted MLIT polygons have a separate source fence
and identify the archive, reference date, municipal record, and SHA-256. Attribution and coordinate
processing are recorded with the fixed capture.
