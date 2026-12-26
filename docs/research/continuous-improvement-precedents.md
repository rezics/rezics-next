# Open-source review, publication and reading precedents

[CI-RESEARCH-01](https://github.com/rezics/rezics-next/blob/9b9d274eb2cd9ee87ac4fd25bd0e16f1819b3dd7/docs/development/continuous-improvement.md#active-and-ready-increments) · 2026-12-03 · Open research for
Community and Moderation, Access, Content and Web. REZICS source inspected at
[`0cecd49aa6ba`](https://github.com/rezics/rezics-next/commit/0cecd49aa6ba1bc566807d00e92b466132b26936).

Discourse supports making Board signal review an explicit, recoverable disposition with its own authority. Its
account-wide silence policy has broader effects than this increment requires. Drupal and Pressbooks point to two
Hosted Book checks worth running together. Studio must show the exact selection it will publish, and the reader must
traverse the same frozen selection through its chapter links, Contents and adjacent navigation under current access.

BrowserOS was used in owned tabs to inspect official guides and pinned source for Discourse `v2026.11.0`,
Drupal `11.4.14` and Pressbooks `6.46.2`. The Pressbooks public guide served as a live webbook. Its Contents control
changed its expanded state, and the advertised Next URL opened a chapter with a reciprocal Previous link. The
authenticated staff and author paths come from guides and source. Their live execution and the REZICS commands
below remain separate acceptance work.

## Discourse review queue and silence

A member flags an existing post. Staff open **Review**, filter pending items, inspect the flag and choose a
disposition. The queue also takes submissions held before first publication. A **Queued Post** has its own
submission payload, including raw text, and its approval creates a Post through the post-creation path.
A **Flagged Post** refers to an existing Post and accumulates score rows. Reviewable status, review history,
individual flag/score state and the target account or Post are separate records. The ordinary queue defaults to
pending and sorts by score and creation time. [Official review guide][discourse-guide] ·
[reviewable data and history][discourse-reviewable] · [queue selection][discourse-list] ·
[queued post approval][discourse-queued].

Category-group moderators can review eligible items for their categories. The list also checks allowed categories
and target visibility. The action endpoint requires the queue item's version, validates the action under the
current guardian and increments the version in the action transaction. REZICS already fences the reviewed
content revision independently. Discourse requires staff authority to silence a non-staff account. Staff can
agree with a flag and silence, and can lift the silence through a separate action.
[Scoped list][discourse-scope] · [action endpoint][discourse-controller] · [action transaction][discourse-mutation] ·
[staff permission][discourse-staff] · [flag actions][discourse-flagged].

The automatic path aggregates pending and agreed spam scores across the target author's reviewables. For eligible
users below Trust Level 1, both the score and count of distinct flaggers must reach configured thresholds. Silence
sets an account deadline and can log an actor and reason and notify the affected user. The automatic call uses the
default far-future deadline. For Trust Level 0 the default path can also hide recent posts and topics. Lifting the
deadline does not itself restore those posts. This can shorten response time and affect unrelated posts on a false
positive. Pre-publication approval also needs reviewers to keep the waiting time acceptable.
[Official flag behavior][discourse-flags] · [automatic rule][discourse-auto] · [effects and reversal][discourse-silencer].

### REZICS transfer and failure case

The Board Signals page at `/boards/{id}/moderation/signals` uses
`GET /v1/boards/{id}/moderation/publicationSignals`. Six distinct first publications by one account on one Board in
one aligned UTC minute emit one signal. It retains the exact first-publication Post revision and source event.
The list requires current Board and target disclosure and `moderation:read_reports`. The optional classifier adds
priority advice under independent native currentness checks. Manual reports, decisions, affected-author receipts
and appeals have their own routes and grants. Access owns platform account suspension, which fences authentication.
[Frequency contract](../../services/kernel/src/content/publication-frequency.md) ·
[automation contract](../../services/kernel/src/content/moderation-automation.md) ·
[signal endpoint](../../services/kernel/src/content/moderation-routes.ts#L265) ·
[Board route](https://github.com/rezics/rezics-next/blob/9b9d274eb2cd9ee87ac4fd25bd0e16f1819b3dd7/apps/web/src/routes/boards/$id_.moderation_.signals.tsx) ·
[Web moderation](../../apps/web/src/moderation/README.md) · [Access owner](../../services/kernel/src/access/README.md).

For **CI-MOD-01**, transfer the pending-to-reviewed transition, independent command admission and durable
disposition history. Bind the operation to one Board, signal and its retained evidence. A late duplicate
publication event should leave one signal and one disposition. Grant revocation after the list read must defeat
a stale form or replay. A successful, currently authorized retry returns the original result with one audit entry.
An authorized moderator must be able to recover the reviewed item and return to the pending window. Six valid
publications can be ordinary scheduled activity. Converting that observation into an account restriction would
penalize the actor without the independent spam evidence used by Discourse. Keep the experiment scoped to Board
signal disposition under the Community and Moderation owner.

## Drupal Content Moderation

An author edits an already published Basic Page and saves a Draft. The ordinary page still serves the published
revision. An authorized editor opens **Latest version** at the canonical route plus `/latest`, reviews the draft
and uses **Publish**. The bundled Editorial recipe has Draft, Published and Archived. Pending is a revision
relationship. A site can configure an explicit review state. Draft is unpublished and does not advance an existing
published default revision. Initial or previously unpublished entities can have an unpublished default. Published
and Archived can advance the default, with distinct public visibility. [Official author and editor scenario][drupal-guide] ·
[Editorial recipe][drupal-editorial] · [revision selection on save][drupal-save].

The latest route checks ordinary entity view and the presence of a pending revision. It requires
`view latest version` with either `view any unpublished content` or `view own unpublished content` plus
ownership. Transition authority is per workflow and action, such as `use editorial transition publish`, and checks
the transition from the current state. An author can have own-edit and draft-read access without publish authority.
The extra route and permissions let editors inspect private work while the public page stays online.
[Latest route][drupal-route] · [latest-revision admission][drupal-access] · [transition validation][drupal-transition].

### REZICS transfer and failure case

Content separates `kind=structure` from `kind=publication` and requires current `post:revise` and ordinary
catalogue disclosure for private structures. Studio owns the author interaction at `/studio`. Point publication
carries expected draft and publication IDs and an exact chapter selection. Complete publication prepares and seals a
candidate before activating it. It advances one catalogue pointer and freezes the ordered occurrence selection with
exact Post revisions and digests. Transfer Drupal's independent preview admission, review and explicit promotion.
Retain REZICS's atomic multi-chapter selection for consistency across a complete book.
[Publication contract](../../services/kernel/src/content/hosted-chapters.md#book-publication-contract) ·
[native read admission](../../services/kernel/src/content/hosted-chapters.md#reading) ·
[Studio route](../../apps/web/src/routes/studio.tsx) · [Studio owner](../../apps/web/src/studio/README.md).

Publish A and prepare B, then save newer draft C or revoke the author's publish authority between comparison and
activation. The reader must still see A until an authorized writer completes a fresh action with explicitly
reviewed operands. Read back the public pointer and the exact occurrence and body digest before and after the
attempt. Selecting the latest draft dynamically can publish C without review even when the screens for public
and private versions look correct.

## Pressbooks Webbook

In the author guide, **Organize** offers separate **Show in Web** and **Show in Exports** controls. The webbook home
offers a Contents tree and a chapter keeps Contents alongside direct navigation. At desktop width BrowserOS exposed
the Contents button and labeled Previous and Next links. The advertised Next URL from the webbook introduction led
across the front-matter boundary to the registration chapter. That destination advertised a Previous link back to the
introduction. [Official webbook guide and live chapter][pressbooks-guide] · [adjacent live chapter][pressbooks-adjacent] ·
[privacy guide][pressbooks-privacy] · [author's Organize guide][pressbooks-organize-guide].

Global book privacy has its own capability check. The Organize visibility action checks a nonce and
`publish_posts`, then updates individual WordPress post statuses. Book structure uses Post IDs, slugs, parent IDs
and menu order. In the default REST Contents path a public book can be read without `edit_posts`, while that
reader's chapter entries are filtered to `publish` or `web-only`. Navigation selects the next or previous eligible
post and returns a permalink. Its private and admin paths use WordPress site and post capabilities. A shared book
structure simplifies the interaction. Its uncached query reads all matching posts, navigation searches the order
array, and per-post visibility updates have no atomic book-release pointer in this path.
[Organize visibility action][pressbooks-organize] · [site setting and navigation][pressbooks-navigation] ·
[structure query][pressbooks-structure] · [REST admission][pressbooks-toc-access] · [chapter projection][pressbooks-toc-projection].

### REZICS transfer and failure case

Transfer predictable chapter destinations and local Contents access. Keep REZICS's bounded navigation and exact
return coordinates. Its localized `/books/{catalogueId}/read` addresses release and occurrence separately. Its
native reader resolves an exact Post, revision and digest within that release and checks current catalogue and target
access independently. Membership in personal Library confers no disclosure authority. An unavailable selected
slot may retain its structural position with its title, target and body withheld.
[Reader address and data](../../apps/web/src/books/reader/README.md#production-admission-and-links) ·
[mounted route](../../apps/web/src/routes/books_.$id.read.tsx) ·
[native Contents, occurrence and navigation](../../services/kernel/src/content/hosted-chapters.md#reading).

Put an unselected draft between A1 and A2 with a unique title and body sentinel. After publishing A, move A2 in B,
use the same body in two occurrences and publish B. A's old link must still select its original occurrence, body and
navigation. Revoke current access to the target and reread through direct URL, Contents, adjacent navigation and
Library Continue. Exposing the private sentinel or substituting the other occurrence is a failure even if both
bodies look identical. Check keyboard focus and phone navigation without loading the full book structure.

## Executable REZICS acceptance

Run these baseline files from the repo root on a frozen candidate under normal
[check placement](../development/checks/evidence.md#fast-preflight-for-focused-kernel-checks).
The proposed cases below extend existing assertions under the corresponding owner.

```sh
bun run --cwd services/kernel test --tests-only test/content/publication-frequency.test.ts test/content/report-inspection-journey.test.ts
bun run --cwd apps/web test tests/moderation-publication-signals.test.ts

bun run --cwd services/kernel test --tests-only test/content/hosted-publication-activation-http.test.ts test/content/hosted-book-page-disclosure.test.ts
bun run --cwd apps/web test tests/hosted-book-reader.test.tsx tests/hosted-book-retained-quotation.test.ts
bun run --cwd apps/web test:host tests/native/hosted-book-passages.host.test.ts --test-name-pattern CI-READ-01
bun run --cwd apps/web test:host tests/native/hosted-book-journey.host.test.ts
```

- **Community and Moderation · CI-MOD-01.** Existing tests cover scoped frequency, protected classifier input,
  reviewed-revision takedown, retained-report dismissal and Web cursor and identity retirement. Add a second
  Board, two pending signals around a cursor and a delayed duplicate. Open the actual Signals route as a read-only
  moderator and as a moderator with disposition authority. Revoke that authority between review and submit. Verify
  that the stale action and replay produce no effects. Complete with current authority, replay the same action,
  then inspect the reviewed item. Verify one disposition and audit record, pending and history return by keyboard
  and phone, and the original report, Post and account states. Prior receipts recorded 8 native tests and
  99 assertions at `74682720967c`, and 17 Web tests and 154 assertions at `ec53702cb9ea`. They precede disposition.
  [Native signal test](../../services/kernel/test/content/publication-frequency.test.ts) ·
  [report inspection test](../../services/kernel/test/content/report-inspection-journey.test.ts) ·
  [Web signal test](../../apps/web/tests/moderation-publication-signals.test.ts).
- **Hosted Book, Reader and check-runner owners · CI-READ-01 / CI-VERIFY-01.** Native files cover stale activation
  and exact disclosure. Web files cover moves, sparse Contents and focus. The mounted CI-READ-01 source at
  `5005ca9f03dc` exercises the second exact Range on a phone, follows Next by keyboard and returns through the
  saved bookmark. Phone and keyboard Storybook passed, and the native run is pending in the improvement queue.
  Browser Back is a separate interaction.
  Use it to check the original chapter and captured return coordinates, then reopen the bookmark to check its Range.
  Extend the separate mounted private selection and prepublished controls with A/B/C for an author, anonymous
  reader and signed-in Library member. Verify focus, release, occurrence and revision. Revoke the target and
  reread through all entry points. An unavailable slot must lose its prior metadata.
  Earlier native serial qualification reached 5,478 assertions in source integrated at `b617b5cf57df`. Mounted run
  `mx65q6mw-a93493ca` stopped at the former 50,000-file prepared-input limit before browser launch. The runner
  repair at `1242e499a7d2` separates the 65,536-file prepared limit from the 50,000-file upload limit. Its focused
  tests passed according to the improvement queue. Both launch gates apply and the integrated browser receipt
  is still pending there. [Runner limits](../../scripts/docs/transport.md#prepare-and-execute) ·
  [Native gate](../areas/content.md#acceptance) · [mounted gate](../areas/web.md#acceptance) ·
  [mounted journey](../../apps/web/tests/native/hosted-book-journey.host.test.ts) ·
  [mounted quotation case](../../apps/web/tests/native/hosted-book-passages.host.test.ts#L200) ·
  [retained quotation test](../../apps/web/tests/hosted-book-retained-quotation.test.ts).

## Owner handoff and next question

Supermanager can route the disposition acceptance to Community and Moderation and the publication and reader
checks to Hosted Book and Reader. Check-runner admission remains with its existing owner. Next, measure whether
showing pending age and recording a reviewed disposition reduces time to human review while keeping pending cases
discoverable. Replay a Board fixture with ordinary activity, repeated deliveries and labelled burst cases. Record
oldest pending age, time to first review, false-positive disposition and reviewer disagreement. Reopen wider
detection if the Board-local observation misses material cases across minute or Board boundaries and the
responsible owner has an admissible evidence scope. Those results can inform a later Access decision on restrictions.

## When sign-in succeeds and the earlier Web task is unavailable

2026-12-03 · Follow-up for Web, Accounts and receiving route owners.
[First-public scope](../scope.md#public-systems) ·
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/98b0250a98bd75e06440685b177ab5892900f3e0).

The user should be able to tell whether sign-in worked, whether the original task can continue, and which
destination offers a useful next step. When the exact task is terminal, favor a stable explanation and
one named destination that the current viewer can use. Use a generic public destination when the parent
cannot be disclosed. A fresh sign-in and a fresh resource read are independent decisions.

### What the precedents show

- **Discourse · keep a useful terminal page.** BrowserOS opened a public topic and a fabricated
  nonexistent topic on Meta. The second rendered a combined missing/private message with Home, Search,
  and popular and recent topics. Search was prefilled from the fabricated slug. In v3.5.0, the login route
  records a valid destination or internal topic referrer. The passkey path consumes the destination and
  returns to it. The topic controller can collapse inaccessible and missing results, and the unavailable
  template excludes its own login button once it has a current user. Detailed mode can disclose additional
  group or deletion information. For REZICS, take the stable explanation and reachable exits. Populate a
  contextual link only from separately admitted data. A slug copied into Search or a detailed group hint
  could disclose private context. [Observed missing route](https://meta.discourse.org/t/research-unavailable-example/2147483647) ·
  [Pinned destination capture](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/app/assets/javascripts/discourse/app/routes/login.js#L27-L65) ·
  [Pinned destination consumption](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/app/assets/javascripts/discourse/app/controllers/login.js#L127-L146) ·
  [Pinned topic admission outcomes](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/app/controllers/topics_controller.rb#L120-L163) ·
  [Pinned fallback template](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/app/views/exceptions/not_found.html.erb#L11-L35) ·
  [Search prefill](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/app/controllers/application_controller.rb#L889-L902).
- **Gitea · return to the target, then preserve usable context.** BrowserOS opened a fabricated issue
  address and its list on the official demo. Both stopped at sign-in with different exact
  `redirect_to` values. Public Explore was usable. The authenticated leg comes from v1.24.7 source.
  Successful login consumes a same-site return. Repository and issue-unit admission run before the issue
  lookup. Missing repository access can produce 404 before repository name data is assigned. When the
  host has supplied repository context, the 404 template can retain its header, and the template displays
  a Back link only if a destination is supplied. Use the admitted-parent distinction. A generic
  home redirect saves a click. The REZICS comprehension check should test whether it also leaves the
  outcome of sign-in or the earlier task ambiguous.
  [Official demo](https://demo.gitea.com/explore/repos) ·
  [Pinned sign-in return](https://github.com/go-gitea/gitea/blob/99053ce4fa2b45f1bca5837418c0c57f793ca824/routers/web/auth/auth.go#L359-L379) ·
  [Pinned route gates](https://github.com/go-gitea/gitea/blob/99053ce4fa2b45f1bca5837418c0c57f793ca824/routers/web/web.go#L1205-L1224) ·
  [Pinned repository admission](https://github.com/go-gitea/gitea/blob/99053ce4fa2b45f1bca5837418c0c57f793ca824/services/context/repo.go#L336-L375) ·
  [Pinned issue lookup](https://github.com/go-gitea/gitea/blob/99053ce4fa2b45f1bca5837418c0c57f793ca824/routers/web/repo/issue_view.go#L276-L289) ·
  [Pinned unavailable template](https://github.com/go-gitea/gitea/blob/99053ce4fa2b45f1bca5837418c0c57f793ca824/templates/status/404.tmpl#L1-L17).

BrowserOS observations used public routes or signed-out entry screens. The authenticated branches above
are source evidence from this read-only study.

### REZICS alternatives and acceptance

The Website callback already consumes a bound login transaction, starts a current session, and redirects
to its validated return address. The session guard distinguishes signed out from an indeterminate check.
Community already retries a concealed anonymous miss once for the current signed-in reader and then
reaches the common missing page when the personal read still misses. That page already offers localized
Home and Search. The narrower design question is when a feature can truthfully supply a better exit from
that state. Use the existing route-state component and the receiving feature's admitted results.
[Callback and return](../../apps/web/src/session/routes.ts#L118) ·
[Session installation](../../apps/web/src/session/routes.ts#L196) ·
[Session guard](../../apps/web/src/session/guard.ts#L72) ·
[Community retry](../../apps/web/src/community/protected-route.tsx#L11) ·
[Shared recovery controls](../../apps/web/src/shell/route-state.tsx#L120).

| Current outcome                                                       | Suggested copy and primary action                                                                                                                                                                                                                             | Acceptance that would reject the design                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Exact child cannot be opened and its parent is independently readable | “This reply is unavailable.” Offer **Open Thread** when that Thread is independently admitted, or **Open Board** when only its Board is verified. For an unavailable Collection occurrence with a readable parent, offer **Open Collection**.                 | Sign in from an exact route, remove the child before return, and choose the offered parent. Its loader must admit it independently. If another occurrence of the same work survives, opening the parent must never focus that occurrence as the one the user requested. Revoke the parent before a separate run and require the generic outcome below. |
| Missing or concealed target and no proved parent                      | “This link is unavailable.” Offer localized **Search** or **Home**, whichever gives the journey a useful public start. Keep the other as a secondary exit. Provide account switching only where the current flow already admits it as a deliberate choice.    | Use a missing target and a private target concealed from the current account. Require the same heading, explanation and safe links. No private title, slug copied into Search, ID in generated links, membership hint or repeated redirect to sign-in. One working exit must remain after the user opens the URL directly in a new tab.                |
| Trusted expired task and the current reader can start again           | “This link has expired. Choose a draft to continue.” Offer **Open my drafts** to the current account's inventory, or the equivalent current Library destination for a personal Library task. Retain only the locale and fresh owner-admitted browse settings. | Expire the exact task or cursor while signing in. Require the first current inventory page with its own admission. Opening this recovery path sends no old mutation, stale pagination cursor or another account's data. A submitted task with an uncertain outcome uses its existing exact receipt or reconciliation path.                             |
| Sign-in or resource read remains indeterminate                        | “We couldn’t check this yet.” Offer **Retry** for that read and the existing safe sign-in action where the session contract permits it.                                                                                                                       | Fail the dependency once, then restore it. Require a retry of the same admitted read with no loss of valid context. A definitive miss on retry changes to the terminal explanation. The recovery sign-in path omits prior private query state.                                                                                                         |

Use the nearest verified parent first. An explicit fresh start in an owner's inventory is useful when an
expired task is known and no exact step can be recovered. Silent redirection hides the outcome, and a
global fallback is safer when the parent remains concealed. The exact Collection member loader and
signed-in Drafts inventory are existing boundaries for those alternatives. The sign-in return or old
URL supplies a locator for a current read. It cannot resume a command or confer access.
[Exact Collection member route](../../apps/web/src/routes/collections/$id_.members.$memberId.tsx#L12) ·
[Current Drafts inventory route](../../apps/web/src/routes/drafts.tsx#L8) ·
[Bounded session recovery path](../../apps/web/src/session/unavailable.ts#L7).

For a focused first-public review, pair each terminal case with an authorized exact-return control.
Use keyboard at phone and desktop widths, and check the heading and first actionable link after
sign-in, reload and Back. Ask whether sign-in succeeded, whether the original task is still possible,
and where the primary action goes. A first click that opens the wrong item, starts sign-in again or
does not reach a useful destination is a failed recovery. Use one existing Board or shared Collection
fixture and one current-account inventory fixture. This proposal stays with the research owner while
the route owners retain delivery and mounted verification.

[discourse-guide]: https://meta.discourse.org/t/discourse-moderation-guide-part-3-managing-content/406266
[discourse-flags]: https://meta.discourse.org/t/understanding-post-flags-in-discourse/275
[discourse-reviewable]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/models/reviewable.rb#L29-L72
[discourse-list]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/models/reviewable.rb#L662-L716
[discourse-queued]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/models/reviewable_queued_post.rb#L119-L173
[discourse-scope]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/models/reviewable.rb#L597-L629
[discourse-controller]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/controllers/reviewables_controller.rb#L266-L302
[discourse-mutation]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/models/reviewable.rb#L443-L479
[discourse-staff]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/lib/guardian/user_guardian.rb#L109-L115
[discourse-flagged]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/models/reviewable_flagged_post.rb#L125-L221
[discourse-auto]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/services/spam_rule/auto_silence.rb#L15-L66
[discourse-silencer]: https://github.com/discourse/discourse/blob/d452f325649fb2daae49cdc103180b10a3bd0f14/app/services/user_silencer.rb#L28-L114
[drupal-guide]: https://www.drupal.org/docs/8/core/modules/content-moderation/overview
[drupal-editorial]: https://github.com/drupal/drupal/blob/2d587c53511e71c16663b4b9d5ef12e67f18e1be/core/recipes/editorial_workflow/config/workflows.workflow.editorial.yml#L9-L60
[drupal-save]: https://github.com/drupal/drupal/blob/2d587c53511e71c16663b4b9d5ef12e67f18e1be/core/modules/content_moderation/src/EntityOperations.php#L105-L125
[drupal-route]: https://github.com/drupal/drupal/blob/2d587c53511e71c16663b4b9d5ef12e67f18e1be/core/modules/content_moderation/src/Entity/Routing/EntityModerationRouteProvider.php#L73-L99
[drupal-access]: https://github.com/drupal/drupal/blob/2d587c53511e71c16663b4b9d5ef12e67f18e1be/core/modules/content_moderation/src/Access/LatestRevisionCheck.php#L55-L77
[drupal-transition]: https://github.com/drupal/drupal/blob/2d587c53511e71c16663b4b9d5ef12e67f18e1be/core/modules/content_moderation/src/StateTransitionValidation.php#L43-L58
[pressbooks-guide]: https://guide.pressbooks.com/front-matter/what-is-a-webbook/
[pressbooks-adjacent]: https://guide.pressbooks.com/chapter/register-for-a-pressbooks-pub-account/
[pressbooks-privacy]: https://guide.pressbooks.com/chapter/control-your-books-privacy-settings/
[pressbooks-organize-guide]: https://guide.pressbooks.com/chapter/organize/
[pressbooks-organize]: https://github.com/pressbooks/pressbooks/blob/c33ba68f07dc6cbeb76ad9f57e4eecf5d136e330/inc/admin/organize/namespace.php#L21-L75
[pressbooks-navigation]: https://github.com/pressbooks/pressbooks/blob/c33ba68f07dc6cbeb76ad9f57e4eecf5d136e330/inc/class-book.php#L763-L835
[pressbooks-structure]: https://github.com/pressbooks/pressbooks/blob/c33ba68f07dc6cbeb76ad9f57e4eecf5d136e330/inc/class-book.php#L349-L418
[pressbooks-toc-access]: https://github.com/pressbooks/pressbooks/blob/c33ba68f07dc6cbeb76ad9f57e4eecf5d136e330/inc/api/endpoints/controller/class-toc.php#L249-L274
[pressbooks-toc-projection]: https://github.com/pressbooks/pressbooks/blob/c33ba68f07dc6cbeb76ad9f57e4eecf5d136e330/inc/api/endpoints/controller/class-toc.php#L375-L418
