# Browser session observation

Web owns `browserObservation(client)`: one mounted cache subscription and one monotonically retiring reader
observation per QueryClient. `useSession`, platform viewer exposure, catalogue candidates/editors and private
History/Library/Ratings readers subscribe through that observation. The cache remains the session source; this
observer does not authenticate a request or persist a private payload.

A successful session incarnation binds the actual query object, response identity, successful-update count,
update time, account and CSRF token. Equal successful data is still a replacement. Removal/recreation, A/B/A,
same-account session replacement and the last subscriber leaving retire the old observation permanently. Exposure
reads have observation-specific keys; late responses cannot admit a new visit. Resource viewerActions remain
independent of platform exposure and neither is supplied by session data.

Decision: share observation and retirement, while retaining separate read admission, operation admission, address
leases and feature retained-state adapters. `reader/workspace-admission` composes platform decisions per operation;
`reader/current-origin` composes mounted address and successful response provenance. Read admission requires no
mutation credential. Dispatch reads the current credential independently, and every server request still prepares
and authenticates its own session under Accounts' contract.

Catalogue's candidate boundary keys visits by address and reader observation. Editor holders retain private drafts
under their existing current-reading adapter, while transports and callbacks belong only to the admitted reading.
History's operation episodes retain native intent during healthy credential rotation; dispatch versions retire
callbacks immediately. Private read keys include dispatch and observation identity, so a retained draft never
reuses its prior private reading after session replacement. Refusal, account replacement and replaced response identity keep their stronger retirement
rules. Ratings owns its operation/context descriptor and original vote-pair identity; its currently required
personal_library exposure policy is explicit and does not imply Library membership or resource action grants.

An uncertain command retains the original operands, credential, method and key under its feature owner. A browser
lease only refuses stale dispatch/completion; it never reconstructs, upgrades or automatically retries that intent.
Native authorization, disclosure and prepared authenticated requests retain their existing owners.

Decision: cache observers reconcile authority synchronously, while React notifications coalesce through the shared
browser observer's microtask publication. Snapshot reads never publish or evict another query. Captured guards
inspect current authority immediately, including every intervening cache transition; publication reads the latest
snapshot and cannot restore an old incarnation. Retired exposure keys become inadmissible immediately and are
physically removed during publication, outside render. Raw cache subscriptions remain synchronous for response
epochs and command retirement. React-facing session, exposure, workspace admission, response provenance and Inbox
subscriptions publish after the current stack and ignore released listeners. Inbox retains its account viewer epoch
and independent credential fencing for original uncertain commands; phone and desktop share its existing count query.
Decision: native Inbox notices may nest thread, post and decision ids under `target`; the received host coverage
flattens those onto the notice so current-session identity assertions keep matching. Performance retains the Inbox
writer.
Subject community/reaction revisions and personal response epochs also retire in-stack; their existing adapters
publish React notifications through this same observer without changing specialist admission or command custody.

## Website sign-in

