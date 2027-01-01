# My Realms caller lifetime

Each My Realms read captures one QueryClient, route cursor and locale, credential mode, session tuple and cache
revision, source revision, and actual reader origin. A per-QueryClient visit generation is reserved before the caller's
asynchronous CSRF fingerprint. A newer route capture supersedes an older pending capture even when the session values
are equal. The old capture cannot activate after the new one or borrow its query/result owner.

The existing query function checks the caller and exact Query object before the native read, after its asynchronous
action import, and after the response. `publishResponse` admits only the original page whose actual session origin
matches the captured reader, and tags that page with the same caller and query object before TanStack Query can publish
success. Query data is usable only while the exact query, page object, update revision, route, locale, credential mode
and session source still belong to that visit. Successful equal-data session replacement, error/removal, observed ABA,
address changes, abort, a replaced query or final unmount retire the caller. Fetch and observer activity alone do not.

Retirement removes only the exact owned query object. Its cancellation and removal filters include that object identity,
so a replacement query sharing the cursor key survives reentrant cleanup. A late read, query error, `finally` callback
or verification from a retired visit cannot publish or clear a newer query. StrictMode's synchronous effect replay
reconnects the current caller; an asynchronous hydration verification is scoped to its own connection attempt, and an
older completion cannot unlock the replayed connection.

Hydration verification and retirement advance the view snapshot used by React. The session source revision remains
bound to cache observations so verification can publish readiness without invalidating the admitted visit.

The current route still returns its accepted loader page for server rendering and adopts it in the browser. The existing
`acceptsHydrationSeed` branch can render private data before post-mount verification; that branch is an explicit
reserved contract and is not proven safe by this lifetime or by matching receipt fields. This work does not change
private SSR or first-render output, claim `renderToString`/`hydrateRoot` first-paint proof, or add a trusted synchronous
shared hydration/session producer. Independent QueryClients still cannot reveal an unobserved away-and-back session
transition; the known independent-cache/ABA limit remains.

The source boundary is the existing My Realms caller's capture, admission, verification, query ownership and
post-verification effects; its route host; this document; and the three connected regression files. The membership query, page reader, session producer and native query retain their contracts. The existing first-page
request, cursor recovery and continuation, order, private disclosure and null-CSRF read-only behavior are preserved.
No extra session read, authentication preflight, polling, per-row hydration or native request is added.

Decision: offer first-page recovery only for cursor failures without an HTTP status or with status 408 or 5xx; other HTTP failures, including admission denial and platform-closed, keep their existing retry or closed handling. The localized action targets `/realms` with empty search so the route guard and a fresh caller own the visit.

Decision: My Realms capture, admission, query ownership and navigation state live in `my-realms-lifetime.ts`, a community-owned leaf with no composing-host imports. `my-realms-caller.tsx` keeps route presentation and compatibility exports; the membership query and current-standing controller consume the leaf directly.

## Current-entry envelope boundary

`GET /v1/me/realms` and the installed `KernelClient.me.realms.get` response now include the bounded `current` projection: description, optional avatar/banner states, canonical Realm destination, Account membership episode, participation and independent `enter`, `manage` and `leave` advice. `my-realms-native.ts` formats only those supplied fields, in supplied order, and keeps the supplied opaque continuation. It does not hydrate rows or infer authority from `role: 'member'`.

Decision: Keep `/realms` on its existing bounded page and caller; project the installed current data directly, route admitted entry and management to the existing Realm and member-management pages, and bind leave review and original replay to the exact Account, episode, advice and credential while current membership reads reconcile accepted operations.

Unavailable entry means this page has no admitted current destination. It does not establish that the Realm is
deleted, unreadable elsewhere or no longer joined. Ordinary continuation and same-cursor error retry keep their
existing caller ownership. Empty pages can advance through the supplied opaque continuation. First-page recovery stays explicit.

## Expanded entry and selected leave admission

Admit presentation and media only from that current page. Concealment retires prior labels and media. Image `none` and `unavailable` are independent of action admission. Membership does not
admit a readable destination, manager status or leave authority. Supplied Realm actions go to the canonical Realm
owner, which rereads its viewer and exposure. An unavailable owner-leave predicate remains unavailable; no inferred
last-holder check or browser preflight substitutes for it.

One explicit leave selection captures the native command, immutable operands, original operation, exact Account
and membership episode, credential/CSRF lifetime and current advice. Interval tokens are opaque within that
Account; neither chronology nor uniqueness across Accounts is inferred. Confirmation and exact retry use only
that selection while it remains admitted. Replacement advice or a new episode requires a new explicit selection.
Null CSRF keeps the page read-only, and the existing native membership command authorizes every execution.

Only the initial review asks for confirmation. Submission identifies the Realm and action. Report acceptance
and current standing only after the command returns. Accepted execution stays pending until
supported readback confirms the original operation's transition. An interrupted reply reads the selected
Realm's current standing once. A pending standing can finish within the same four-read allowance. Unknown
and rejected outcomes stay distinct. Current member and participation reads may reconcile an accepted pending UI;
no workflow-status API is used. A later matching membership observation alone cannot establish that an uncertain
original write succeeded. Readback and exact retry remain attached to the original operation and episode, never a
replacement row.

The existing caller, Query object, page, session, source, locale and credential fences also govern the selected
review, readback and retry. Exposure or presentation retirement discards the selection and fences late effects.
Returning from entry, My contributions or management obtains a fresh admitted inventory page. Browser Back restores the exact
entry, contributions or management link under the same viewer and session. If that link is no longer admitted, focus moves to
the page heading. Deliberate focus or input while the page is loading takes precedence. The browser keeps only
the originating history entry, link key and session identity in memory. The private SSR/hydration boundary above
still applies.

