# Read and present Realm Home

[Kernel Community](../README.md)

[Home](../realm-home.ts) combines Realm state and optional [presentation](../realm-home-presentation.ts). Author [rules](../rules-authoring.ts) through [current settings](settings.md). [Publication shelves](publications.md) and [member counts](members.md) have independent coverage.

## Realm home page

`GET /v1/realms/{realmId}/home` mounts the closed `RealmHomePageSchema`. It returns the ordinary Realm
representation, community presentation, recent discussions, a separate publications page, and viewer actions.
Anonymous readers receive anonymous viewer state and sign-in advice. Authenticated readers receive current
Realm readability, exact membership episode and participation, and enter/manage/leave advice. Only an independently
authorized command can change membership or publication.

A discussion-only Realm carries `contextId: null` on the Realm and its presentation. Home reads its
discussion place and returns an empty publication page without selecting publications, a category or
Semantic summaries. A first Context selection changes the head and invalidates an in-flight Home read.
An explicitly selected reading schedule checks the referenced editions independently.

The initial home selects bounded recent discussions and, when configured, a publication window. It retains the admitted
Realm revision and lifecycle, native membership and owner source, and exact original publication and discussion
sources. After optional presentation and summaries hydrate, the owner reauthorizes and checks the original
observations before disclosure. Source changes produce the retryable native problem. Required permission denial
conceals the Realm; optional media, count and rules retain their existing unavailable states.
The address belongs to the Realm revision, so an address write changes the same witness as other head updates.

Native source phases release their connections before separately preparing Access or visiting another owner. One
viewer observation has two Realm snapshot rounds, with one exact membership query per authenticated round and
conditional owner-source reads for leave advice. Home and My Realms omit the separate presentation join
advice query and decision. The viewer observation still checks the exact membership episode, participation,
management and leave authority. Publication and recent discussions retain their own selected key
limits, exact currentness checks and continuation protocols. Native growth evidence remains separate from the
focused mounted behavior. The response uses `Cache-Control: private, no-store`.

## Realm presentation

Realm revisions own the closed `presentation` reference object:
`{ avatarMediaId: UUID|null, bannerMediaId: UUID|null, rules: {postId: UUID, revisionId: UUID}|null }`.
Creation defaults every slot to null. Ordinary Realm PATCH omission preserves the object; a supplied object
requires all three keys and rejects unknown keys. Null clears an individual slot. The existing `expectedHead`
CAS, idempotency digest and current `realm:manage` admission apply to new requests and replay.
Presentation uses the same settings store, endpoint, role and Context authority.

Only Realm managers select references. A rules reference selects an exact published native revision of a post
in a board of this Realm. Content prepares its real actor, ancestry, board, Realm, revision and partition evidence
before Realm checkout on every live command attempt. The selected Text document must occupy at most 65,536
canonical UTF-8 bytes, with its native SPDX licence and SHA-256 digest. It remains in native Content storage;
Realm JSON stores only the two identities. Adoption never changes the original author's or editor's permissions,
post head or version; a later edit does not change the pin. Native disclosure repeats on every presentation read.
Hidden/erased rules yield `none`; source failures yield `unavailable` without any retained body.

