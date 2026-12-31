# Scoped subject suggestions

`GET /v1/subjects:suggest` accepts the existing `q`, `limit` and ordered `languages` fields plus an optional
`filter` query value containing the complete [Subject filter](../../../../packages/filter/src/filter.ts).
Keep a selected Collection or Realm as a direct conjunct alongside the authored conditions. The route derives the actor from the authenticated request;
the filter identifies a resource to check and never supplies an actor or an authorization grant. Other scope kinds
remain unavailable. A malformed or missing native scope cannot fall through to Global suggestions.

An exact positive [Book, Series or Edition predicate](request.ts) uses the public catalogue. Every other
explicit filter and the ordinary unfiltered prefix require Search admission. A picker without a filter
can instead ask for `picker=subject` or `picker=work`. Kernel checks the same viewer's Search grant before
reading candidates. On a closed decision, both pickers select only the three public catalogue Types.
With Search access the Subject picker uses the ordinary prefix and the work picker selects the current
release's concrete quotation sources through `schema:about`, including inherited work parts. A picker and an authored filter cannot be combined. All paths keep
the original actor, Subject authorization, deadlines and native refusal or preparation outcomes.

The cookie-backed `GET /api/search/suggestions` BFF carries the picker or `filter` and repeated `language` values, prepares the
existing session, forwards its current credential to Kernel, uses the request `AbortSignal`, and returns private,
no-store responses. `HeaderSearch` and the default `ShellSearch` caller install the scoped loader. Chip text and
images are display-only. The removable chip's native Realm or Collection id must match the request-only scope leaf.
The owner key includes the observed session, locale, query, scope and authored filter/language fields; replacement
cancels the old request and retires its displayed rows. Removing the scope changes the owner and starts a fresh
Global request.

The service admits the complete filter against the active release. [Both native readers](public-suggestion-input.ts)
intersect mandatory Book, Series, Edition and Person Type leaves through positive conjunctions.
An empty intersection matches nothing. A Type inside a choice or negation cannot narrow a native
prefix on its own. The filter applies before taking the prefix window and the prefix determines
the score. Person and every compound filter still require Search access.

[Resource admission](suggestion-resource.ts) resolves a Realm with Content and checks the whole
predicate. For a Collection, first request a [complete population](../library/direct-collection.ts)
from Library. When the raw members and an end marker fit in one window, check candidates against
that observation. After hydration, repeat the observation with fresh time and the same actor.
Both the digest and access must still agree even for an empty result.

Only a metered refusal of the complete read can select individual membership checks. Reopen that
same Collection observation with fresh time before checking each batch and again for all examined
candidates at closure. Both paths also require current Subject checks. A concealed resource stays
concealed as `404 not_found`. Personal agents need separate Community approval for protected
discussions and Collection approval for scoped lists. [Private reads](../library/collection-private-reads.ts)
apply independently. State uses entries, Everything adds copies and sessions, and Liked has
no personal grant.

For an exact Type, a settled primary and current Subject
publication can serve the ordered bool-prefix windows directly. START binds the source and physical reader.
Each refill uses the last raw score and routed ID from that ranking. Current Search disclosure and Realm or
Collection scope evaluation determine how many more candidates the request needs. After summary hydration,
the reader checks all examined candidates again, including earlier exclusions, and checks each displayed
projection. The closing physical and Source checks must still agree with the original receipt.

A positive Book filter with one direct keyword may read the current names, language and word counts of a
whole prefix window in one native candidate batch. The same rule applies to a prefix opened for empty-result
recovery. An independent keyword page still checks every eligible Book, including a Book whose scalar predicate
fails. Even a definitive live rejection prevents certification of this prefix. After the keyword observation,
the original home epoch, position and Subject anchors must agree. Revalidate the live witnesses and repeat
the checks at the normal disclosure boundary. Each prefix retains its own evidence and the original deadline.
Mixed types, unsupported filters and incomplete native projections keep full Subject reads.

