# Public Collection discovery

The public directory at `/collections` is part of the [Lists start](../../../../docs/capabilities/library/collections.md#lists-in-web).
It requests only Search's native `collection` kind and keeps Search's result order and continuation.
Each disclosed hit links to `/collections/$id`. The shared link field, **My lists** and admitted **New list**
stay usable when Search cannot supply results. Keep account records out of this anonymous route.

The localized route accepts an opaque `cursor` (up to 4,864 characters), optional presentation kind, canonical curator and Subject IDs, and recent/popular order. It requests `POST /v1/subjects:search` with `representation: 'discovery-v1'`, the sole Collection kind filter, the complete directory selection and a 24-hit page. It omits Search kind metadata and client sorting. A ready page contains only current native Collection summaries and the native `next` cursor.

Decision: retain only admitted cursor coordinates in a QueryClient-scoped directory visit, capped at eight predecessors plus current; bind it to locale and Search `as_of`, stage one target until its exact ready result, and retire it on route departure, source replacement or disposal. Previous and First replace one current 24-hit window; failed movement keeps its exact opaque target for deliberate Retry, and direct later URLs have no invented predecessor. First clears only cursor fields while preserving unrelated query bytes and the hash. No predecessor DTOs, extra query cache, storage, hidden history parameters, prefetch or page-chain replay are used. A native next cursor outside the route's 4,864-character bound is unavailable because it cannot form an admitted route address.

The existing Collection page remains the authority for whether a destination is readable. A discovery hit may include an admitted public curator, curated count and a bounded preview. Keep
the public member links in native order and preserve their occurrence on return. Follow edges, private
counts, owner-only facts and saved rules cannot fill an absent public preview. Preparing, empty, denied, unavailable and stale/refused continuation states are localized; a failed continuation can be retried or restarted from the first page where its state permits.

The caller binds to Search's current `subjects.$search.post` method. Search admits the directory request only when Commerce's Collection owner registry advertises the exact indexed predicates and order; otherwise it returns `index_not_ready`. The page never substitutes text search, previews, client filtering or an unfiltered listing for missing native directory evidence.

## Directory selection address

Decision: the public address carries `presentationKind`, `curator`, `subject` and `order`
(`recent` or `popular`) in the public address. An omitted kind means all kinds; explicit `mixed` selects unset
presentation kind. Curator and Subject values are canonical identities, never mutable labels. A committed
selection starts at page one; continuation, restart and browser return preserve the complete selection. The native
request binds every selection value and order to the opaque cursor. The browser carries only the order name; native
recency units, nullability and follow-count authority remain Commerce facts.

The Filters panel offers named shortcuts for common presentation Types, `mixed`, and direct Type ID entry.
The account picker and catalogue field supply canonical IDs for the curator and Subject. Sort changes the order of the committed selection directly.
Applying or clearing filters starts on the first page with that order. The chosen presentation belongs to
the Collection. It never restricts which Types its members may have.

Next, Previous and First replace the page. A sparse page can still lead to another page. A failed movement
keeps its target for Retry. When a keyboard retry succeeds, focus moves to the results region unless the
reader has moved elsewhere. Browser Back from a Collection or preview restores the current matching link in
the same history entry at its previous position. The Subject's own return link leads to the exact Collection
occurrence.

## Search integration

The shell offers a removable Collections scope. Text submission opens Search with the sole `collection` kind.
This searches all public Collections. Directory predicates, order and cursor stay on the directory history
entry because the native directory does not admit text. Removing the scope starts a blank global draft.

Decision: Library owns the anonymous directory read port, generic result envelope, shell and bounded cursor visit;
Search supplies native request construction, whole-page admission and row presentation at `/collections` route
composition. The port has no Search runtime import or default implementation. `search/contracts/collection-directory`
owns the pure public address vocabulary used by both consumers; it contains no Library implementation dependency.
The Search adapter uses the existing native search read once and preserves every refusal, opaque frontier and row
order. Search and the directory share [one public Collection card](../search/discovery-public-results.md#collection-curator-context-and-following).
Library delegates rendering without an additional query.

The query key remains anonymous and selection-bound. The route's public SSR cache fence, native result checkpoint,
explicit Retry and exact continuation/return coordinates are unchanged. Row DTOs remain Search-owned; the consumer
knows only row identity and delegates presentation. Shared Collection presentation and occurrence-return vocabulary
live in shell and Subject leaves, so rendering a public card does not load Library's private reader implementation.
