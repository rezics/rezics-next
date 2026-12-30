# Read and update private preferences

Read the [account’s preferences](preferences.ts) with its shared version before editing. Check the recipient
again when [Content sends a notice](../content/notifications-contract.md).

## Viewer preferences

Access stores one optional `account_preferences` row on the account's route and partition. Missing storage means
`{ "spoilerLevel": 0, "suitability": "blur", "shelf": {}, "editor": {}, "sidebar": null, "notifications": { "reply": true, "mention": true, "thread_watch": true, "answer_change": false, "status_change": false, "publication_activity": true, "discussion_view": true, "geo_subscription": true }, "version": 0 }`.
Anonymous viewers use these defaults locally.

[Presence preferences](../presence/preferences.ts) have a separate private revision on the same row.
Each editor starts at version zero and advances only its own revision. A stale write fails with
`conflict`. The account deletion barrier erases both sets together. Presence stores no heartbeat,
location or last-seen time on the account. Its settings are absent from ordinary preference responses.

[Application Data](../application-data/README.md) owns portable Launcher settings and its other private
records. Each record has its own revision and uses dedicated application permissions.

- `spoilerLevel` is the highest `rezics:spoilerLevel` displayed without a reveal control: 0 (none), 1 (minor), or
  2 (major). Summaries remain spoiler-safe regardless of this setting.
- `suitability` is `blur` (default) or `show`. With `blur`, covers and images withheld for suitability appear blurred
  behind a label and reveal control. `show` opts into displaying them. Content and semantic own classification;
  the web owns applying these values to Cover, relations and character displays.

- `shelf` holds the reader's shelf view choices so every device shows the same shelf. Access stores only what the
  account saved and never a default; web applies its own defaults for any absent part, and a URL value wins over the
  stored one. Every part is optional:
  - `recordAudiences` stores independent `private` or `public` choices for `state`, `like`, `rating`,
    `follow` and `collection`. Bookmarks start private. A partial edit merges just the supplied keys. These are
    starting choices for interactive actions. Saving preferences never changes existing content.
  - `layouts`: map from a type scope to `grid`, `list` or `table`. A key is `all` or an absolute IRI (a scheme, `:` and
    no whitespace) of at most 256 characters, such as `https://rezics.com/vocab/Book`. Keys are not checked against the
    catalogue, since types are configuration; web ignores an entry for a type it no longer shows. At most 32 entries.
  - `sorts`: map from a tab (`in_progress`, `planned`, `completed`, `paused`, `dropped`, `all`) to
    `{ "field", "direction" }`. `field` is one of `last_activity`, `added`, `finished`, `title`, `rating`,
    `release_date`, `progress`; `direction` is `asc` or `desc`. A stored entry always has both.
  - `bookAction` controls opening a book from the personal shelf. `read` (the default) resolves an available
    reading location, `details` opens the work and `contents` opens its chapter list. Explicit actions keep their own destinations.
  - `gridSize`: `small`, `medium` or `large`.
  - `tableColumns`: an ordered list of 1 to 11 distinct keys from `cover`, `title`, `creator`, `type`, `status`,
    `progress`, `rating`, `added`, `started`, `finished`, `last_activity`.

  The column is `jsonb NOT NULL DEFAULT '{}'` with a check that it is an object of at most 16,384 bytes.