When the original published window cannot be opened, the retained consumer owns capture, query, consumption
and FINAL with one native page allowance. Its PIT can attach to compatible published coverage. Existing
preparations keep their own locators, locks, progress and recovery. Each mode evaluates the complete authored
predicate against current Source and scope owners.

Any remaining condition can reject an arbitrary number of candidates. Start with the
[retained PIT](scoped-suggestion-page.ts) in that case. Only a finished native page can retain
its exact charged, consumed position, ordered IDs and supporting home cuts. Bind retries to the
same actor, release, generation, query, display languages and native resource observation. Reload
prior selections with one keyed PIT search and recheck their current identities and eligibility.
The next request gets a new bounded turn only after proving the latest finished execution.
A changed home must prove only publication progress or invalidate the pending page.
Completion closes the PIT. The normal expiry worker reclaims an abandoned window.
No partial rows or continuation appear on the public response.

Readiness is explicit: a fully checked result, including an actually exhausted empty result, is `200`; invalid
prefix/filter input is correctable `400`; refused access is `403`; a changed owner or generation is `409
search_restart_required`; missing native evidence, bounded work without proof of exhaustion, or uncertain scope
authority is `503 index_not_ready` with the native retry hint. A bounded partial batch never becomes an empty result.
Unfiltered Global suggestions keep their original bool-prefix query. Global header
requests carry display-language preferences only; scoped requests carry the complete filter. Storybook uses recorded
public Search subjects as explicitly constructed scoped responses and does not claim native access or permission
evidence.

Decision: scoped suggestions retain native score-descending prefix order with routed subject id as the stable refill
tie-breaker.

## Cost Touches, Bound and Growth

- **Touches:** one active generation/release capture; at most three count-free prefix query rounds against the
  original physical observation; the existing native current-summary/projection and execution-status reads; current
  Search Source checks for each candidate batch and its final revalidation; one admitted scope preparation and
  bounded evaluation when the filter contains a Realm or Collection leaf; current summary hydration before final
  disclosure. The retained path uses the existing `PublicFilterConsumerRefill` locator and root observation.
- **Bound:** for output limit `s` in 1..10, each indexed query is at most `2s+1` raw candidates and the collector
  examines at most `min(600, 6s+3)` raw candidates across three rounds. It counts every excluded, duplicate and
  lookahead candidate. A complete empty native seek proves no matches; otherwise failure to fill before the bound
  returns preparation. Reloading up to `s − 1` survivors spends one of those three requests and their
  raw slots. One [pending page](subject-page-progress.ts) on the observation uses at most 256 KiB,
  one indexed lookup, one conditional update and up to three reads of the 4,096 home cuts. At each
  comparison all moving homes share a limit of 64 event envelopes.
  Individual Collection checks get one new ranked window per turn. With `d` slots left,
  the `s − d` restored candidates and `2d + 1` new candidates total at most `2s + 1`
  before closure. Check these again before saving progress or returning a page.
  The complete read, any refusal, individual probes and closing pass share the
  [scope allowance](scope-work.ts) of 700 candidate keys, 65,536 native rows, 4,096 points,
  8,192 statements, 4 MiB and the remaining identity, seek and witness limits.
  Insufficient native evidence cannot establish absence.
- [The mounted Book case](../../test/search/subject-literal-pages.test.ts) puts a matching Series alias
  behind 50, 51 and 500 Book names and checks withdrawal, no match and a Type switch.
- **Growth check:** `test/search/scoped-suggestion.test.ts` checks that a denied first batch is consumed and refilled
  before a later permitted prefix match is returned, and that an authority change during summary hydration restarts
  without disclosure. Its raw-candidate assertions enforce the `6s+3` bound as `s` changes. The 17-home Book
  case requires two independent batches and denies a changed or unproven tag, word count, home or witness
  after hydration, including a change outside the eight returned rows.
  `apps/web/tests/search-scoped-suggestions.test.tsx` checks the BFF fields, cookie session transport, no-store
  response and explicit refusal of a missing or unsupported scope. The mounted Book fixture also
  checks two distant private Collection members, concealment and an empty Realm.
