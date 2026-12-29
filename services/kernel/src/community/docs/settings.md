# Create and manage a Realm

[Kernel Community](../README.md)

[Realm commands](../realm.ts) and [addresses](../realm-address.ts) share one revision head. [Settings](../settings-page.ts) prepares the current choices. For protected commands and viewer actions see [Realm access](membership.md).

## Realm setup and settings

The creation form submits metadata to `POST /v1/realms`. Organizers can choose a catalogue Context during
creation or later in settings. Only an explicit selection sends `contextId`. Realm settings also own the
address and presentation writes. Each step uses the returned Realm UUID and the current head as
`If-Match` where applicable. An uncertain response retains its command key and operands for replay.
When a command definitively conflicts, Web refreshes the current head and asks the user to review the retained
input before retrying with a new key.

## Discovery, reading and joining

Use the same [policy](../realm-policy.ts) on create and patch. The full Realm, Home and manager settings
return the effective choices. A private reading policy has the API name `protected`.

| Field | Choices and effect |
| --- | --- |
| `visibility` | `public` supplies the public read floor. `protected` requires current read authority, including the ordinary member grant. Private bans still take precedence. |
| `discoverability` | `listed` permits directory and Search cards. `unlisted` permits a direct introduction. `hidden` has no public preview. A public Realm must be listed or unlisted. |
| `joinPolicy` | `open` permits immediate public self-join. `approval_required` permits applications and named invitations. `invite_only` permits named invitations. `closed` disables all three paths. |
| `publicDescription` | Up to 1,024 characters of introduction, empty by default. Private cards never substitute `summary`, media, rules or activity. |

For a searchable private club, send `visibility: "protected"`, `discoverability: "listed"` and
`joinPolicy: "approval_required"`. To accept applications only from a shared link, use `unlisted`.
Hidden Realms require protected reading and either invitations or closed membership.
Direct manager admission, departure, participation and ordinary Access grants are independent.

On creation or a change of `visibility`, omitted discovery and joining choices default to listed and open
for public reading, hidden and invitation only for private reading. Otherwise an omitted field keeps
its current value. Changing the address preserves all four fields. A move to public reading includes
existing discussions subject to their own disclosure rules. Review that effect before submitting a change.

The head binds discovery and joining choices to the exact revision alongside readership and Context.
Policy, lifecycle and ownership-state transitions advance a per-Realm admission epoch, even if a later
edit restores the old choices. [Pending decisions](admissions.md) from earlier epochs cannot publish
membership. Changes to a title or introduction keep pending decisions. See [public previews](discovery.md)
for the deliberately limited current-head projection.

## Realm commands and reads

`POST /v1/realms` creates a community with a title, visibility and optional summary and votes. It always
requires `realm:create` at the platform root. The authenticated creator and idempotency key determine the
route. The first revision, Access roles, discussion and review policies, and receipt commit together.
Omit `contextId` to run the Realm without a catalogue. The Realm and settings return `contextId: null`.
There is no editorial read, Context discovery dependency or category to follow.

`PATCH /v1/realms/{realmId}` requires `realm:manage`, writable governance and the exact head in `If-Match`.
Omitting `contextId` preserves the previous choice, including null. An organizer can change the title or
address while the selected Context is unavailable. That Context keeps its identity.

The optional `appIds` list replaces the Realm's ordered launcher with up to four distinct lowercase
UUIDv4 app IDs. Send `[]` to clear it. An omitted list and an address change each retain the previous
order. The receipt binds the supplied list and order. Realm responses including `home.realm` omit an
empty selection. The revision stores only these IDs, separately from appearance and reading meetings.
The existing head seek reads them with no additional checkout or cross-service dependency.

A selection grants no permissions, access to Realm data or sign-in consent. An unresolved ID can stay
selected. Web and Auth must verify public listing availability before offering a launch. The launcher
stores no URLs, display metadata, membership or app credentials.

