# Collections as Subjects

An album, a series and a curator's mixed playlist all expose ordered occurrences.
A Subject's [Definitions profile](../../../packages/definitions/docs/authoring.md#choose-a-collection-stream)
selects the primary property, which end holds the assertion and the available capabilities.
Give a new list a distinct catalogue Type only when it has independent facts, constraints
or behavior, such as a release's format, catalogue number and issue date. A personal mix
can use the album and playlist capabilities on one `rezics:Collection`.

For [catalogue descriptions and About posts](../catalogue/text.md), edit the catalogue Subject.
For a [curated list introduction](collection-editor.md#introduce-a-curated-collection), edit the list.
Membership never supplies an introduction automatically.

## Where to write a membership

| What a reader sees | The one authoritative occurrence | Where to edit |
| --- | --- | --- |
| Track on a MusicAlbum or MusicRelease | `schema:track` on that particular album or release | The holder's catalogue statement |
| Work in a Series | `wdt:P179` on the work, read in reverse | The work's catalogue statement |
| Chapter in a Book | The configured chapter assertion on the Book | The Book's catalogue statement |
| Post, recording or another list in a personal mix | `rezics:member` on the managed Subject | The [curator's occurrence](collections.md#curate-exact-occurrences) |
| Liked, Everything or a saved query | The current eligible source rows | The source action or query |

The catalogue keeps selection, evidence and disclosure on the original assertion.
Library keeps a managed Subject's grants, visibility, metadata and ordered resource
references in its native transaction. Each implementation stores its own occurrences once.
An album needs no shadow Collection. The mixed list needs no public catalogue row. Publishing
a mix neither adds track claims to a recording nor enrolls the mix in catalogue search.
Opening a nested list requires its own authorization and never expands it recursively.

## Address and read a list

A managed Subject has one UUID. Preserve the [owner in the resource locator](../../../packages/operations/src/collection-target.ts)
when sending it to another action.

```json
{ "family": "subject", "subjectOwner": "library", "id": "00000000-0000-8000-8000-000000000001" }
```

Use `GET /v1/subjects/{id}` for identity and `GET /v1/subjects/{id}/members` for ordered
occurrences. Supply `subjectOwner=library` on both requests for that locator. The owner
selects the authority before access checks. A denied or missing read ends there.
Catalogue Subjects omit the owner parameter. A reader can select a different admitted
ordered stream with both `property` and `direction`. The response names the actual
property, direction, revision, release, context and capabilities.

Keep `holder`, occurrence `id` and `target` together. The same target can appear twice
with different notes, positions, discs or statements. In the catalogue, every selected
statement retains its exact ID even if several occupy the same selection slot. On a managed
list the editor can move an occurrence without replacing its ID. A displayed row number
cannot address an edit. The target of an inverse listing is the statement holder.
Use current summaries for display and preserve the original target for later actions.

A request reads at most 100 entries. Reuse `next` with the same selection and follow
empty pages with a continuation. Reopen after a stale cursor. A catalogue page reports
projection freshness. A managed read checks the Collections gate, parent and current
targets, then rechecks the admitted prefix. The Subject route withholds unavailable
entries even from the curator. Management controls live on the native Collection page.
Dynamic views keep their existing query, publication and cursor rules.

## Configure a mix

Create a managed Subject through `POST /v1/collections`. Set `capabilities` on creation
or supply the current revision and replacement array to `PATCH /v1/collections/{id}`.
Omission keeps the current set. An empty array clears it. Duplicate and unknown values
are rejected. Metadata history records the old and new sets. The declared vocabulary is
`playlist`, `album`, `series`, `reading` and `gallery`. A capability makes a presentation
or action eligible. Each entry still needs its own readable target, playable source or
exact reading destination. A Post between recordings stays in place during playback.

An ordinary tag, title or presentation kind cannot grant a capability, certify a list
or publish an item. [Official designations](collection-designation.md) have their own
issuer, purpose, reviewed revision and withdrawal operation.
