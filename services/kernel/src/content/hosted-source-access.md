# Authorize hosted chapter sources

[Publication paths](hosted-chapters.md#book-publication-contract) ·
[Revision access](revisions-contract.md#native-post-history-selection) ·
[Manuscript protection](manuscript-protection.md)

## Private-to-public boundary

Prove three things independently. An editor can attach an exact source. The selected
publication path can commit that source. The current reader can obtain that occurrence.
An author’s receipt or a known address cannot answer all three.

### Attach a source

[Catalogue commands](hosted-chapters-commands.ts) check current opening and account
authority before receipt lookup. For create, revise, append, insertion, target update and
immediate publication, an authorized exact hit avoids reading a mutable selection or
probing attachments. A miss prepares the pinned selection under the original deadline.
Do the foreign work before acquiring the final attempt’s short-lived write evidence.

[Attachment admission](hosted-chapters-attachments.ts) groups by complete source key within
each check. For each distinct target, close the original metadata observation before
starting the next. Match source, revision, stored digest, author and licence. Verify Book
ownership for originals and Post ancestry and Access for included Posts. This loads zero
chapter bodies. A same-route mismatch or concealed source fails as `not_found`. Invalid
structure can fail earlier as `invalid_request`.

The command transaction repeats authorization and receipt lookup, checks the applicable
container and expected pointers and consumes only this attempt’s proof. A failed command
leaves no partial tree, event or pointer change. The independently saved source survives.
[Receipt cases](../../test/content/hosted-authoring-replay.test.ts) ·
[Selection admission](../../test/content/hosted-release-selection-admission.test.ts)

### Obtain permission from the Post author

For public targets use [ordinary eligibility](../access/public-eligibility.ts). One private
Post can instead be readable through a specific Book under
[revision disclosure](revision-disclosure.ts). The source author issues permission for
an exact draft Thread opening and revision. Replies and manuscript documents cannot use
this grant. The Book author gains no rights merely by attaching a Post.

Use the [source routes](revision-disclosure-routes.ts) under `/v1/posts/{id}`. Each
`target` names `threadId`, `postId` equal to the path ID, `revisionId` and `sha256`.

| Request | Payload and outcome |
| --- | --- |
| `GET /revisionDisclosure` | Supply `catalogueId`, `threadId`, `revisionId` and `sha256` once each. An admitted author receives `issued` and `disclosureId` or confirmed `none` with the Book ID. |
| `POST :issueRevisionDisclosure` | Supply `catalogueId` and `target`. Require the live [draft opening and Thread](revision-disclosure-source.ts), exact available revision and current source creator. |
| `POST :revokeRevisionDisclosure` | Supply the observed `disclosureId`, same `catalogueId` and exact `target`. An existing grant can still be revoked after publication of the source. |

Check current source access, `post:revise` and container admission. An inaccessible source
or different issuer can return 404. Failure to check leaves permission unknown.
[Issue and revoke](revision-disclosure-commands.ts) take an idempotency key and return the
original private receipt with disclosure ID, state, catalogue ID, `reused` and optional
`durableInitiator`. Keep principal and provenance transaction IDs independent of resource
routes. Only source-local resource IDs share the Post route.
[Disclosure storage](../../db/content/schema.sql) checks client IDs as 1–1,024 bytes of
printable non-space ASCII. Keep `octet_length` separate from the `"C"`-collated character
check. [Storage and identity cases](../../test/content/revision-disclosure.test.ts)

### Check the current reader

[Book disclosure](hosted-book-revision-disclosure.ts) proves the exact publication,
occurrence and selected source. An earlier release can provide that membership. A structure,
private candidate, attachment observation or client-supplied selection alone cannot.

- For an original, require the public opening, exact local chapter, revision and digest
  under [manuscript disclosure](manuscript-disclosure.ts). Recheck live membership, the
  published opening selection, chapter authority, author, licence and current Access. A private
  opening save leaves reader access intact. A change to the selected source during a read
  withholds the result. A public restriction on the published opening, current chapter head
  or selected chapter revision stops public reading. Author reads follow the working head and
  its security revision. Hard restrictions also stop private inspection.
- For a Post, preserve current Thread, ancestors, Board, Realm, erasure, takedown, exact
  revision restrictions and source incarnation. Try ordinary disclosure first. The scoped
  path additionally requires live consent for the exact Book, Thread, Post, revision and
  digest. Two occurrences in the Book can use that same permission. Each must prove its
  own membership. The direct Post, other Books and unselected revisions retain their own
  access rules. [Media](manuscript-media.md) checks its own resources.
- At the closing catalogue snapshot, recheck the original disclosure IDs and source epochs
  for successful scoped reads. A revoke followed by reissue during the read cannot replace
  an observation. Withhold only dependent slots, including in contents, navigation, language
  lists and historical reads. A [comparison](hosted-preparation.md#compare-before-activation)
  withholds both sides and language if either side fails. Independent Post reads and language
  preference probes create no consent dependency.

A later private edit cannot substitute newer bytes. Losing edit authority alone need not
revoke issued consent. Revocation, erasure or loss of source access can prevent the next read.
Check this separately from [authority at activation](hosted-preparation.md#activate-a-candidate).

## Private Work placement and reading

[Protected reading](protected-work-reading.ts) is an internal composition with
[Commerce](../commerce/work-buyout.md). Its private placement selects catalogue, publication
revision, occurrence and canonical body language. The retained row fixes the Work programme
and exact source Thread, Post, revision and digest. Withdrawal is terminal for this placement
key. Another publication has its own placement.

Require an authenticated buyer, current published catalogue opening, exact private source
consent and live programme and purchase authority. Apply the private audience only to this
draft opening. Keep independent Board, Realm, restriction, takedown and erasure checks.
Check consent against the source incarnation in the body snapshot. Release connections
before visiting foreign owners. Verify canonical bytes and digest, then recheck catalogue,
placement, source consent, buyer and deadline. This internal path exposes neither a public
reader nor an author placement command.

## Purchased chapter evidence

[The purchase reader](hosted-chapter-purchase-evidence.ts) accepts a captured Post or fixed
Edition benefit, seller, target Subject, Work, programme, authoritative time and deadline.
An indexed binding names the canonical chapter and a current public occurrence, language
and exact Post opening. Translations share a chapter only by explicit binding. A Post benefit
uses its stable Post key. A fixed Edition also matches the captured revision and digest and
current Edition sale authority.

Close anonymous catalogue and source disclosure, confirm the current publication and verify
sale authority and the Work owner’s assignment. Return the benefit, seller, Work, programme,
canonical chapter and opaque evidence revision. It covers the binding version, Content opening,
applicable Edition authority and assignment version. Withdrawal removes the observation.
Restoration changes its revision. The [native fixture](../../test/content/hosted-chapter-purchase-evidence.test.ts)
provisions the binding. This read creates no entitlement, settlement, HTTP route or buyer grant.