On either command, a supplied `contextId` must be a routed UUID for a live, readable Context. This includes
an explicit selection of Global. The command checks the anchor and `context:read` on the same trusted
attempt as its primary authorization, before Realm checkout and on every retry. The earlier evidence
deadline bounds both checks. Null and malformed input are invalid. A missing or denied selection fails
without a write. The first selection creates all three [shelf identities](publications.md#realm-home-publication-shelf)
in the transaction that installs the new head. Each ID uses the Realm's route, the Realm ID and
`realm-category:<key>`, preserving the original Characters address. Renames and later Context selections
retain the identities and their followers. A configured Realm cannot clear its choice. Configuration
alone grants no publication authority and adopts no Subject.

PostgreSQL binds the routed Realm, revision, access policy and Context in one deferred foreign key. Its generated
array keys compare even when both choices are null. Realm identity and creation provenance are immutable.
Revisions are append-only. Titles accept 1–1024 Unicode characters and summaries at most 4096. Address and
metadata changes share a revision head. A retry with the same actor, key and operands reuses the receipt
after current authorization. HTTP returns the representation only while that revision is still current.

## Claim and resolve an address

`PUT /v1/realms/{realmId}/address` requires `realm:manage`, writable governance, `If-Match` and `Idempotency-Key`.
It shares the ASCII spelling rules for new Account handles. Community allocates Realm addresses independently.
For example, the manager of `r/night-train` may be unrelated to the holder of `u/night-train`. Current and former
Account handles have no effect on a Realm claim. The address partition records a pending claim, the Realm
partition compares and advances the revision head, and the address partition activates the claim.
The command reserves the prior address for 30 days. Pending claims expire after 30 minutes.
Each step is separately receipted so a retry can resume using
the original operands and current Realm authorization. The address registry stores the Realm UUID directly.

`GET /v1/realmAddresses/{address}` and the Path lookup for `r/{address}` share one reader. It resolves an
active claim, then checks ordinary `realm:read` and matches the Realm's current address to the resolved name.
Missing, stale, protected and removed destinations are concealed from callers without current readership.
A Realm with a claimed address still uses the same UUID for following,
publishing, membership, reports and settings.

## Operation: readRealmSettingsPage

`GET /v1/realms/:realmId/settings` (`realm.settings`, `realm:manage`) prepares the existing
Realm commands. It requires current Realm readership and management;
public readership or owner labels alone grant nothing. Required dependency failure withholds the
response. Source/head, lifecycle or partition changes during composition withhold the whole
response. Governance read-only state disables the advisory operations. Every command still owns
admission, preconditions, reauthorization before replay and writes.

The response is `{snapshot,operations}`. `snapshot` structurally extends Web's existing
`RealmAppearanceSnapshot`; `head` and the ETag are the actual Realm revision used by If-Match.
It includes summary, visibility, governance, current votes, address and the nullable Context ID.
An available update permits metadata edits. Selecting a Context still needs its own authorization.
Rules summaries use Web's existing first-line 160-character title and remaining 800-character summary,
alongside the exact pinned canonical native body, SPDX licence and SHA256.
A later post head never replaces that revision.

Keep Web's existing optional interface: selected concealed references have `state:"none"`
and `value:null`, with their selected IDs retained only in `presentation`; dependency failures use
`state:"unavailable"`, and unset references also use `none`.

For example, `snapshot.rules` is `{state:"available",value:{postId,revisionId,title,summary,body,
licence,sha256}}` when disclosed, `{state:"none",value:null}` when concealed, and
`{state:"unavailable",value:null}` on optional source failure. Avatar/banner reuse Content's exact
`RealmPresentationImage`, without transport keys, credentials, signed URLs or private provenance.
Only the two selected image keys and one selected rules pin are resolved. No candidate inventory,
media claim, receipt, idempotency key or successful-write evidence is created by GET.

Two current owner reads of the selected references precede the final freshly prepared Access/source
round; changed optional facts become concealed. Foreign preparation happens on released source
connections. This composes rechecked native observations, without an atomic cross-home guarantee.
The response is private and not stored. Request identity and Access's current session provenance
remain the mounted HTTP/Access owners' responsibility; Web keeps its existing caller lifetime.

Settings checks the manager's native account before and after composition. An inactive or fenced
account, a session below the current authentication floor, or a change to the floor or operator binding
withholds the whole page even when the management grant remains. Optional selected-content changes
continue to use the existing concealed or unavailable variants.

`operations.update` names PATCH `/v1/realms/:realmId`, `changeAddress` names PUT
`/v1/realms/:realmId/address`, and `reserveMedia` names POST `/v1/realms/:realmId/media`.
Their headers, preconditions and selection requirements are advisory. PATCH preserves omitted
presentation, Context, votes, reading schedule and app IDs. A supplied presentation must include the
complete strict object. Rules preparation and media claim remain internal to the existing update
command. There is no settings writer, asset picker or upload/lifecycle engine here.

### Settings read cost

The locator uses ordinary Realm readership. Two separate deadline-bound checkouts each read one
account by route and ID, retaining only its authority fields. Each of two read-only source snapshots
freshly prepares `realm:manage` and `realm:read` outside checkout, then reads one partition, the Realm's exact revision
head and one binding. The Realm join uses its routed identity and exact revision keys. Protected Realm
eligibility can probe the current ban for the actor and delegating principal. Auth, Access formulas,
optional media and rules keep their independently budgeted calls.

The source compares the complete Realm, binding and home observations. Each retained Realm copy has one title
of up to 1,024 Unicode characters, one summary of up to 4,096, and at most 64 ASCII address bytes. PostgreSQL
enforces the address grammar. The source signatures and final JSON serialize these bounded fields separately.
Two optional selection rounds each inspect at most two image keys (twelve variants per image) and one exact
rules pin (up to 33 ancestors and 65,536 bytes per owner body read). These limits include examined source data
only where the corresponding exact or bounded index path is reached.

The focused behavior is exercised by `test/community/realm-settings-page*.test.ts`. Growth acceptance must
vary Realm revisions, unrelated Realms and retained authority intervals independently of the selected media
and rules histories, capturing actual Auth, Access, Community and Content executions.