## Current native cost

- Touches: one existing `/v1/me/realms` page read with normal session preparation. Web formats the returned rows
  once, without per-row membership, Account, Access or media reads. One explicit leave selection uses the existing
  current-standing reader; accepted reconciliation stays within that one selected Realm.
- Bound: native page size 20, raw scan budget 80, one current page and its opaque continuation; zero selected actions
  unless supplied advice admits them. One movement follows up to three empty pages while visible
  and online. No private page bodies are stored for navigation.
- Growth: the current projection covers 0/1/10/20 rows with one page read. Explicit accepted leave settlement uses
  the existing four-read sequence, without a workflow-status request or per-row standing read. Content owns native
  raw80 traversal and growth256/1024/4096 evidence. Ordinary native/browser/root and growth acceptance remain with
  the receiving Goal; installed typing and refreshed recordings alone do not establish those outcomes.

## Finite inventory return

The named route keeps the current cursor, eight accepted predecessors and one staged target per QueryClient.
Show page numbers along that path when the list began at the first page. A numbered link rereads its exact
cursor and discards the later positions on admission. Page one clears the trail. Direct visits, reloads and new
tabs at a cursor offer First without guessing the page number. No previous page bodies are retained.

Each page uses its own native read through the signed-in route guard and a fresh caller.
An empty window with a new cursor advances using URL replacement and carries the keyboard focus
request forward. A repeated cursor stops the move. Skipped windows add no previous address.
Only exact-target loader admission commits the staged history change. Failure retains the accepted chain and exact
target for existing route Retry; denial, closed, restartable failure and native waits keep their separate handling.
The final window keeps its return links. Coordinates stay opaque within the native 4096-character
ceiling; no offset or predecessor is inferred. Only the current native window of at most 20 rows is displayed.

The source transfers coordinates across the movement's caller-host remount while retiring each old address and
exact Query normally. Retired route matches do not recreate a disabled target Query while a new caller captures it. Reentrant activation cannot replace a staged target. Session success (including equal-data
replacement), error/removal, credentials, locale, source, QueryClient and actual visit replacement clear coordinates
and focus; ordinary query observation does not. Leaving the named route clears even a failed target. Late completion
and cleanup cannot alter a new owner's history. No additional session observer, private storage or entry authority
is introduced. Current-entry and selected-command admission remain owned by the preceding section.

Keyboard page changes transfer focus to the newly admitted heading only while that movement still owns
the request and the reader has not focused or pointed elsewhere. Retirement clears the pending focus effect.

Decision: current-entry rows lead with the supplied identity, description and independently admitted Open/Manage
choices. My contributions follows admitted entry. Keep entry restrictions visible. Put the admitted join
date under Membership with any advice needed to explain an unavailable action. A date alone does
not require a management warning. Optional media never changes action advice.
Leave is a separate row action that places one review immediately after its control in the same row footer,
following the shared [local-detail pattern](../../../../packages/ui/src/components/list-presentation.mdx#member-reading).
Opening preserves trigger focus and viewport; Tab reaches the local review actions. Only explicit Cancel or Discard
returns focus to the captured live opener with `preventScroll`. Escape retains the review, including an uncertain
intent's explicit command-discard action. Selection, page or admission retirement clears obsolete opener effects
without restoring focus. The original controller continues to own the
selected Account, episode, command, retry and readback. Browsing and sparse continuation retain the supplied order,
current window and finite inventory history; no extra membership, media or permission reads are introduced.

The current route sources include a synthetic admitted member with independent Open/Manage advice, a member whose
entry is withheld, a sparse inventory with an opaque continuation, and deliberate leave selection/cancel. The selected
review has one local region associated with its Leave control; a later-row selection stays beside that Realm.
Pointer and keyboard opening, switching Realms, confirmation, pending standing, uncertain exact replay, refusal,
explicit Cancel/Discard and page/session retirement retain that placement and focus contract. These states leave
the existing immutable selected episode and command controller unchanged. Illustrative interaction fixtures remain
labelled; integrated native, privacy and growth acceptance is deferred to the dev verifier.

## My contributions

The signed-in reader enters from an admitted membership row or the current readable Realm home. They
can also leave a denied manager activity report for this separate read. The link selects the exact Realm and
`scope=self` at `/search/realm-author`. It carries no author handle or Account identity. The server identifies
the author from [the same reader and credential](../search/scoped-search-session.md) and rejects an absent,
anonymous or mismatched reader. Public handle searches remain a separate selection. Changing readers retires
the previous rows and pending return focus.

The [site boundary](../../docs/public-pages.md#product-addresses) excludes both the Realm and the author choice.
Where Search would leave the site, the admitted action shows as unavailable. This also applies to the verification
shortcut for an unresolved personal publication in Discussions or Studio. The original retry stays available.

Show one native slice of discussions, reviews or replies by creation time. Include readable history before the
current membership episode. Each type or order starts a fresh slice. Keep reading through an empty page with
a continuation. An expired continuation restarts the same choice. Do not infer membership, reward eligibility,
posting permission or a complete count from [the author page](../../../../services/kernel/src/content/authors-contract.md#public-author-contribution-context).
The linked Realm and its discussions offer current participation choices under their own authority. A reply
opens its exact thread and post. Back re-reads the same selection and returns to the same surviving result.