Media selection invokes Content's `claimRealmPresentationMedia(tx, {realmId, author, avatarMediaId,
bannerMediaId})` after the revision append and head CAS, inside the same settings transaction. The installed
native media producer binds its own actual command time and exact actor/authorization to the newly written head;
it owns same-Realm matching-purpose permanent claims and current download authority. Unclaimable references
roll back the settings command with uniform 409 `media_unavailable`. No media pipeline or board
overrides are implemented here.

Content's [community presentation contract](../../content/realm-contract.md#community-presentation) owns the shared DTO.
`GET /v1/realms/{realmId}/presentation` returns `{community: CommunityPresentation}` under ordinary
`realm:read`. Two observations compare the same current Realm and source before disclosure. Anonymous readers of
public Realms and authorized readers of protected Realms use the same protocol. A configured Realm carries its
Context for classification. Missing or denied Realms are concealed. Required dependency failures remain typed
unavailable problems, and optional dependencies retain their disclosed absence or unavailable state.

Accounts owns `member-count.ts` and its `RealmMemberCount = Readonly<{count:number, version:string}>` export.
`readRealmMemberCount(client: AccessClient, {realmId, at: AuthoritativeTime})` returns that native current result
or null when unknown. Content binds this original module at the reader's existing before/final Realm anchors;
it neither initializes nor maintains counts. The [native source](members.md#current-native-realm-member-count) supplies only covered current results.
Source errors and null remain unknown, never zero; a changed final count/version is withheld without retry.
This registration grants no membership,
role admission, removal or creator authority.

### Cost: Realm home presentation read

- Touches: one full routed Realm key, its exact head, lifecycle and placement
  anchors, native Access decisions and two protected-ban identities. Callers requesting join advice also
  read at most one current self-membership interval per Realm per round.
- Bound: one invocation of `readCommunityPresentations` with one Realm and two fixed Realm REPEATABLE READ
  rounds, with one native member-count point helper per round. At most one exact rules pin uses its original two
  native source rounds (at most 33 post keys per ancestry chain and 65,536 canonical bytes per document).
  At most two selected media keys use the original native image before/final protocol, with at most twelve
  derivatives per image. Each row-kind batch has constant statements and logarithmic indexed work; no scan,
  refill, recount or extra source round is added.
- Growth check: later reuse `test/community/growth-realm.test.ts` and the Content rules/media growth harnesses.
  Focused source and privacy outcomes live in `test/community/home-presentation.test.ts`; compiler typing alone
  establishes no native or physical cost proof.

### Cost: presentation settings and rules adoption

- Touches: fixed Realm authority/head/CAS, at most two media claims and one exact prepared Content source;
  one immutable revision, receipt and event. Rules authoring uses ordinary Content commands.
- Bound: O(changes log R), fixed before/final source anchors, one selected post plus at most 32 ancestors,
  at most 65,536 canonical bytes; no revision walk, recount or retry scan.
- Growth check: later reuse `test/community/growth-realm.test.ts` and `test/content/growth-threads.test.ts`;
  focused native outcomes live in `test/community/presentation.test.ts`. Type checking proves no native cost outcome.

### Realm rules authoring

New rules explicitly select the existing native `LicenseRef-rezics-terms`; Content attributes the post to the
signed-in account, and edits retain the stored licence through the native revision command.

`GET /v1/realms/:realmId/rulesAuthoring` is a private, no-store `realm:manage` preparation. It composes the current
settings/policy reader, the exact native Content revision reader, the existing 20-board Realm page, and native
`thread:create`/`post:revise` advice. Advice is current page evidence only; Content and Realm commands repeat their own
authorization and currentness checks. The page keeps none, available, erased, concealed and unavailable references
distinct. It returns no historical body unless the exact published Content reader currently admits it. Its final exact
Content observation follows board preparation and the second settings read, so late advice work cannot keep an earlier
body authorized. New Content publication and Realm presentation update remain separate acknowledged effects; only their exact acknowledged
revision is offered to the existing settings writer.

- Touches: two complete Realm settings/policy reads, including each reader's two selected rules and optional media
  references; one final exact rules authoring observation with native `post:revise` advice and the selected revision's
  thread/media metadata; one 20-item Realm board page;
  and at most one existing board action-evidence read per returned board. Each nested reader retains its own Access,
  Accounts, Realm, Content and partition checks.
- Bound: fixed work at a 20-board page, 33 posts per ancestry chain, two exact-source disclosure rounds, and 65,536
  canonical document bytes. The settings composition may retain up to five bounded copies of the exact selected body
  across its two selected reads and the authoring observation; response bytes remain fixed by the page and document
  limits. There is no board refill, revision-history walk or cross-home transaction.
- Growth check: `test/community/rules-authoring-journey.test.ts` varies unrelated Realm rows, Realm revisions,
  same-post Content revisions, selected media history and Realm authority history at 256/1024/4096 while checking
  fixed statement, row and response bounds. Installed publication-preparation and downstream action execution remain
  owned by their native commands.