Each [registered site](../../docs/auth.md#register-the-website-client) starts its own Website transaction.
Account receives the exact callback for that origin. The return path stays on Web. Sign-in and account
selection check the product's path both when starting and when consuming the callback. A successful switch
preserves the language and local destination. A destination outside the product falls back to its localized
root. A callback on another origin cannot consume the login.

When the [interactive renderer](../../interactive-renderer/README.md) is enabled, installing a new
Website session retires launch authority on the previous session for that site. This covers a switch
back to the same account as well. Token refresh cannot revive a retired ticket. Other sites retain
their own sessions.

Signing out ends the current site's session, clears its pending login selector, attempts revocation at Account
and returns to the registered site root. Cookies on other hosts stay there. Account determines which native
sessions and grants remain valid. Studio, Dialogue and Library offer sign-in, account creation and a way
back to Main on their signed-out starts. This avoids immediately returning to Account after cancellation
or sign-out. Direct work links keep their guard.

An [interactive Book](../narrata/README.md#trial-and-library) can open while signed out. Its
sign-in link returns to the selected public edition. The tab offers its trial separately after
sign-in. Only an explicit transfer can add those visits to the account. No private cursor,
command key or reader ID travels in the return URL.

The ordinary successful return keeps the requested action, including a specific post and `#reply`.
Header sign-in and sign-up preserve that fragment and known Settings sections. A private Library title
lookup stays in its original visit. Writing remains with the editor and its admitted account and target.
Authentication never submits the draft. A matching Website cancellation can reopen the signed-out public
review at `/{locale}/subjects/{id}/{slug}?slot=save`. Other denials go home in the original locale so
a guarded route cannot start another sign-in.

Outage and password recovery use only a bounded local path without query or fragment. Browser callbacks
can recover that path only when the request state matches the fingerprint in the selected HttpOnly hint.
After the login selector expires, the same check applies to the longer-lived Website recovery hint.
An invalid callback document keeps its refusal status and offers a fresh account choice. With no match,
it offers only a localized home destination. [Password reset](../../../auth/registration.md#recovery) starts a
fresh transaction on Main. Only Main can use its own browser recovery hint. Switching accounts or starting
a device handoff drops the current site's hint.
Neither path replays credentials or grants private access.

On a cold Settings document visit, the signed-out guard redirect becomes a private sign-in document at the
requested address. The browser joins the original path and query with an allowlisted Settings anchor and opens
the ordinary Website sign-in. Script-free fallback keeps the path and query. A client route that already sees
the anchor sends its existing encoded return directly. Only the established signed-in route loads preferences
or focuses a targeted notification switch.

Website sign-in selects the latest pending transaction with a short-lived HttpOnly cookie. The callback consumes the
selected transaction only when its state and origin match and it is still live. The same Durable Object transaction
checks the binding and removes the record and alarm. On consumption, the callback clears only that login's
transaction-specific recovery hint. The selector expires or is overwritten by the next sign-in, so a delayed
callback response cannot erase a newer pending login.

## Session consumers

Decision: Recent Search mounts `RecentSearchBinding` beside the Library application boundary. That host supplies the session observer, storage event source, clock and native Recent transport; the Search application does not read `session/query` or `session/browser-state` for this operation.

## Public module entry

`session/index.ts` is the public browser adapter entry for observation and read/operation/address leases.
It also exports `normalizeSessionObservation`, `ReaderNavigationContext` and the installed `sessionQuery`,
`useSession`, `sessionCsrfToken` and `AnonymousSessionContext` for consumer-owned application composition,
including public-profile contribution action lifetime. These are the original producer bindings, not another
session policy, without a second fetch, cache or provider. Settings and Inbox bind them through their own shell
ports rather than importing `query.ts`.
`session/reading-policy.ts` is a pure entry for the existing public/personal query defaults, credential-mode keys and
platform-closed error/problem recognition. It loads no React observer, query cache or session fetch. Native and
browser readers share the original error class, including its serialized route-boundary recognition.
Public catalogue inspect reads the prepared cache through `cachedBrowserSession` and does not start a session fetch.
`session/reader.ts` exposes operation/workspace admission and current-response/address composition without eagerly loading
those React/Query adapters for observation-only consumers. `reader/` contains its existing implementations;
these are Web runtime adapters, not Library infrastructure. Credential-mode vocabulary lives in the pure `reader/lifetime/contract.ts` entry. Authentication and request preparation retain their server-only entries.
`SessionRecoveryPage` is the public indeterminate-session recovery prompt: callers pass the visit pathname and locale;
the session owner derives the safe sign-in href and the shell still renders the unavailable page. The leaf does not
read the router.

Decision: Copies supplies its locale Copies pathname to `SessionRecoveryPage` from this public entry rather than
importing private session or shell recovery files.

Subject personal preferences and ratings subscribe to the shared observation only while mounted. Their local
registry owns response epochs and rating write arbitration, and releases its listener and retained scopes when
its last page observer leaves. Session incarnation comparison and session cache observation belong exclusively
to `browserObservation`. Equal successful replacement retires a personal query even when its account and token
are unchanged. Ratings inventory, Library naming adapters and catalogue readers use this public entry.

`browserSessionOwner` exposes only the active `useSession` QueryClient identity and a monotonic revision, never its
session payload or credential. Owner changes and session-cache authority changes advance that revision. Subject
population visits combine it with their existing `browserObservation` lease, so an older QueryClient cannot keep a
comparison alive after another owner takes over, and returning to it creates a fresh visit. Its server snapshot is
empty; hydrated reads wait for the browser owner and observation.

Decision: public catalogue inspect and credit inspection read the prepared session cache through
`cachedBrowserSession`, which never starts a session fetch. An absent cache is unknown, a replaced successful entry
is the next read, and malformed or signed-out data never admits a subject. `tests/session-browser-cache.test.ts`
pins those states; the credit-inspection test covers the same cache through the mounted page.

Decision: security and credential effects stay on the served Auth security page, entered through Web’s existing
account menu. The personal driver follows that link and the native step-up return; it does not invent a Web security
route. Media acceptance uses the same browser cookies and CSRF token as production BFF requests.

Decision: the account-entry walk is `apps/auth/tests/sign-in-walk.test.ts`, run on a walk stack with
`REZICS_SIGN_IN_WALK=1 bun services/auth/scripts/dev-stack.ts walk -- bun test apps/auth/tests/sign-in-walk.test.ts`.
The journey stays unaccepted until a real walk passes.

Decision: delegated agent and principal media acceptance waits for Accounts' native delegated-client and assignment
fixture binding. The operator session is never used as a delegated proof; Alice, Bob, anonymous, revoked and suspended
cases bind the personal driver now.

## Supported reader lifetime

Decision: Threads and moderation reporter history/status consume the session-owned
[`reader/lifetime/index.ts`](../reader/lifetime/index.ts) browser capability. Its implementation owns the existing
session cache observation, credential lookup, leases, cache-only session source, activity retirement and optional
address/locale visits. The existing root session hook and QueryClient install its shared cache observation once.
Default navigation adapts the existing application Router; isolated mounts need neither a Router nor another provider.
Decision: the installed root shell supplies `ReaderNavigationContext` once, binding its existing Router through
`useReaderNavigationHost` from the public session entry. The capability has only `ReaderNavigation.address` and
`subscribe` from `reader/lifetime/contract.ts`; its mounted readers share one departure subscription, released when
the last reader leaves. An idle host reads the current Router address before a new reader subscribes. There is no
generic session-provider dependency, added session value, cache, fetch or authentication. Performance/session train
receiving resolves overlapping host edits. `tests/thread-reader-boundary.test.tsx` covers hosted and fallback Router
departure before replacement render, irreversible return visits and isolated QueryClient mounts.
The old observation, browser-state, lease and credential files remain compatibility entries for other owners.

Decision: the pure `reader/lifetime/contract.ts` owns the session key, browser session/reader vocabulary and
successful-response normalization. Observation, cache effects, activity and the cache-only source depend on that
leaf; observation never imports session-cache. The existing public `session/index.ts` composes the installed
session hook and the same credential lookup with this capability. Compatibility entries only re-export those
bindings. No observer, registry or Router requirement is added. The runtime graph already belongs to the declared
browser-reader-lifetime adapter, so no classifier correction is needed. `tests/session-reader-imports.test.ts`
pins executable acyclicity; the mounted Subject regression retains synchronous retirement and adds credential
replacement, exposure eviction and queued focus fencing through the public session entry. Existing mounted
browser and native receiving remain separate acceptance after landing.

The leaf adapter has no Web application or feature dependency. Cache-only Threads consumers no longer load the
fetching session query, server request preparation or exposure code through their session key. Credential-mode and local-return
vocabulary have a separate pure entry so native read and revision-return contracts do not evaluate browser adapters.
This extraction removes those behaviour edges rather than allowing private application imports in the manifest.

Session replacement, including equal successful responses and A/B/A, retires reader identity synchronously. The
cache-only session source releases its shared subscription when its last consumer leaves. Slow-mode callers abort
in the retirement stack; late continuations still check their original caller. Address/locale visits are irreversible
and host navigation observes departure before React replaces a page. Feature owners retain native response epochs,
exposure admission, exact uncertain command operands and focus ownership. No browser deadline grants native authority.

## Native exact-reading sign-in

An opted-in HTTPS Website deployment sets `NATIVE_SIGN_IN_ORIGIN` to the exact verified app-link origin.
A native host keeps one current local attempt and its independent 32-byte verifier. It opens the existing
`/auth/sign-in` in the system browser with an exact localized hosted publication or Content Edition return,
`native_attempt`, and the verifier's S256 `native_challenge`. The existing Website OAuth client still owns its
own state, nonce, PKCE and callback. The ordinary browser callback still logs the browser into Website.

A frozen Book can return to either `/read` or `/play`. Both use the same public reader coordinates.
Keep the trial in the original WebView's tab storage. The [interactive reader](../narrata/README.md#trial-and-library)
offers transfer only after the player returns to that edition.

The deployment can set `NATIVE_SHARED_LINKS_ENABLED=true` to admit localized Subject and Collection detail returns.
Shared Subject targets carry an exact ID, an optional display slug, and an optional exact Realm selector. Collection
targets carry an exact ID and may include the supported layout hint. The BFF rechecks the deployment opt-in before
issuing and redeeming a shared-link grant. The destination route still decides disclosure for the current viewer.

On native completion, the callback retains the server-side credentials for at most one minute and redirects to
the exact origin's `/auth/mobile/return` App Link with only the attempt and a random grant. The native app checks
the link and its current attempt, then submits a top-level form to `/auth/mobile/complete` from a trusted
same-origin document in its WebView. The form contains `attempt`, `grant` and `verifier`. Completion requires
the exact Website Origin header and verifies the independent proof even when the WebView already has a session.
The grant store consumes matching proofs
atomically. Incorrect proofs leave the original short-lived grant available.

A protected shared target can be concealed or canonicalized before sign-in. Shared-link redemption uses the
exact-origin `GET /auth/mobile/prepare` document with a fixed path, a same-origin form policy and no script or
credential content. Its same-origin referrer policy preserves the form's Website Origin header. [Fetch Standard](https://fetch.spec.whatwg.org/#append-a-request-origin-header)

The BFF repeats the confidential Auth refresh and current admission checks before minting an ordinary, independently
random Website session for the app's cookie jar. It returns a 303 to the stored exact address. The reader still
resolves current native publication and body disclosure. The callback and completion are private, no-store and
no-referrer. Auth denial, expiry, replay or interrupted refresh requires a new sign-in attempt.
