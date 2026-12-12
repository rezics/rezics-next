# REZICS continuous improvement queue

The Supermanager and module owners rank work by user impact, reproducible evidence, dependencies and verification cost.
Use the [task index](tasks/README.md) for new assignments. Prioritize first-public correctness, accessibility and
recovery. [Public scope](../scope.md) governs release and activation.

Confirm the gap on current `dev` and claim a disjoint write boundary. Land coherent increments through the
[delivery workflow](delivery.md#direct-source-integration). Close a row with published source and matching acceptance.
Record dependencies that need an owner decision. Keep chat, worktree and check identities in the local owner record.
Coordinate any overlap with the standing Performance owner before changing its boundary.

## Active and ready increments

### CI-MOD-01 · Board signal disposition · verified

Community and Moderation owns the [Content signal](../../services/kernel/src/content/publication-frequency.md) and its
Web queue. The review command, pending/history controls and generated contracts are on `dev` at `7717c80e2b4b`.
Six focused Web cases passed. The mounted HTTP case passed 47 assertions for precise disposition, replay and
revoked authority. Public Storybook at `41e3a62d8248` passed eight desktop and phone cases with no accessibility
violations. The physical keyboard and touch journeys preserved the receipt and queue destination.

### CI-MOD-02 · Open the exact Catalogue report · verified

Community and Moderation published the Workbench-to-Catalogue link and exact report read in `41e3a62d8248`.
Nineteen focused Web cases passed, covering exact identity, refresh, return and hidden Subject refusal.
The landmark fix `dc06c23f64dc` passed ten focused Catalogue cases. The
[routed Storybook](https://storybook.rezics.com/?path=/story/pages-moderation-catalogue-workbench--queue)
passed built-in interaction and an independent keyboard and touch replay at 1280 and 390 pixels on the same
public artifact. The exact case, captured queue, Back and Forward were exercised with synthetic responses.
Both viewports exposed one AppShell main landmark and axe reported zero violations.

### CI-MOD-03 · Report an exact public Account profile · verified

Content and Moderation owns the ordinary profile report journey. Accounts and Access own the exact profile
evidence and reviewer authority. Accept an eligible reporter's receipt, a scoped human review of the same case,
withdrawal, and refusal without exposing private profile or suspension information. Profile contributions retain
their individual report targets. Focused Web coverage passed 27 cases and 541 assertions. The unified producer
`94cc9b66c0b6` emitted the official artifacts with the installed Collection contract preserved. The corrected
Account-only run B `mx6woqmc-530be469` passed 124 assertions through the mounted Auth and Kernel entry points.
Origin `ddddde6e5d2c` includes the native Account journey and the generated contracts. The
[public story](https://storybook.rezics.com/?path=/story/pages-accounts-public-profile--report-profile)
at `0b4af9e08e522` passed built-in play and separate physical keyboard and touch replays at 1280 and
390 pixels. The fixture asserts one report, the exact Account and profile version, and a private read of the
same receipt. Each manual replay opened that exact receipt, exposed one main landmark and had zero axe violations.
[Public Storybook build](https://github.com/rezics/rezics-next/actions/runs/47018818061)

### CI-MOD-04 · Observe six Board publications across a minute boundary · verified in shadow

The native aligned baseline `fcef06dde64f3` passed 73 assertions on B `mx6xi2m9-151f068d`. Six committed first
publications across two UTC minutes in 24 seconds produced no aligned signal. The same-minute 25-second group
produced one. The sparse and exact 60-second controls stayed below the rule.

The durable event-time shadow on `e00011a9f345` passed eight native tests and 310 assertions on B
`mx706zt7-c8408fcf`. It retained the exact cross-minute anchor, settled while idle, and covered out-of-order delivery,
replay, withdrawal, microsecond boundaries, and explicit incomplete coverage. Real Account deletion closed admission
while a prior permit was in flight. Content acknowledgement waited for the Board state and its Account locator to be
removed, and stale replay could not recreate them. The existing Board queue, human review and classifier kept their
existing entry points. Official Content schema and client declarations came from A `mx6z1qd6-ff873ac1`.
[Content owner contract](../../services/kernel/src/content/publication-frequency.md#event-time-shadow-comparison)

### W32 · Follow a scoped Post report through decision and appeal · verified

The [native Post case](../../apps/web/tests/native/native-moderation.host.test.ts) matches the reporter's
form, Website response, receipt link and native report ID. `290d54e438daf` bound the preview fixture key.
`80b13f958398c` covered staff admission and cross-Realm refusal. The scoped Realm case passed on
`d961896271e95`. The Post stopped when its author could no longer open the private decision after takedown.
`443f7f94e5187` restored that link without exposing the withdrawn Post.

On `03593dab772de` the Post case reached the exact report, receipt, out-of-scope refusal, decision,
private notice and first appeal (HTTP 201). The second form timed out before proving duplicate refusal.
`69dc046b28030` prepares both drafts before either conflicts and uses the current workbench link.

The native Post case passed on `04bbaa4d9fbf1` with the production Web bundle. The first prepared appeal
returned 201. The second returned 409 and left the same pending appeal. The wrong publication place and
self-review were refused. An independent authorized reviewer reversed the decision, the original Post
became readable again and the resolved appeal left the active queue. The reporter's final receipt matched
the original report and kept the private decision and appeal statements hidden.

That case restored a published Post. Subsequent changes in `8455a66801ef3` and `885a9cd011ffe` preserve the
prior visibility and independent holds for a whole Post or Thread. Their draft, protected and overlapping
decision paths have source review only.

### CI-READ-01 · Exact quotation return · verified

Phone touch and desktop keyboard passed the second of two identical phrases across chapters on published
Storybook. The original mobile Auth helper waited for a button outside the reader. Fixture fix `c1a7f3bc3e1b`
waits on the authenticated reader. Host B `mx6wb1zd-ae1b88cf` then passed the production Worker and ordinary
signed-in Book route with 22 assertions. Phone touch selected the second range in the paragraph, and keyboard
return from another chapter restored the exact original range and focus. The controller verified source,
remote cleanup, transport reaping and frozen worktree removal.

### CI-ACCOUNT-01 · Find the data portability contact without signing in · installed verified, deployment open

Accounts/Auth owns the first-public contact defined by the [account contract](../accounts.md).
Source `e317a8442ee8` added the public Website footer and an anonymous Auth page that uses the same configured
contact as deletion review. Nine focused cases passed and all eight locales were reviewed. Auth follow-up
`337f41985226d` adds links from ordinary Auth Home and Login. Managed A `mx6y6rrb-4a90bf12` passed 32 HTTP
assertions for valid, absent and invalid bindings. A `mx6ysndr-792e4079` passed 84 browser assertions for the
ordinary Auth entries, exact contact parity with deletion review and access after account deletion and session
removal. Auth fixture repair `d1b39c5eeb86` stopped the prior configured Worker before the ordinary mailto case.
A `mx735oms-52858b94` passed three cases and 65 assertions in one process. The installed Website and Auth
witness `bae7c3d96efc` passed 23 assertions on A `mx73mls9-07f29ab9`. A fresh anonymous browser activated the
ordinary Website footer, observed the Website's 303 to Auth without a session cookie, and reached Auth's 200 contact
page. It found the exact configured link and, with the binding absent, the unavailable state without a link.
The source and full check cleanup were verified. A reachable deployment and an operating production contact
remain separate acceptance boundaries.

### 18C · Distinguish a private account profile from a dependency failure · P1

The anonymous Private Activity story showed unavailable Discussion and Lists even with activity hidden.
Web published `a1f3d10213b47` to omit Subject sections for an account-only response and to use that shape in
the story. Ten focused cases and the public `8dae224378d7` browser readbacks passed at 1280 and 390 pixels.
Intentional suppression showed neither activity nor Retry. A linked-Subject 503 still offered Retry. The ordinary
visitor preview used a public biography and Collection while the owner remained signed in, without showing
private follower counts or Collections. BrowserOS on `e990c66744c3` observed the Settings fixture's switch-only
play leave its activity choices unsaved. The installed owner-to-visitor witness needs the explicit save and a
fresh read of the same anonymous Profile Collections address after Back. A listing change should hide the
profile row while the same public member link still works. A Collection privacy change has its own current
member readback. [Discovery and existing-link acceptance](../research/collection-occurrence-sharing-codex.md#bookwyrm--discovery-and-an-existing-link)
[Published Storybook](https://github.com/rezics/rezics-next/actions/runs/47020915572)

The revised public Settings fixture passed the explicit save and readback at 1280 and 390 pixels.
Source `26819a5889259` places the installed listing witness before unrelated organization checks. The
managed run reached three browser sign-ins and exited 137 at its 8 GiB limit, with no Back verdict.
`24ea4b44c4cb3` publishes the isolated case with the necessary owner and anonymous contexts. B `mx77ohpq-3e02c905`
on `86133bee9fb7` saved the owner's profile, seeded the public Collections and opened the named profile URL with
HTTP 200 in an independent anonymous context. The witness waited for the profile name as the page heading and
stopped before Back, cursor withdrawal or direct reopening. `f57695b3feac` now checks the named Collections
heading and the link to the exact public profile, and retains those downstream checks for the next run.
A replay on B `mx78w03h-1e68d9f5` again confirmed the exact URL and HTTP 200. It did not find the expected
Collections heading. Web owns the current projection and landmark diagnosis. The cold Back and old-cursor
checks remain open.
A separate source review found no Profile-listing reread on persisted pageshow. Chrome history restoration via
BFCache has a distinct witness requirement. [Browser restoration behavior](https://web.dev/articles/bfcache#update_stale_or_sensitive_data_after_bfcache_restore)

B `mx79bun6-1c7925cd` passed the anonymous Profile overview, including the exact visible Collection row,
description and direct link. The named Collections page returned HTTP 200 at the exact address but did not
show the expected heading. No persisted return was observed. Web owns the named page diagnosis and published
the projection and document observation in `7f1118243768` for the next independent replay.

Cold B `mx7a0lnw-9dbbc4d2` on `7f1118243768` returned the current anonymous identity, public Collections
admission, the exact Collection and Next in a 24-row BASIC window. The native named pages:read had no read
issues. The associated Website response was 200 with an Account retry state in SSR and after hydration.
Both BFF pages:read observations returned 200. Profile Web is tracing the named rendering boundary before
running either Back case again.

`8236b4913e9c` binds the independently read named view to the exact canonical Account. B
`mx7atjc7-8a43ec34` passed the cold 18C case with 35 assertions. The named view opened, the original Next cursor
was exercised, Back after the owner's change withheld that listing, and the separately public Collection still
opened at its original URL. Its journal and cleanup were verified. Profile Web owns the separate persisted Back
witness on the published fix.

Host B `mx7b7lnv-97d82378` on published `1d45f4fb59e8` opened both anonymous views and the exact cursor before
withdrawal. Back made two new documents. The named view redirected to the overview, which hid the former row and
Next. The original public Collection URL still returned HTTP 200. Chromium reported no-store on the overview and
on a script-initiated network response. The returned journal and cleanup were verified. The cold-return result
passed those observations. The persisted-document case was inconclusive because Chromium restored neither original
document. Profile Web owns the remaining persisted Back witness.

The [prebuilt browser case](../../apps/web/tests/native/README.md#persisted-back-observation) on
`3d0cbc0de7b65` completed 40 assertions on A. None of the three documents loaded Vite or opened a WebSocket.
Back produced new documents again, with a 302 followed by a 200 for the named view and a 200 for the overview.
The withdrawn row and Next were absent. The original public Collection still opened with HTTP 200. Both
trusted `pageshow` events had `persisted === false`, so the case exited nonzero and remains **inconclusive**.
Chromium reported no-store for the document and a script request, no browsing instance swap and cookie
modification. The locale cookie expiry advanced on both navigations. Its causal role is unproven.

The prebuilt case repeated both cold returns with the same exclusions on `04bbaa4d9fbf1` and on
`ffbda5cd21cc2` (managed B `mxkjt6fz-58cd0094`). Each trusted
`pageshow` had `persisted === false` and a different document identity. Neither view showed the withdrawn
listing, description or Next. The separately public Collection returned 200. Restored-document privacy
remains **inconclusive**.

Profile Web can repeat the native check when a supported internal environment can restore the original
documents with the existing cookie, network and cache policies. The [mounted route checks](../../apps/web/tests/public-account-collection-windows.test.tsx)
passed all four cases on `806a3a9f1763e`, including withdrawal, late responses and retry under simulated
transitions. They cannot establish browser eligibility or first-frame privacy.

### BD · Browse and return in Books · P1

The [Books inventory](../book-discovery.md#capability-inventory) separates the starter, saved
configuration and visitor route. Composition passed 126 cases across 29 files. Eight synthetic
readership cases passed on `2ca33dc73ffbd`. No live collection or public readership order is enabled.
On `f0313bd59b44e` the editor's native configuration, conflict and disclosure case passed.
That result covers configuration, independent of the reader's published page.

The initial Kernel group on `36a6a4fd9887a` passed six of ten files. Four stopped at the Search
fixture gate, language selection, Collection accounting and a short review batch. `1a270b57b8da9`
includes the repairs, exact serial starts, a positive Edition case and sparse review preparation.
The [Web cases](../../apps/web/tests/zone-book-page.test.tsx) now cover chart evidence, individual
filter removal and persisted return. `66b5e74a987e6` drops an expired opening cursor from new return
links. The combined client and OpenAPI in `349aee5ff3812` include selection and classification fields.

On `9907c8ea50720`, the [configured Books case](../../apps/web/tests/native/books-zone-catalogue.host.test.ts)
passed in 60.655 seconds. The owner saved a private Zone. Anonymous access returned 404 and the owner
without source admission received 403. Once the two Books reached the current type publication, the admitted owner opened Works. At 390 × 844, a shared keyword
returned both Books and adding the genre narrowed the list to one. The page matched both native selections.
An out-of-scope Subject was refused. The selected Book opened in a second tab with its canonical Subject
address. The owner returned to the filtered list with focus on the same Book, reloaded and cleared the
filters to recover both rows.

The owner result predates the shared filter and spillover handling in `f39978693156b`.
The independent visitor case on `ffbda5cd21cc2` stopped at a one-row slot. Its nine candidate keys
cannot cover five checks for each of two works. The [bounded window case](../../services/kernel/test/zones/book-window.test.ts)
confirms this read charges the lookahead and never treats a partial publication as complete.

On `806a3a9f1763e`, three works with two displayed rows reached the first admitted read. It returned
`503 index_not_ready` before the visitor could choose a keyword. The [cold Search case](../../services/kernel/test/search/zone-book-window.test.ts)
reproduced a missing hit template on a fresh OpenSearch prefix. The Books reader now uses Search's
installation state and charges template writes and readbacks to its own slot. The case passed on
`5484afd95b7f3`, including repeat use, failed installation and loss of a stored script.

Managed B `mxkl94d3-f7f1d93d` on `5484afd95b7f3` reached the independent visitor's filtered
Works page. After a moderator hid the opened work it left the Book rank and its Zone address returned 404.
The filtered reread stopped at the opening population check. A local reproduction on migrated PostgreSQL
and OpenSearch found one unacknowledged privacy position for the hidden work.

On `e8357fac0881a`, the [complete NAME window](../../services/kernel/src/search/zone-book-window.ts)
checks the same bounded [withdrawal proof](../../services/kernel/src/semantic/public-filter-terminal-population.ts)
at opening and final use. It requires a single matching visibility command, unchanged native coverage,
a settled visible writer on the same physical generation and absence from the exhausted rank and native hits.
The read leaves the catalogue acknowledgement unchanged. The [local case](../../services/kernel/test/zones/book-withdrawal.test.ts)
also refused a second outstanding withdrawal and a stale continuation.

Managed B `mxkmodjz-96c49208` on that revision passed the independent visitor case in 47.376 seconds
with 39 assertions. The visitor returned from the withdrawn work to both surviving works, with the
shared keyword selected and focus on the Works section. The withdrawn title, link and genre shortcut
stayed absent after following the old continuation. The original Book address returned 404 without the title.

The [native starter case](../../services/kernel/test/zones/book-page.test.ts) reads the home page,
filters seven works to five and opens the actual Edition. The pinned saved union must contain a
complete Edition type disjunct. Only one exhausted NAME page qualifies. The active release, native
rank, original IDs, current disclosure and exact summaries must agree through the final read.
[Withdrawal coverage](../../services/kernel/test/zones/book-withdrawal.test.ts) keeps Editions closed
on a dirty home even when the separately proven Books page may return the surviving works.
The ordered slot and public discovery allowances are unchanged.

### CI-GROWTH-01 · Open Check-in for the current Space · verified

Published `0bd78e2e504f` opens the standalone Check-in page from the joined Space's existing More menu and
selects the exact Space without paging or writing attendance. Fifteen focused Web cases passed 130 assertions for
the current member, account replacement, membership loss and Global-only XP admission. Space attendance worked
while Space XP and history stayed withheld. The published Storybook follows the exact Check-in address but does
not exercise the Space More menu. Progression and Realm Web own the mounted witness from that menu. The current
member enters the selected Space without a write, then records one attendance command for the exact Space.
With a Global-only grant the Space controls send no XP or history request.
Source `87a9a4c19da5e` adds the named installed More-menu case and checks Space XP exposure before
requesting any Space XP data. On `0660715f9d290`, managed B `mx76dgb5-669e5218` passed that named
case. The ordinary member opened Check-in from the exact Space with no attendance write, then
made one exact Space write after clicking. A Global-only member received native 403 for the Space
XP and history controls, and the mounted visit sent neither request. The sibling Book case failed
separately. Source and cleanup were verified.
[Check-in owner contract](../../services/kernel/src/incentive/README.md#global-and-space-check-in)

### CI-VERIFY-01 · Hosted Book browser admission · verified

Supermanager owns the check-runner repair. Fix `0cecd49aa6ba` is published with 54 focused tests passed. Host B
`mx6sk93m-e361d3fb` verified 51,655 prepared files and settled cleanup. Host A `mx6t32em-88f9e440` verified
51,657 prepared files and settled cleanup. B `mx6v86i7-d85806dd` verified 51,692 files, built the production
Web Worker and ran the three selected Playwright fixtures. Source, remote cleanup and transport reaping verified.
The product cases have independent remaining conditions in CI-BOOK-01, CI-READ-01 and CI-STUDIO-02.

### CI-INFRA-01 · Bound native check snapshot history · verified

The coordinator owns the Git transfer path. A side branch merged into `dev` caused the same candidate to
pack 51,246 commits even though its development merge base was unchanged. On that exact candidate and
development revision, the bounded pack reduced the measured size from 248,800,118 to 70,274,761 bytes.
The isolated restore retained both tips, their unique merge base and the affected diff. The synthetic
regression also preserves a nonempty affected diff. Older candidate restore scripts retain the legacy
pack format. Managed B `mx6xi2m9-151f068d` staged a 70,343,828-byte bounded pack in 12.122 seconds, then ran
the native fixture and verified source, remote cleanup, transport reaping and frozen-worktree removal.

### CI-WEB-03 · Production Studio offline packaging · verified

The Studio owner published the isolated asset bundle in `3cc423b4f13d`. Host A `mx6twhgi-c7060138` passed the
production client and SSR build and started the packaged Web Worker. The Studio offline browser journey
remains open with CI-STUDIO-02.

### CI-AUTH-01 · Auth Worker startup · verified

Fix `648e29572b5f` passed the resolver regression and served local `/login` with HTTP 200.
Host B `mx6urq0a-21f82a7d` built the production Web Worker and started the Auth app in all three fixtures.
After both hosts received the pinned Chromium, B `mx6v86i7-d85806dd` completed real Hosted Book and Studio sign-ins.
The Reader case completed the 303 callback and reached its saved mobile destination.

### COLD-SETTINGS-RETURN · Reopen the intended Settings control after sign-in · verified

Web published `24255589df88` to retain the recognized Settings fragment from a cold document visit. B
`mx78w03h-1e68d9f5` on `6f20857da8e4` passed the named native case. A visitor opened the exact French
Notifications address, completed ordinary Website sign-in and received a 303 to the same locale, query and
fragment. Before admission there were zero private preference reads. The hydrated Notifications panel
focused the Reply switch.

### CI-BOOK-01 · Recover from a stale private Book preparation · verified

Studio published the activation fix and mounted witness in `1f57ab29d1b25`. Host A `mx6wz43g-70adf611` passed
three native HTTP tests with 86 assertions. The mounted run `mx6ycas5-e1300b99` used the existing Studio and
Books routes. It observed one stale POST returning 412, an absent publication, an anonymous 404, exact
reselection and deliberate publication. The anonymous reader opened the exact English and French chapters
from the frozen contents and saw no later private edit. The mounted file ended at the Library selector before
Bob could save and resume the book. The published witness targets the ordinary Overview's Library landmark.
`39d3ec0e1626c` waits for Book's visible localized Planned status after the deliberate save. Managed A
`mx74gel4-94b3ac5c` passed the complete installed case with 162 assertions on that exact source. The stale
stage returned 412 and left the public pointer empty. Alice reviewed the exact chapters again and published
the fresh stage. An anonymous reader opened the frozen English and French chapters. Bob saved that Book to
Planned, the native reads showed Bob's entry and withheld it from Alice, and Library Continue restored the
same frozen French chapter and reading checkpoint. Source and cleanup were verified.

### STUDIO-BOOK-CATALOGUE-BIND · Find a newly linked Book through its public Subject · verified

Studio and Content published conditional catalogue binding in `9d30d099fde8`. The focused Web controller
passed 14 assertions on exact draft targets and retry identity. Qualification starts with an
unlinked private Book and binds a public Subject from another home through Studio's ordinary Subject search.
An anonymous Subject visit must omit the Book until activation. After the author explicitly publishes one
selected chapter, the same anonymous Subject must lead to the exact release, occurrence and body digest.
Studio and Content retain the stale write and post-publication rejection checks.
The [installed case](../../apps/web/tests/native/hosted-book-journey.host.test.ts) landed in `97b57849d854`.
Managed A `mx75q959-98c6921e` passed the direct Content regression with 28 assertions. It verified the
opening's exact revision, replay, both publication boundaries and refusal on a reply. The cross-home
anonymous browser journey remains open. B `mx76dgb5-669e5218` reached the exact Subject selection
and save click, then timed out before the generic saved message. That invocation did not establish
the revision receipt, anonymous read or activation. Studio owns the exact mounted write diagnosis.
`a1abea484320` preserves an existing Text opening through the same exact revision precondition when saving
Subjects. The focused Web adapter passed five tests and 55 assertions, including replay and body preservation.
Managed B `mx77ohpq-3e02c905` on `86133bee9fb7` passed the named Book case. It observed the exact conditional
Studio save with native 200, anonymous absence before activation, and the exact release, occurrence, revision,
digest and chapter after activation. Source and teardown were verified. The independent Profile case in the same
invocation failed before its history step.

### W38 · Reopen, share and withdraw an exact Knowledge revision · verified

Knowledge Web published the reopened editor disclosure in `ff74974c5b9a` and the export witness in
`9e6d171224a6`. Focused publication, public read and wire checks passed 17 cases with 186 assertions. The
owner keeps private R2 in the editor while the current disclosure names the exact public R1. The installed
witness follows that same link anonymously, compares the downloaded export with the native bytes and digests,
and verifies refusal from the open page and a fresh visit after withdrawal. A `mx70ds3k-86929c97` reached
the anonymous native export and browser download event. Fixture fix `3d5c20d2ae6ac` reads the remote browser
download as a stream, verified in a separate Chromium transport control. The first corrected managed run
was interrupted by host pressure before the browser opened. A second production prebuild on A
`mx71ves3-21e317cf` also exited 124 before browser startup with the Rolldown and Rayon pools reduced to
two each. B `mx72eopg-527d4e1d` built and started the production Worker. The anonymous pinned revision
download matched the native bytes and digests before private R2. The test then reached the real issuer's
`/login` UI while its Reuse witness expected the `/signin` submission endpoint. The corrected fixture
checks the exact issuer origin and `/login` page. B `mx73h9hi-bfafb33f` completed the genuine Reuse sign-in,
returned Bob to the same pinned public R1 and verified its disclosed body. It then stopped because Bob's
private-route visit did not show either expected refusal message. Earlier native private reads denied Bob.
The retained accessibility snapshot showed the lifecycle missing alert and withheld the private fixture text.
`4d9e61332845` asserts that alert at the exact private address and requires the editor and private text to be
absent. On that source, B `mx74jjfp-7f40bfd7` verified the private denial, the exact disclosed R1 after private
R2, both export comparisons and reuse. After withdrawal, the open reader displayed the unavailable notice and
removed the old content and transfer controls. The old witness expected the fresh-route not-found message in
the retained tab. `9950ab3e533d` checks the open tab's unavailable notice and removal, with no new download.
The native export 404 and a fresh visit to the same address remain separate checks in the pending verdict.
A `mx758ar0-57ab7121` stopped before any browser assertion when sustained memory pressure interrupted Web
prebuild. B built the same production inputs for QA and Studio. The supported runner keeps that bundle within
its original invocation, so the corrected W38 and Book cases use one new prebuild on B under the existing
resource guards.
B `mx75wuhj-c1822aa4` built the corrected pin and reached the browser. The second private notebook
was created. Its seed document click timed out on the short acknowledgement assertion before the copy
and withdrawal steps. Knowledge owns distinguishing the native create response and exact outline read
from the rendered acknowledgement. Prior named evidence remains separate.
`edbc7c366bfa` waits for an active lifecycle before the new document's shared head read. The earlier
stuck state was reproduced in a controlled mount. Seven focused checks passed with 105 assertions,
and the native case now retains the exact create, lifecycle, head and outline observations.
Managed B `mx76tiql-ebac8d55` passed the complete W38 case at `c42a2c5ef7dc`. Both exact anonymous
exports matched the public R1 bytes and digests, including after private R2. Reuse opened the same revision.
After withdrawal, the open reader removed the body and transfer actions and started no download. The exact
native export returned 404 and a fresh visit to the same address withheld the content. Source and cleanup
were verified.
[Knowledge publication and withdrawal acceptance](../knowledge-workspaces-acceptance.md)

### CI-STUDIO-02 · Bound offline preparation transfer · verified

The prior production service worker precached 23 resources totaling 8.12 MB uncompressed. Eight locale emoji
datasets accounted for 6.26 MB. Studio published the smaller required locale set, preparation status, and retry
control in `6b6ad1bab97b`. Fix `fc2c52374852` separates the active offline shell and candidate update status.
A focused Chromium fixture checked the older worker's scoped activation and exact cache entries, then reopened
the encrypted draft through the unchanged bookmark while an update was held and again after HTTP 503. Retry
activated the replacement and the same draft reopened offline. A fresh profile showed first-install failure
and Retry without the bookmark. Explicit grant denial removed the link and fenced a previous bookmark's unlock.
[Scoped worker and candidate acceptance](../research/studio-offline-preparation-recovery-codex.md#falsifiable-phone-acceptance-for-the-existing-verifier)

Host B `mx6v86i7-d85806dd` proved grant, sign-in and exact saved body on the earlier source, then waited for
the device unlock control before going offline.
Fixture fix `8a2eac60e16a8` explicitly drives browser connectivity. On `e2ffe1946a48e` the mounted
phone case recorded nine resources and 2,612,580 bytes. The existing encrypted draft opened during
the interrupted update. The browser stopped at the retry control after reconnecting.
`aa5004a70eaca` restores connectivity before returning focus to Studio.

The [mounted phone case](../../apps/web/tests/native/studio-device-draft.host.test.ts) passed on
`4b21e93fbd453` in a 390 × 844 Chromium viewport. The active shell used nine resources and 2,667,020
decoded bytes. Its replacement used nine resources and 2,666,980 decoded bytes. After an interrupted
download and again after HTTP 503, the original bookmark reopened the saved draft offline. Reconnection
locked the standalone editor. The original Studio tab confirmed the account grant and exact revision before
Retry. The replacement activated and the same bookmark reopened the original draft offline. First install,
conflict recovery, revocation and account isolation passed in that case. Physical devices remain a separate
[qualification](tasks/qualification.md).

The separate [attachment retry case](../../apps/web/tests/native/publish-attachment-reply.host.test.ts)
in that run stopped at an outdated status matcher. `11cc85c3fe5d6` uses the localized message and
checks the original request and reserved destination. No new result is available.

### CI-STUDIO-03 · Verify draft authority when browser connectivity is wrong · verified

Studio published `e72060caf88d8`. Its online editor asks the existing Web port for current account authority and
the exact document head even when the browser reports offline. An isolated Chromium fixture exercised a reachable
server with the false hint, a real transport cut and explicit denial. The final published controller also passed
the save fence race in isolation: an intervening native head left the working draft in conflict with zero writes.
The full connectivity fixture used earlier versions of the visit and save controller. The current mounted
connectivity and offline update journeys still need a matched verdict.
[Browser connectivity research](../research/studio-connectivity-admission-codex.md)

The 390-pixel installed witness now drives the browser hint and transport independently. It checks the actual
private Web grant and exact head while the hint reports offline, and verifies a real grant denial. Before
quarantine it tests an intact Alice bookmark against a newer locally simulated epoch and against a real Bob
sign-in with the epoch held constant. It checks the current standalone policy during a real transport cut with
the hint online, then changes only the hint and recovers the same draft with its passphrase. The existing
installed verifier owns the native run. Host B `mx759pmw-83d10455` passed the 390-pixel sign-in, exact grant
and head, protected offline editing and disabled native Save. It stopped at the first bookmark lookup, before
the standalone shell, foreign account, epoch and revocation checks. A focused Chromium replay showed that the
prior async Playwright waiter returned a false result while the worker was still installing. Cutting transport
at that point left a saved encrypted draft without a bookmark. A prepared bookmark stayed available through
a real cut, offline editing and a closed-page reopen. The revised installed witness confirms scoped activation,
mounted preparation and a saved bookmark before cutting transport. It requires the same address after the
cut and checks the exact title and body after closing the authoring page.

Host B `mx77d3dv-6b18aa9e` on `c4478cb92083` reopened the exact bookmark after the real cut and restored
the original block and first offline edit. The second edit exposed a witness input error at phone width.
The End key moved to the end of the clicked visual line. At 390 pixels, a focused Chromium replay of the
revised helper used Control+End to reach the single paragraph's text end and preserved the exact body and
block. The epoch, Bob, conflict and revocation steps need the next installed run.

B `mx78w03h-1e68d9f5` on `6f20857da8e4` passed the named 390-pixel native case. The author reopened the same
protected draft offline after closing the tab. The witness refused a newer simulated device epoch and an actual
second account with the original epoch. An intervening native save preserved its head while Studio compared the
exact base, unsent draft and latest saved version. Revoking the native grant removed both mounted editors and
made the old offline bookmark unavailable. Source and process cleanup were verified.

### CI-STUDIO-04 · Column draft navigation focus and names · verified

Studio published the focus handoff and draft names in `b2001b026ebf6` and the title/status text separator in
`df241b63378d`. Public Storybook at `80294d1fcecc` passed four Chromium replays for clean and edited Column
drafts. At 390 pixels, trusted touch closed the sheet and restored focus and the selected text range in the same
title field. At 1280 pixels, keyboard activation preserved the title, editor, selection and open rail. The draft
buttons exposed their visible title and status and retained the current-row marker. Both open-rail axe scans
reported zero violations. The focused workspace check also observed zero draft opens or saves on reselection.
[Studio writing workbench](../../apps/web/src/studio/README.md#writing-workbench)

### CI-WEB-01 · Public Collection member route split · verified

Fix `3fe518fae84f` keeps the blocking disclosure loader in the route and the member view lazy. The compiler
regression passed and the real production client completed module transforms. The later manifest failure is CI-WEB-03.

### CI-COLL-01 · Public Collection sharing context · verified

The exact share landing shows the full admitted curator note. Host B passed twelve routed Storybook cases with
the final content and heading layout, including different notes on duplicate work entries, withdrawal and
privatization. Source is published at `811677a3ba59` and its task worktree is retired.

### CI-COLL-02 · Locate the same entry in the Collection · verified

Native Library and generated artifacts landed in `da8196823922`, followed by the Web route in `496ce18ee213`.
Chromium at both widths opened the same later-page occurrence after reorder and restored keyboard or touch
focus. The ordinary native Library case B `mx6yf0ho-2f151697` passed 87 assertions for the exact later duplicate,
its new position after reorder, private and unlisted refusal, and the surviving occurrence after withdrawal.
The native witness is on `dev` at `98b0250a98bd` and its worktree is retired.

### CI-QA-01 · Operable question and answer previews · verified

The [Questions journey](../../apps/web/tests/native/first-public-community.host.test.ts) follows a question from
a Realm through Subject Questions, two distinct replies, selection, an edit and the reader's return. Eight locales
have completion messages. The membership step now opens the Joined menu or sheet to find Leave. Dismissing
the menu keeps membership intact.

On `00b71fa133a4d` the managed case passed both desktop keyboard and independent 390 × 844 phone touch
in 207.931 seconds. Two readers joined for each walk. The responder sent two replies to the exact opening.
Each selection returned 204, announced confirmation in the existing status and linked the chosen revision.
Closing the phone action sheet kept the current edit active. Each edit and its readback returned 200.
The Inbox opened the edited Post while the accepted answer still opened the distinct original revision.

Both walks returned to the same question in the original Subject window. The question link stays mounted
when the reader's controls arrive. Its title and focus outline were visible on both devices. Desktop
Shift+Tab left the link and Tab returned to it. The two completed walks matched the returned journal and
the managed run settled successfully.

### CI-QA-02 · Recover an unavailable accepted answer · verified

Board and Thread owns recovery on the exact revision and Thread routes. The independently admitted Board return
landed in `5abd53785edc`. The Thread clear flow landed in `2412d20ee6a1`. Official Client and OpenAPI in
`73ca09772018` carry the current native clear capability. Host C `mx6wv8sq-e149bf15` passed 124 HTTP and
11 schema assertions for the withdrawn selection, current audience and safe withheld row. The independently
selectable [CI-QA-02 native Web case](../../apps/web/tests/native/README.md#withdrawn-accepted-answer-recovery)
exercises the installed journey from withdrawal through author clear and replacement, including the admitted
Board return and a separate cold-link read.

B `mx784m58-564617ab` on `541e57685648` exercised the exact withdrawn revision, the original Answered Board
return, the withheld Thread row and a separate neutral cold-link read. It stopped during the combined author
reload and clear stage. The scoped witness now records the native author capability, the freshly mounted
signed-in Thread and Clear control, the exact native PUT status, and native readback separately from the live
confirmation. The mounted controls pass with admitted author data. The installed author clear and replacement
then passed on B `mx79bun6-1c7925cd` at `b64650e51ceb`. The hidden selection remained unavailable to the reader.
The author received the current clear capability, sent one browser command and observed one native PUT with
status 204. The stored selection advanced, cleared its answer and consumed the capability. A fresh reader saw
the exact replacement and retained the admitted Board return. The returned journal matched the settlement digest.
Source, remote and transport cleanup were verified.

### CI-QA-03 · Join a Realm and return to the answer from Inbox · verified

Board and Thread own the mounted journey with Realm Web and Inbox. Existing witnesses cover membership,
public posting and answer selection on separate entities. One fresh acceptance starts at the public Realm
directory and follows the same Realm, Board, Thread and reply through join, question, second-account
answer, acceptance and the existing reply notice. Edit the reply after acceptance to distinguish the
notice's exact Post from the selected revision. Exercise exact read and list return with keyboard and touch.
CI-QA-02 retains authority and recovery qualification for hidden selections.

The [scoped native Web case](../../apps/web/tests/native/README.md#realm-question-and-answer-return)
extends the CI-QA-01 entry with this mounted journey. Managed B run `mx6zrd0g-a023a9b3` confirmed desktop
membership, question and reply publication, acceptance, the reply edit, and the exact Inbox return to
the original Unread window. The case then stopped in the Answered Board segment. `5262482c4fed` makes
the witness follow the Board's bounded visible continuation and retains fixed operation labels for the exact
row and historical revision. Seven Chromium fixture cases and seven focused Board checks passed.

On `b377e7fe2c28a`, B `mx72v3gc-49eebb0d` completed the desktop walk. It read the selected historical
revision, returned to the exact reply and Answered Board row and window, and left the Realm. The phone walk
stopped during Alice's first sign-in attempt. The Auth fixture now verifies the signed-in shell and the visible
account control at the active width. The receipt records the actor and fixed sign-in operation. The full phone
journey still needs a managed witness. B `mx73zdpx-18deca26` passed both desktop Auth sessions, Realm Join
and question creation. It stopped in the combined reply stage, before answer selection. The witness now
confirms the mounted editor and exact parent for each reply, then records the native POST status, independent
Post readback, and visibility of the exact reading row as separate operations. Both receipts remain available.

B `mx759pmw-83d10455` completed the desktop walk again on `a8603f8b53ad`. On the phone both distinct
replies returned native 201 and an independent current Post read returned 200 for each. The first reply became
visible. The second never met the exact mounted row assertion. A focused mounted regression reproduced the
first reply's refresh replacing the reader while the second write was in flight. A same-visit late receipt now
requests a current page read. The focused case displays both exact rows and checks session replacement. The
next native receipt distinguishes a missing or hidden row from composer acknowledgement.

B `mx77d3dv-6b18aa9e` on `c4478cb92083` completed the desktop walk. Both replies on the phone returned native
201, separately read back as 200, and appeared in the same reader. The asker accepted the first reply, observed
the edited Post through the exact Unread Inbox return and found the Answered row with the correct Board window
and anchor in its link. The touch activation then failed to show the expected Thread heading. The receipt combined the
tap, document navigation, and Thread heading, so it cannot identify which one failed.

The witness now records the trusted input, exact Thread document request and status, and first scoped
Thread landmark separately. It waits for the exact URL with the original Board return, then for the
conversation's level-one heading. In focused 390-pixel Chromium controls, the earlier assertion passed
a canceled tap by matching the Board row heading, and timed out after a committed document whose
Thread heading arrived after five seconds. The corrected witness rejected the canceled navigation and
admitted the delayed exact heading. Published Storybook touch controls also reached the Thread in
anonymous and recorded signed-in sessions.

B `mx78rcn2-449a5782` on `e4822d369e14` passed both desktop reply writes and readbacks, acceptance, the edit
and exact Inbox return. It stopped at the first Answered window, before attempting Next or entering
the Thread. The receipt does not establish that the rendered window had settled when the exact row
and Next were sampled.

A Chromium control reproduced that failure when the filter was already selected and the exact row
or Next appeared after hydration. The witness now waits for the current member Board and records
the exact row, title link, empty state and exposed Next together. It follows only a valid Next in
the same filter and sort. On a miss, a bounded native comparison records whether the same filtered
window and the unfiltered starting page contain the question, whether the filter has a continuation,
and whether the original selected revision is still public. Six browser controls covered immediate and
delayed windows, member admission, sparse continuation, an invalid Next and a settled empty window.

B `mx7a0lnw-9dbbc4d2` completed the desktop keyboard walk on `7f1118243768`, including the selected
revision and exact Board return. On phone the native replies, Inbox return, settled Answered window and exact
row link all passed. The locator tap timed out before any recorded trusted touch or click. The URL stayed on
the Board with no Thread document request. The witness keeps the original tap and records the active phase,
fixed Playwright reasons, and before/after hit tests for the row midpoint and visible title. In 390-pixel Chromium
controls, interception by a row control or the shell, viewport and ancestor clipping, movement, and row
replacement each stopped input. The ordinary touch and keyboard controls reached the exact Thread.

Host B `mx7b6lts-70613cbf` on `d75563d96536` completed the native walk on desktop with keyboard and on
a 390-pixel phone viewport with touch. The phone's original tap recorded trusted touch and click on the exact
Thread link, one Thread document response with HTTP 200, and the exact conversation heading. Both walks
opened the originally selected historical revision and returned to the same Answered window and row. They
also returned through Inbox to the exact edited Post. Controller `38e837a8-b52c-4fb8-8b28-a776876739b2`
settled at exit 0. The returned journal matched the settlement digest, and source and remote cleanup were
verified. The earlier phone tap timeout remains unattributed.

### CI-REALM-CATALOGUE-RETURN · Preserve a shared Catalogue when returning from a Book · routed verified

Opening Browse all works from a shared Catalogue fragment changed the selected Realm view to Home. The Book's
source link still reopened the exact Search with the right Realm. Closing Search then left the reader on Home.
On `6e0d7096f63c`, Browse and header Search preserve the Catalogue view in the outer URL and keep the same-visit
anchor when dismissing Search. Mounted navigation and adjacent handoff coverage passed 23 tests and 296 assertions.
The public `b64650e51ceb` Storybook exercised both the shared address and the explicit Catalogue tab at 390 and
1280 pixels. All four walks opened the same Book, returned to the same Search and revealed the Catalogue list
when Search closed. [Routed Storybook](https://storybook.rezics.com/?path=/story/realms-readers-across-languages--catalogue)

### CI-KEYBOARD-01 and CI-KEYBOARD-02 · Keep narrow-page keyboard focus visible · routed verified

Chromium Tab and Shift+Tab on the public Question Board story at 390×844 and 320×650 produced 30 and 25 fully
hidden content focus stops respectively. The Shell uses the live chrome bounds after a trusted Tab at phone
width to scroll document controls clear. Source `e3f8b582e14f` is on `dev`. The public Storybook replay on
`541e57685648` found the document controls clear in both directions and isolated the remaining obstruction to
the docked Editor Bold button. Editor published `db70e7e29b00` to place the docked bar above the greater of the
keyboard inset and the Shell navigation height. The public Storybook from that revision checked 121 stops per
width and found zero covered stops. Physical ArrowRight and ArrowLeft moved between Bold and Italic above the
bottom navigation in both directions. Intentional no-scroll focus retained the document and nested scroll positions.
[Question Board story](https://storybook.rezics.com/?path=/story/walks-community-question-board--author-accepts-and-replaces-answer)

### WEB-REALM-HOME-EMPTY · Find a discussion Board from an empty Realm feed · routed verified

`b76d680d0aa48` links the complete empty feed to Categories when the current projection contains a readable
public discussion Board. BrowserOS completed the public keyboard story to the exact Reading together Board.
A separate 390-pixel Chromium replay recorded trusted touch on Categories and the same Board link. The Board
showed the normal signed-out guidance to start a thread. The reviews-only control had no contextual discussion
link and exposed the review Board through Categories. Both checks used the committed public
Storybook fixtures at the pinned revisions. The current empty Realm story opens Categories. [Quiet Realm categories](https://storybook.rezics.com/?path=/story/community-realms-realm-directory--quiet-realm-categories)

### W36 · Find a Book and resume its exact saved block · verified

The [native Book witness](../../apps/web/tests/native/hosted-book-resume.host.test.ts) on `9ee4a8d45e6ac`
starts with a title and two Editions, restores the typed result on Back, and follows the second Edition's
public Work link into the hosted reader. The ordinary Library Continue link must reopen the same publication,
chapter and saved block in a fresh tab without putting the private block ID in the public address. Earlier native
receipts cover separate Search and Reader boundaries. On B `mx72v3gc-49eebb0d`, the exact Book result and its
restored search passed, and the mounted browser opened the second Edition with the expected `via` address. It
then timed out locating the exact Work link on that Edition, before the reader and Library Continue steps.
Both exact public Work relations had passed native readback. `faaf6a3869e54` opens the ordinary Edition's
More details disclosure before looking for the named Work link. The corrected production Worker on B
`mx73zdpx-18deca26` at `bac782e14252` passed the named W36 case. The mounted reader opened the exact second
Edition and its Work, restored the selected chapter through Back and Forward, and saved the native block.
Library Continue in a fresh tab restored the same publication and chapter with the block in view and no
private block ID in the address. The controller verified source and full cleanup. The sibling question
case failed separately in the same invocation.

### WEB-BOOK-NATIVE-REVIEW · Publish and return to the exact filtered Book review · verified

Book Web published the [installed browser witness](../../apps/web/tests/native/book-review-journey.host.test.ts)
in `20cbf320a733`. An admitted author publishes from the exact Book and an independent reader opens that same
review from the filtered Book list. The receiving fixture requires Back to restore the same query and focus the
original visible review. `cfe1b92d4da8` follows the actual counted Reviews tab and the normalized return query.
Public Atlas reproduced a lost focus after Back while the filter was restored. `966881d5e71a2` restores focus
to the currently admitted exact review or to the region heading if that row is unavailable. Public Atlas at
1280 and 390 pixels restored the exact filtered review's focus. That same-document preview left the focused
link below the fold. Installed B `mx73h9hi-bfafb33f` seeded the Book, Realm and Board, then received 403 for
the fixture's direct Board grant before the author and reader signed in. Book Web owns the ordinary review
admission replay. B `mx74jjfp-7f40bfd7` then found the active author already admitted before joining, as the
public Realm policy allows. `b5f5f08297ae2` uses anonymous denial of the same Book destination as its control
and checks Join as a membership transition. `645dd95fef263` records the focused link's viewport intersection.
The original viewport behavior, cited edit and later vote change had separate verification needs.
B `mx75wuhj-c1822aa4` passed anonymous refusal, ordinary author admission and actual Book review
publication. Its independent reader reached the filtered Reviews tab at 1280 pixels, then could not find
the exact new review row. The receipt retains the published Thread and Post. Return focus and visibility
remain unreached while Book Web checks native filtered disclosure and the rendered row.
`cdd9042d79c2` adopts the fixture Book into the review Realm and observes the exact Subject index,
authorized plain and filtered reads, composed page and row before testing return focus.
Managed B `mx76tiql-ebac8d55` passed on `c42a2c5ef7dc`. The admitted author published through the
ordinary Book route, the independent reader found the same exact review in the filtered Book list, and
browser Back restored the filter and focused row. The focused link was fully within the viewport at
1280 × 900 and 390 × 844. The separate cited edit and later private vote change remain open.

The public Atlas same-document return separately reproduced an offscreen focused link at both widths.
TanStack Router reset the scroll position after the review list restored focus. `ee4c3383cd12` reveals the
still-focused review after the router renders, with clearance for the shell header and phone navigation.
Published Storybook `0a5aa8c9d734` retained the same exact link and normalized filter through Back and
showed the whole focused link at 390 × 844 by touch and 1280 × 900 by keyboard. Four focused history
tests passed. [Published Storybook](https://github.com/rezics/rezics-next/actions/runs/47063646033)

### 04B · Compare Atlas Editions and return to the same book · routed verification

The public comparison fixture in `48f8d065f45a3` presents exact ISBN, publisher and Edition links for
two later-window rows. The stale Work relation withholds the third row's data and link. Public
`666fd08f1c65` opens the ordinary More details disclosure before checking the translator and publisher,
then exercises the exact Work and Edition returns. The routed comparisons and returns passed at
390 and 1280 pixels with accessibility checks. The source retains the ordinary Edition new-tab link.
[Public comparison](https://storybook.rezics.com/?path=/story/pages-library-books--editions) ·
[Public Edition return](https://storybook.rezics.com/?path=/story/pages-library-books--edition-return-interaction)

### CI-SEARCH-01 · Restore the public rated Search review story · verified

The `2a9992f41aa9` public story returned a legacy response for a Discovery request, so the ready result window
displayed the unavailable state. The revised fixture returns the ordered Discovery response for the Global
rating example. The story checks the current rating population field and each result's displayed public average.
Eight focused cases passed. At published `410c2c9ab89d`, ready and unavailable plays passed at 390 and 1280
pixels in English and at 390 pixels in Simplified Chinese. The ready story showed the two rated Books in order
and kept the unrated Book without a figure. The separate unavailable story retained the query and offered Retry.
Public `efefe6791962` also passed the 1280-pixel mixed result play after reacquiring the result-kind navigation
on each transition. [Published Storybook](https://github.com/rezics/rezics-next/actions/runs/47023574686)

### W35 · Verify public links and crawler discovery · installed verified, deployment open

Web and the first-public coordinator own the existing W35 receipt. The December 3 ordinary Web probe returned
a 301 redirect from `rezics.com` to `www.rezics.com` for the Home, Check-in, robots and sitemap paths.
Two public resolvers returned NXDOMAIN for `www.rezics.com`. Cloudflare returned the same result for A, AAAA
and CNAME, while the apex and public Storybook resolved. The public Web redirect currently has no DNS
destination. Web deployment owns confirming the canonical host and a reachable version for acceptance.
[Google DNS read](https://dns.google/resolve?name=www.rezics.com&type=A)
Installed B `mx717nv7-d0268dad` passed the exact first
sitemap inventory and times, reciprocal English and Simplified Chinese URL checks, and immediate page
concealment after the fixture Book was withdrawn. R2 refused the second export's quoted compare-and-swap
token in its raw ETag field. Production fix `21095912c8e8f` uses a conditional header. The pinned Workerd
probe replaced the index and refused a stale publisher while retaining the new index. Installed replay B
`mx71xap5-56f0c5de` on `750c0151187f` passed 69,698 assertions through the production Worker. Before the
second export, both exact pages concealed the withdrawn Book for fresh and conditional requests. The
replacement index and shards removed its localized URL family and retained the other exact URLs and
timestamps. Source, remote cleanup, transport reaping and frozen checkout removal were verified. A reachable
live deployment remains necessary for public qualification.

### CI-HOME-01 · Restore an older Following window on a cold return · verified

The [native journey](../../apps/web/tests/native/realm-following-feed.host.test.ts) passed on
`1502678032df0`. It visited the exact older item link as a
document navigation, then used browser Back. A new document, HTTP 200 and `back_forward` confirmed
the cold return. Home kept the history key and descriptor without exposing private rows or requesting
Following while the session was unresolved. The original reader recovered the same cursor and item.
After sign-out and a reader change, Home showed neither private rows nor requests for the prior window.
W12 Continue and account chronology remain separate outcomes.

### CI-LIBRARY-PROGRESS-BACK · Return to the selected reading record · routed verified

The public Library control originally returned to the correct index but placed focus on main at 390 and 1280
pixels. `56be1b5cf09b` keeps the exact session on the original history entry. The current reader's admission
episode and address must match, the cursor must remain current, and the fresh window must still contain that
session, Subject and start time. Chrome touch and keyboard returned to the fully visible completed row on the
public build. The historical French chapter replay also restored the row on its second Back at both widths.
The first Back from that chapter retained its exact Read chapter link and focused main. The Reader and Web
Library owners retain that separate detail and document-return boundary.
[Published application preview](https://github.com/rezics/rezics-next/actions/runs/47068846954)

### CI-SB-01 · Stable Storybook review links · verified

The existing coverage owner reproduced the catalogue-wide story identity failures. Keep one canonical review entry
across devices and themes, preserve published links, and retain device-specific checks outside review defaults.
The source is on `dev` through `39d974cb2e57`. The existing catalogue identity scanner passed six tests
with 21,222 assertions. BrowserOS opened all five published size-specific aliases for Messaging, Book
search and Library Progress. Each opened its canonical story and retained the expected viewport default.
An explicit viewport override was preserved on an old phone link.

### CI-SB-02 · Recover an opened preview after publication · verified

BrowserOS reproduced a blank Installed Reader preview when a deployment removed the earlier Story chunk.
A fresh visit to the same address succeeded under the new build. `406d1f245cc61` checks for a replacement
bootstrap on Vite preload or bootstrap errors, reloads the same preview address once, and leaves same-build
errors visible. The public `1ecffe968469` build passed five Chromium controls on 390- and 1280-pixel screens.
The stale lazy import and stale bootstrap recovered the same Library Story under controlled asset replacement.
The current-build and failed-retry controls stayed on the original Story and stopped without another reload.
[Published Storybook](https://github.com/rezics/rezics-next/actions/runs/47066790503)

### OWN-DRAFTS-A11Y · Preserve structured draft headings and recognizable regions · routed verified

The public server and recovery stories reproduced the heading jump in reference metadata. The product
labels now name their sections without adding headings after authored content. The inline story supplies
one main landmark. The recovery preview names comparable wide tables by their draft source. Published
Storybook `c4478cb92083` passed keyboard and touch inspection at 1280 and 390 pixels in both stories.
Each run retained the supplied level-two heading and one main landmark, with zero axe violations.
[Structured server](https://storybook.rezics.com/?path=/story/threads-own-drafts--structured-server) ·
[Structured recovery](https://storybook.rezics.com/?path=/story/threads-own-drafts--structured-recovery)

### CI-ECON-01 · Follow a private timed auction as seller · verified

The shared Market seller journey landed in `23e3f0f0eb58f`. The contract-shaped fixture at `422ffe840c91a`
supports manual replay of the zero-fee points pilot. The seller finds an owned item, publishes it, reopens the
same auction, and reads the pending and released custody states after cancellation. The first-bid scenario rejects
a stale cancellation, keeps the auction open, and keeps the bid sealed.
[Public Storybook publication](https://github.com/rezics/rezics-next/actions/runs/47015648458) passed built-in play
and independent keyboard and touch replays for both seller stories at 1280 and 390 pixels.
[Seller lifecycle](https://storybook.rezics.com/?path=/story/pages-economy-item-auctions--seller-lifecycle) ·
[Cancellation refusal](https://storybook.rezics.com/?path=/story/pages-economy-item-auctions--seller-cancellation-rejected) ·
[Retained 250 bps buyer example](https://storybook.rezics.com/?path=/story/pages-economy-item-auctions--sealed-bid-receipt)

### CI-ECON-02 · Find the granted wallet from the ordinary account menu · verified

Economy and Web own the missing entry from the signed-in shell. Use the existing current-account Economy
operations to disclose a destination without reading wallet balances or trades from the shell. Qualify desktop
and phone. An ungranted, signed-out or revoked reader gets no entry or account data. The direct route keeps
its existing authority and the test points contract.
Source `9bc7717b02ca` mounts the capability read only while the signed-in menu is open. Its installed witness
checks the ordinary desktop and phone menu, current destination and grant withdrawal.
Managed B passed the expanded Wallet statement case with 20 assertions on
`c42a2c5ef7dc`. The admitted reader reached the exact test asset from Home at both widths. The menu read
operations only before navigation. Anonymous, ordinary signed-in and revoked viewers had no Economy entry.

### CI-ECON-03 · Review a fixed-price listing before and after expiry · routed verified

Fixed-price Market owns the public Storybook fixture that pairs a fixed past expiry with a confirmable mock
purchase. The active listing should have a verifiable future expiry. The separate expired state should explain
unavailability and issue no purchase command. Keep native timestamp, generation and permission checks.
Source `b351164ab0292` anchors display time to the Web listings read, keeps an original purchase retry
available, and reopens the accepted receipt through the Market route. Public Storybook `9bc7717b02ca`
passed at 1280 and 390 pixels. The active listing sent one confirmation for the exact listing revision and
opened its receipt. The expired listing offered no purchase action and sent no command. Twelve focused
Economy Web tests passed. [Purchase review](https://storybook.rezics.com/?path=/story/pages-economy-private--item-purchase-review)

### CI-ECON-04 · Reopen the same fixed-price trade as buyer and seller · verified

Fixed-price Market owns the installed two-viewer journey. The [native sale case](../../services/kernel/test/economy/market-native.test.ts)
already recovers escrow, delivery and lost acknowledgement. Start from the ordinary Market under test-only grants,
list one exact item generation, and buy it with test points. Replaying the original operation after response loss
must lead both participants back to the same trade. Compare the delivered generation and one set of Wallet postings
with the native result. A third viewer cannot read the receipt.

The [managed Web case](../../apps/web/tests/native/economy-fixed-price-shared-receipt.host.test.ts) exercises that
journey with a disposable zero-fee test book. It loses the first accepted response at the browser, drives the native
settlement work and retries the original command. Fresh participant pages reopen the same completed trade and read
the native Wallet postings for its debit and proceeds. An admitted third viewer receives the missing-record state.
B `mx79qw9k-ea3082d2` stopped before the scenario because the fixed-price test imported Kernel SQL before
the native stack registered Reylo. `3993317f6a36` corrects that entry. B `mx7aiv4s-a1a83fc1` passed the
named installed trade case on `821df573964e`. Buyer and seller reopened the same trade and exact delivery
after the dropped response; one set of Wallet postings remained. The third viewer received the missing-record
state. The grouped command's independent Static Zone test exceeded its five-second case deadline. The
fixed-price case and managed cleanup settled.

```sh
bun run --cwd apps/web test:host tests/native/economy-fixed-price-shared-receipt.host.test.ts \
  --test-name-pattern '^buyer and seller reopen one fixed-price trade after a lost purchase response$'
```

### CI-ECON-05 · Read a finished sealed auction from each participant's account · verified

Timed Auction owns the separate installed seller, winner and losing bidder readback. Read the same closed lot
under the zero-fee test-point policy and compare exact item delivery, winner settlement and losing hold release.
The receipt must remain private to its admitted audience. Reuse the native no-sale and late-cancel controls
and the existing seller Storybook evidence. Coordinate shared test setup with Fixed-price Market.

The [independent managed Web case](../../apps/web/tests/native/README.md#settled-timed-auction-participant-readback)
is on `dev` at `541e57685648`. It uses the existing Market mount under an explicit auction grant, with an
independently seeded test book and test-point funds. The ordinary Market reads the bid and settlement receipts
and compares native item delivery and Wallet state. The focused Web adapter passed two tests and 24 assertions.
B `mx79qw9k-ea3082d2` passed the named installed settlement case on `7f11182437682`. Seller and
winner reopened the same trade and item generation. The winner's hold was captured and the winning item
appeared in their inventory. The losing bidder saw only their own refunded bid and released hold. An outsider
received 404 for the exact lot, and revoking their Economy grant removed access to the Market. The seller
and each bidder used their ordinary Market receipt with zero fees and test points. Managed cleanup settled.
The grouped command retained separate failures for W32 and fixed-price Market.

### CI-WEB-02 · Base UI shim resolution · verified

Fix `306d0aca6974` places the React shim alias in the installed Vite top-level resolver and changes the shared
cache identity. The client startup and cache suites passed 15 tests against the installed resolver and optimizer.

### CI-RESEARCH-01 · Moderation and Hosted Book precedents · published

The independent BrowserOS research is registered and published at `9b9d274eb2cd`. Its workflows, source evidence and
transfer decisions are in the [Discourse, Drupal and Pressbooks report](../research/continuous-improvement-precedents.md).
The Moderation and Reader lanes can use its proposed acceptance without waiting for another study.

### CI-RESEARCH-02 · Moderation review measurements · published

The [measurement study](../research/moderation-review-measurement-codex.md) is published at `abd980fac7f0`.
Its synthetic control shows how completed-case timing can improve while review coverage and wait worsen. The next
moderation comparison needs an actual CI-MOD-01 candidate and paired cases that include unreviewed signals.

### CI-RESEARCH-03 · Exact public Collection links · published

The [sharing study](../research/collection-occurrence-sharing-codex.md) landed at `cb5ff0ac4580`.
PeerTube demonstrates the value and limitations of returning to a list by position. Hypothesis demonstrates a
useful standalone landing even when the source context cannot load. CI-COLL-01 carries the relevant findings.

### CI-RESEARCH-04 · Multilingual Book return · published

The [multilingual return study](../research/hosted-book-language-version-return-codex.md) is on `dev` at
`d9760319e379`. Existing share, bookmark and Continue preserve exact bodies. An earlier release can look current
when its chapter is still present in the current outline.

### CI-READ-02 · Identify earlier released chapters · verified

Reader reproduced the earlier-release gap with the exact two-release fixture in `ae31af62b851`. The heading cue
is published in `6204c72c198b`. Five public Chromium cases verified the earlier French body, English and Traditional
Chinese UI, exact keyboard return, current version and withdrawal. Three focused offline and unknown-current cases passed.

### CI-RESEARCH-05 · Publication burst observation · published

The [rolling observation study](../research/publication-frequency-rolling-window-codex.md) landed at `4a34adb75410`.
Thirteen synthetic cases cover time boundaries, replays, late events, protected evidence and ordinary live activity.
Content can use the Board-local shadow comparison to measure coverage and benign escalation before changing the detector.

### CI-RESEARCH-06 · Public profile report evidence · published

The [profile report study](../research/public-profile-report-evidence-codex.md) landed at `c9bc5369ee72` and supplies
stable identity, exact observation, neutral receipt and separate enforcement acceptance for CI-MOD-03.

### CI-RESEARCH-07 · Recovery of an accepted answer · published

The [accepted-answer study](../research/accepted-answer-recovery-codex.md) landed at `33ac15692584`.
CI-QA-02 carries the independently authorized return and concealed-selection recovery observations.

### CI-RESEARCH-08 · Offline preparation recovery · published

[Offline preparation and failed updates](../research/studio-offline-preparation-recovery-codex.md) records BrowserOS
observations, pinned open-source implementation details, and a phone acceptance sequence. Studio retains the measured
transfer and browser verification in CI-STUDIO-02.

### CI-RESEARCH-09 · Moderation model advice · published

[Validating model advice](../research/moderation-model-validation-codex.md) landed in `9b1e4110636d`.
The 18-case synthetic replay demonstrates why to report each language, unresolved labels and provider coverage.
It proposes an advisory pilot and evidence requirements for one reversible action. Provider accuracy remains unmeasured.

### CI-RESEARCH-10 · Event-time Board frequency observation · published

[Board event-time observation](../research/board-publication-event-time-codex.md) landed in `4c22b48107e4`.
The capped adjacent-minute comparison missed a valid later burst when early publications filled its slots.
The durable proposal carries explicit lateness and overflow, recovery and an erasure interlock. CI-MOD-04
records the matched native baseline and verified shadow implementation.
