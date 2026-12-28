# Native web acceptance

## Web and Auth fixture lifetime

Keep `startNativeWebStack()` and `startAuthStack()` inside the same native lifecycle. For a suite-owned
fixture, start it in `nativeBeforeAll`, pass its lifecycle to each `nativeTest`, and finish with
`nativeAfterAll`. A case-owned fixture can start and stop both inside its `nativeTest` body. Keep the
existing test timeout and require cleanup through that owner.

The standalone Web startup wrapper creates a lifecycle only while building the Web fixture. Once it
returns, a raw Bun hook has no active lifecycle for a following Auth startup. Selecting a file through
the Web host runner does not supply that scope. The W17 suite uses a shared owner and the public identity
case uses a case-level owner. [W17 example](./first-public-personal.host.test.ts) ·
[Public identity example](./native-agent-identity.host.test.ts) · [Lifecycle](./lifecycle.ts)

## Production Search, shared knowledge and discussion journeys

Use the [Web host lane](../../../../docs/development/verification.md#check-placement) with
`NATIVE_WEB_BUNDLED_CLIENT=prebuild`. Keep the same Worker, generated messages, native admission, selected
reader and browser network profile for each comparison. These two suites own separate native lifecycles.

- [Search startup](./search-startup.host.test.ts) exercises one real click or tap and Traditional Chinese
  composition before hydration on desktop and phone. `NATIVE_WEB_STARTUP_MATRIX=1` adds Home and Books,
  cold and repeat visits, existing member sign-in, ready inputs and English Enter. Each visit must reach the
  exact seeded result and return to its host. The passive script graph, uncompressed navigation and loopback
  gzip comparison remain separate. `NATIVE_WEB_STARTUP_REPLAY=1` adds eight warm Home desktop guest replays
  and eight guest composition attempts over gzip, grouped independently. Tap-to-result includes the deliberate
  hold through hydration for the composition cases. `NATIVE_WEB_REGISTRATION_MATRIX=1` then registers another native reader, probing
  the original guest and member queries every ten seconds until three consecutive paired successes or the
  bounded deadline. Both switches extend the matrix.
- [Continue](./hosted-book-resume.host.test.ts) saves an exact block and returns from a fresh phone tab
  and a new desktop session. Charge each finish to its original browser request, including finishes
  after the following click. Prove the viewer, position, selected chapter and layout independently.
  Desktop also follows All contents and verifies that its exact link excludes the private position.
- [Linked reading](./linked-reading.host.test.ts) creates a cited public Character and related work before a
  Realm adopts the existing identity. It follows the citation, appearances, work and cast into a related
  discussion. It checks an exact reply, earlier parent, adjacent page and Back, then a member's set, change
  and clear operations on a fresh post. Following uses an actual Realm subscription and worker delivery.
  It checks two distinct windows before opening a thread, voting, returning to the refreshed card and
  verifying selection, viewport and keyboard focus. A second Realm then adopts the same Character
  with an independent Context. Visitors and members open both selections, re-open the first after
  withdrawal, verify the labelled Global fallback and check the remaining Realm and Global URL.
  `NATIVE_WEB_CONTENT_MATRIX=1` crosses desktop and phone with guest and member, adds repeat visits and
  compares equal windows with zero or 60 intervening posts between parent and reply. For a focused check
  of the Character branch across all four readers, set `NATIVE_WEB_CHARACTER_MATRIX=1` alone. A full
  content matrix always includes the discussion windows, votes and Following.

Count each planned step, including failed visits and the steps they prevented. A typed draft, submitted
query, current result and return are distinct outcomes. Keep local vote feedback, HTTP completion and
private readback separate. Public count convergence requires the native relay evidence.

## 18C public Profile Collection withdrawal

The standalone 18C case signs in the owner once and reuses that Auth journey page for Settings. It retires
the Auth page app before opening a fresh anonymous context in the same Chromium process. The anonymous
context has separate cookies and storage. The case closes the owner context after the save and readback,
then observes Back to the original Profile, revisits the exact former cursor and opens the same public
Collection link. The agent-identity suite separately keeps the owner, member and anonymous projection checks.

Select this case through the managed Web host lane. From `apps/web`, retain its bounded case receipt.

```sh
bun scripts/check-placement.ts --returns .temp/continuous-improvement/18c-profile-collection-withdrawal/native-case.json -- \
  bun scripts/check.ts --host --test-name-pattern '^18C Profile Collection withdrawal$' \
  tests/native/native-profile-collection-withdrawal.host.test.ts
```

### Persisted Back observation

The [Profile return handler](../../src/accounts/public-profile/collection-windows/return.ts) withdraws both
readings before a persisted departure and runs the current route loader on restoration. Only a native return
can establish what the browser actually restored and displayed.

The [persisted Back case](./native-profile-collection-bfcache.host.test.ts) uses the 18C Profile and Collection
fixture helpers with one owner login and one independent anonymous context in the same case-owned full Chromium
process. For that launch it omits only Playwright's `--disable-back-forward-cache` through `ignoreDefaultArgs`.
Prebuild the production Worker and client to exclude Vite's development WebSocket. The case checks the compiled
entry and absence of the Vite client on all three hydrated documents. It records the browser version, socket
counts, document policy, no-store Fetch/XHR responses per Profile and anonymous locale cookie renewal.
It keeps cookie values out of evidence. The cold Back and old-cursor case retains its own selector.

Check eligibility before repeating a cold result. [Chrome's no-store rules](https://developer.chrome.com/docs/web-platform/bfcache-ccns)
exclude a no-store document that also receives a no-store Fetch or XHR response. Web serves
[Profile reads](../../src/features/pages/agent-actions.ts) and [session reads](../../src/session/query.ts)
under that policy. A cookie change can independently exclude a return. Expiry movement alone does not
identify the cause. Keep these reads, cookies and response policies intact. Use a browser that can restore
both original documents under these conditions.

```sh
NATIVE_WEB_BUNDLED_CLIENT=prebuild \
  bun scripts/check-placement.ts --returns .temp/continuous-improvement/18c-profile-collection-withdrawal/bfcache-case.json -- \
  bun scripts/check.ts --host --test-name-pattern '^18C Profile Collection BFCache withdrawal$' \
  tests/native/native-profile-collection-bfcache.host.test.ts
```

1. In the anonymous tab, open the localized Profile overview, then the first named Collections window as a separate
   top-level document. Record the populated overview preview, an exact named-view row and its description, and the
   visible Next link with its cursor. Follow the captured public Collection link as a top-level document navigation.
2. Save the Collections listing change in the owner context. Confirm `publicViews.collections` is false with a
   fresh anonymous read outside the observer tab, then close the owner context. Leave the underlying Collection
   public. Return with browser Back in the same anonymous tab. Check the named view on the first return and the
   overview preview on the next return if its original entry is reached.
3. Instrument each original anonymous document before navigation. Record its document token, the restored URL and
   the trusted top-level `pagehide` and `pageshow` events. Only `pageshow.persisted === true` on the original
   document confirms restoration. Sample the old row, its description or overview preview, and the old Next
   control at restoration and on each animation frame until assessment. Keep the first two frame samples
   and any later exposure. Retain the settled result and any publication reread or
   redirect before any probe-driven reload or navigation. [Page transition event](https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-pagetransitionevent-persisted)
4. After sampling the returns, reopen the exact public Collection link. Verify HTTP 200 and the same visible title
   and description.

Record a verdict per original document. A stale row, preview or Next control that remains visible or actionable
reproduces stale presentation on a confirmed restore. With the controls satisfied, absence of those surfaces at
every sampled frame through settlement clears the exercised document. Settlement requires the original
document to show the hydrated Profile overview with the owner's heading and no pending Profile read.
The withdrawn named view must reach the exact [unavailable-view fallback](../../src/accounts/public-profile/page-read.ts)
with `?viewUnavailable=1`. Back to the original overview must retain its bare Profile address.
A cold return, a missing event or a different document leaves the BFCache question open. The case
records this as `INCONCLUSIVE` and exits nonzero. Each Back captures Chromium's `Page.backForwardCacheNotUsed` reasons
alongside navigation timing's `notRestoredReasons` when supplied, including across a server redirect.
Retain event-time markup as a diagnostic and use the rendered or actionable state to establish exposure. Keep
this receipt separate from cold Back evidence.

## Realm question and answer return

The CI-QA-01 selection in `first-public-community.host.test.ts` uses the W29 composer and W31 Realm fixture
boundaries. The owner enables answers on questions through the fixture Realm's publication policy, without
creating classification fields. On desktop with keyboard and on a 390-pixel touch viewport, the browser actors
join the same Realm, publish a question and two distinct replies, and accept the first reply. Its author edits
the Post after acceptance. The asker's reply notification reaches the current Post. Subject Questions follows
up to six visible continuations and shows the originally selected excerpt and revision link. The Thread opens
that same immutable revision. The mounted status announces acceptance. Controls have accessible names. The
return preserves the Realm and cursor and visibly focuses the original question link. The receipt identifies
the actor and failed operation, trusted input on the question row, status evidence for the exact Thread
document, and visibility of the conversation's level-one heading after the exact URL is committed.
A phone activation failure records the visibility, enabled-state or tap phase, fixed Playwright retry
reasons, and before/after hit tests for the row midpoint and visible title. The tap uses the normal
locator action throughout.
Before continuing or opening the exact row, the witness waits for the hydrated member Questions page.
A missing actionable row or continuation retains the current window's visible state and a bounded
native comparison of the current Subject Questions window and selected historical revision.

For each of the two replies, the case waits for the exact parent and mounted editor, checks the single native
POST result, reads the exact current Post, and verifies its visible reading body. Reply failure receipts
distinguish the first and second writes and retain operation names and HTTP statuses.
Selection and editing record the native write, confirmation and revision read separately. On return the
case observes initial focus, keyboard departure and keyboard reentry. It checks the outline, visible title,
fixed header and phone navigation without focusing or scrolling the result on behalf of the reader.

From `apps/web`, build the Worker before starting the native stack. Return the scoped evidence with the run.

```sh
NATIVE_WEB_BUNDLED_CLIENT=prebuild \
  bun scripts/check-placement.ts --returns .temp/web-walk/community-native-host/evidence.json -- \
  bun scripts/check.ts --host --test-name-pattern '^CI-QA-01 ' tests/native/first-public-community.host.test.ts
```

## Withdrawn accepted answer recovery

The CI-QA-02 selection uses the same configured Realm. Ordinary Realm members
publish one question and two distinct replies through native Content. The author accepts the first
reply in Web, and an independent anonymous reader opens it from Subject Questions. The existing
Content moderation command withdraws the exact selected reply under a grant scoped to that Post.

The reader returns through the Thread to the original Subject Questions window and focused row.
The row no longer shows the withdrawn excerpt or link. Fresh reads show a withheld Thread row and a
neutral old revision. The copied link alone grants no return to Questions. The author clears the hidden
selection and accepts the other reply in Web. The reader confirms the replacement points to the
expected exact revision.

The author receipt separates native clear capability, the signed-in Thread reload and its private
selection read, the enabled Clear control, and the exact native PUT. After the 204, a separate native
read verifies that the selection advanced and its clear capability was consumed before the witness
checks the live confirmation. The receipt uses fixed operation labels, capability checks and statuses.

From `apps/web`, select the case independently and return the community evidence.

```sh
NATIVE_WEB_BUNDLED_CLIENT=prebuild \
  bun scripts/check-placement.ts --returns .temp/web-walk/community-native-host/evidence.json -- \
  bun scripts/check.ts --host --test-name-pattern '^CI-QA-02 ' tests/native/first-public-community.host.test.ts
```

## Settled timed auction participant readback

CI-ECON-05 runs one zero-fee points auction on its own test book and item home. Kernel accepts the seller's
listing and two sealed bids. The fixture lets the native cutoff pass, drives custody and funds settlement, and
replays the retained result. It checks one completed trade, one item generation advance and exact Wallet postings.
The installed Web then opens the same lot from seller, winner and loser receipts in independent signed-in sessions.
The winner reads the transferred item generation and single capture, the loser reads the full release, and an
unrelated account cannot open the closed lot. The same account loses panel admission after grant revocation.

The [native auction cases](../../../../services/kernel/test/economy/auction-native.test.ts) retain the no-sale and
late-cancel controls. The [seller Storybook](../../src/stories/commerce/economy/item-auctions.stories.tsx) retains
listing and cancellation interaction coverage.

From `apps/web`, select this case independently through the managed Web host lane.

```sh
NATIVE_WEB_BUNDLED_CLIENT=prebuild \
  bun scripts/check-placement.ts -- \
  bun scripts/check.ts --host --test-name-pattern '^CI-ECON-05 settled timed auction keeps item delivery and participant receipts exact$' \
  tests/native/economy-auction-readback.host.test.ts
```

## Library Everything continuation

The W17 case opts into Collection filters when it runs against a prebuilt Worker.

```sh
NATIVE_WEB_COLLECTION_FILTERS=1 NATIVE_WEB_BUNDLED_CLIENT=prebuild \
  bun apps/web/scripts/check.ts --host --test-name-pattern '^W17' tests/native/first-public-personal.host.test.ts
```

## Knowledge first-public journey

The mounted native witness is `tests/native/knowledge-journey.host.test.ts`, prepared by
`tests/native/knowledge-journey-fixture.ts`. An author creates a private notebook with a nested
document, saves two distinguishable revisions, publishes the exact saved revision, and later private
edits leave public reading frozen on that selection. An anonymous reader and another native member
see only disclosed public text. Reuse copies the selected public revision into a second owned
notebook. Kernel readback is independent of the page. Content native first-loop and focused
private/publication/transfer tests remain the source owners.

Controller invocation after integration:

```
bun apps/web/scripts/check.ts --host tests/native/knowledge-journey.host.test.ts
```

Native/browser execution is controller-owned. This fixture does not establish full Knowledge
lifecycle acceptance, all-locale/theme visual quality, main promotion or release.

## Publication scenarios

The wrapper registered all 28 scenarios. Twenty-six currently fail during fixture setup: `settle()` cannot find three
fixture titles in `/v1/subjects:search` before the outcome suite's 180 second hook deadline. The remaining two stop
earlier when fixture writes receive HTTP 503 `deadline_exceeded`. These are waiting on Search API indexing and kernel
write availability, respectively. `vite.config.ts` now runs localization generation in a Bun subprocess so the native
Vite Worker can start. A test that needs a driver control not yet present is also marked as waiting for its driver task.

| Scenario                                                                                                                            | Status  | First failure line                                                                | Waits for                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| subject-traversal: editions are reachable once in declared order across full pages                                                  | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| subject-traversal: contents are reachable once in declared order across full pages                                                  | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| subject-traversal: cast is reachable once in declared order across full pages                                                       | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| subject-traversal: crew is reachable once in declared order across full pages                                                       | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| subject-traversal: inverse credits are reachable once in declared order across full pages                                           | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| subject-traversal: relations are reachable once in declared order across full pages                                                 | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| subject-traversal: credit character credited name position and spoiler retain their meaning                                         | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| subject-traversal: Details reaches competing sourced date and editorial history                                                     | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API indexing; driver task for `proposeCompetingDate`     |
| published-vertical-metadata: Book publishes author word count light-novel form and harem tag                                        | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| published-vertical-metadata: Recipe publishes instructions diet and PT25M cook time                                                 | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| published-vertical-metadata: game metadata agrees with the rendered work                                                            | Failing | `Could not create fixture subject cast-074: API status 503 deadline_exceeded`     | Kernel API: accept fixture writes within their request deadline |
| published-vertical-metadata: release metadata preserves release identity and facts                                                  | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| published-vertical-metadata: person metadata agrees with the rendered person                                                        | Failing | `Could not create fixture subject editions-046: API status 503 deadline_exceeded` | Kernel API: accept fixture writes within their request deadline |
| published-vertical-metadata: organization metadata agrees with the rendered organization                                            | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| published-vertical-metadata: automated account metadata agrees with the rendered agent                                              | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| published-vertical-metadata: withheld facts are absent from HTML and JSON-LD                                                        | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| published-vertical-metadata: stale slug redirects to the canonical localized slug                                                   | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| published-vertical-metadata: verified agent subject redirects to its handle page                                                    | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| published-vertical-metadata: configured alternate public origin is canonical                                                        | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| public-discovery-and-cache: robots and every sitemap shard publish exactly eligible native feed URLs                                | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| public-discovery-and-cache: Alice warming a public page cannot leak personal facts to anonymous or Bob                              | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| public-discovery-and-cache: private hydration requires Alice current authority                                                      | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API indexing; driver task for `revokeAlice`              |
| page-states: preparing subject view is useful retryable and does not cache an error                                                 | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API indexing; driver task for `interrupt`                |
| page-states: unavailable owner read serves an unavailable page with Retry-After                                                     | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API indexing; driver task for `interrupt`                |
| page-states: private Collection is indistinguishable from missing to anonymous                                                      | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| page-states: empty public list explicitly says it is empty                                                                          | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| page-states: native suspended persona personal read is 401 invalid_credentials with invalid_token challenge and no personal content | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API: index the fixture's three matching titles           |
| search-page: anonymous zh-Hans Book search renders native order localized unique facets and no engine totals                        | Failing | `beforeEach/afterEach hook timed out for this test`                               | Search API indexing; driver task for `nativeSearch`             |

## Hosted Book member resume

Run the focused checkout independently of the Studio author journey:

```sh
bun apps/web/scripts/check.ts --host tests/native/hosted-book-resume.host.test.ts
```

This witness seeds one Book, two distinct bibliographic Editions and a published chapter in the same isolated
native stack. A signed-in phone visit submits the Book's title from Books, opens the exact Work and observes Back
restore the typed Search. It selects the second Edition and follows its disclosed Work link into the Work's
published catalogue. The existing saved-block journey opens Library Continue in a fresh tab and requires the same
exact chapter and saved block in the viewport, with the private block ID absent from the public URL.

## Hosted Book author-to-reader journey

Run the existing Auth/native-stack witness after coherent source and generated-client publication:

```sh
bun apps/web/scripts/check.ts --host tests/native/hosted-book-journey.host.test.ts
```

The private author journal saves actual English and French chapter bodies through mounted Studio. It retains
saved-version comparison and preview, deterministic cover upload, nested parts, root append, reorder and move.
The existing language-association form separately grants exact Book-scoped source consent and binds the canonical
English default plus the French alternative, without publishing either standalone Post. Native draft-language
readback checks their selected titles and Post/revision/digest tuples.

One selected occurrence enters the existing bounded preparation, including its language alternatives. Reload keeps
the stage locator, excluded chapter and source-head assertions. Mounted authority checks and explicit activation
must produce the initial release. Only then do later private body edits and draft moves establish that the frozen
release remains unchanged. Anonymous native byte reads and actual reader controls prove the French title/body,
Automatic, unchanged interface locale, exact links, and browser Back/Forward. Another member saves and resumes the
French checkpoint and follows Library Continue; its stored exact body/language remains French while English opens
without reusing that block position. The member enters from the Subject catalogue chooser and opens the chapter
from the published outline. The witness ties the selected release, placement, and body to the original anonymous
read and to the chapter reached through Library Continue.

The prepublished control retains its independent point consent/publication, original chapter, supplied catalogue
title, checkpoint, old-link-after-move and withdrawal assertions. It cannot replace the private author's activation
or language outcomes. Every required failed or unreached journal stage fails the suite. Source presence, an
illustrative fixture or a passing independent control is not acceptance of the author journey.

The fixture owns one native/Auth stack and resource cleanup. No additional seed, publisher, stack or permission
bootstrap replaces a mounted body-publication result. Record source revision, actual journals and reached failures
separately from source integration and promotion. Current source exercises the parity floor from read-only
`../rezics` at `95167ceab7173dc1c5fb0ee70568c5c95f1dba8d`; frozen multi-language selection and stable exact links are
improvement claims only after the corresponding native/browser stages execute successfully.

## Interactive Book publication and recovery

The [Gamebook cases](manuscript-journey.host.test.ts) share the Studio manuscript owner and its
disposable Auth, Website and Kernel stack. The [Book sign-in fixture](book-stack.ts) serves the
registered Website callback and Auth issuer over HTTPS inside the private browser. Follow both
hops there. A server-side Playwright request would leave that browser's network. The
[interruption](gamebook-interruption.ts) discards the response to a real save after reading
the committed page at the browser boundary.

From `apps/web`, select the candidate through the managed Web host lane.

```sh
NATIVE_WEB_BUNDLED_CLIENT=prebuild bun scripts/check.ts --host --test-name-pattern '^Gamebook V1 ' tests/native/manuscript-journey.host.test.ts
```

In the [private trial](gamebook-author.ts) the writer creates a destination from a choice, follows
both paths, breaks a condition and jumps from the failed replay to the exact control. Saving
the repair leaves the first placement alone. Reviewing it pins the repaired rule on the new
outline and keeps the second placement intact. The trial makes no public reading or progress request.

The [bilingual pilot](gamebook-pilot.ts) starts with a new Studio Book. Author commands place thirty
manuscripts, including two placements of the same register in each language. Studio reviews and
publishes the first edition. [Two devices](gamebook-devices.ts) exercise a trial, real login, an
interrupted write, free reading, an account bookmark into an unreached ending, a diverging
translation, a corrected edition, a stale writer,
deletion and account replacement. The [disclosure case](gamebook-disclosure.ts) withdraws a reused
Post after closing the tab during an interrupted save.

The [timetable](gamebook-scale.ts) publishes the same crossing with 16 and 1,000 chapters.
Record browser navigation to the first choice and recovery with 1,025 visits in the edition,
including 128 on the current path. A missing Atlas hint uses the same origin as play. The
`Gamebook costs` receipt counts Gamebook requests and response bytes separately from the document
and total transfer. Compare those numbers with Kernel outline, body, save and hint requests from the
same visits. Clear the browser cache before both editions. Use a 390 px phone viewport, 40 ms of
latency, 10 Mbit/s down and 2 Mbit/s up. It also records wall time for 20 deliberate transitions in each edition, in
milliseconds. Interpret these as observations on the chosen host, with its current contention.

## Book catalogue discovery and shelves

Run [W36](./book-catalogue-journey.host.test.ts) with the [independent host command](../../../../docs/areas/web/walk-evidence.md#independent-host-suites).
The [fixture](./book-catalogue-journey-fixture.ts) expects two Books with the same title and their Series
on the first grouped Search page. A separate Edition query must find the selected Work’s linked Edition.
In the browser, verify both public author links, the selected reader and each shelf by type. Confirm the
private status change with a separate Library read.
[ISBN return](./book-isbn-return.ts) and [anonymous and second-reader access](./book-shelf-return.ts)
exercise separate boundaries.

Keep the cold Search and browser outcomes separate. The execution checkout writes both to
`.temp/book-catalogue-journey/verdicts.json`. Retain the revision, inputs, host receipt, reached
steps and limits in the [private journal](../../../../docs/development/checks/evidence.md#evidence-and-repair)
indexed by the primary checkout’s `.temp/verification/README.md`.
[Web release qualification](../../../../docs/development/verification.md#web-release-qualification)
requires its own evidence.

Run the first signed-in Book shelf visit from the repository root on the selected candidate.

```sh
bun apps/web/scripts/check.ts --host tests/native/book-shelf-boundary.host.test.ts
```

This selection seeds one Book in a Series. Alice returns from Auth to `/en/books`, opens Catalogue,
and follows the Book shelf link. Check the planned row against her native sorted shelf read. The private JSON at
`.temp/book-shelf-boundary/evidence.json` on the execution host records the shelf document and any observed
server-function statuses, browser session evidence, and the corresponding native Kernel reads. A failed shelf
assertion also records bounded browser and Worker diagnostics.

Use the second selection to check the sign-in return to the Book shelf after Alice’s visit and an anonymous read.

```sh
bun apps/web/scripts/check.ts --host tests/native/book-shelf-boundary.host.test.ts \
  '--test-name-pattern=^Bob signs in from the typed Book shelf and sees only his own saved Book$'
```

This selection uses the real Auth return and the same final shelf assertions as the full journey. The stage log
records the mounted request's exact query, observed actor and returned Book row, including on assertion failure.
