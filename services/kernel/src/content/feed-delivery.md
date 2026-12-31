# Native feed delivery

[Feeds](../../../../docs/capabilities/community/feeds.md) owns selection, source views, reading and user control. This file owns
the wire contract, bounded assembly and final disclosure of Home and Following, including reactions.

- [Choose, assemble and page an eligible stream](#home-and-following-streams).
- [Deliver activities, apply current authority and recover after an interruption](feed-publication.md).
- [Read reactions, review questions and personal facts without disclosing withheld material](feed-reactions.md).

## Home and Following streams

`GET /v1/feedItems` returns one mixed page. `stream` is `home` (default) or `following`,
`limit` is 1–20 (default 20), and `cursor` is an opaque continuation. `Accept-Language`
selects native summary languages. An absent header or a wildcard leaves Discovery on its
default. Forward up to eight distinct supported language tags in preference order. The
response includes `{feedItems,next,asOf,sources}`.
The exported closed `FeedItemSchema` and `FeedPageSchema` define the client-inferred wire.

The first signed-in page includes `replay`. Guest Home also includes it on the first page when
Discovery is ready and has consumed at least one candidate. This opaque Feed cursor preserves
the initial Discovery keys, inbox boundary and rating question revision where applicable.
The inclusive start admits the first identifier and its tie-breakers even after several pages of
newer arrivals. Reopening checks the selection, release and registry and reads under current
authority. A changed record or withdrawn introduction can remove a card. A normal refresh
starts at the current head.

### Explore on signed-in Home

Web chooses `mix=explore` for For You and named Home variants. Accept it only on
the signed-in Home stream. Continue stays outside this mix. Following contributes up
to `min(4,floor(limit/3))` current candidates. Discovery gets the remaining places. A
quiet inbox releases all its places. An exact kind, Realm or question keeps its ordinary
scope. Without a kind, a current Search grant also admits other eligible Search owners.
Every recommended Subject still requires a [selected introduction](#subject-introductions).
The public introduction population remains available on its own authority. Templates have a
separate catalogue and consume positions without supplying a Home card.

Optional `focus` supplies up to eight comma-separated literal phrases, 48 characters each
and 512 UTF-8 bytes together. Search admits the positive alternatives once per read.
Two concurrent windows split that population into matches and the remainder. Both use
the same positive expression. Each can supply the full requested page if the other is
quiet. Interleave their candidates, starting with a match, and advance each only through
its consumed prefix. Keep separate positions and close both native disclosure checks.
A phrase does not reserve a share within the matching window. No negative rule,
percentage or learned signal belongs in the query.

Signed Home uses descending identifier order with ascending kind and identity ties
for both windows and for an unfocused read. Newly assigned time-ordered IDs can appear
at the head. This makes no claim about a work's publication date. The
Feed cursor binds the reader, resolved population, mix, focus fingerprint, language,
page size and other selectors. It encloses the validated index tuple, release and
registry identity for each active selection. Reopening an older position starts a
fresh authorized window. Ordinary Search retains its separate execution contract.

## Public discovery variants

Public Collection, review and Realm cards share this discovery lane. Search owns the mixed key and summary types,
population, ranking, current owner hydration and final eligibility; Commerce owns selected-public-output
Collection eligibility, Content owns review populations, and Community owns Realm populations. Feed composition consumes those native
summaries without point-read enrichment, private membership or Collection query contents as fallback data.
Following Collection activity retains its existing meaning and does not establish discovery eligibility.

The installed `FeedItemSchema` admits public discovery Subject, Account, Collection, review and Realm rows,
plus Following thread, post and Collection rows. Web consumes the generated union through its existing
ContentItem adapter and canonical locale-aware owner destinations. Public previews show nonempty descriptions and available details.
A Collection can identify its curator and preview members. A Realm can show its address and summary.
Preserve absent, empty, withheld and unavailable states in the response. Render a status when it changes
the reader's next action. Membership and grants remain independent of following.

Home public-owner cards keep exact owner navigation usable. Discovery Collection curator, presentation,
cover and preview come from the installed Library card. Following Collection activity carries the admitted
Library cover and presentation fields, plus a public curator observation for that exact occurrence.

The native Discovery Collection summary carries `id`, `title`, nullable `description` and Search's complete closed `card`,
including admitted curator, cover, presentation and preview completeness; Home shares its schema through Search's
public schema-only entry. Web receives it from the installed client. The Realm summary carries its own `id`,
`title`, nullable `address` and optional `summary`. Collection card context retains its native curator and preview states.

Following prepares at most one public Accounts batch for the selected Collection occurrences (at most 20 rows).
The feed keeps the Library owner operand private and reopens the selected activity, follow support and public
Collection after that batch. An owner or cover change blocks the old row and rewinds its Following cursor.
An absent, hidden or unavailable curator observation preserves the admitted Collection and carries the
appropriate deidentified, withheld or unavailable state. Preview enumeration belongs to Discovery.

Authenticated pages with eligible Collection or Realm cards carry `viewerFollows` for at most the 20 returned
targets. Library checks current account and directional create/remove admission and reads only the viewer's edges
in two bounded account-home snapshots. The page carries either the complete batch or unavailable. Public pages
omit it. A failed batch leaves card navigation and the feed frontier usable.

Home binds Library's FollowControl and writers to the displayed page, selector, locale and viewer credential.
A successful write supplies the confirmed edge. A lost reply leaves the edge unavailable and retains the original
key for retry. Conflict review reads the same bounded page again. Removal uses the Library's stored-edge path
and survives a change in target disclosure while the admitted card is still mounted.
Unknown or mismatched summaries make discovery unavailable instead of becoming fallback
Account cards.
`feed-discovery.ts` dispatches exhaustively on Search's summary discriminator and requires the exact owner,
kind and summary identity. A rejected mapping retains the incoming lane position for retry. Search-omitted
removed or unauthorized candidates retain Search's native examined frontier, including empty pages with `next`.

Web continues to receive, for example, `{source:'discovery', key:{owner:'semantic',kind:'schema:Book',route:0,id},
summary:subjectSummary, destination:{kind:'subject',id,title:null}, occurredAt:null,
id:'discovery:semantic:'+id}` or the corresponding `accounts/account` key, Account summary and
`{kind:'account',id,title}` destination. Collection destinations carry their exact ID; Realm destinations
carry the exact ID and an admitted canonical address when assigned. Their installed mappings retain exact kind/selection
cursor binding, the raw Discovery allowance below, B=160 and one bounded mixed round.

## Selection and native summaries

Optional singular `kind` is the exact native kind ID, for example
`GET /v1/feedItems?stream=home&limit=20&kind=schema%3ABook`. With no selector, Following and
Continue retain all their eligible kinds.
The native `kind.in` literal grammar permits a nonempty string of at most 256 UTF-8
bytes without control characters; IDs are neither trimmed nor case folded. Empty,
malformed, oversized or repeated `kind` parameters return RFC 9457 validation problems.
No arbitrary JSON filter is accepted. Exact Realm and Context parameters follow the
Home dimension contract below.

Selection applies to the freshly disclosed primary `FeedItem.key.kind` across all
three sources. A thread about a Book remains kind `thread`, a reply remains `post`,
and a Collection containing Books remains `collection`. An attached Subject or follow
reason does not change the primary kind or grant disclosure. Following and Continue
retain all their original current owner, body, parent, container and erasure checks.
The default public Home population includes Subject introductions across the Semantic registry.
An explicit kind adds an exact `kind.in` predicate before enumeration. Books, Series and Editions
retain public catalogue admission for explicit selection. Other explicit kinds need the existing Search
gate. Broader signed-in discovery can combine Subject introductions and other eligible owners.
Native release/input refusal, including
`unsupported_query` (422), is returned as its actual problem rather than an unavailable
lane or an all-kind fallback. Genuine dependency/preparation failures retain their
existing source states.

With Search closed, the Home picker reads the three exact public catalogue identities from the
released Type directory as one bounded choice page. These choices follow Book Catalogue Search. They do not limit
the unfiltered Home introduction population. Admitted Search still supplies its native paginated
kind choices. A cursor from that directory requires a restart if the gate closes.

Each item has a stable native `id`, `source`, canonical `key`, nullable `occurredAt`,
currently disclosed native `summary`, and typed `destination`. Destinations contain IDs
and titles, never external URLs. A post preserves both `threadId` and `postId` for the
consumer's canonical thread route and post fragment. Continue also carries the original
native Continue subject, state and session. Thread/post summaries use native current
read fields. Their optional `author` carries only the currently disclosed Accounts display name, handle and avatar;
the optional `excerpt` contains authored prose from that Post. Preserve paragraph breaks and omit headings,
quotations, captions, technical blocks and concealed text. The opening carries at most 2,048 Unicode code points
ending at a grapheme boundary and eight disclosed Subject references. A reference binds the exact displayed
label at its UTF-16 offset. Mark omitted continuations with `truncated` and retain the exact revision identity.
Photo-only entries need no prose. A missing identity omits the author. Collection summaries keep their own
title and description.

Each response carries at most 20 rows. [Continuous Home reading](../../../../apps/web/src/features/feed/home.md#feed-browsing)
retains at most four responses in one mounted list. The rating-question directory returns at most 20 choices.
Realm restoration uses one current Realm point read. The wire has no aggregate disclosed-summary byte cap,
and its Following Collection description has no `maxLength`. Public Collection, review and Realm summary
bounds remain producer-owned and Web does not enrich the supplied rows.
Response row counts do not establish native indexed scan work.

Web Back/Forward and owner-destination return keep a versioned descriptor in the current same-origin Home
history entry. It contains only the stream, exact selector IDs and current opaque request frontier; it has no feed
rows, private summaries or credentials, and selection is never added to the URL. The Web reader validates the
descriptor's version, origin, localized Home path, selector grammar and 32,768-character cursor bound before
restoring it. A frontier above that bound is omitted and returns as explicit restart with the same selectors.
Realm and rating-question identities are revalidated through their existing point readers. A changed or expired
native frontier shows explicit restart, which keeps the same selectors and removes the cursor. A replacement
request cancels its predecessor. Session or viewer changes discard the previous private page immediately.
Following is restored only while the current viewer is signed in.
Decision: Home return state is a bounded same-origin history descriptor, never URL filters or retained feed bodies.
Decision: Global Home refuses a directory page containing any Realm-scoped or retired question, never filters or refills it locally, and treats active Realm points as denied and retired points as lost while retaining the selected ID for recovery or clear.
The [Home question lifetime](../../../../apps/web/src/features/pages/home-question-lifetime.md) defines the current metadata, retry and selected identity boundaries.

Anonymous home invokes only the existing public DiscoverySearch producer. Following and
Continue are `not_requested`. Authenticated responses are `private, no-store`; session
preparation belongs to the consumer. Current actor-home lifecycle and credential floor,
`follow:list`, and the personal Library gate admit Following. Home additionally requires
`library_entry:list`, `progress_session:list`, the personal Library gate with the original
Library action, and the reading-progress gate. The public Home introduction population remains available
with both Search groups closed. Refusal and closed gates remain RFC 9457 problems. Admission is never converted
into an empty or unavailable lane.

The existing `KernelDependencies.discovery` supplies DiscoverySearch unchanged, including
its owner hydration, final disclosure and selected ordering. The feed does not create a
second Search factory. Default Home uses descending ID order for guests and account readers. This separates
the opening screen from the catalogue's alphabetical runs of same-title editions. Explicit anonymous kind
and Realm views keep their native catalogue order. Continue calls the existing owner reader with `limit:6`
and `view:'FULL'`, its native Access, pool, route key, tokens and optional Search service.
A missing canonical owner Source remains preparing/unavailable. No state/session is
manufactured. Every requested source independently reports `ready`, `preparing` or
`unavailable`; only ready empty means known empty. One failed source leaves the others
usable. Raw dependency errors, reason counts and hidden references are not returned.

### Subject introductions

Home recommends a Subject through its effective Global `rezics:aboutPost` selection. Every Subject type
can supply one. The selected language, Post and revision must still be readable for this Subject. The
editorial choice is independent of labels, cover, description, work classification and authors.
Following and Continue retain their native membership rules. Ordinary Search and catalogue entry points
retain their own populations.

The internal Home predicate narrows indexed candidates to Subjects with an About statement. In mixed
discovery other owners remain eligible. The scope participates in the physical query, dependencies and
cursor binding. After ordinary disclosure and before page selection, resolve the current placements and
their exact published revisions in batches of up to 100 Subjects. Consume ineligible raw positions within
the same candidate budget. Retain the first observed identity for each placement within this request.
A stale index match alone cannot authorize an introduction.

Only the selected page reads bodies. Recheck the Semantic placement, the Content publication, its
Subject association and body digest. Drop a withdrawn or changed selection without adopting its replacement.
A temporary dependency failure preserves the retry position. Return the exact language and revision in
`summary.about` even when the entire Post fits or uses only photos. Its optional text, structured references
and continuation follow the same rules as ordinary Posts. The separate catalogue description stays available
for tuning. It cannot supply an introduction. Only eligible works can add up to three author credits or
personal Library controls.

The [selected work read](../semantic/docs/lists.md#qualified-list-work-context) can also supply
`summary.bookTags` on a Following or discovery Book. Each entry names a directly linked public
Concept by ID and label in the reader's language order. Show up to three in the space left by
author credits. A Book without an author can still have tags. An unavailable tag never supplies
a credit or decides whether the Book belongs in Home. Omit the array when no label qualifies.
The [native Feed case](../../test/content/about-post.test.ts) covers two Books that use the same
Concept at different spoiler levels and a withdrawn tag.

Post photos follow the document's first visible occurrence, then other declared attachments. Exclude
concealed and decorative images and previews of embedded objects. Check each image against the owning
thread. Batch the first image from each Post before later images, with up to 32 declared media per Post
and 32 IDs per read. Omit unavailable images. Do not repeat an admitted gallery photo as a cover.
The [Web reader](../../../../apps/web/src/features/feed/README.md#content-previews) owns line fitting and inspection.

## Page positions and cost

The merge is deterministic round-robin in Continue, Following, discovery order, with
the next turn persisted. Each lane preserves its native order. Following uses descending
`(occurred_at,activity_id)`. Canonical object deduplication prefers Continue, then Following,
then discovery for this page. In addition, a Following publication may have several
[subscription reasons](feed-publication.md#activity-delivery-and-current-authority) across a page boundary.
Return that occurrence once per advancing walk. Consume each duplicate or rejected raw position.
No all-follow, all-kind or partition scan runs in a request. No profile lookup
is performed per row; Following resolves at most F distinct disclosed authors in one Accounts summary batch.

The default signed mix reads Continue's six, Following width
`F=max(1,ceil((P-6)/2))` and up to P Discovery candidates concurrently. Preserve
the distinct private candidates before using spare places for discovery. A very small
page still rotates the next turn. Following alone reads P and anonymous Home gives
Discovery P. Reserve two raw windows of `2P+1` for mixed Discovery, `6P+3` for
anonymous Discovery, 39 for Continue and F for the inbox. At P=20 the mixed
candidate bound is 128, anonymous 123 and Following 20. No extra refill round runs.
The author batch adds at most F identities (F≤20, below Accounts’ 100-key batch cap), each with at most
one avatar and one verified-agent Subject, retaining the native initial/final Account and handle checks.
This adds no feed candidates and no per-row reads. The composed candidate-plus-author-key ceiling (including those two optional references per identity) is
149 for mixed Home, 123 anonymous and 80 Following, still within 160. Original owner readers retain their maximum three native
continuation rounds and stricter native operation budgets. Owner point probes and
batched semantic summary/reference reads are bounded by these candidates; merge work
is O(B log B), and native indexed owner probes are O(B log R).

Realm-selected Following adds initial and final current Realm reads
and at most F distinct current board reads, cached only for this request. It adds no
feed candidates or refill. The conservative candidate/author/Realm key reservation is
160 for mixed Home and 104 for Following at P=20, within B=160. The native board and
Realm readers retain their own container, presentation and final disclosure work.

When Discovery supplies more candidates than the page uses, resume after the last
examined native key in each window. The encrypted position retains up to 64 recently
delivered private object keys. A matching discovery must pass ordinary current
disclosure before it can be skipped. A later inbox activity or Continue state still
qualifies on its own authority. If known matches already delivered exhaust the scan
allowance, return the remaining authorized prefix with a progressing position.
Small pages may partially consume Continue's native six: the cursor retains the original owner
cursor, the last examined native activity key and the page's key fingerprint. The next
read rehydrates that same native page and resumes after that key. A changed owner page
requires a stale-cursor restart instead of skipping data or caching private progress.
Sparse pages, including empty pages with `next`, are valid. Kind rejections consume
the original raw budget and advance actual examined source positions before merge,
deduplication and output. No refill or additional candidate read runs for a selection.
The server never derives a frontier from visible output count.

Explore reserves the full discovery page even when Following supplies items. At twenty
places, two discovery selections reserve `3P+3` each, at most 126 raw candidates in total. Four
inbox candidates, twelve author references and eight Realm keys bring the conservative
reservation to 150, below the shared ceiling of 160. A single general selection reserves
`6P+3` raw candidates. The preview and learning work in the browser do not alter these
native bounds.

The composite cursor binds the exact viewer/credential authority inputs, stream, page
size, languages, exact optional kind, Discovery population, format, fixed boundary, next turn
and source positions.
A cursor from all kinds or one selected kind cannot replay under another selection.
Bounded parts use the existing native encrypted list-cursor envelopes with a common authenticated
digest and part/count bindings. Total cursor size is capped at 32 KiB and expires after
15 minutes. Following's initial keyset boundary is fixed by that page sequence.
Native discovery membership/freshness remains owned by its retained cursor. `asOf` is
the private page boundary or anonymous discovery's native freshness timestamp.

### Published order for anonymous default Home

With `KERNEL_SEARCH_HOME_ORDERED_VIEW=1`, the Search worker can publish one fixed Discovery order for anonymous Home without kind, Realm, or rating-question
selectors. The view covers the indexed Subject introduction candidates in descending ID order. It uses the same
physical generation, Source registration, and PIT retirement as other Discovery observations. The short-lived Search
frontier binds the exact publication and last consumed native sort tuple. A missing publication leaves the ordinary
first-page path available. An expired or retired publication requires restart for its continuations. The view expires
45 seconds after capture, including when an enclosing Feed cursor is still valid. The anonymous `asOf` on this path is
the published capture time. Reopening the first page with `replay` seeks its original key in the currently
available order. It grants no additional lifetime to the previous publication or its `next` cursor.

The reader consumes rejected raw rows and keeps the rank of surviving rows from that view. Current Subject
disclosure and the independent check after Content enrichment still own the returned cards and cursor. Expiry and
erasure fence new engine reads and drain admitted database holders before deleting the native PIT. Search checks the
native coordinating and shard tasks tagged to that view before settling retirement, including after a lost local
connection. Each raw window holds one read-only PostgreSQL checkout for the engine request. Card disclosure and signing
follow after releasing it. Measure the checkout hold time and the worker's publication cost alongside serving WAL.
The windows fetch only identity, source position and security revision. Kind and identity break ID ties. One Search allowance
charges those windows, current Source and Access work, and the closing proof. Exceeding it withholds the page and cursor.

### Cost: Home and Subject conversation activity assembly

- **Touches:** compose selected Home/Subject references, both activity snapshots, all page hydration and final
  source/place/Realm/viewer disclosure. Charge existing native batch helpers, Semantic, Accounts, Access, media,
  citation and reaction callees, every participating pool/control/runner phase, full-body reads and serialized bytes.
- **Bound:** derive from selected T <= 20 native thread keys, up to T thread and T policy homes, fixed page budgets
  and the [native activity batch](feed-reading-contract.md#cost-selected-batch-and-native-confirmation).
  Selection and confirmation each use a separate snapshot with at most six statements on the current database.
  Preserve physical-prefix bounds for initial/final observations. Include duplicate keys,
  known-zero/lower-bound/withheld, sparse, guest/private, dependency-failure and exact retry branches. Output length
  alone cannot bound authority/history work.
- **Growth check:** independently grow unrelated threads and posts, selected contribution history, account
  authority history, source repair backlog, signed-in watch history and other follow records at 256/1024/4096.
  Keep T, H, page limits and admitted bytes fixed.
  Measure the complete consumer operation, including strict indexed plans, actual examined rows/blocks, SQL/control
  work, retained/materialized/serialized UTF-8 bytes and all owner phases. Keep producer repair measurements with
  its original owner. This journey measures how page consumers call it.
  The [native growth fixture](../../test/content/conversation-card-growth.test.ts) follows discussions
  about a Character. It measures Home's seven Following slots, a full twenty-item Following page and twenty
  Subject discussions. It holds 1,024 completed policy frontiers on an adjacent route while growing pending
  frontiers on the selected policy route. The setup consumes native source events outside the measured reads.
  The database pass charges each plan and retains the index evidence for activity, support, watch and Subject queries.
  An equivalent second pass counts application JSON operations and bytes without the database diagnostic notices.
  The two passes must return the same keys and payload sizes. The fixture also charges the first visit to
  each page and six visits at a fixed population before scaling. Commands use native database time.
  The setup verifies that the selected resources have no future-dated grants and each fixed visit checks
  the same indexed role-grant work. Across all scales, 4,096 other readers
  watch the same selected discussion. Another reader's 4,096 follow records and a neighboring resource's
  4,096 expired role assignments also stay fixed. The page must retain identical application statements, control counts,
  selected query byte sizes, selected relation rows and complete application payload sizes. Total examined
  rows and blocks may rise by at most 24 and 36 respectively. All protocol bytes, including live timestamps,
  statement preparation and schema refresh, remain subject to native constant-byte and catalogue checks.
  Absolute ceilings on the three-request fixture include 4,096 queries, 65,536 examined rows and blocks
  each, 4 MiB of database requests and 1 MiB of database results. The application pass also caps JSON work
  at 16,384 serializations totaling 16 MiB and 1,024 parses totaling 512 KiB.
