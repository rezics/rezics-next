# Reading sessions and hosted checkpoints

[Library](README.md)

A progress Session records consumption. A checkpoint records where to reopen hosted content. Losing chapter access can suppress the link while leaving private progress intact.

## Session source

Hosted Book Progress starts through the ordinary private Session command. A caller may supply a single exact
hosted chapter source. Current Subject access and the Content catalogue association, release, occurrence and
target metadata are prepared before the owner transaction. The accepted source is stored with the Session,
participates in start receipt identity, and cannot be changed through record or completion. A full owner point
read checks that same association and current Content access before supplying the original chapter for reopening.
A withheld source suppresses the link while leaving the private Progress fact available. Checkpoints retain their
own position and lifetime.

Mounted private progress reads require an account; anonymous session reads follow the route's 401 contract, while signed-in foreign IDs remain concealed as 404. Each progress HTTP case resets its owned session/log records before asserting exact occurrence pages.

## Checkpoint save, resume and export

On split Main, the [Platform decision](../../../platform/README.md#ordering-a-progress-save-and-suspension)
also orders a direct reader's checkpoint save or clear. A list, point or metadata read checks the private
authority and unresolved work before selecting a checkpoint and again after confirming the current home
and revision. This includes empty results. Release the local connection before each Platform call.

Hosted Book resume uses a private `hosted_reading` checkpoint independent of Progress sessions. The owner can
save or read it at `PUT|GET /v1/libraryHostedReading` and clear it at `POST /v1/libraryHostedReading:clear`.
The checkpoint stores the catalogue, publication revision, occurrence, optional exact body language and
optional document position. Checkpoints, Progress sources and passage bookmarks all require one exact
chapter source. A manuscript carries `targetDocumentId` for a child document of this catalogue. A reused
Post carries `targetPostId` and can live on a different route. Both require `targetRevisionId` and
`targetSha256`. An opening document, both source keys or neither key are invalid. Identical UUIDs in
different source kinds refer to different chapters.

Library sends Content only the chapter coordinates, adding the Subject for association checks. The block ID,
offset and expected write revision stay in Library. Library validates the block ID and offset on input and
when reading storage, including export. Invalid input fails with `invalid_request`. A malformed stored
address fails with `dependency_unavailable` before disclosure of that chapter. Save compares the admitted
chapter with the request and stores the reader's validated input. An omitted language stays omitted even
when Content resolves a default. Progress can retain that resolved language for its own session. Passage
bookmarks verify the block locally against the admitted chapter bytes.

Content rechecks current catalogue and target access on each read. Library matches the returned manuscript
catalogue, document, revision and digest or the Post, revision and digest before returning a title or body.
Get keeps the saved address and withholds the resume when access or identity no longer matches. A new
publication never replaces a historical selection. Ordinary Entry and Progress keep Book page units.
These private facts join account erasure and grant no access.

The owner archive preserves the saved source as exactly one of `target_document_id` and `target_post_id`
alongside `target_revision_id`, `target_sha256` and optional nullable `bodyLanguage`. Export needs no live
chapter disclosure. Restoring a passage notebook requires a new exact check for the receiving reader.

`hosted_reading.list` orders checkpoints by a per-mutation activity sequence descending and Subject ID ascending, uses a sealed keyset cursor bound to the current account credentials and partition epoch, and asks Content for exact-publication metadata without chapter bodies; current Access controls metadata while the saved address remains unchanged.

Checkpoint pages hydrate independent saved addresses through the shared database ordered read window, with at most four active Content metadata reads. The page limit, raw cursor, saved coordinates, item order, body-free disclosure and final owner/partition authorization stay unchanged; cancellation or dependency failure stops queued reads and propagates after active reads settle.

`GET /v1/libraryHostedReading/metadata?subjectId={id}` returns either `{state: 'none', subjectId, revision}`
or `{state: 'saved', subjectId, revision, address, metadata}`. It preserves the saved address when current
authority withholds metadata and never resolves chapter bytes. `GET /v1/libraryHostedReading` uses the same
empty response and resolves the exact chapter for a saved position.

Point resume and metadata share list's locked account and active home admission before checkpoint selection and after Content, preserving the selected home epoch and exact saved address through unavailable responses.

Checkpoint save requires the selected Subject's current association with the Book and a nonempty
public release. Content checks the opening's Subject references for original Books and retains the
Thread association rules for Post catalogues. A historical selection still needs exact admission for
its supplied publication, occurrence and chapter source.

Available hosted-reading occurrence positions use Content's nonnegative safe-integer read contract in point resume, point metadata and checkpoint-list responses; Library preserves the returned position exactly. Document block offsets retain their separate existing bound, and Content remains the owner of publication and full-replacement limits. The focused Library witness projects position 512 through the existing Content port over an admitted exact chapter selection because published manifests currently assign dense positions to at most 512 selected occurrences.

Both point reads return an opaque decimal revision per owner and Subject. Before the first save it is
`"0"`. Save sends the observed string as `expectedRevision`, even for an empty position. Clear requires
the saved revision. Every successful write advances the locked fence and emits the resulting revision.
Clear removes the address and retains the new revision. Account erasure removes both rows.

If another device saves and clears after an empty observation, an uncommitted save from that observation
conflicts. An authorized retry of a committed command with its original key and input returns the original
receipt without writing again. Changing the revision under the same key conflicts with that receipt.
Only a new save using the newly observed empty revision can replace the cleared position.

## Account bookmark directory

`GET /v1/libraryPassageBookmarks/directory` uses the same owner, active home, reading gate and
`progress_session:list` permission as the exact publication read. The optional sealed cursor
binds to this operation, account credentials, page limit and home epoch. Seek the existing
owner key in catalogue and publication UUID order. This order carries no recency information.
Read four complete sets with one lookahead and validate the stored addresses before returning
only the publication pairs and up to 32 private ID and name pairs per set. No Content lookups
or exported notebook are involved. A name conveys no chapter access. The
[Library caller](../../../../apps/web/src/library/activity/README.md#account-bookmarks) rereads the selected
set and checks current admission on use.

## Continue and statistics

Continue page and session schemas live in `contract/continue-schema.ts`, parameterized by the caller's
disclosed Subject schema. Session measure limits come from the literal-only public `@rezics/progress/limits`
contract, so schema consumers do not load progress execution. Native Continue transport composes the Semantic contract schema without importing its
reader. `transport-contract.ts` preserves the existing session entry; composition selects the native Continue,
Follow and Collection readers through the public adapter index. Existing Continue wire assertions are unchanged.

Library contract owns Continue session and page vocabulary. `adapters/continue-page.ts` owns the closed Continue
HTTP schema and the native Continue adapter Content binds at composition. The page schema stays a TypeBox object
so Feed can compose `.properties`; the Continue list operation pins that object to the disclosed page. Progress session schemas remain on `transport-contract.ts`. Wire/security metadata comes from the declarations composed by createKernel; native
commands, currentness and disclosure remain Library-owned. Semantic's disclosed Subject summary is attached on
FULL views through Semantic's public summary schema, not a copied DTO.
[Session operation contracts](performance-contract.md) own journal receipt identity and the native derivation boundary.

Private [consumption statistics](../../../../docs/capabilities/library/consumption-statistics.md) are mounted
at `GET /v1/libraryConsumptionSummary` through `progress-routes.ts`. The native session table
maintains owner/subject counters transactionally for completion, corrections and retirement;
the pure `consumption-statistics.ts` reader returns exact counts and explicit source coverage.
Current shelf facts and publications remain independent. This interface belongs to the
existing Web personal-statistics journey; its page and broader acceptance remain integration work.
