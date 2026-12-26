# Profile queries, recent searches and trends

[Kernel Search](../README.md)

Keep an author’s disclosed contributions, a reader’s private history, a shared query and a published trend separate.

## Profile contribution search

`POST /v1/accounts/{accountId}:searchContributions` requires the viewer's explicit `profile_search`
platform grant and current Search read authorization. The request supplies the profile's current canonical
`handle`, `view` (`posts`, `comments`, or `discussion`), and up to 256 characters of literal `text`.
`comments` can omit text to browse replies. Optional `realmId` selects one currently readable Realm.
`limit` is 1–20 and defaults to 20. A former handle or mismatched account/handle pair returns not found.

Accounts observes the exact current handle and `publicViews.posts` together before seeking candidates and
after Content disclosure. A withdrawn view returns `{ hits: [], next: null }`, including for its owner and
when a previous cursor is supplied. The Search grant does not grant visibility to a Thread, Post or Realm.
Content supplies its [author index](../../content/authors-contract.md#author-items), current text predicate and native
thread, post, board, and Realm disclosure checks. Posts returns opening posts, Comments returns replies, and
Discussion returns discussion threads. Review openings belong to the separate
Reviews view governed by its own public preference.

Search checks at most 80 keyed candidates and reads one extra locator to detect possible continuation.
It orders native results by creation time descending and item ID ascending. Literal terms match the current
authored body using Content's text configuration, including the title for an opening. A marked revision uses
the authorized spoiler-free document projection to match visible text. Ordinary result and lookahead checks
reuse retained Content metadata without loading document bodies. The response carries only the currently
disclosed title, date and original thread, post, revision and place identifiers. It is
private and never stored. No aggregate count, facet, or claim about the number of remaining matches is
returned. Sparse pages can have an encrypted continuation when more candidates may need checking. Each
cursor binds the viewer, exact account, current handle, query, view, Realm selection, page size and author
partition epoch. A changed binding or stale cursor requires restarting traversal.

## Private recent Search

`/v1/recentSearches` provides own-account GET/POST, DELETE by ID and POST `:clear`, with observed revisions and
native receipts. A fresh use, remove or clear at the last representable revision 2147483646 conflicts without entry,
state, event or receipt effects; the last valid transition and ordinary receipt replay remain. Signed keyset pages default/cap at 20; current owner reads hydrate scope display without retained
labels or links for unavailable scopes. PostgreSQL retains at most 100 entries/account for 90 days. Erasure and
indexed 100-row retention batches install independently of OpenSearch; strings never enter public indexes or events.
Query entries optionally carry exactly the existing Realm/Collection/Library scope union. The closed query schema
accepts references only; scoped query display uses the same current owner hydration as a visited scope and is null
when that scope is unavailable. Its destination keeps both the scoped route and query. Scope availability is also
checked on the ordinary create operation.
The shared Web input and `/search/history` use the typed BFF and account-separated queues, discard pending changes
only on explicit conflict reload, never upload anonymous history, omit persisted scope display and clear on logout.

## Query sharing

`POST /v1/subjects:search` with `prepareShare:true` returns a preparation projection after the ordinary execution,
including current native admission and existing Search grants. Portable preparation uses `discovery-v1`.
Subject and grouped release searches disable sharing to preserve their selected result population. It never writes a share document. The returned
`parameters` uses the existing localized Search URL; opening it executes the complete predicate again under the
recipient. Labels are explanatory language-tagged released metadata, never authority. The canonical document
preserves raw text, Boolean branches, language preference order and ordering. Only explicit text/filter/languages/sort
fields enter transport; result and kind cursors, principal, credentials and page metadata never do.

References without a dedicated public portability projection (including saved filters and resource scopes)
disable sharing rather than assuming that the executing reader's access proves portability.

Cost: preparation reuses one ordinary bounded Search execution (at most 100 results) and one active-release read;
it adds no enumeration, persistence or owner writes. The existing 1 MiB route body ceiling still applies. Canonical
filter admission retains the grammar's 32 leaves, depth 4, OR 16, in 64 and four qualifiers. The portable document is
at most 16 KiB UTF-8; preview adds at most 128 labels of 256 bytes each. Parameters reserve 128 bytes within an 8192-byte
percent-encoded URL envelope; Web also measures the final same-origin URL including origin and locale. Overflow is
nonshareable and retains the editor. A preparation refusal never retries as anonymous or removes a condition.

## Trending searches

The selected read is `GET /v1/trendingSearches`, with a language and a limit from 1 through 10, returning only
`{ trendingSearches: [{ query, display }], next: null }`. Search owns terms; Content owns Realm discovery.
Until this operation is delivered, Web must not infer a trends endpoint or fabricate trends.

The aggregation window is the preceding seven days at authoritative request time. Publication requires at least
ten distinct currently eligible signed-in Accounts for each term. Each Account contributes at most once per term
per UTC day; multiple days never make one Account count as multiple contributors. Caller input cannot change the
window or threshold. Expiry, Account erasure/opt-out and source withdrawal must remove or minimise contributions
through registered owner work, with current native barriers preventing late replay from restoring removed data.

Only an explicitly submitted, unscoped, positive literal search that exactly matches a currently publicly
disclosed catalogue label or alias is eligible. A Concept qualifies through that same current catalogue authority.
The displayed term comes from that public source; the returned query must parse as a literal of the same term
under the closed Search grammar. Advanced, negated, owner, Realm, private and scoped searches, autocomplete
keystrokes and private recent-history text never contribute. Arbitrary free text is excluded; a PII regex does not
establish public meaning or privacy. No IP/device identifier or sensitive query text belongs in storage, outbox
events or telemetry. Contributor identities and counts are never public response fields.

Native maintained window/cohort/rank state must bound candidate, SQL, Access and byte work within the existing
Search budgets. Publication must revalidate both the current public label/source and ten distinct contributors'
current native eligibility and reduction state, including the shared scoped observation. Missing, changed,
withdrawn, erased, opted-out or uncertain evidence omits the term; a stored count or index checkpoint cannot
establish eligibility. Per-read query-log scans, cross-partition authoritative joins and unbounded grouping are
not admitted execution plans.

The route, typed client, shared-shell consumer, private native projection and bounded cleanup commands are
implemented. Publication and ingestion currently return `preparing` (`semantic_not_ready` at HTTP) because the
actual registered native identity/definition and Account reduction/opt-out binding is absent. This is an explicit
provisional composition adapter, not an empty successful response or a qualified-publication claim. No Source
implementation is copied or replaced. The existing
[Source factory](../../semantic/public-filter-source-contract.ts) and
[consumer operations](../public-filter-consumer-contract.ts) are the agreed signature handoff; their diagnostic
status and reader-only types cannot substitute for the missing
[runtime binding](../../semantic/docs/filter-acceptance.md#required-integration-schedule).
Activation must replace the adapter with that actual owner binding, current native Account and catalogue reads,
and the shared scoped observation covering the maintained population/order, including excluded terms. No callback
Boolean can activate it. Account tombstone and subject withdrawal events already register bounded minimisation;
they are eventual cleanup, not current publication permission. An Account opt-out owner hook must invoke the same
withdrawal command before activation. There is no new public writer or opt-out authority.

Search retains at most sixteen contributors per term and ranks that bounded sample by distinct current eligible
contributors, with a digest tie break. Excess contributors are not recorded. The retained per-Account timestamp
is the first submission of its latest UTC day; repeating a submission that day cannot extend the window. The
projection retains only the source-derived public label, language, source key and private member keys/timestamps,
not submitted query strings. Withdrawals retain only minimal identity barriers to reject late deliveries;
restoration alone never clears those barriers. A future native restoration admission must revalidate the actual
owner state before allowing fresh contributions; old contributions never return.

- Touches: one Search-owned native home, maintained term/member indexes, ordinary command executor/events,
  existing worker effects, one typed API/BFF call per Search opening, and the existing Search frame.
- Bound: seven exact indexed rank pages (10–16), each returning at most ten live terms ordered by latest expiry
  then term key, merge into a ten-term candidate page. Ten exact member probes read at most sixteen rows each.
  Reduction handles at most 160 private keys and ten labels, returns
  at most ten pairs and emits no counts. Labels are at most 256 UTF-8 bytes and must round-trip the closed grammar.
  One write locks one term and touches at most sixteen members. Each cleanup transaction removes at most ten terms
  and their 160 members, or ten Account members; indexed barriers block replay before subsequent pages.
  Current Source/Account/Access/dependency costs still require the real owner binding within existing caps;
  these storage bounds do not establish publication feasibility or raise Search budgets.
- Verification: focused projection/reduction/consumer cases and actual-shell preparing/unavailable stories.
  Qualified native publication and visual review remain integration work, not evidence supplied by these stories.