- `sidebar` stores a private layout or `null` for the current site defaults. A PATCH replaces the entire
  layout so removing a section or clearing a directory takes effect on other devices. Omission preserves it.
  A saved key gives no access to a destination. Web resolves the current names and visibility of destinations
  independently and stores only keys, user-defined labels and layout choices.
  - `sections` contains up to 32 ordered sections. Each has a unique `id`, optional nonblank `title` up to
    80 characters, `visible` and `collapsed` flags, an integer `limit` from 0 through 256, and ordered `items`.
  - Each `items`, `favorites` or `hidden` array admits up to 256 distinct keys. Section IDs and keys are
    nonempty strings up to 512 characters without whitespace or control characters.
  - `directories` can select a Zone UUID separately for the `zone` and `realm` directories.
  - Optional `feeds` stores up to 32 ordered definitions. Each has a unique `id` (a lowercase UUID or
    preset source name), a nonblank `title` up to 80 characters, a `pinned` flag and nonempty, distinct
    `sources` and `events` selections. Each selected source must supply a selected event and each selected
    event must have a selected source. [`feedEventsBySource`](sidebar-settings.ts) defines these pairs.
    A Collection filter requires both a `collectionId` UUID and a nonempty `collectionSources` subset
    of the selected Subject sources. Realms and Collections keep their usual scope.
  - Optional `interests` holds up to 16 distinct Book terms. A term identifies a property
    (`schema:keywords` or `schema:genre`), a `scheme` UUID and a `concept` UUID. The private `label`
    is trimmed, nonempty plain text up to 120 characters. Relabelling a term preserves its identity.
    Optional `hiddenBookInterests` holds up to 16 distinct terms. A hidden term can omit the scheme
    for an unqualified facet. Hiding takes precedence if the same term also appears in `interests`.
  - Each entry in `topicFeeds` has a UUID, a title, a `pinned` flag and a `terms` array with up to
    two distinct terms. Queries cover all Books unless `zone` selects a list by Zone UUID (`id`),
    configured `route` (empty for the root), list `node` and optional tab `group`. Only Zone topics can
    include `characterBands`, a nonempty array of distinct [Book ranges](../../../../packages/filter/src/book-character-bands.ts).
    At least one term is required unless bands are present. A source can have only one feed for
    the same sets of terms and bands in any order. A saved location grants no access to the list or its Books.
  - Each `zoneFeeds` entry stores a UUID, a title, a sidebar pin and one required `zone` locator
    with the same fields as a scoped topic. A locator identifies one complete live TypeList. It must
    be distinct among Zone feeds. The Zone owns the current list, order and access decisions. Saving
    a locator stores no results, cursor, filters or rights. It does not follow the Zone.
  - Each `searchFeeds` entry stores a UUID, title, sidebar pin and serialized Search query of up to
    4096 characters. Queries must be distinct. A continuation cannot be part of the saved predicate.
  - Optional [authorUpdates](../../../../docs/capabilities/community/feeds.md#author-updates) stores up to 16 unique
    account UUIDs in subscription order. Each record has `accountId` and an optional `threadId`
    for the reader’s chosen place. Neither key proves attribution or access. Removing one record
    drops its place and leaves follows, notifications and other subscriptions unchanged.
  - Optional `bookShelfPins` contains up to two distinct saved feed UUIDs in display order. Each
    references a topic feed or a catalogue search admitted by [`bookShelfSearch`](sidebar-settings.ts).
    A catalogue pin requires the Book type and one display language. It can also include one literal
    Search phrase of up to 48 characters, a rating sort or a single tag or genre Concept. Saving
    this reference does not grant native Search eligibility. A shelf pin is independent of sidebar
    pins and Home tabs. Removing the feed requires removing its reference in the same update.
  - Named Home or Following variants in `feedMixes` have a UUID, a title and an optional sidebar pin.
    Across `feeds`, `feedMixes`, `topicFeeds`, `zoneFeeds` and `searchFeeds`, up to 32 definitions can be saved.
    All IDs must be distinct.
    `feedTabs` lists visible IDs in order with the default first, including topic, Search and Zone feeds.
  - `feedTuning` stores one rule per chosen ID with `more`, `less`, `keep`, `variety` and a learning mode.
    Optional `allOf`, `anyOf` and `exclude` contain selection phrases. `homeOnly` reserves phrases
    for Home or one named Home recommendation tab. Reject duplicate normalized reservations,
    a reservation matching its own exclusion, or a reservation in a subscription feed.
    An optional `pause` records
    phrases to demote until an absolute time in Unix milliseconds. Each phrase list holds up to
    eight entries of at most 48 characters. Optional `caps` sets a percentage for up to four distinct
    phrases in increments of five from 5 to 95. Optional `weights` sets `position`, `more`, `less`,
    `affinity` and `variety` to integers from 0 to 100. The two native streams, eight presets,
    saved `feeds` and mixes are the only valid tuning targets. The browser owns
    [tuning and session history](../../../../docs/capabilities/community/feeds.md#how-ranking-works-today).
  - The [shared validator](sidebar-settings.ts) caps the layout at 48 KiB of compact UTF-8 JSON.
    The database allows 64 KiB for PostgreSQL's JSONB text representation including separator spaces.

- `notifications` maps every optional in-app notification kind to its effective boolean, using the saved override
  or the catalogue default. [`notification-kinds.ts`](notification-kinds.ts) is the frozen catalogue: `reply`,
  `mention`, `thread_watch`, `publication_activity`, `discussion_view` and `geo_subscription` are optional and enabled
  by default. `answer_change` and `status_change` require opt-in. `moderation_decision` is mandatory.
  Changing a delivery preference never creates a watch or subscribes a saved view.
  [Content](../content/notifications-contract.md) checks eligibility for each notice independently.
  Mandatory kinds are absent from this field. Content appends kinds to the catalogue, at most 32 total, with unique
  lowercase snake case keys and an `optional` flag and `default` boolean. Moderation decisions include the statement
  of reasons owed to a content author, the decision owed to a notifier and required appeal outcomes. These
  preferences cover in-app notices; there is no email delivery.

  PATCH applies JSON Merge Patch (RFC 7396) over stored notification overrides: `true` or `false` sets one kind,
  `null` removes its override, and `notifications: null` clears all overrides. Mandatory or unknown keys and values
  other than booleans or null answer 400 and change nothing, including other fields in the same command. Only values
  differing from a kind's default are stored. An equal merged result with other settings unchanged preserves the
  version and writes no preference row. Storage is `jsonb NOT NULL DEFAULT '{}'`, checked to be an object of at most
  2,048 bytes.

## Read and patch a shared preference version

`GET /v1/accounts/{accountId}/preferences` returns the reading pair, `shelf`, `editor`, `sidebar`,
`notifications` and one `version`. The owner sees `viewerState: current`, `allowedActions.read` and
`allowedActions.update`. A read can succeed while edits are denied. Advice grants no additional authority.

- `page` projects each notification kind's optional, default and enabled states and its available edit
  and reset actions in memory. Their `expectedVersion` equals `page.version`.
- `reading` supplies supported choices, confirmed values and the defaults above.
- `shelfAdvice` covers layouts, tabs, sorts, directions, grid sizes, book actions, columns, the scope pattern
  and limits (`maxLayouts` 32, `scopeMaxLength` 256). Its `effective` value is the stored shelf.
  Missing overrides inherit. Both `defaults` and a new or reset shelf are `{}`. Library may implement
  only part of the catalogue.

PATCH requires `account:update` and a nonnegative `expectedVersion`. Omitted fields stay unchanged.
A stale writer receives 409 and the current `page` to review the notification draft. Success returns
the same envelope. Replay preserves the original receipt and History. Reading and shelf advice reflects
the authorization that admitted the replay.

`shelf` in a PATCH is a JSON Merge Patch (RFC 7396) applied to the stored shelf: an object merges key by key, `null`
removes that key (a part such as `gridSize`, or one `layouts` or `sorts` entry), and an array (`tableColumns`) replaces
the stored one. A sort entry may be patched by one of its fields when the stored entry exists. `shelf: null` clears the
whole shelf. Access checks the patch shape and the merged result against the rules above; a break (more than 32
layouts, a sort entry missing `field` or `direction`, an unknown key at any level, a value outside the allowed sets)
answers 400 and changes nothing. A patch whose merged shelf equals the stored one, with the other settings unchanged,
keeps the version and writes no row.

Both routes require the acting account to equal the path account, with `account:read` and `account:update` respectively. Grants to
another account do not bypass this equality check. An operator-opened session acts as its automated account and changes
that account's settings; the operator's own bearer cannot change them directly. Responses are private and not cached.
Content notice fixtures keep Global creation on ordinary grant receipts; `thread:read` is not a Global-reach action
and Content owner roles omit `access:grant`, so those resource rows use the existing `seedGovernanceAuthority` setup.
Account-erasure fixtures drive optional notice effects from `post.published` and bind the test receipt ring onto the work pool that launches those effects. Isolated notification effect hosts inherit `workerTestEnv` and configure `KERNEL_RECEIPT_KEYS` on their own pool; bun test preloads do not apply to that child.

PATCH uses the structured-field `Idempotency-Key` header, the shared write-rate stage (one write unit), and `runCommand`.
A changed value increments the version once. Unchanged values preserve the version and write no preference row;
setting the initial defaults therefore leaves storage absent. Returning to the defaults after a change keeps the row
and its advancing version. Stale expected versions answer 409; reusing a key with different input answers 422.
Replaying a successful key returns its original values/version after current authorization, even if later commands
changed the preferences. Every successful response includes both settings, shelf, editor, sidebar, notifications, the version,
`page`, the Reading viewer/actions envelope and `shelfAdvice`, and PATCH carries the session token for its command
receipt. Decision: each changed PATCH emits the existing `account-updated` event once with only the account ID;
an equal effective patch or repeated reset keeps its exact receipt without an event, using its observed session
position even when zero. Invalid values and unknown fields answer 400.

## Bound preference operations

Read cost: one exact `(route, account_id)` primary-key seek, at most one row and one statement, plus the existing
`account:read` authorization and one `account:update` authorization on the same account resource so Reading and shelf
advice can declare whether that owner may change settings. `page`, the Reading projection and `shelfAdvice` are
computed in memory after that seek. Rows and statements stay constant; blocks remain logarithmic in accounts plus a
constant number of TOAST blocks. Shelf and editor each allow 16,384 bytes, sidebar allows 65,536 bytes in
storage and notification overrides allow 2,048 bytes. The in-memory projection adds no statements at the
256, 1024 and 4096 preference scales. Shelf observation reuses the shared viewer/actions and empty stored
defaults. A `shelf: null` merge patch resets the shelf.
Whole-call read costs include both read/update preparations and final checks, as well as the preference seek
and envelope projection. Whole-call PATCH costs include update preparation/checks, command/receipt and returned
read/update advice; none of those operands is replaced by the one-row storage subtotal. Failures and bounded
retries repeat their reached work under the original deadline.
A write touches one preference row and the command envelope's receipt, with constant rows and statements.
The in-memory merge covers at most 32 + 6 + 3 shelf entries, bounded editor settings, one bounded sidebar
layout and 32 notification kinds. Authentication and native authorization retain their existing bounds.
A bounded retry reuses the original idempotency key after current authorization. Historical receipts
acknowledge the original command. [`test/access/growth-preferences.test.ts`](../../test/access/growth-preferences.test.ts) grows accounts with stored
preferences, each holding a maximal shelf (32 layouts with 256-character keys, all six sorts, `gridSize`, `bookAction` and 11
columns) and every optional notification kind overridden, at scales 256, 1024 and 4096 (16 accounts per scale unit,
to avoid tiny-table scans) using the shared harness and default warmups, for both the read and setting a maximal
shelf and all optional notifications.

Preference growth keeps the original maximal shelf and notification shapes, scales and cost bounds. Each
check names its seeded relations so the shared harness analyzes only those relations before measurement. Checks sharing
a database run exclusively in admission order, and closing drains admitted checks before releasing their pools. Each
scale stages route-valid IDs once and inserts its account, preference, grant and receipt rows from that set in one
transaction before the harness begins maintenance.

## Decide whether a recipient may receive a notice

Content calls `notificationAllowed(client, { recipient, kind }): Promise<boolean>`, exported from Access, at send
time. An unknown kind throws `TypeError` before any read. A missing, deleted or pending recipient returns false.
For any other state, including suspended, a mandatory kind returns true and an optional kind follows its effective
setting. Content still checks access to the item. The port uses one statement in the recipient's partition, joining
one account row to at most one preference row by `(route, account_id)`: constant rows and statements, logarithmic
blocks in accounts. `test/access/growth-preferences.test.ts` checks `notificationAllowed stays constant as accounts
grow`, seeding every optional kind overridden at the same scales with the shared harness.

The helper remains a read, not a notice-commit witness. The selected consumer contract makes optional-send final
at the actual recipient notice commit, using current native recipient preference/account state and existing
current resource Access. Content retains delivery and must durably preserve suppression/replay; separate helper
and Access reads plus deduplicating insertion do not alone establish this race outcome. Required moderation,
report and appeal outcomes are independent of optional toggles. Optional off affects future optional sends,
not old inbox entries, content authority or follows. See [notification decisions](../../../../docs/capabilities/accounts/preferences.md#notification-decisions).

Preserve the effective map, default, null reset, shared version and replay rules. Distinguish an
ambiguous save from a confirmed save and unavailable unread data from zero. Keep session and CSRF
handling intact. Replay acknowledges the original command. A fresh GET establishes the current state.

Reset, when shown, PATCHes native defaults `spoilerLevel` 0 and `suitability` `blur` with the reviewed
shared version. Viewer state and read/update actions sit on the shared preference-page envelope so a notification
catalogue and shelf observation can add their slices without a second preference version. Unknown or malformed choice
data is unavailable; consumers do not guess the spoiler or suitability enum, nor invent shelf catalogues or limits.
