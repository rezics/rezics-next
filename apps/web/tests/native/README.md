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
  Desktop also opens Contents and verifies that the active chapter link excludes the private position.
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

Each original Profile document must return `no-store` and receive at least one same-origin server function
Fetch or XHR response with `no-store`. The persistent locale cookie must match all three localized addresses.
Its expiry must advance on entry to the named view and again on entry to the public Collection. The observer
allows one second after each cookie sample before opening the next document so same-value renewals are
distinguishable at whole-second precision. It never writes cookies or delays Back.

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
Each return must also complete a fresh `200` server function read for the handle with `no-store`.
An empty request log cannot establish that the restored page checked the current publication.
The withdrawn named view must reach the exact [unavailable-view fallback](../../src/accounts/public-profile/page-read.ts)
with `?viewUnavailable=1`. Back to the original overview must retain its bare Profile address.
A confirmed stale presentation remains a failure even if a policy control is missing. A cold return, a missing
event, a different document or missing cache or cookie evidence leaves the BFCache question open. The case
records this as `INCONCLUSIVE` and exits nonzero. Each Back captures Chromium's `Page.backForwardCacheNotUsed` reasons
alongside navigation timing's `notRestoredReasons` when supplied, including across a server redirect.
Retain event-time markup as a diagnostic and use the rendered or actionable state to establish exposure. Keep
this receipt separate from cold Back evidence.

## Shared return sample

Use two independent readers. B opens a noninitial list with three distinguishable rows,
a next cursor and a filter where available. Record the middle identity, its immediate
neighbors, the filter, cursor and document identity. Open the middle row in the same tab.
A withdraws just that association. Confirm a new B read excludes it. Hold the next response
while B goes Back. The old row and offered cursor must stay unavailable. Release the fresh
response. Prefer the surviving next member, then the previous member, then the owning section.
Repeat with a fresh row still present, an empty list, a refused cursor and an intervening focus
change. A failed read must not assert that a member disappeared.

| Surface | Source sample | Distinguishing observation |
| --- | --- | --- |
| Profile overview and named Collections | [Mounted case](../public-account-collection-windows.test.tsx) | Use page one on the overview. Withdraw the entire listing separately. A direct public Collection remains independent. |
| Game and Book Zone lists | [Shared list case](../zone-book-page.test.tsx) | Change another list containing the same member. Only the original section can supply a neighbor. A direct address without the history hint falls back to that section. |
| Editions | [Visitor case](./books-zone-catalogue.host.test.ts) | Distinguish the illustrated and paperback IDs even when titles match. Resume an ordinary Work separately after a locale change. |

For each surface record the revision and the outcome separately at each layer. Keep missing observations open.

| Layer | Evidence needed |
| --- | --- |
| Source | Owners, fixture and state transitions under review |
| Mounted | Held response, absence of old actions, final focus and current links at narrow and wide widths |
| Device | Browser and build, document identity, trusted transition and observed physical Back on B while A changes the listing |
| Service | Deployed revision, withdrawal acknowledgement, first excluded read, continuation result and elapsed time |

A synthetic transition cannot demonstrate browser eligibility. A reload cannot demonstrate
a restored profile. Keep the [release-specific work](../../../../docs/development/tasks/qualification.md) separate.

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

The [W38 journey](./knowledge-journey.host.test.ts) uses the [native fixture](./knowledge-journey-fixture.ts)
with the first-public Search gate closed. It checks that general Subject search is denied. Alice
publishes one saved revision from a nested private notebook. An anonymous visitor opens the exact
publication from the public Character overview, signs in as Bob and returns to the same Subject.
Bob copies the selected publication into his own notebook after Alice edits her private draft.
Kernel reads check the copy's provenance and public responses exclude the private parent, sibling
and other revisions.

The [discovery helper](./knowledge-journey-discovery.ts) holds the effects checkpoint for the
document's partition in the isolated database. A continuation issued before withdrawal and an
already displayed link must both hide the withdrawn document while the old association is still
indexed. The helper checks that the withdrawal reaches Search after it releases the checkpoint.
Alice then trashes a second published document and restores it. Its private head returns and the
Subject stays empty.

The controller can run the journey after integration.

```
bun apps/web/scripts/check.ts --host tests/native/knowledge-journey.host.test.ts
```

Native/browser execution is controller-owned. This fixture does not establish full Knowledge
lifecycle acceptance, all-locale/theme visual quality, main promotion or release.

## Publication scenarios

Use the [first-public-scope command](../../../../docs/areas/web.capabilities.md#first-public-scope-walk).
The [host entry](./web-publication-outcomes.host.test.ts) binds the native driver and imports the
[served outcomes](../../../../specs/web-publication-outcomes.test.ts). Each case provisions the
[fixture](../../../../specs/fixtures/web-publication.json) in its own stack, waits for `settle()`
and closes the driver after the case.

The [driver controls](./web-publication-driver.host.test.ts) check native fixture data, denial under
a Realm ban, origin changes and repeated close. The
[interruption controls](./web-publication-interrupt.host.test.ts) check outage, delayed projection
and recovery. The [Subject fixture](./web-publication-subjects.ts) verifies the accepted competing
date and the unchanged public selection before the served case checks disclosure.

The [driver contract](../../../../specs/web-publication-driver.ts) requires independent Kernel search
results and facets for the served query. Alice must be able to read her private data before withdrawal.
After withdrawal, the same valid session must be denied access. The Realm ban tests a separate grant.

[Record the revision and first failure](../../../../docs/development/checks/evidence.md#evidence-and-repair).
If provisioning or `settle()` fails, record the shared setup failure once and mark the dependent
served assertions as unreached. A missing driver operation also leaves its dependent assertions unreached.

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

[Configured Books](./books-zone-catalogue.host.test.ts) gives an independent visitor a source grant in its
private test stack. It opts the new database clone into [incremental catalogue withdrawal](../../../../services/kernel/src/semantic/docs/baseline-serving.md#incremental-catalogue-withdrawal-on-a-new-store)
before the first statement or publication. The worker enrolls Book length, genre and keyword properties with
the original subscription and ACK protocols. Probe the old cursor and the first window immediately after
each hide. Both targets have no incoming references. Wait for the same publication's rank retirement,
target receipt and home ACK before requiring a fresh list. Compare the filtered Work return and the
separate Traditional Chinese Edition list with the visitor's native rows. The [single-list case](./zone-single-list-return.host.test.ts)
checks both browser Back and the page link on a mounted Collection.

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
