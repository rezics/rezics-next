# Page story coverage map

## Book Library visit

`apps/web/src/stories/library/reading/book-library-catalogue.stories.tsx` mounts the public `/books` entry and its installed destination
compositions. `PublicEntry` and `MemberShelfHandoff` cover the public entry and signed-in shelf handoff.
The public envelopes are illustrative. The member shelf uses the recorded Library transport.

`apps/web/src/stories/discover/search/book-results.stories.tsx` mounts global Search constrained to Books.
`CompleteBookList`, `Empty`, `Sparse` and `UnavailableRecovery` cover the result and recovery states.
All eight locale, phone390/desktop1280 and light/dark globals apply. Native acceptance is tracked separately.

The illustrated Books Zone index is `apps/web/src/stories/zones/books.stories.tsx#Index`
at `pages-books-catalogue--anonymous-browse`.

`apps/web/src/stories/book/works/the-meridian-register.stories.tsx#InlineChapterReturnsToPublishedWindow`
uses the installed Reader and the synthetic Meridian catalogue. Story
`pages-book-catalogue-stress--inline-chapter-returns-to-published-window` opens chapter 561 with Enter from
the second Published Volumes window, reads the exact chapter text, and uses Back to work to restore the same
ranked rows and focus the originating volume. The explicit Reader link carries the cursor and row ID.

## apps/web/src/routes/check-in.tsx

The [installed Check-in contract](../../services/kernel/src/incentive/README.md#global-and-space-check-in)
owns attendance, XP grants and correction disclosure. The routed synthetic stories share the same IDs at
`desktop1280` and `phone390`. The published catalogue at `6ddf311b184c` indexed every ID below.
Browser acceptance is pending.

| State | Viewer | CSF export | Story ID |
| --- | --- | --- | --- |
| Eligible for attendance and a separate XP claim | Member with Global XP grant | apps/web/src/stories/account/check-in/check-in.stories.tsx#Eligible | `pages-account-check-in--eligible` |
| Already checked in and claimed | Member with Global XP grant | apps/web/src/stories/account/check-in/check-in.stories.tsx#CheckedIn | `pages-account-check-in--checked-in` |
| Award and both correction reasons | Member with Global XP grant | apps/web/src/stories/account/check-in/check-in.stories.tsx#RecentXpActivity | `pages-account-check-in--recent-xp-activity` |
| Independent Global and Space state | Member with both XP grants | apps/web/src/stories/account/check-in/check-in.stories.tsx#SiteAndSpace | `pages-account-check-in--site-and-space` |
| Attendance and history denied | Signed-in viewer denied in both scopes | apps/web/src/stories/account/check-in/check-in.stories.tsx#Denied | `pages-account-check-in--denied` |
| Space attendance available with its XP gate closed | Member with Global XP grant only | apps/web/src/stories/account/check-in/check-in.stories.tsx#SpaceXpNotGranted | `pages-account-check-in--space-xp-not-granted` |
| Read and attendance request recovery | Member with Global XP grant | apps/web/src/stories/account/check-in/check-in.stories.tsx#Retry | `pages-account-check-in--retry` |

## Content routes

- `/favorites` uses the shared Favorites list in `apps/web/src/stories/community/favorites/private-favorites.stories.tsx#PrivateList`
  and `#Empty`. The populated fixture covers private notes, manual order, date sort, removal, exact post links
  and withheld sources at `interfaces-community-favorites--private-list`.

- `/studio` mounts the actual signed-in entry with a constructed inventory response in `apps/web/src/stories/content/studio/studio-entry.stories.tsx#Empty`, `apps/web/src/stories/content/studio/studio-entry.stories.tsx#NewDraft` and `apps/web/src/stories/content/studio/studio-entry.stories.tsx#Unavailable`.
- `/editions`, `/editions/new` and `/editions/$id` have the routed examples `apps/web/src/stories/content/editions/creator-editions.stories.tsx#Editions`, `apps/web/src/stories/content/editions/edition-publication.stories.tsx#Selection` and `apps/web/src/stories/content/editions/content-edition.stories.tsx#Published`.
- The notebook and document routes are connected in `apps/web/src/stories/content/knowledge/knowledge-workspace.stories.tsx#Writing` and `apps/web/src/stories/content/knowledge/knowledge-workspace.stories.tsx#PublicReading`.
- The private editor history shows exact saved-revision backlinks in `apps/web/src/stories/content/knowledge/knowledge-history.stories.tsx#ExactBacklinks`.
- The installed public `/knowledge/documents/$id` route opens a synthetic live publication in
  `apps/web/src/stories/content/knowledge/knowledge-public-document-route.stories.tsx#SignInToExactPublication`
  (`pages-knowledge-public-document-route--sign-in-to-exact-publication`). The click observes the Website sign-in
  address with the exact revision, source digest and publication ID. `#WithdrawnPublication`
  (`pages-knowledge-public-document-route--withdrawn-publication`) reads the withdrawn exact publication with
  synthetic copy grants and checks that the source and its copy controls are withheld.

## Private fixed-price Item Market

`apps/web/src/stories/commerce/economy/item-seller.stories.tsx` mounts the Item Market at `/economy/market?panel=items`.
`SellerLifecycle` covers lookup, listing retry and cancellation. `SellerReceipt` opens a sale receipt.
`SellerDenied` and `SellerItemMissing` cover an account without admission and an admitted account without the item.
All four use test fixtures and run in the phone and desktop story projects.

`apps/web/src/stories/commerce/economy/private-economy.stories.tsx#ItemPurchaseReview` mounts the same Item Market
for a buyer. The fixture gives an active listing and a stale expired listing opposite offsets from one visit time.
The play checks the expired listing's unavailable state, then confirms exactly one purchase request for the active
listing and opens its receipt.

See [Storybook for web and UI](storybook.md) for review catalogue rules and the meaning of ledger statuses.

## Private timed item auction

`apps/web/src/stories/commerce/economy/item-auctions.stories.tsx` mounts the shared Market at
`/economy/market?panel=auctions`. `SellerLifecycle` covers finding an owned item, listing it in the zero-fee
points pilot, reopening the exact auction, cancelling before the first bid and reading the custody release.
`SellerCancellationRejected` covers the same pilot when the first valid bid arrives after the seller's read.
`SealedBidReceipt` retains the established buyer story URL and covers interrupted receipt recovery in a separate
scale-two test credit example with a 250 basis point fee.
[Economy capability evidence](../goals/economy.capabilities.md) links the native settlement, mounted permissions and
installed-client checks.

## Private wallet actions

At `/economy/wallet`, `apps/web/src/stories/commerce/economy/wallet-transfer.stories.tsx#SendAndRecoverReceipt`
reviews a transfer, recovers a lost response and opens the debit receipt. `#ReadIncomingReceipt` opens the
recipient's credit receipt with the wallet read scope. The Wallet funding section is illustrated by
`apps/web/src/stories/commerce/economy/wallet-funding.stories.tsx#DepositReviewAndRetry`, `#ReviewWithdrawal`
and `#ReopenWithdrawalReceipt`. The [Economy capability evidence](../goals/economy.capabilities.md) links the
mounted API and scheduled worker scenarios.

## Installed Account, Search and Settings journeys

The following entries exercise the installed page components with synthetic sessions and responses. The same
source IDs apply at desktop and phone widths. The published catalogue at `7d0cc0fdf4d0` indexed these entries.
Browser acceptance is pending.

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Web `/my/footprints`, timeline, empty, unavailable read and exact correction replay | apps/web/src/stories/account/footprints/footprints.stories.tsx#Timeline, apps/web/src/stories/account/footprints/footprints.stories.tsx#Empty, apps/web/src/stories/account/footprints/footprints.stories.tsx#RetryRead, apps/web/src/stories/account/footprints/footprints.stories.tsx#RetryCorrection | `pages-account-footprints--timeline`, `pages-account-footprints--empty`, `pages-account-footprints--retry-read`, `pages-account-footprints--retry-correction` |
| Auth `/step-up`, current advice, retry, credential refusal and interrupted confirmation | apps/auth/src/stories/account/security/step-up-entry.stories.tsx#SignedIn, apps/auth/src/stories/account/security/step-up-entry.stories.tsx#AdviceUnavailable, apps/auth/src/stories/account/security/step-up-entry.stories.tsx#AdviceRetry, apps/auth/src/stories/account/security/step-up-entry.stories.tsx#CredentialRefusal, apps/auth/src/stories/account/security/step-up-entry.stories.tsx#InterruptedConfirmation | `pages-account-step-up--signed-in`, `pages-account-step-up--advice-unavailable`, `pages-account-step-up--advice-retry`, `pages-account-step-up--credential-refusal`, `pages-account-step-up--interrupted-confirmation` |
| Shared `/settings#display` and `/settings#search`, Editor save and Search operator toggle | apps/web/src/stories/account/preferences/settings-reading.stories.tsx#EditorAccountPreference, apps/web/src/stories/account/preferences/settings-reading.stories.tsx#SearchOperatorPreference | `pages-settings-reading-and-display--editor-account-preference`, `pages-settings-reading-and-display--search-operator-preference` |
| Shared `/settings#account`, find, restore and exact replay for a withdrawn catalogue proposal | apps/web/src/stories/account/settings/proposal-recovery.stories.tsx#Ready, apps/web/src/stories/account/settings/proposal-recovery.stories.tsx#Restore, apps/web/src/stories/account/settings/proposal-recovery.stories.tsx#RetryRestore | `pages-account-settings-proposal-recovery--ready`, `pages-account-settings-proposal-recovery--restore`, `pages-account-settings-proposal-recovery--retry-restore` |
| Web `/search/history`, synced results, empty and confirmed single removal | apps/web/src/stories/discover/search/search-history-page.stories.tsx#SyncedHistory, apps/web/src/stories/discover/search/search-history-page.stories.tsx#Empty, apps/web/src/stories/discover/search/search-history-page.stories.tsx#RemoveOne | `pages-discover-search-history--synced-history`, `pages-discover-search-history--empty`, `pages-discover-search-history--remove-one` |

## Reader, authoring and admitted Search entries

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Auth `/signup`, registration advice, field validation, pending submission, verification retry and acknowledged creation | apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#Ready, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#FieldErrors, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#CreationPending, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#VerificationFailure, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#CreationAcknowledged, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#AdviceRetry | `pages-account-sign-up--ready`, `pages-account-sign-up--field-errors`, `pages-account-sign-up--creation-pending`, `pages-account-sign-up--verification-failure`, `pages-account-sign-up--creation-acknowledged`, `pages-account-sign-up--advice-retry` |
| Auth `/signup`, preserve the authorized continuation and account-switch addresses for a viewer who already has a session | apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#AlreadySignedIn | `pages-account-sign-up--already-signed-in` |
| Web `/drafts`, private inventory, empty, exact resume retry and viewer mismatch | apps/web/src/stories/community/drafts/own-drafts-route.stories.tsx#Inventory, apps/web/src/stories/community/drafts/own-drafts-route.stories.tsx#Empty, apps/web/src/stories/community/drafts/own-drafts-route.stories.tsx#ResumeRecovery, apps/web/src/stories/community/drafts/own-drafts-route.stories.tsx#ViewerMismatch | `pages-community-own-drafts--inventory`, `pages-community-own-drafts--empty`, `pages-community-own-drafts--resume-recovery`, `pages-community-own-drafts--viewer-mismatch` |
| Shared `/settings#display`, Library type discovery and unsaved layout draft | apps/web/src/stories/account/preferences/settings-shelf-defaults.stories.tsx#TypeLayoutDraft | `pages-account-settings-shelf-defaults--type-layout-draft` |
| Web `/books/$id/read`, direct publication selection and resuming an exact member checkpoint | apps/web/src/stories/book/reader/installed-reader.stories.tsx#PublicationSelection, apps/web/src/stories/book/reader/installed-reader.stories.tsx#ContinueReading | `pages-book-installed-reader--publication-selection`, `pages-book-installed-reader--continue-reading` |
| Web `/knowledge/new`, Subject chooser and signed-out return with the exact Subject | apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#ChooseSubject, apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#SignedOutHandoff | `pages-knowledge-create-entry--choose-subject`, `pages-knowledge-create-entry--signed-out-handoff` |
| Web `/search/characters`, default platform closure | apps/web/src/stories/discover/search/character-search-entry.stories.tsx#Closed | `pages-discover-character-search--closed` |

The closed Character Search story covers the current refusal. Admitted Character and Release Search coverage
depends on current-reader binding in their installed Web producers. The published catalogue at `13e4810fb3d8` indexed these entries.
Browser acceptance is pending.

## Installed organization, operator, board and watch management

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Auth `/automated/open`, private review, retry and refused approval | apps/auth/src/stories/account/managed-accounts/opening-entry.stories.tsx#Ready, apps/auth/src/stories/account/managed-accounts/opening-entry.stories.tsx#PrivateReview, apps/auth/src/stories/account/managed-accounts/opening-entry.stories.tsx#ReviewRetry, apps/auth/src/stories/account/managed-accounts/opening-entry.stories.tsx#ApprovalRefused | `pages-account-operator-opening--ready`, `pages-account-operator-opening--private-review`, `pages-account-operator-opening--review-retry`, `pages-account-operator-opening--approval-refused` |
| Auth `/organizations/members`, owner and restricted roster, paging and selected-member review before submission | apps/auth/src/stories/account/organizations/membership-entry.stories.tsx#OwnerRoster, apps/auth/src/stories/account/organizations/membership-entry.stories.tsx#RestrictedRoster, apps/auth/src/stories/account/organizations/membership-entry.stories.tsx#ReviewSelectedMember | `pages-account-organization-membership-entry--owner-roster`, `pages-account-organization-membership-entry--restricted-roster`, `pages-account-organization-membership-entry--review-selected-member` |
| Shared `/settings#watches`, switch subscription kind and recover a removal | apps/web/src/stories/account/preferences/settings-watch-management.stories.tsx#Inventory, apps/web/src/stories/account/preferences/settings-watch-management.stories.tsx#RetryRemoval | `pages-account-settings-watch-management--inventory`, `pages-account-settings-watch-management--retry-removal` |
| Web `/boards`, public directory and exact next-page retry | apps/web/src/stories/community/boards/board-directory-route.stories.tsx#FirstPage, apps/web/src/stories/community/boards/board-directory-route.stories.tsx#ContinueAndRetry | `pages-community-board-directory-route--first-page`, `pages-community-board-directory-route--continue-and-retry` |

The published catalogue at `97a23d0e409` indexed all eleven entries. Browser acceptance is pending.

## Saved Shelf, private Knowledge, Reading Insights and device authorization

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Shared `/settings#display`, recover a Shelf layout save and read the stored version | apps/web/src/stories/account/preferences/settings-shelf-defaults.stories.tsx#SaveLayoutReadback | `pages-account-settings-shelf-defaults--save-layout-readback` |
| Web `/knowledge/new`, privately create a notebook and document and read its exact head, or withhold commands without the grants | apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#SignedInCreate, apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#CreateNotGranted | `pages-knowledge-create-entry--signed-in-create`, `pages-knowledge-create-entry--create-not-granted` |
| Web `/library/insights`, open a genuine empty year, retry the private overview and withhold it after refusal | apps/web/src/stories/library/reading/reading-insights-route.stories.tsx#OpenEmptyYear, apps/web/src/stories/library/reading/reading-insights-route.stories.tsx#RetryRead, apps/web/src/stories/library/reading/reading-insights-route.stories.tsx#DeniedReader | `pages-library-reading-insights-route--open-empty-year`, `pages-library-reading-insights-route--retry-read`, `pages-library-reading-insights-route--denied-reader` |
| Auth `/device`, signed-out return, explicit approval, missing platform grant and recovery from a stale review | apps/auth/src/stories/account/security/device-authorization.stories.tsx#SignedOut, apps/auth/src/stories/account/security/device-authorization.stories.tsx#GrantedApproval, apps/auth/src/stories/account/security/device-authorization.stories.tsx#MissingGrant, apps/auth/src/stories/account/security/device-authorization.stories.tsx#StaleReviewRecovery | `pages-account-device-authorization--signed-out`, `pages-account-device-authorization--granted-approval`, `pages-account-device-authorization--missing-grant`, `pages-account-device-authorization--stale-review-recovery` |

These stories use synthetic account responses. The published catalogue at `30ea08f445ef` indexed all ten
new entries and retained the seven Check-in IDs. Browser acceptance is pending.

The [Knowledge Notebook Directory story](https://storybook.rezics.com/?path=/story/pages-knowledge-notebook-directory--open-notebook-and-retry)
starts a synthetic owner at the installed Web `/knowledge` route. Open the owned notebook at
`/knowledge/notebooks/$notebookId`, then choose **Retry this page** after the initial outline read fails.
The recovered outline links to the exact document in that notebook.
The CSF export is `OpenNotebookAndRetry` in `apps/web/src/stories/content/knowledge/knowledge-notebook-directory.stories.tsx`.

## Exact Collection sharing and installed Settings recovery

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Web `/collections/$id`, share the selected occurrence from the ordinary public Collection and open the copied address | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#ShareFromCollection | `pages-collection-exact-member-share--share-from-collection` |
| Web `/collections/$id/members/$memberId`, copy and return to one occurrence among duplicates, with concealed missing and restricted addresses | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#ReadExactOccurrence, apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#MissingOccurrence, apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#RestrictedCollection | `pages-collection-exact-member-share--read-exact-occurrence`, `pages-collection-exact-member-share--missing-occurrence`, `pages-collection-exact-member-share--restricted-collection` |
| Shared `/settings#account`, recover the initial session read and recheck the session after an unconfirmed sign-out POST | apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#RetryInitialSession, apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#ReviewSessionAfterSignOutPost | `pages-account-settings-installed-recovery--retry-initial-session`, `pages-account-settings-installed-recovery--review-session-after-sign-out-post` |

Collection requests use a synthetic fixture at the anonymous point-read boundary. Settings uses the installed
session guard and recovery control. The initial session retry passed in Chromium at `desktop1280` and
`phone390` on the published `757b0a88dd44` build. The sign-out story captures the native form submission in
the iframe. The full sign-out redirect requires a product browser check.

## Subject Sources visit

The Upstream updates region on the Global Subject Sources route is covered by the illustrative
`apps/web/src/stories/subjects/sources/upstream-updates.stories.tsx` exports `RecentReports`, `ContributorFormOpen`
and `UnavailableRead`. The stories use the same disclosure, contributor form and retry controls at desktop and
phone widths. The [Imports acceptance inventory](../goals/imports.capabilities.md#on-demand-contribution-acceptance)
links the installed Web and native checks.

Every route has page stories on recorded or fake API responses for every state a user can meet: populated, empty, long content, preparing or unavailable, error; for each viewer that applies: anonymous, member, owner or curator, suspended; on desktop and phone. Complex surfaces cover every control state. Every interface brief lists the stories it adds. Primitive component stories (shadcn wrappers) are not required.

A state that changes only one region of a page belongs in a shell-free pattern story, using the same recorded or fake data
as the page. A coverage-map cell may name a pattern story export when that export demonstrates the cell's outcome.

Story cells use the exact `apps/web/src/stories/<file>#<export>` reference, `missing`, or `planned: <dependency>`. A reference is coverage only for the state the named story actually renders. `missing` means no page story yet. `planned` means the outcome has no API yet and names the capability it waits for. A recording that fabricates a missing outcome is never coverage. Route file headings are the route inventory; `__root.tsx` is the shared shell, not a route-specific page.

Decision: Library states with an existing API but no exact story export are `missing`; reserve `planned` for outcomes blocked on a missing API. Embedded Subject, Settings and Home regions and Zone consumers remain with their existing route owners.

| Route | State | Viewer | Desktop | Phone |
| ----- | ----- | ------ | ------- | ----- |

## apps/web/src/routes/@{$handle}.tsx

| Route                              | State                   | Viewer    | Desktop                                               | Phone   |
| ---------------------------------- | ----------------------- | --------- | ----------------------------------------------------- | ------- |
| apps/web/src/routes/@{$handle}.tsx | populated               | anonymous | apps/web/src/stories/agent.stories.tsx#Reader         | missing |
| apps/web/src/routes/@{$handle}.tsx | populated               | member    | apps/web/src/stories/agent.stories.tsx#VerifiedPerson | missing |
| apps/web/src/routes/@{$handle}.tsx | populated               | suspended | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | empty                   | anonymous | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | empty                   | member    | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | empty                   | suspended | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | long content            | anonymous | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | long content            | member    | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | long content            | suspended | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | preparing / unavailable | anonymous | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | preparing / unavailable | member    | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | preparing / unavailable | suspended | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | error                   | anonymous | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | error                   | member    | missing                                               | missing |
| apps/web/src/routes/@{$handle}.tsx | error                   | suspended | missing                                               | missing |

## apps/web/src/routes/@{$handle}_.$view.tsx

| Route                                     | State                   | Viewer    | Desktop                                               | Phone   |
| ----------------------------------------- | ----------------------- | --------- | ----------------------------------------------------- | ------- |
| apps/web/src/routes/@{$handle}_.$view.tsx | populated               | anonymous | apps/web/src/stories/agent.stories.tsx#Reader         | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | populated               | member    | apps/web/src/stories/agent.stories.tsx#VerifiedPerson | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | populated               | suspended | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | empty                   | anonymous | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | empty                   | member    | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | empty                   | suspended | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | long content            | anonymous | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | long content            | member    | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | long content            | suspended | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | preparing / unavailable | anonymous | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | preparing / unavailable | member    | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | preparing / unavailable | suspended | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | error                   | anonymous | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | error                   | member    | missing                                               | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | error                   | suspended | missing                                               | missing |

## apps/web/src/routes/__root.tsx

| Route                          | State                   | Viewer    | Desktop | Phone   |
| ------------------------------ | ----------------------- | --------- | ------- | ------- |
| apps/web/src/routes/__root.tsx | populated               | anonymous | missing | missing |
| apps/web/src/routes/__root.tsx | populated               | member    | missing | missing |
| apps/web/src/routes/__root.tsx | populated               | suspended | missing | missing |
| apps/web/src/routes/__root.tsx | empty                   | anonymous | missing | missing |
| apps/web/src/routes/__root.tsx | empty                   | member    | missing | missing |
| apps/web/src/routes/__root.tsx | empty                   | suspended | missing | missing |
| apps/web/src/routes/__root.tsx | long content            | anonymous | missing | missing |
| apps/web/src/routes/__root.tsx | long content            | member    | missing | missing |
| apps/web/src/routes/__root.tsx | long content            | suspended | missing | missing |
| apps/web/src/routes/__root.tsx | preparing / unavailable | anonymous | missing | missing |
| apps/web/src/routes/__root.tsx | preparing / unavailable | member    | missing | missing |
| apps/web/src/routes/__root.tsx | preparing / unavailable | suspended | missing | missing |
| apps/web/src/routes/__root.tsx | error                   | anonymous | missing | missing |
| apps/web/src/routes/__root.tsx | error                   | member    | missing | missing |
| apps/web/src/routes/__root.tsx | error                   | suspended | missing | missing |

## apps/web/src/routes/boards/$id.tsx

| Route                              | State                   | Viewer    | Desktop                                          | Phone   |
| ---------------------------------- | ----------------------- | --------- | ------------------------------------------------ | ------- |
| apps/web/src/routes/boards/$id.tsx | populated               | anonymous | apps/web/src/stories/board.stories.tsx#SignedOut | missing |
| apps/web/src/routes/boards/$id.tsx | populated               | member    | apps/web/src/stories/board.stories.tsx#SignedIn  | missing |
| apps/web/src/routes/boards/$id.tsx | populated               | suspended | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | empty                   | anonymous | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | empty                   | member    | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | empty                   | suspended | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | long content            | anonymous | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | long content            | member    | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | long content            | suspended | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | preparing / unavailable | anonymous | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | preparing / unavailable | member    | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | preparing / unavailable | suspended | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | error                   | anonymous | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | error                   | member    | missing                                          | missing |
| apps/web/src/routes/boards/$id.tsx | error                   | suspended | missing                                          | missing |

## apps/web/src/routes/boards/$id_.moderation.tsx

| Route                                          | State              | Viewer    | Desktop                                                         | Phone                                                           |
| ---------------------------------------------- | ------------------ | --------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| apps/web/src/routes/boards/$id_.moderation.tsx | open reports       | moderator | apps/web/src/stories/moderation/queues/board-reports.stories.tsx#OpenReports | apps/web/src/stories/moderation/queues/board-reports.stories.tsx#OpenReports |
| apps/web/src/routes/boards/$id_.moderation.tsx | pending appeal     | moderator | apps/web/src/stories/moderation/appeals/board-appeals.stories.tsx#Pending     | apps/web/src/stories/moderation/appeals/board-appeals.stories.tsx#Pending     |
| apps/web/src/routes/boards/$id_.moderation.tsx | empty appeal queue | moderator | apps/web/src/stories/moderation/appeals/board-appeals.stories.tsx#Empty       | apps/web/src/stories/moderation/appeals/board-appeals.stories.tsx#Empty       |

## apps/web/src/routes/boards/$id_.new.tsx

| Route                                   | State                   | Viewer    | Desktop                                                  | Phone   |
| --------------------------------------- | ----------------------- | --------- | -------------------------------------------------------- | ------- |
| apps/web/src/routes/boards/$id_.new.tsx | populated               | anonymous | apps/web/src/stories/community/posts/post-editor.stories.tsx#NewThreadEmpty | missing |
| apps/web/src/routes/boards/$id_.new.tsx | populated               | member    | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | populated               | suspended | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | empty                   | anonymous | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | empty                   | member    | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | empty                   | suspended | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | long content            | anonymous | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | long content            | member    | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | long content            | suspended | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | preparing / unavailable | anonymous | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | preparing / unavailable | member    | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | preparing / unavailable | suspended | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | error                   | anonymous | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | error                   | member    | missing                                                  | missing |
| apps/web/src/routes/boards/$id_.new.tsx | error                   | suspended | missing                                                  | missing |

## apps/web/src/routes/collections/$id.tsx

| Route                                   | State                     | Viewer                          | Desktop                                                                             | Phone                                                                               |
| --------------------------------------- | ------------------------- | ------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| apps/web/src/routes/collections/$id.tsx | populated                 | anonymous                       | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor                   | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor                   |
| apps/web/src/routes/collections/$id.tsx | populated                 | member                          | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Curator                         | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Curator                         |
| apps/web/src/routes/collections/$id.tsx | populated                 | suspended                       | missing                                                                             | missing                                                                             |
| apps/web/src/routes/collections/$id.tsx | empty                     | anonymous                       | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty                           | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty                           |
| apps/web/src/routes/collections/$id.tsx | empty                     | member                          | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty                           | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty                           |
| apps/web/src/routes/collections/$id.tsx | empty                     | suspended                       | missing                                                                             | missing                                                                             |
| apps/web/src/routes/collections/$id.tsx | long content              | anonymous                       | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor                   | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor                   |
| apps/web/src/routes/collections/$id.tsx | long content              | member                          | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates              | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates              |
| apps/web/src/routes/collections/$id.tsx | long content              | suspended                       | missing                                                                             | missing                                                                             |
| apps/web/src/routes/collections/$id.tsx | preparing / unavailable   | anonymous                       | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Preparing                       | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Preparing                       |
| apps/web/src/routes/collections/$id.tsx | preparing / unavailable   | member                          | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Preparing                       | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Preparing                       |
| apps/web/src/routes/collections/$id.tsx | preparing / unavailable   | suspended                       | missing                                                                             | missing                                                                             |
| apps/web/src/routes/collections/$id.tsx | error                     | anonymous                       | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateNotFound                 | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateNotFound                 |
| apps/web/src/routes/collections/$id.tsx | error                     | member                          | apps/web/src/stories/lists/collections/library-collection.stories.tsx#RestartAfterEpochChange         | apps/web/src/stories/lists/collections/library-collection.stories.tsx#RestartAfterEpochChange         |
| apps/web/src/routes/collections/$id.tsx | error                     | suspended                       | missing                                                                             | missing                                                                             |
| apps/web/src/routes/collections/$id.tsx | curated                   | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateCurator                  | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateCurator                  |
| apps/web/src/routes/collections/$id.tsx | dynamic                   | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Everything              | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Everything              |
| apps/web/src/routes/collections/$id.tsx | private                   | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateCurator                  | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateCurator                  |
| apps/web/src/routes/collections/$id.tsx | unlisted                  | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#UnlistedVisitor                 | apps/web/src/stories/lists/collections/library-collection.stories.tsx#UnlistedVisitor                 |
| apps/web/src/routes/collections/$id.tsx | public                    | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor                   | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor                   |
| apps/web/src/routes/collections/$id.tsx | curator                   | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Curator                         | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Curator                         |
| apps/web/src/routes/collections/$id.tsx | reader                    | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor                   | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor                   |
| apps/web/src/routes/collections/$id.tsx | empty                     | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty                           | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty                           |
| apps/web/src/routes/collections/$id.tsx | one page                  | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#OnePage                         | apps/web/src/stories/lists/collections/library-collection.stories.tsx#OnePage                         |
| apps/web/src/routes/collections/$id.tsx | many pages                | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#ManyPages                       | apps/web/src/stories/lists/collections/library-collection.stories.tsx#ManyPages                       |
| apps/web/src/routes/collections/$id.tsx | notes                     | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates              | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates              |
| apps/web/src/routes/collections/$id.tsx | duplicate occurrences     | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates              | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates              |
| apps/web/src/routes/collections/$id.tsx | editing                   | member or visitor as applicable | apps/web/src/stories/library/collections/collection-editor.stories.tsx#OwnerEdit                | apps/web/src/stories/library/collections/collection-editor.stories.tsx#OwnerEdit                |
| apps/web/src/routes/collections/$id.tsx | reordering                | member or visitor as applicable | apps/web/src/stories/library/collections/collection-editor.stories.tsx#Reordering               | apps/web/src/stories/library/collections/collection-editor.stories.tsx#Reordering               |
| apps/web/src/routes/collections/$id.tsx | following                 | member or visitor as applicable | apps/web/src/stories/library/collections/library-collection-patterns.stories.tsx#FollowingEnabled       | apps/web/src/stories/library/collections/library-collection-patterns.stories.tsx#FollowingEnabled       |
| apps/web/src/routes/collections/$id.tsx | Everything                | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Everything              | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Everything              |
| apps/web/src/routes/collections/$id.tsx | state                     | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#State                   | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#State                   |
| apps/web/src/routes/collections/$id.tsx | Liked                     | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Liked                   | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Liked                   |
| apps/web/src/routes/collections/$id.tsx | property filters          | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#Reference               | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#Reference               |
| apps/web/src/routes/collections/$id.tsx | concept selected          | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#ConceptSelected         | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#ConceptSelected         |
| apps/web/src/routes/collections/$id.tsx | quantity range            | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#WordRangeApplied        | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#WordRangeApplied        |
| apps/web/src/routes/collections/$id.tsx | combined filters          | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#ActualCombined          | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#ActualCombined          |
| apps/web/src/routes/collections/$id.tsx | no matches                | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#NoMatches               | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#NoMatches               |
| apps/web/src/routes/collections/$id.tsx | preparing / unsupported   | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#Preparing               | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#Preparing               |
| apps/web/src/routes/collections/$id.tsx | filter source unavailable | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#FilterSourceUnavailable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#FilterSourceUnavailable |
| apps/web/src/routes/collections/$id.tsx | bulk                      | curator                         | apps/web/src/stories/library/collections/collection-editor.stories.tsx#Selection                | apps/web/src/stories/library/collections/collection-editor.stories.tsx#Selection                |
| apps/web/src/routes/collections/$id.tsx | export                    | curator                         | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicItemListExport            | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicItemListExport            |
| apps/web/src/routes/collections/$id.tsx | Zone mounts               | curator                         | missing                                                                             | missing                                                                             |

## apps/web/src/routes/collections/new.tsx

| Route                                   | State                   | Viewer           | Desktop                                                            | Phone                                                              |
| --------------------------------------- | ----------------------- | ---------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| apps/web/src/routes/collections/new.tsx | populated               | member           | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid   | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid   |
| apps/web/src/routes/collections/new.tsx | populated               | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid   | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid   |
| apps/web/src/routes/collections/new.tsx | populated               | suspended        | missing                                                            | missing                                                            |
| apps/web/src/routes/collections/new.tsx | empty                   | member           | apps/web/src/stories/library/collections/library-collections.stories.tsx#NewCollection | apps/web/src/stories/library/collections/library-collections.stories.tsx#NewCollection |
| apps/web/src/routes/collections/new.tsx | empty                   | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#NewCollection | apps/web/src/stories/library/collections/library-collections.stories.tsx#NewCollection |
| apps/web/src/routes/collections/new.tsx | empty                   | suspended        | missing                                                            | missing                                                            |
| apps/web/src/routes/collections/new.tsx | long content            | member           | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid   | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid   |
| apps/web/src/routes/collections/new.tsx | long content            | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid   | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid   |
| apps/web/src/routes/collections/new.tsx | long content            | suspended        | missing                                                            | missing                                                            |
| apps/web/src/routes/collections/new.tsx | preparing / unavailable | member           | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreatePending | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreatePending |
| apps/web/src/routes/collections/new.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreatePending | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreatePending |
| apps/web/src/routes/collections/new.tsx | preparing / unavailable | suspended        | missing                                                            | missing                                                            |
| apps/web/src/routes/collections/new.tsx | error                   | member           | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateFailed  | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateFailed  |
| apps/web/src/routes/collections/new.tsx | error                   | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateFailed  | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateFailed  |
| apps/web/src/routes/collections/new.tsx | error                   | suspended        | missing                                                            | missing                                                            |

## apps/web/src/routes/curate/presentation.tsx

| Route                                       | State                   | Viewer           | Desktop | Phone   |
| ------------------------------------------- | ----------------------- | ---------------- | ------- | ------- |
| apps/web/src/routes/curate/presentation.tsx | populated               | member           | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | populated               | owner or curator | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | populated               | suspended        | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | empty                   | member           | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | empty                   | owner or curator | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | empty                   | suspended        | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | long content            | member           | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | long content            | owner or curator | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | long content            | suspended        | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | preparing / unavailable | member           | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | preparing / unavailable | owner or curator | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | preparing / unavailable | suspended        | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | error                   | member           | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | error                   | owner or curator | missing | missing |
| apps/web/src/routes/curate/presentation.tsx | error                   | suspended        | missing | missing |

## apps/web/src/routes/index.tsx

| Route                         | State                   | Viewer    | Desktop                                                         | Phone   |
| ----------------------------- | ----------------------- | --------- | --------------------------------------------------------------- | ------- |
| apps/web/src/routes/index.tsx | populated               | anonymous | apps/web/src/stories/feeds/home/home-feed.stories.tsx#SignedOut | missing |
| apps/web/src/routes/index.tsx | populated               | member    | apps/web/src/stories/feeds/home/home-feed.stories.tsx#SignedIn  | missing |
| apps/web/src/routes/index.tsx | populated               | suspended | missing                                                         | missing |
| apps/web/src/routes/index.tsx | empty                   | anonymous | missing                                                         | missing |
| apps/web/src/routes/index.tsx | empty                   | member    | missing                                                         | missing |
| apps/web/src/routes/index.tsx | empty                   | suspended | missing                                                         | missing |
| apps/web/src/routes/index.tsx | long content            | anonymous | missing                                                         | missing |
| apps/web/src/routes/index.tsx | long content            | member    | missing                                                         | missing |
| apps/web/src/routes/index.tsx | long content            | suspended | missing                                                         | missing |
| apps/web/src/routes/index.tsx | preparing / unavailable | anonymous | missing                                                         | missing |
| apps/web/src/routes/index.tsx | preparing / unavailable | member    | missing                                                         | missing |
| apps/web/src/routes/index.tsx | preparing / unavailable | suspended | missing                                                         | missing |
| apps/web/src/routes/index.tsx | error                   | anonymous | missing                                                         | missing |
| apps/web/src/routes/index.tsx | error                   | member    | missing                                                         | missing |
| apps/web/src/routes/index.tsx | error                   | suspended | missing                                                         | missing |

## apps/web/src/routes/inbox_.notice.tsx

`apps/web/src/stories/account/inbox/notice-details.stories.tsx#Reply` opens the exact notice read using the reply from
the mixed Inbox fixture. `#ReportOutcome` shows a reporter receipt with unavailable target context and the captured
Unread return address. Both stories mount the signed-in Inbox Detail route with illustrative native responses.

## apps/web/src/routes/messages.tsx

`apps/web/src/stories/account/messaging/messaging.stories.tsx#Inbox` renders a granted account's
conversation list with incoming and outgoing requests on desktop and phone. `#Empty`, `#RecoverInbox` and `#Closed`
show an empty inbox, recovery after a failed read and denial on a deep link. `#AcceptRequest` opens a request and
switches to the active conversation after acceptance. `#ExistingDirectFromProfile` opens an existing request from
the public profile's message address.

`#GroupConversation` shows group history and management at both widths.
`#RetrySend` checks replay of a failed send through the same command ID. `#LeaveGroup` withdraws an invitation
and checks that departure removes the conversation and its history from view. The stories mount the routed workspace
with illustrative Messaging port responses. Native SDK verification runs separately.

## apps/web/src/routes/library/collections.tsx

| Route                                       | State                          | Viewer                          | Desktop                                                                        | Phone                                                                          |
| ------------------------------------------- | ------------------------------ | ------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| apps/web/src/routes/library/collections.tsx | populated                      | member                          | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections           | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections           |
| apps/web/src/routes/library/collections.tsx | populated                      | owner or curator                | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections           | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections           |
| apps/web/src/routes/library/collections.tsx | populated                      | suspended                       | missing                                                                        | missing                                                                        |
| apps/web/src/routes/library/collections.tsx | empty                          | member                          | apps/web/src/stories/library/collections/library-collections.stories.tsx#NoCollections             | apps/web/src/stories/library/collections/library-collections.stories.tsx#NoCollections             |
| apps/web/src/routes/library/collections.tsx | empty                          | owner or curator                | apps/web/src/stories/library/collections/library-collections.stories.tsx#NoCollections             | apps/web/src/stories/library/collections/library-collections.stories.tsx#NoCollections             |
| apps/web/src/routes/library/collections.tsx | empty                          | suspended                       | missing                                                                        | missing                                                                        |
| apps/web/src/routes/library/collections.tsx | long content                   | member                          | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections           | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections           |
| apps/web/src/routes/library/collections.tsx | long content                   | owner or curator                | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections           | apps/web/src/stories/library/collections/library-collections.stories.tsx#ManyCollections           |
| apps/web/src/routes/library/collections.tsx | long content                   | suspended                       | missing                                                                        | missing                                                                        |
| apps/web/src/routes/library/collections.tsx | preparing / unavailable        | member                          | apps/web/src/stories/library/collections/library-collections.stories.tsx#Unavailable               | apps/web/src/stories/library/collections/library-collections.stories.tsx#Unavailable               |
| apps/web/src/routes/library/collections.tsx | preparing / unavailable        | owner or curator                | apps/web/src/stories/library/collections/library-collections.stories.tsx#Unavailable               | apps/web/src/stories/library/collections/library-collections.stories.tsx#Unavailable               |
| apps/web/src/routes/library/collections.tsx | preparing / unavailable        | suspended                       | missing                                                                        | missing                                                                        |
| apps/web/src/routes/library/collections.tsx | error                          | member                          | apps/web/src/stories/library/collections/library-collections.stories.tsx#Error                     | apps/web/src/stories/library/collections/library-collections.stories.tsx#Error                     |
| apps/web/src/routes/library/collections.tsx | error                          | owner or curator                | apps/web/src/stories/library/collections/library-collections.stories.tsx#Error                     | apps/web/src/stories/library/collections/library-collections.stories.tsx#Error                     |
| apps/web/src/routes/library/collections.tsx | error                          | suspended                       | missing                                                                        | missing                                                                        |
| apps/web/src/routes/library/collections.tsx | no pins                        | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsNoPins         | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsNoPins         |
| apps/web/src/routes/library/collections.tsx | three pins                     | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsThreePins      | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsThreePins      |
| apps/web/src/routes/library/collections.tsx | nine pins                      | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsNinePins       | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsNinePins       |
| apps/web/src/routes/library/collections.tsx | unavailable pin target         | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsUnavailablePin | apps/web/src/stories/library/collections/library-collections.stories.tsx#CollectionsUnavailablePin |
| apps/web/src/routes/library/collections.tsx | pins unavailable               | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinsUnavailable           | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinsUnavailable           |
| apps/web/src/routes/library/collections.tsx | phone Collection selector open | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#SelectorOpen              | apps/web/src/stories/library/collections/library-collections.stories.tsx#SelectorOpen              |
| apps/web/src/routes/library/collections.tsx | pin and unpin                  | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinAndUnpin               | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinAndUnpin               |
| apps/web/src/routes/library/collections.tsx | pin order changed              | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#MovePinnedCollection      | apps/web/src/stories/library/collections/library-collections.stories.tsx#MovePinnedCollection      |
| apps/web/src/routes/library/collections.tsx | pin revision conflict          | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinConflict               | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinConflict               |
| apps/web/src/routes/library/collections.tsx | pin list at capacity           | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinAtCapacity             | apps/web/src/stories/library/collections/library-collections.stories.tsx#PinAtCapacity             |

## apps/web/src/routes/library/copies.tsx

| Route                                  | State                   | Viewer           | Desktop                                                     | Phone                                                       |
| -------------------------------------- | ----------------------- | ---------------- | ----------------------------------------------------------- | ----------------------------------------------------------- |
| apps/web/src/routes/library/copies.tsx | populated               | member           | apps/web/src/stories/library-copies.stories.tsx#ManyCopies  | apps/web/src/stories/library-copies.stories.tsx#ManyCopies  |
| apps/web/src/routes/library/copies.tsx | populated               | owner or curator | apps/web/src/stories/library-copies.stories.tsx#ManyCopies  | apps/web/src/stories/library-copies.stories.tsx#ManyCopies  |
| apps/web/src/routes/library/copies.tsx | populated               | suspended        | missing                                                     | missing                                                     |
| apps/web/src/routes/library/copies.tsx | empty                   | member           | apps/web/src/stories/library-copies.stories.tsx#None        | apps/web/src/stories/library-copies.stories.tsx#None        |
| apps/web/src/routes/library/copies.tsx | empty                   | owner or curator | apps/web/src/stories/library-copies.stories.tsx#None        | apps/web/src/stories/library-copies.stories.tsx#None        |
| apps/web/src/routes/library/copies.tsx | empty                   | suspended        | missing                                                     | missing                                                     |
| apps/web/src/routes/library/copies.tsx | long content            | member           | apps/web/src/stories/library-copies.stories.tsx#LongContent | apps/web/src/stories/library-copies.stories.tsx#LongContent |
| apps/web/src/routes/library/copies.tsx | long content            | owner or curator | apps/web/src/stories/library-copies.stories.tsx#LongContent | apps/web/src/stories/library-copies.stories.tsx#LongContent |
| apps/web/src/routes/library/copies.tsx | long content            | suspended        | missing                                                     | missing                                                     |
| apps/web/src/routes/library/copies.tsx | preparing / unavailable | member           | apps/web/src/stories/library-copies.stories.tsx#Unavailable | apps/web/src/stories/library-copies.stories.tsx#Unavailable |
| apps/web/src/routes/library/copies.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library-copies.stories.tsx#Unavailable | apps/web/src/stories/library-copies.stories.tsx#Unavailable |
| apps/web/src/routes/library/copies.tsx | preparing / unavailable | suspended        | missing                                                     | missing                                                     |
| apps/web/src/routes/library/copies.tsx | error                   | member           | apps/web/src/stories/library-copies.stories.tsx#Error       | apps/web/src/stories/library-copies.stories.tsx#Error       |
| apps/web/src/routes/library/copies.tsx | error                   | owner or curator | apps/web/src/stories/library-copies.stories.tsx#Error       | apps/web/src/stories/library-copies.stories.tsx#Error       |
| apps/web/src/routes/library/copies.tsx | error                   | suspended        | missing                                                     | missing                                                     |

## Exact Copy and Loan details

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Web `/library/copies/$id`, open a selected holding as its owner or conceal it from a different member | apps/web/src/stories/library-copies.stories.tsx#ExactCopyOwner, apps/web/src/stories/library-copies.stories.tsx#ExactCopyConcealed | `pages-library-copies--exact-copy-owner`, `pages-library-copies--exact-copy-concealed` |
| Web `/library/loans/$id`, open the addressed overdue or undated loan or conceal it from a different member | apps/web/src/stories/library-loans.stories.tsx#ExactLoanOverdue, apps/web/src/stories/library-loans.stories.tsx#ExactLoanUndated, apps/web/src/stories/library-loans.stories.tsx#ExactLoanConcealed | `pages-library-loans--exact-loan-overdue`, `pages-library-loans--exact-loan-undated`, `pages-library-loans--exact-loan-concealed` |

These synthetic fixtures mount the installed routes and their existing point-read adapters. Index publication,
desktop and phone interaction acceptance remain pending.

## apps/web/src/routes/library/following.tsx

| Route                                     | State                   | Viewer                          | Desktop                                                            | Phone                                                              |
| ----------------------------------------- | ----------------------- | ------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| apps/web/src/routes/library/following.tsx | populated               | member                          | apps/web/src/stories/library-following.stories.tsx#SignedIn        | apps/web/src/stories/library-following.stories.tsx#SignedIn        |
| apps/web/src/routes/library/following.tsx | populated               | owner or curator                | apps/web/src/stories/library-following.stories.tsx#SignedIn        | apps/web/src/stories/library-following.stories.tsx#SignedIn        |
| apps/web/src/routes/library/following.tsx | populated               | suspended                       | missing                                                            | missing                                                            |
| apps/web/src/routes/library/following.tsx | empty                   | member                          | apps/web/src/stories/library-following.stories.tsx#Empty           | apps/web/src/stories/library-following.stories.tsx#Empty           |
| apps/web/src/routes/library/following.tsx | empty                   | owner or curator                | apps/web/src/stories/library-following.stories.tsx#Empty           | apps/web/src/stories/library-following.stories.tsx#Empty           |
| apps/web/src/routes/library/following.tsx | empty                   | suspended                       | missing                                                            | missing                                                            |
| apps/web/src/routes/library/following.tsx | long content            | member                          | apps/web/src/stories/library-following.stories.tsx#LongContent     | apps/web/src/stories/library-following.stories.tsx#LongContent     |
| apps/web/src/routes/library/following.tsx | long content            | owner or curator                | apps/web/src/stories/library-following.stories.tsx#LongContent     | apps/web/src/stories/library-following.stories.tsx#LongContent     |
| apps/web/src/routes/library/following.tsx | long content            | suspended                       | missing                                                            | missing                                                            |
| apps/web/src/routes/library/following.tsx | preparing / unavailable | member                          | apps/web/src/stories/library-following.stories.tsx#Unavailable     | apps/web/src/stories/library-following.stories.tsx#Unavailable     |
| apps/web/src/routes/library/following.tsx | preparing / unavailable | owner or curator                | apps/web/src/stories/library-following.stories.tsx#Unavailable     | apps/web/src/stories/library-following.stories.tsx#Unavailable     |
| apps/web/src/routes/library/following.tsx | preparing / unavailable | suspended                       | missing                                                            | missing                                                            |
| apps/web/src/routes/library/following.tsx | error                   | member                          | apps/web/src/stories/library-following.stories.tsx#Error           | apps/web/src/stories/library-following.stories.tsx#Error           |
| apps/web/src/routes/library/following.tsx | error                   | owner or curator                | apps/web/src/stories/library-following.stories.tsx#Error           | apps/web/src/stories/library-following.stories.tsx#Error           |
| apps/web/src/routes/library/following.tsx | error                   | suspended                       | missing                                                            | missing                                                            |
| apps/web/src/routes/library/following.tsx | hidden target           | member or visitor as applicable | apps/web/src/stories/library-following.stories.tsx#HiddenTarget    | apps/web/src/stories/library-following.stories.tsx#HiddenTarget    |
| apps/web/src/routes/library/following.tsx | unfollow failure        | member                          | apps/web/src/stories/library-following.stories.tsx#UnfollowFailure | apps/web/src/stories/library-following.stories.tsx#UnfollowFailure |
| apps/web/src/routes/library/following.tsx | ListRow behavior        | member or visitor as applicable | apps/web/src/stories/library-following.stories.tsx#ListRowBehavior | apps/web/src/stories/library-following.stories.tsx#ListRowBehavior |
| apps/web/src/routes/library/following.tsx | phone menu sheet open   | member                          | apps/web/src/stories/library-following.stories.tsx#UnfollowMenu    | apps/web/src/stories/library-following.stories.tsx#UnfollowMenu    |
| apps/web/src/routes/library/following.tsx | desktop menu open       | member                          | apps/web/src/stories/library-following.stories.tsx#UnfollowMenu    | apps/web/src/stories/library-following.stories.tsx#UnfollowMenu    |

## apps/web/src/routes/library/import-vndb.tsx

Named owner lifecycle states use recorded Library rows and native-shaped import pages. Browser and seeded native walks remain integration.

| Route                                       | State                  | Viewer       | Desktop                                                         | Phone                                                           |
| ------------------------------------------- | ---------------------- | ------------ | --------------------------------------------------------------- | --------------------------------------------------------------- |
| apps/web/src/routes/library/import-vndb.tsx | private owner preview  | owner        | apps/web/src/stories/m1-vndb-import.stories.tsx#Review          | apps/web/src/stories/m1-vndb-import.stories.tsx#Review          |
| apps/web/src/routes/library/import-vndb.tsx | explicit score review  | owner        | apps/web/src/stories/m1-vndb-import.stories.tsx#ScoreReview     | apps/web/src/stories/m1-vndb-import.stories.tsx#ScoreReview     |
| apps/web/src/routes/library/import-vndb.tsx | partial result         | owner        | apps/web/src/stories/m1-vndb-import.stories.tsx#Results         | apps/web/src/stories/m1-vndb-import.stories.tsx#Results         |
| apps/web/src/routes/library/import-vndb.tsx | unchanged reopen       | owner        | apps/web/src/stories/m1-vndb-import.stories.tsx#UnchangedReopen | apps/web/src/stories/m1-vndb-import.stories.tsx#UnchangedReopen |
| apps/web/src/routes/library/import-vndb.tsx | changed reimport       | owner        | apps/web/src/stories/m1-vndb-import.stories.tsx#ChangedReimport | apps/web/src/stories/m1-vndb-import.stories.tsx#ChangedReimport |
| apps/web/src/routes/library/import-vndb.tsx | current Library return | owner        | apps/web/src/stories/m1-vndb-import.stories.tsx#LibraryReturn   | apps/web/src/stories/m1-vndb-import.stories.tsx#LibraryReturn   |
| apps/web/src/routes/library/import-vndb.tsx | privacy                | other member | apps/web/src/stories/m1-vndb-import.stories.tsx#OtherViewer     | apps/web/src/stories/m1-vndb-import.stories.tsx#OtherViewer     |

## apps/web/src/routes/library/index.tsx

| Route                                 | State                                        | Viewer                          | Desktop                                                                         | Phone                                                                           |
| ------------------------------------- | -------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| apps/web/src/routes/library/index.tsx | populated                                    | member                          | apps/web/src/stories/library/shelf/library-entries.stories.tsx#SignedIn                       | apps/web/src/stories/library/shelf/library-entries.stories.tsx#SignedIn                       |
| apps/web/src/routes/library/index.tsx | populated                                    | owner or curator                | apps/web/src/stories/library/shelf/library-entries.stories.tsx#SignedIn                       | apps/web/src/stories/library/shelf/library-entries.stories.tsx#SignedIn                       |
| apps/web/src/routes/library/index.tsx | populated                                    | suspended                       | missing                                                                         | missing                                                                         |
| apps/web/src/routes/library/index.tsx | empty                                        | member                          | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Empty                      | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Empty                      |
| apps/web/src/routes/library/index.tsx | empty                                        | owner or curator                | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Empty                      | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Empty                      |
| apps/web/src/routes/library/index.tsx | empty                                        | suspended                       | missing                                                                         | missing                                                                         |
| apps/web/src/routes/library/index.tsx | long content                                 | member                          | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#LongContent                | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#LongContent                |
| apps/web/src/routes/library/index.tsx | long content                                 | owner or curator                | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#LongContent                | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#LongContent                |
| apps/web/src/routes/library/index.tsx | long content                                 | suspended                       | missing                                                                         | missing                                                                         |
| apps/web/src/routes/library/index.tsx | preparing / unavailable                      | member                          | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Unavailable                | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Unavailable                |
| apps/web/src/routes/library/index.tsx | preparing / unavailable                      | owner or curator                | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Unavailable                | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Unavailable                |
| apps/web/src/routes/library/index.tsx | preparing / unavailable                      | suspended                       | missing                                                                         | missing                                                                         |
| apps/web/src/routes/library/index.tsx | error                                        | member                          | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Error                      | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Error                      |
| apps/web/src/routes/library/index.tsx | error                                        | owner or curator                | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Error                      | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Error                      |
| apps/web/src/routes/library/index.tsx | error                                        | suspended                       | missing                                                                         | missing                                                                         |
| apps/web/src/routes/library/index.tsx | tracked entries list in grid, list and table | member or visitor as applicable | apps/web/src/stories/library-patterns.stories.tsx#EntryPresentations            | apps/web/src/stories/library-patterns.stories.tsx#EntryPresentations            |
| apps/web/src/routes/library/index.tsx | grid small                                   | member or visitor as applicable | apps/web/src/stories/library-patterns.stories.tsx#SmallEntryGrid                | apps/web/src/stories/library-patterns.stories.tsx#SmallEntryGrid                |
| apps/web/src/routes/library/index.tsx | grid medium                                  | member or visitor as applicable | apps/web/src/stories/library-patterns.stories.tsx#MediumEntryGrid               | apps/web/src/stories/library-patterns.stories.tsx#MediumEntryGrid               |
| apps/web/src/routes/library/index.tsx | grid large                                   | member or visitor as applicable | apps/web/src/stories/library-patterns.stories.tsx#LargeEntryGrid                | apps/web/src/stories/library-patterns.stories.tsx#LargeEntryGrid                |
| apps/web/src/routes/library/index.tsx | each grid size                               | member or visitor as applicable | apps/web/src/stories/library-patterns.stories.tsx#EntryGridSizes                | apps/web/src/stories/library-patterns.stories.tsx#EntryGridSizes                |
| apps/web/src/routes/library/index.tsx | state filter active                          | member or visitor as applicable | apps/web/src/stories/library-patterns.stories.tsx#StateFilterActive             | apps/web/src/stories/library-patterns.stories.tsx#StateFilterActive             |
| apps/web/src/routes/library/index.tsx | selection mode                               | member or visitor as applicable | apps/web/src/stories/library-patterns.stories.tsx#SelectionMode                 | apps/web/src/stories/library-patterns.stories.tsx#SelectionMode                 |
| apps/web/src/routes/library/index.tsx | status chip for each state                   | member or visitor as applicable | apps/web/src/stories/library-patterns.stories.tsx#ProfileStateDestinations      | apps/web/src/stories/library-patterns.stories.tsx#ProfileStateDestinations      |
| apps/web/src/routes/library/index.tsx | Continue with fraction progress              | member or visitor as applicable | apps/web/src/stories/library-continue-patterns.stories.tsx#FractionProgress     | apps/web/src/stories/library-continue-patterns.stories.tsx#FractionProgress     |
| apps/web/src/routes/library/index.tsx | Continue with position-only progress         | member or visitor as applicable | apps/web/src/stories/library-continue-patterns.stories.tsx#PositionOnlyProgress | apps/web/src/stories/library-continue-patterns.stories.tsx#PositionOnlyProgress |
| apps/web/src/routes/library/index.tsx | Continue with no progress                    | member or visitor as applicable | apps/web/src/stories/library-continue-patterns.stories.tsx#NoProgress           | apps/web/src/stories/library-continue-patterns.stories.tsx#NoProgress           |
| apps/web/src/routes/library/index.tsx | Continue present                             | member                          | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#ContinuePresent            | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#ContinuePresent            |
| apps/web/src/routes/library/index.tsx | Continue absent                              | member                          | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Empty             | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#Empty             |
| apps/web/src/routes/library/index.tsx | Collection navigation: none                  | member or visitor as applicable | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#None     | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#None     |
| apps/web/src/routes/library/index.tsx | Collection navigation: some                  | member or visitor as applicable | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#Some     | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#Some     |
| apps/web/src/routes/library/index.tsx | Collection navigation: many                  | member or visitor as applicable | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#Many     | apps/web/src/stories/library/collections/library-collection-shortcuts-patterns.stories.tsx#Many     |
| apps/web/src/routes/library/index.tsx | Everything and Liked Collections             | member or visitor as applicable | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#EverythingAndLiked         | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#EverythingAndLiked         |
| apps/web/src/routes/library/index.tsx | pinned Collections                           | member or visitor as applicable | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#PinnedCollections          | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#PinnedCollections          |
| apps/web/src/routes/library/index.tsx | pins unavailable                             | member or visitor as applicable | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#PinsUnavailable            | apps/web/src/stories/library/shelf/library-page-states.stories.tsx#PinsUnavailable            |
| apps/web/src/routes/library/index.tsx | no pins                                      | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryNoPins              | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryNoPins              |
| apps/web/src/routes/library/index.tsx | three pins                                   | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryThreePins           | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryThreePins           |
| apps/web/src/routes/library/index.tsx | nine pins                                    | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryNinePins            | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryNinePins            |
| apps/web/src/routes/library/index.tsx | unavailable pin target                       | member or visitor as applicable | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryUnavailablePin      | apps/web/src/stories/library/collections/library-collections.stories.tsx#LibraryUnavailablePin      |
| apps/web/src/routes/library/index.tsx | phone Collection selector open               | member or visitor as applicable | apps/web/src/stories/library/shelf/library-navigation-patterns.stories.tsx#SelectorOpen       | apps/web/src/stories/library/shelf/library-navigation-patterns.stories.tsx#SelectorOpen       |

## apps/web/src/routes/library/progress.$id.tsx

| Route                                        | State                   | Viewer           | Desktop                                                                | Phone                                                                  |
| -------------------------------------------- | ----------------------- | ---------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| apps/web/src/routes/library/progress.$id.tsx | populated               | member           | apps/web/src/stories/library-progress-session.stories.tsx#SignedIn     | apps/web/src/stories/library-progress-session.stories.tsx#SignedIn     |
| apps/web/src/routes/library/progress.$id.tsx | populated               | owner or curator | apps/web/src/stories/library-progress-session.stories.tsx#SignedIn     | apps/web/src/stories/library-progress-session.stories.tsx#SignedIn     |
| apps/web/src/routes/library/progress.$id.tsx | populated               | suspended        | missing                                                                | missing                                                                |
| apps/web/src/routes/library/progress.$id.tsx | empty                   | member           | apps/web/src/stories/library-progress-session.stories.tsx#EmptyChanges | apps/web/src/stories/library-progress-session.stories.tsx#EmptyChanges |
| apps/web/src/routes/library/progress.$id.tsx | empty                   | owner or curator | apps/web/src/stories/library-progress-session.stories.tsx#EmptyChanges | apps/web/src/stories/library-progress-session.stories.tsx#EmptyChanges |
| apps/web/src/routes/library/progress.$id.tsx | empty                   | suspended        | missing                                                                | missing                                                                |
| apps/web/src/routes/library/progress.$id.tsx | long content            | member           | apps/web/src/stories/library-progress-session.stories.tsx#LongContent  | apps/web/src/stories/library-progress-session.stories.tsx#LongContent  |
| apps/web/src/routes/library/progress.$id.tsx | long content            | owner or curator | apps/web/src/stories/library-progress-session.stories.tsx#LongContent  | apps/web/src/stories/library-progress-session.stories.tsx#LongContent  |
| apps/web/src/routes/library/progress.$id.tsx | long content            | suspended        | missing                                                                | missing                                                                |
| apps/web/src/routes/library/progress.$id.tsx | preparing / unavailable | member           | apps/web/src/stories/library-progress-session.stories.tsx#Unavailable  | apps/web/src/stories/library-progress-session.stories.tsx#Unavailable  |
| apps/web/src/routes/library/progress.$id.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library-progress-session.stories.tsx#Unavailable  | apps/web/src/stories/library-progress-session.stories.tsx#Unavailable  |
| apps/web/src/routes/library/progress.$id.tsx | preparing / unavailable | suspended        | missing                                                                | missing                                                                |
| apps/web/src/routes/library/progress.$id.tsx | error                   | member           | apps/web/src/stories/library-progress-session.stories.tsx#Error        | apps/web/src/stories/library-progress-session.stories.tsx#Error        |
| apps/web/src/routes/library/progress.$id.tsx | error                   | owner or curator | apps/web/src/stories/library-progress-session.stories.tsx#Error        | apps/web/src/stories/library-progress-session.stories.tsx#Error        |
| apps/web/src/routes/library/progress.$id.tsx | error                   | suspended        | missing                                                                | missing                                                                |

## apps/web/src/routes/library/progress.index.tsx

| Route                                          | State                   | Viewer           | Desktop                                                       | Phone                                                         |
| ---------------------------------------------- | ----------------------- | ---------------- | ------------------------------------------------------------- | ------------------------------------------------------------- |
| apps/web/src/routes/library/progress.index.tsx | populated               | member           | apps/web/src/stories/library-progress.stories.tsx#SignedIn    | apps/web/src/stories/library-progress.stories.tsx#SignedIn    |
| apps/web/src/routes/library/progress.index.tsx | populated               | owner or curator | apps/web/src/stories/library-progress.stories.tsx#SignedIn    | apps/web/src/stories/library-progress.stories.tsx#SignedIn    |
| apps/web/src/routes/library/progress.index.tsx | populated               | suspended        | missing                                                       | missing                                                       |
| apps/web/src/routes/library/progress.index.tsx | empty                   | member           | apps/web/src/stories/library-progress.stories.tsx#Empty       | apps/web/src/stories/library-progress.stories.tsx#Empty       |
| apps/web/src/routes/library/progress.index.tsx | empty                   | owner or curator | apps/web/src/stories/library-progress.stories.tsx#Empty       | apps/web/src/stories/library-progress.stories.tsx#Empty       |
| apps/web/src/routes/library/progress.index.tsx | empty                   | suspended        | missing                                                       | missing                                                       |
| apps/web/src/routes/library/progress.index.tsx | long content            | member           | apps/web/src/stories/library-progress.stories.tsx#LongContent | apps/web/src/stories/library-progress.stories.tsx#LongContent |
| apps/web/src/routes/library/progress.index.tsx | long content            | owner or curator | apps/web/src/stories/library-progress.stories.tsx#LongContent | apps/web/src/stories/library-progress.stories.tsx#LongContent |
| apps/web/src/routes/library/progress.index.tsx | long content            | suspended        | missing                                                       | missing                                                       |
| apps/web/src/routes/library/progress.index.tsx | preparing / unavailable | member           | apps/web/src/stories/library-progress.stories.tsx#Unavailable | apps/web/src/stories/library-progress.stories.tsx#Unavailable |
| apps/web/src/routes/library/progress.index.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library-progress.stories.tsx#Unavailable | apps/web/src/stories/library-progress.stories.tsx#Unavailable |
| apps/web/src/routes/library/progress.index.tsx | preparing / unavailable | suspended        | missing                                                       | missing                                                       |
| apps/web/src/routes/library/progress.index.tsx | error                   | member           | apps/web/src/stories/library-progress.stories.tsx#Error       | apps/web/src/stories/library-progress.stories.tsx#Error       |
| apps/web/src/routes/library/progress.index.tsx | error                   | owner or curator | apps/web/src/stories/library-progress.stories.tsx#Error       | apps/web/src/stories/library-progress.stories.tsx#Error       |
| apps/web/src/routes/library/progress.index.tsx | error                   | suspended        | missing                                                       | missing                                                       |

## apps/web/src/routes/library/operations/$id.tsx

| Route                                          | State                 | Viewer           | Desktop | Phone   |
| ---------------------------------------------- | --------------------- | ---------------- | ------- | ------- |
| apps/web/src/routes/library/operations/$id.tsx | bulk operation status | owner or curator | missing | missing |

## apps/web/src/routes/library/operations/$id_.undo.tsx

| Route                                                | State               | Viewer           | Desktop | Phone   |
| ---------------------------------------------------- | ------------------- | ---------------- | ------- | ------- |
| apps/web/src/routes/library/operations/$id_.undo.tsx | bulk operation Undo | owner or curator | missing | missing |

## apps/web/src/routes/logs/$id.tsx

| Route                            | State                   | Viewer    | Desktop                                                | Phone                                                  |
| -------------------------------- | ----------------------- | --------- | ------------------------------------------------------ | ------------------------------------------------------ |
| apps/web/src/routes/logs/$id.tsx | populated               | anonymous | apps/web/src/stories/library-log.stories.tsx#SignedOut | apps/web/src/stories/library-log.stories.tsx#SignedOut |
| apps/web/src/routes/logs/$id.tsx | populated               | member    | apps/web/src/stories/library-log.stories.tsx#SignedIn  | apps/web/src/stories/library-log.stories.tsx#SignedIn  |
| apps/web/src/routes/logs/$id.tsx | populated               | suspended | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | empty                   | anonymous | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | empty                   | member    | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | empty                   | suspended | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | long content            | anonymous | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | long content            | member    | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | long content            | suspended | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | preparing / unavailable | anonymous | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | preparing / unavailable | member    | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | preparing / unavailable | suspended | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | error                   | anonymous | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | error                   | member    | missing                                                | missing                                                |
| apps/web/src/routes/logs/$id.tsx | error                   | suspended | missing                                                | missing                                                |

## apps/web/src/routes/offers/$id.tsx

| Route                              | State                   | Viewer    | Desktop                                                                 | Phone   |
| ---------------------------------- | ----------------------- | --------- | ----------------------------------------------------------------------- | ------- |
| apps/web/src/routes/offers/$id.tsx | populated               | anonymous | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#SignedOut | missing |
| apps/web/src/routes/offers/$id.tsx | populated               | member    | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#SignedIn  | missing |
| apps/web/src/routes/offers/$id.tsx | populated               | suspended | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | empty                   | anonymous | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | empty                   | member    | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | empty                   | suspended | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | long content            | anonymous | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | long content            | member    | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | long content            | suspended | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | preparing / unavailable | anonymous | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | preparing / unavailable | member    | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | preparing / unavailable | suspended | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | error                   | anonymous | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | error                   | member    | missing                                                                 | missing |
| apps/web/src/routes/offers/$id.tsx | error                   | suspended | missing                                                                 | missing |

## apps/web/src/routes/orders/$id.tsx

| Route                              | State                   | Viewer    | Desktop                                                                | Phone   |
| ---------------------------------- | ----------------------- | --------- | ---------------------------------------------------------------------- | ------- |
| apps/web/src/routes/orders/$id.tsx | populated               | anonymous | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | populated               | member    | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#Paid    | missing |
| apps/web/src/routes/orders/$id.tsx | payment processing      | member    | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#Pending | missing |
| apps/web/src/routes/orders/$id.tsx | populated               | suspended | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | empty                   | anonymous | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | empty                   | member    | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | empty                   | suspended | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | long content            | anonymous | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | long content            | member    | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | long content            | suspended | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | preparing / unavailable | anonymous | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | preparing / unavailable | member    | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | preparing / unavailable | suspended | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | error                   | anonymous | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | error                   | member    | missing                                                                | missing |
| apps/web/src/routes/orders/$id.tsx | error                   | suspended | missing                                                                | missing |

## apps/web/src/routes/realms/$id.tsx

The Realm entry resolves the Realm and redirects to its carrying Space when that Space has an address.
Readers Across Languages exercises this route for both public and signed-in views. Boards and Catalogue use
the same Realm and illustrate its connected destinations.

| Route                              | State                   | Viewer    | Desktop                                                                 | Phone                                                                   |
| ---------------------------------- | ----------------------- | --------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| apps/web/src/routes/realms/$id.tsx | populated               | anonymous | apps/web/src/stories/realms/readers-across-languages.stories.tsx#Home   | apps/web/src/stories/realms/readers-across-languages.stories.tsx#Home   |
| apps/web/src/routes/realms/$id.tsx | populated               | member    | apps/web/src/stories/realms/readers-across-languages.stories.tsx#Member | apps/web/src/stories/realms/readers-across-languages.stories.tsx#Member |
| apps/web/src/routes/realms/$id.tsx | populated               | suspended | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | empty                   | anonymous | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | empty                   | member    | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | empty                   | suspended | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | long content            | anonymous | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | long content            | member    | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | long content            | suspended | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | preparing / unavailable | anonymous | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | preparing / unavailable | member    | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | preparing / unavailable | suspended | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | error                   | anonymous | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | error                   | member    | missing                                                                 | missing                                                                 |
| apps/web/src/routes/realms/$id.tsx | error                   | suspended | missing                                                                 | missing                                                                 |

## apps/web/src/routes/realms/index.tsx

| Route                                | State                   | Viewer    | Desktop                                          | Phone                                                         |
| ------------------------------------ | ----------------------- | --------- | ------------------------------------------------ | ------------------------------------------------------------- |
| apps/web/src/routes/realms/index.tsx | populated               | anonymous | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | populated               | member    | apps/web/src/stories/realms.stories.tsx#SignedIn | apps/web/src/stories/realms.stories.tsx#AccountMenuNavigation |
| apps/web/src/routes/realms/index.tsx | populated               | suspended | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | empty                   | anonymous | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | empty                   | member    | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | empty                   | suspended | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | long content            | anonymous | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | long content            | member    | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | long content            | suspended | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | preparing / unavailable | anonymous | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | preparing / unavailable | member    | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | preparing / unavailable | suspended | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | error                   | anonymous | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | error                   | member    | missing                                          | missing                                                       |
| apps/web/src/routes/realms/index.tsx | error                   | suspended | missing                                          | missing                                                       |

## apps/web/src/routes/search.tsx

| Route                          | State                   | Viewer                          | Desktop                                                                  | Phone   |
| ------------------------------ | ----------------------- | ------------------------------- | ------------------------------------------------------------------------ | ------- |
| apps/web/src/routes/search.tsx | populated               | anonymous                       | apps/web/src/stories/discover/search/search-rating.stories.tsx#SignedOut | missing |
| apps/web/src/routes/search.tsx | populated               | member                          | apps/web/src/stories/discover/search/search-rating.stories.tsx#SignedIn  | missing |
| apps/web/src/routes/search.tsx | populated               | suspended                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | empty                   | anonymous                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | empty                   | member                          | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | empty                   | suspended                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | long content            | anonymous                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | long content            | member                          | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | long content            | suspended                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | preparing / unavailable | anonymous                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | preparing / unavailable | member                          | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | preparing / unavailable | suspended                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | error                   | anonymous                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | error                   | member                          | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | error                   | suspended                       | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | empty query             | member or visitor as applicable | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | results                 | member or visitor as applicable | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | no results              | member or visitor as applicable | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | facet type active       | member or visitor as applicable | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | sort changed            | member or visitor as applicable | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | facet index not ready   | member or visitor as applicable | missing                                                                  | missing |
| apps/web/src/routes/search.tsx | phone filter layout     | member or visitor as applicable | missing                                                                  | missing |

## apps/web/src/routes/settings.tsx

| Route                            | State                   | Viewer           | Desktop                                                                  | Phone   |
| -------------------------------- | ----------------------- | ---------------- | ------------------------------------------------------------------------ | ------- |
| apps/web/src/routes/settings.tsx | populated               | member           | apps/web/src/stories/account/settings/settings-page.stories.tsx#SignedIn | missing |
| apps/web/src/routes/settings.tsx | populated               | owner or curator | apps/web/src/stories/account/settings/settings-page.stories.tsx#SignedIn | missing |
| apps/web/src/routes/settings.tsx | populated               | suspended        | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | empty                   | member           | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | empty                   | owner or curator | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | empty                   | suspended        | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | long content            | member           | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | long content            | owner or curator | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | long content            | suspended        | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | preparing / unavailable | member           | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | preparing / unavailable | owner or curator | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | preparing / unavailable | suspended        | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | error                   | member           | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | error                   | owner or curator | missing                                                                  | missing |
| apps/web/src/routes/settings.tsx | error                   | suspended        | missing                                                                  | missing |

## apps/web/src/routes/realms/by-address/$address.tsx

Appearance management uses `apps/web/src/stories/realm-presentation-page.stories.tsx#Management` and
`apps/web/src/stories/realm-presentation-page.stories.tsx#ManagementInteractions`. Both enter the production route
with the configured native owner responses. The latter covers keyboard rules selection, canceling a clear and
refreshing current ownership. Browser interactions and phone/desktop visual review in both themes remain pending;
these exports do not establish those coverage cells or native authorization acceptance.

| Route                                   | State                                        | Viewer                          | Desktop                                                  | Phone                                                    |
| --------------------------------------- | -------------------------------------------- | ------------------------------- | -------------------------------------------------------- | -------------------------------------------------------- |
| apps/web/src/routes/realms/by-address/$address.tsx | populated                                    | anonymous                       | apps/web/src/stories/community/spaces/space-home.stories.tsx#SignedOut         | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | populated                                    | member                          | apps/web/src/stories/community/spaces/space-home.stories.tsx#Member          | apps/web/src/stories/community/spaces/space-home.stories.tsx#Member          |
| apps/web/src/routes/realms/by-address/$address.tsx | populated                                    | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | empty                                        | anonymous                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | empty                                        | member                          | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | empty                                        | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | long content                                 | anonymous                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | long content                                 | member                          | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | long content                                 | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | preparing / unavailable                      | anonymous                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | preparing / unavailable                      | member                          | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | preparing / unavailable                      | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | error                                        | anonymous                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | error                                        | member                          | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | error                                        | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | unavailable membership and published subject | member                          | apps/web/src/stories/community/spaces/space-home.stories.tsx#Unavailable       | apps/web/src/stories/community/spaces/space-home.stories.tsx#Unavailable       |
| apps/web/src/routes/realms/by-address/$address.tsx | unavailable board-list read                  | anonymous                       | apps/web/src/stories/community/spaces/space-home.stories.tsx#BoardsUnavailable | apps/web/src/stories/community/spaces/space-home.stories.tsx#BoardsUnavailable |
| apps/web/src/routes/realms/by-address/$address.tsx | Zone home                                    | member or visitor as applicable | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | subject inside a Zone                        | member or visitor as applicable | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | preparing (202 continuation)                 | member or visitor as applicable | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | unavailable (503)                            | member or visitor as applicable | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | member                                       | member or visitor as applicable | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | visitor                                      | member or visitor as applicable | missing                                                  | missing                                                  |
| Route                                   | State                                        | Viewer                          | Desktop                                                  | Phone                                                    |
| --------------------------------------- | -----------------------                      | ------------------------------- | ------------------------------------------------         | -------                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | populated                                    | anonymous                       | apps/web/src/stories/community/spaces/space-home.stories.tsx#SignedOut         | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | populated                                    | member                          | apps/web/src/stories/community/spaces/space-home.stories.tsx#Member          | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | populated                                    | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | empty                                        | anonymous                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | empty                                        | member                          | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | empty                                        | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | long content                                 | anonymous                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | long content                                 | member                          | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | long content                                 | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | preparing / unavailable                      | anonymous                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | preparing / unavailable                      | member                          | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | preparing / unavailable                      | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | error                                        | anonymous                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | error                                        | member                          | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | error                                        | suspended                       | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | member                                       | member or visitor as applicable | missing                                                  | missing                                                  |
| apps/web/src/routes/realms/by-address/$address.tsx | visitor                                      | member or visitor as applicable | missing                                                  | missing                                                  |

## apps/web/src/routes/zones/$id.tsx

Zone page stories currently use the explicitly contract-shaped `src/zones/static-fakes.ts` pages, with the existing
`subject.json` recording for their global subject link. They preserve the static/source exposure boundary and do not
certify native authorization. The native fixture retains its real response capture for subsequent recording adoption.

| Route                             | State                   | Viewer | Desktop                                            | Phone                                              |
| --------------------------------- | ----------------------- | ------ | -------------------------------------------------- | -------------------------------------------------- |
| apps/web/src/routes/zones/$id.tsx | Zone home               | reader | apps/web/src/stories/zone.stories.tsx#Home         | apps/web/src/stories/zone.stories.tsx#Home         |
| apps/web/src/routes/zones/$id.tsx | private or missing Zone | reader | apps/web/src/stories/zone.stories.tsx#UnknownZone  | apps/web/src/stories/zone.stories.tsx#UnknownZone  |
| apps/web/src/routes/zones/$id.tsx | private owner page      | owner  | apps/web/src/stories/zone.stories.tsx#PrivateOwner | apps/web/src/stories/zone.stories.tsx#PrivateOwner |
| apps/web/src/routes/zones/$id.tsx | read unavailable (503)  | reader | apps/web/src/stories/zone.stories.tsx#Unavailable  | apps/web/src/stories/zone.stories.tsx#Unavailable  |

## apps/web/src/routes/zones/$id_.$.tsx

| Route                                | State                   | Viewer | Desktop                                           | Phone                                             |
| ------------------------------------ | ----------------------- | ------ | ------------------------------------------------- | ------------------------------------------------- |
| apps/web/src/routes/zones/$id_.$.tsx | configured static page  | reader | apps/web/src/stories/zone.stories.tsx#Subject     | apps/web/src/stories/zone.stories.tsx#Subject     |
| apps/web/src/routes/zones/$id_.$.tsx | unknown configured page | reader | apps/web/src/stories/zone.stories.tsx#Preparing   | apps/web/src/stories/zone.stories.tsx#Preparing   |
| apps/web/src/routes/zones/$id_.$.tsx | read unavailable (503)  | reader | apps/web/src/stories/zone.stories.tsx#Unavailable | apps/web/src/stories/zone.stories.tsx#Unavailable |

## apps/web/src/routes/zones/$id_.subjects.$subjectId.tsx

| Route                                                  | State                      | Viewer | Desktop | Phone   |
| ------------------------------------------------------ | -------------------------- | ------ | ------- | ------- |
| apps/web/src/routes/zones/$id_.subjects.$subjectId.tsx | direct source route closed | reader | missing | missing |

## apps/web/src/routes/zones/$id_.subjects.$subjectId_.$view.tsx

| Route                                                         | State                      | Viewer | Desktop | Phone   |
| ------------------------------------------------------------- | -------------------------- | ------ | ------- | ------- |
| apps/web/src/routes/zones/$id_.subjects.$subjectId_.$view.tsx | direct source route closed | reader | missing | missing |

## apps/web/src/routes/subjects/$id.tsx

| Route                                | State                             | Viewer                          | Desktop                                                     | Phone                                                       |
| ------------------------------------ | --------------------------------- | ------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------- |
| apps/web/src/routes/subjects/$id.tsx | populated                         | anonymous                       | apps/web/src/stories/subject.stories.tsx#SignedOut          | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | populated                         | member                          | apps/web/src/stories/subject.stories.tsx#SignedIn           | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | populated                         | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | empty                             | anonymous                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | empty                             | member                          | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | empty                             | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | long content                      | anonymous                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | long content                      | member                          | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | long content                      | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | preparing / unavailable           | anonymous                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | preparing / unavailable           | member                          | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | preparing / unavailable           | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | error                             | anonymous                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | error                             | member                          | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | error                             | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | overview section populated        | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | overview section empty            | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | overview section closed by a gate | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | spoilers hidden                   | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | spoilers shown                    | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | view tab                          | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | Library Collection menu open      | member                          | apps/web/src/stories/subject.stories.tsx#CollectionMenuOpen | apps/web/src/stories/subject.stories.tsx#CollectionMenuOpen |
| apps/web/src/routes/subjects/$id.tsx | Realm context                     | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | merged subject                    | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | redirected subject                | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | agent subject                     | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id.tsx | cover viewer                      | member or visitor as applicable | missing                                                     | missing                                                     |

## apps/web/src/routes/subjects/$id_.$slug.tsx

| Route                                       | State                             | Viewer                          | Desktop                                                     | Phone                                                       |
| ------------------------------------------- | --------------------------------- | ------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------- |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated                         | anonymous                       | apps/web/src/stories/subject.stories.tsx#SignedOut          | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated                         | member                          | apps/web/src/stories/subject.stories.tsx#SignedIn           | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated                         | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | empty                             | anonymous                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | empty                             | member                          | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | empty                             | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | long content                      | anonymous                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | long content                      | member                          | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | long content                      | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | preparing / unavailable           | anonymous                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | preparing / unavailable           | member                          | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | preparing / unavailable           | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | error                             | anonymous                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | error                             | member                          | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | error                             | suspended                       | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section populated        | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section empty            | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section closed by a gate | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | spoilers hidden                   | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | spoilers shown                    | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | view tab                          | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Library Collection menu open      | member                          | apps/web/src/stories/subject.stories.tsx#CollectionMenuOpen | apps/web/src/stories/subject.stories.tsx#CollectionMenuOpen |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Realm context                     | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | merged subject                    | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | redirected subject                | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | agent subject                     | member or visitor as applicable | missing                                                     | missing                                                     |
| apps/web/src/routes/subjects/$id_.$slug.tsx | cover viewer                      | member or visitor as applicable | missing                                                     | missing                                                     |

## apps/web/src/routes/subjects/$id_.$slug_.$view.tsx

| Route                                              | State                             | Viewer                          | Desktop                                            | Phone   |
| -------------------------------------------------- | --------------------------------- | ------------------------------- | -------------------------------------------------- | ------- |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated                         | anonymous                       | apps/web/src/stories/subject.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated                         | member                          | apps/web/src/stories/subject.stories.tsx#SignedIn  | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated                         | suspended                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | empty                             | anonymous                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | empty                             | member                          | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | empty                             | suspended                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | long content                      | anonymous                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | long content                      | member                          | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | long content                      | suspended                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | preparing / unavailable           | anonymous                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | preparing / unavailable           | member                          | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | preparing / unavailable           | suspended                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | error                             | anonymous                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | error                             | member                          | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | error                             | suspended                       | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section populated        | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section empty            | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section closed by a gate | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | spoilers hidden                   | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | spoilers shown                    | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | view tab                          | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Realm context                     | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | merged subject                    | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | redirected subject                | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | agent subject                     | member or visitor as applicable | missing                                            | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | cover viewer                      | member or visitor as applicable | missing                                            | missing |

## apps/web/src/routes/subjects/$id_.$slug_.relations.tsx

| Route                                                  | State                             | Viewer                          | Desktop                                                      | Phone   |
| ------------------------------------------------------ | --------------------------------- | ------------------------------- | ------------------------------------------------------------ | ------- |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated                         | anonymous                       | apps/web/src/stories/subject-relations.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated                         | member                          | apps/web/src/stories/subject-relations.stories.tsx#SignedIn  | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated                         | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | empty                             | anonymous                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | empty                             | member                          | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | empty                             | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | long content                      | anonymous                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | long content                      | member                          | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | long content                      | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | preparing / unavailable           | anonymous                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | preparing / unavailable           | member                          | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | preparing / unavailable           | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | error                             | anonymous                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | error                             | member                          | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | error                             | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section populated        | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section empty            | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section closed by a gate | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | spoilers hidden                   | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | spoilers shown                    | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | view tab                          | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Realm context                     | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | merged subject                    | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | redirected subject                | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | agent subject                     | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | cover viewer                      | member or visitor as applicable | missing                                                      | missing |

## apps/web/src/routes/subjects/$id_.relations.tsx

| Route                                           | State                             | Viewer                          | Desktop                                                      | Phone   |
| ----------------------------------------------- | --------------------------------- | ------------------------------- | ------------------------------------------------------------ | ------- |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated                         | anonymous                       | apps/web/src/stories/subject-relations.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated                         | member                          | apps/web/src/stories/subject-relations.stories.tsx#SignedIn  | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated                         | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | empty                             | anonymous                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | empty                             | member                          | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | empty                             | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | long content                      | anonymous                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | long content                      | member                          | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | long content                      | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | preparing / unavailable           | anonymous                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | preparing / unavailable           | member                          | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | preparing / unavailable           | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | error                             | anonymous                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | error                             | member                          | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | error                             | suspended                       | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section populated        | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section empty            | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section closed by a gate | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | spoilers hidden                   | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | spoilers shown                    | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | view tab                          | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | Realm context                     | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | merged subject                    | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | redirected subject                | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | agent subject                     | member or visitor as applicable | missing                                                      | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | cover viewer                      | member or visitor as applicable | missing                                                      | missing |

## apps/web/src/routes/threads/$id.tsx

| Route                               | State                   | Viewer    | Desktop                                                   | Phone   |
| ----------------------------------- | ----------------------- | --------- | --------------------------------------------------------- | ------- |
| apps/web/src/routes/threads/$id.tsx | populated               | anonymous | apps/web/src/stories/community/threads/thread-reading.stories.tsx#SignedOut | missing |
| apps/web/src/routes/threads/$id.tsx | populated               | member    | apps/web/src/stories/community/threads/thread-reading.stories.tsx#Populated | missing |
| apps/web/src/routes/threads/$id.tsx | populated               | suspended | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | empty                   | anonymous | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | empty                   | member    | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | empty                   | suspended | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | long content            | anonymous | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | long content            | member    | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | long content            | suspended | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | preparing / unavailable | anonymous | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | preparing / unavailable | member    | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | preparing / unavailable | suspended | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | error                   | anonymous | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | error                   | member    | missing                                                   | missing |
| apps/web/src/routes/threads/$id.tsx | error                   | suspended | missing                                                   | missing |

## apps/web/src/routes/threads/$id_.$slug.tsx

| Route                                      | State                   | Viewer    | Desktop                                                   | Phone   |
| ------------------------------------------ | ----------------------- | --------- | --------------------------------------------------------- | ------- |
| apps/web/src/routes/threads/$id_.$slug.tsx | populated               | anonymous | apps/web/src/stories/community/threads/thread-reading.stories.tsx#SignedOut | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | populated               | member    | apps/web/src/stories/community/threads/thread-reading.stories.tsx#Populated | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | populated               | suspended | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | empty                   | anonymous | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | empty                   | member    | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | empty                   | suspended | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | long content            | anonymous | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | long content            | member    | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | long content            | suspended | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | preparing / unavailable | anonymous | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | preparing / unavailable | member    | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | preparing / unavailable | suspended | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | error                   | anonymous | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | error                   | member    | missing                                                   | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | error                   | suspended | missing                                                   | missing |

## Missing cells — Collections

## Missing cells — subject page

- apps/web/src/routes/subjects/$id.tsx — populated — anonymous — phone
- apps/web/src/routes/subjects/$id.tsx — populated — member — phone
- apps/web/src/routes/subjects/$id.tsx — populated — suspended — desktop
- apps/web/src/routes/subjects/$id.tsx — populated — suspended — phone
- apps/web/src/routes/subjects/$id.tsx — empty — anonymous — desktop
- apps/web/src/routes/subjects/$id.tsx — empty — anonymous — phone
- apps/web/src/routes/subjects/$id.tsx — empty — member — desktop
- apps/web/src/routes/subjects/$id.tsx — empty — member — phone
- apps/web/src/routes/subjects/$id.tsx — empty — suspended — desktop
- apps/web/src/routes/subjects/$id.tsx — empty — suspended — phone
- apps/web/src/routes/subjects/$id.tsx — long content — anonymous — desktop
- apps/web/src/routes/subjects/$id.tsx — long content — anonymous — phone
- apps/web/src/routes/subjects/$id.tsx — long content — member — desktop
- apps/web/src/routes/subjects/$id.tsx — long content — member — phone
- apps/web/src/routes/subjects/$id.tsx — long content — suspended — desktop
- apps/web/src/routes/subjects/$id.tsx — long content — suspended — phone
- apps/web/src/routes/subjects/$id.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/subjects/$id.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/subjects/$id.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/subjects/$id.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/subjects/$id.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/subjects/$id.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/subjects/$id.tsx — error — anonymous — desktop
- apps/web/src/routes/subjects/$id.tsx — error — anonymous — phone
- apps/web/src/routes/subjects/$id.tsx — error — member — desktop
- apps/web/src/routes/subjects/$id.tsx — error — member — phone
- apps/web/src/routes/subjects/$id.tsx — error — suspended — desktop
- apps/web/src/routes/subjects/$id.tsx — error — suspended — phone
- apps/web/src/routes/subjects/$id.tsx — overview section populated — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — overview section populated — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — overview section empty — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — overview section empty — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — overview section closed by a gate — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — overview section closed by a gate — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — spoilers hidden — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — spoilers hidden — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — spoilers shown — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — spoilers shown — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — view tab — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — view tab — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — Realm context — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — Realm context — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — merged subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — merged subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — redirected subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — redirected subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — agent subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — agent subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id.tsx — cover viewer — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id.tsx — cover viewer — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — populated — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — populated — member — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — populated — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — populated — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — empty — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — empty — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — empty — member — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — empty — member — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — empty — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — empty — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — long content — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — long content — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — long content — member — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — long content — member — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — long content — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — long content — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — error — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — error — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — error — member — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — error — member — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — error — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — error — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — overview section populated — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — overview section populated — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — overview section empty — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — overview section empty — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — overview section closed by a gate — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — overview section closed by a gate — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — spoilers hidden — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — spoilers hidden — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — spoilers shown — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — spoilers shown — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — view tab — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — view tab — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — Realm context — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — Realm context — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — merged subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — merged subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — redirected subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — redirected subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — agent subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — agent subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug.tsx — cover viewer — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug.tsx — cover viewer — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — populated — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — populated — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — populated — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — populated — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — empty — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — empty — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — empty — member — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — empty — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — empty — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — empty — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — long content — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — long content — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — long content — member — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — long content — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — long content — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — long content — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — error — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — error — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — error — member — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — error — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — error — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — error — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — overview section populated — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — overview section populated — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — overview section empty — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — overview section empty — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — overview section closed by a gate — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — overview section closed by a gate — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — spoilers hidden — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — spoilers hidden — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — spoilers shown — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — spoilers shown — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — view tab — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — view tab — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — Realm context — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — Realm context — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — merged subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — merged subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — redirected subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — redirected subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — agent subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — agent subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — cover viewer — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.$view.tsx — cover viewer — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — populated — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — populated — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — populated — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — populated — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — empty — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — empty — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — empty — member — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — empty — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — empty — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — empty — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — long content — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — long content — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — long content — member — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — long content — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — long content — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — long content — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — error — anonymous — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — error — anonymous — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — error — member — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — error — member — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — error — suspended — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — error — suspended — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — overview section populated — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — overview section populated — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — overview section empty — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — overview section empty — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — overview section closed by a gate — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — overview section closed by a gate — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — spoilers hidden — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — spoilers hidden — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — spoilers shown — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — spoilers shown — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — view tab — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — view tab — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — Realm context — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — Realm context — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — merged subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — merged subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — redirected subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — redirected subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — agent subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — agent subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — cover viewer — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.$slug_.relations.tsx — cover viewer — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — populated — anonymous — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — populated — member — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — populated — suspended — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — populated — suspended — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — empty — anonymous — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — empty — anonymous — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — empty — member — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — empty — member — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — empty — suspended — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — empty — suspended — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — long content — anonymous — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — long content — anonymous — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — long content — member — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — long content — member — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — long content — suspended — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — long content — suspended — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — error — anonymous — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — error — anonymous — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — error — member — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — error — member — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — error — suspended — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — error — suspended — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — overview section populated — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — overview section populated — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — overview section empty — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — overview section empty — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — overview section closed by a gate — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — overview section closed by a gate — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — spoilers hidden — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — spoilers hidden — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — spoilers shown — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — spoilers shown — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — view tab — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — view tab — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — Realm context — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — Realm context — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — merged subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — merged subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — redirected subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — redirected subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — agent subject — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — agent subject — member or visitor as applicable — phone
- apps/web/src/routes/subjects/$id_.relations.tsx — cover viewer — member or visitor as applicable — desktop
- apps/web/src/routes/subjects/$id_.relations.tsx — cover viewer — member or visitor as applicable — phone

## Missing cells — search

- apps/web/src/routes/search.tsx — populated — anonymous — phone
- apps/web/src/routes/search.tsx — populated — member — phone
- apps/web/src/routes/search.tsx — populated — suspended — desktop
- apps/web/src/routes/search.tsx — populated — suspended — phone
- apps/web/src/routes/search.tsx — empty — anonymous — desktop
- apps/web/src/routes/search.tsx — empty — anonymous — phone
- apps/web/src/routes/search.tsx — empty — member — desktop
- apps/web/src/routes/search.tsx — empty — member — phone
- apps/web/src/routes/search.tsx — empty — suspended — desktop
- apps/web/src/routes/search.tsx — empty — suspended — phone
- apps/web/src/routes/search.tsx — long content — anonymous — desktop
- apps/web/src/routes/search.tsx — long content — anonymous — phone
- apps/web/src/routes/search.tsx — long content — member — desktop
- apps/web/src/routes/search.tsx — long content — member — phone
- apps/web/src/routes/search.tsx — long content — suspended — desktop
- apps/web/src/routes/search.tsx — long content — suspended — phone
- apps/web/src/routes/search.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/search.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/search.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/search.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/search.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/search.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/search.tsx — error — anonymous — desktop
- apps/web/src/routes/search.tsx — error — anonymous — phone
- apps/web/src/routes/search.tsx — error — member — desktop
- apps/web/src/routes/search.tsx — error — member — phone
- apps/web/src/routes/search.tsx — error — suspended — desktop
- apps/web/src/routes/search.tsx — error — suspended — phone
- apps/web/src/routes/search.tsx — empty query — member or visitor as applicable — desktop
- apps/web/src/routes/search.tsx — empty query — member or visitor as applicable — phone
- apps/web/src/routes/search.tsx — results — member or visitor as applicable — desktop
- apps/web/src/routes/search.tsx — results — member or visitor as applicable — phone
- apps/web/src/routes/search.tsx — no results — member or visitor as applicable — desktop
- apps/web/src/routes/search.tsx — no results — member or visitor as applicable — phone
- apps/web/src/routes/search.tsx — facet type active — member or visitor as applicable — desktop
- apps/web/src/routes/search.tsx — facet type active — member or visitor as applicable — phone
- apps/web/src/routes/search.tsx — sort changed — member or visitor as applicable — desktop
- apps/web/src/routes/search.tsx — sort changed — member or visitor as applicable — phone
- apps/web/src/routes/search.tsx — facet index not ready — member or visitor as applicable — desktop
- apps/web/src/routes/search.tsx — facet index not ready — member or visitor as applicable — phone
- apps/web/src/routes/search.tsx — phone filter layout — member or visitor as applicable — desktop
- apps/web/src/routes/search.tsx — phone filter layout — member or visitor as applicable — phone

## Missing cells — Zones

- apps/web/src/routes/realms/by-address/$address.tsx — populated — anonymous — phone
- apps/web/src/routes/realms/by-address/$address.tsx — populated — member — phone
- apps/web/src/routes/realms/by-address/$address.tsx — populated — suspended — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — populated — suspended — phone
- apps/web/src/routes/realms/by-address/$address.tsx — empty — anonymous — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — empty — anonymous — phone
- apps/web/src/routes/realms/by-address/$address.tsx — empty — member — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — empty — member — phone
- apps/web/src/routes/realms/by-address/$address.tsx — empty — suspended — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — empty — suspended — phone
- apps/web/src/routes/realms/by-address/$address.tsx — long content — anonymous — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — long content — anonymous — phone
- apps/web/src/routes/realms/by-address/$address.tsx — long content — member — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — long content — member — phone
- apps/web/src/routes/realms/by-address/$address.tsx — long content — suspended — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — long content — suspended — phone
- apps/web/src/routes/realms/by-address/$address.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/realms/by-address/$address.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/realms/by-address/$address.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/realms/by-address/$address.tsx — error — anonymous — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — error — anonymous — phone
- apps/web/src/routes/realms/by-address/$address.tsx — error — member — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — error — member — phone
- apps/web/src/routes/realms/by-address/$address.tsx — error — suspended — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — error — suspended — phone
- apps/web/src/routes/realms/by-address/$address.tsx — member — member or visitor as applicable — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — member — member or visitor as applicable — phone
- apps/web/src/routes/realms/by-address/$address.tsx — visitor — member or visitor as applicable — desktop
- apps/web/src/routes/realms/by-address/$address.tsx — visitor — member or visitor as applicable — phone

## Missing cells — remaining surfaces

- apps/web/src/routes/@{$handle}.tsx — populated — anonymous — phone
- apps/web/src/routes/@{$handle}.tsx — populated — member — phone
- apps/web/src/routes/@{$handle}.tsx — populated — suspended — desktop
- apps/web/src/routes/@{$handle}.tsx — populated — suspended — phone
- apps/web/src/routes/@{$handle}.tsx — empty — anonymous — desktop
- apps/web/src/routes/@{$handle}.tsx — empty — anonymous — phone
- apps/web/src/routes/@{$handle}.tsx — empty — member — desktop
- apps/web/src/routes/@{$handle}.tsx — empty — member — phone
- apps/web/src/routes/@{$handle}.tsx — empty — suspended — desktop
- apps/web/src/routes/@{$handle}.tsx — empty — suspended — phone
- apps/web/src/routes/@{$handle}.tsx — long content — anonymous — desktop
- apps/web/src/routes/@{$handle}.tsx — long content — anonymous — phone
- apps/web/src/routes/@{$handle}.tsx — long content — member — desktop
- apps/web/src/routes/@{$handle}.tsx — long content — member — phone
- apps/web/src/routes/@{$handle}.tsx — long content — suspended — desktop
- apps/web/src/routes/@{$handle}.tsx — long content — suspended — phone
- apps/web/src/routes/@{$handle}.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/@{$handle}.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/@{$handle}.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/@{$handle}.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/@{$handle}.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/@{$handle}.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/@{$handle}.tsx — error — anonymous — desktop
- apps/web/src/routes/@{$handle}.tsx — error — anonymous — phone
- apps/web/src/routes/@{$handle}.tsx — error — member — desktop
- apps/web/src/routes/@{$handle}.tsx — error — member — phone
- apps/web/src/routes/@{$handle}.tsx — error — suspended — desktop
- apps/web/src/routes/@{$handle}.tsx — error — suspended — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — populated — anonymous — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — populated — member — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — populated — suspended — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — populated — suspended — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — empty — anonymous — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — empty — anonymous — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — empty — member — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — empty — member — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — empty — suspended — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — empty — suspended — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — long content — anonymous — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — long content — anonymous — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — long content — member — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — long content — member — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — long content — suspended — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — long content — suspended — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — error — anonymous — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — error — anonymous — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — error — member — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — error — member — phone
- apps/web/src/routes/@{$handle}_.$view.tsx — error — suspended — desktop
- apps/web/src/routes/@{$handle}_.$view.tsx — error — suspended — phone
- apps/web/src/routes/__root.tsx — populated — anonymous — desktop
- apps/web/src/routes/__root.tsx — populated — anonymous — phone
- apps/web/src/routes/__root.tsx — populated — member — desktop
- apps/web/src/routes/__root.tsx — populated — member — phone
- apps/web/src/routes/__root.tsx — populated — suspended — desktop
- apps/web/src/routes/__root.tsx — populated — suspended — phone
- apps/web/src/routes/__root.tsx — empty — anonymous — desktop
- apps/web/src/routes/__root.tsx — empty — anonymous — phone
- apps/web/src/routes/__root.tsx — empty — member — desktop
- apps/web/src/routes/__root.tsx — empty — member — phone
- apps/web/src/routes/__root.tsx — empty — suspended — desktop
- apps/web/src/routes/__root.tsx — empty — suspended — phone
- apps/web/src/routes/__root.tsx — long content — anonymous — desktop
- apps/web/src/routes/__root.tsx — long content — anonymous — phone
- apps/web/src/routes/__root.tsx — long content — member — desktop
- apps/web/src/routes/__root.tsx — long content — member — phone
- apps/web/src/routes/__root.tsx — long content — suspended — desktop
- apps/web/src/routes/__root.tsx — long content — suspended — phone
- apps/web/src/routes/__root.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/__root.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/__root.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/__root.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/__root.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/__root.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/__root.tsx — error — anonymous — desktop
- apps/web/src/routes/__root.tsx — error — anonymous — phone
- apps/web/src/routes/__root.tsx — error — member — desktop
- apps/web/src/routes/__root.tsx — error — member — phone
- apps/web/src/routes/__root.tsx — error — suspended — desktop
- apps/web/src/routes/__root.tsx — error — suspended — phone
- apps/web/src/routes/boards/$id.tsx — populated — anonymous — phone
- apps/web/src/routes/boards/$id.tsx — populated — member — phone
- apps/web/src/routes/boards/$id.tsx — populated — suspended — desktop
- apps/web/src/routes/boards/$id.tsx — populated — suspended — phone
- apps/web/src/routes/boards/$id.tsx — empty — anonymous — desktop
- apps/web/src/routes/boards/$id.tsx — empty — anonymous — phone
- apps/web/src/routes/boards/$id.tsx — empty — member — desktop
- apps/web/src/routes/boards/$id.tsx — empty — member — phone
- apps/web/src/routes/boards/$id.tsx — empty — suspended — desktop
- apps/web/src/routes/boards/$id.tsx — empty — suspended — phone
- apps/web/src/routes/boards/$id.tsx — long content — anonymous — desktop
- apps/web/src/routes/boards/$id.tsx — long content — anonymous — phone
- apps/web/src/routes/boards/$id.tsx — long content — member — desktop
- apps/web/src/routes/boards/$id.tsx — long content — member — phone
- apps/web/src/routes/boards/$id.tsx — long content — suspended — desktop
- apps/web/src/routes/boards/$id.tsx — long content — suspended — phone
- apps/web/src/routes/boards/$id.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/boards/$id.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/boards/$id.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/boards/$id.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/boards/$id.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/boards/$id.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/boards/$id.tsx — error — anonymous — desktop
- apps/web/src/routes/boards/$id.tsx — error — anonymous — phone
- apps/web/src/routes/boards/$id.tsx — error — member — desktop
- apps/web/src/routes/boards/$id.tsx — error — member — phone
- apps/web/src/routes/boards/$id.tsx — error — suspended — desktop
- apps/web/src/routes/boards/$id.tsx — error — suspended — phone
- apps/web/src/routes/boards/$id_.new.tsx — populated — anonymous — phone
- apps/web/src/routes/boards/$id_.new.tsx — populated — member — desktop
- apps/web/src/routes/boards/$id_.new.tsx — populated — member — phone
- apps/web/src/routes/boards/$id_.new.tsx — populated — suspended — desktop
- apps/web/src/routes/boards/$id_.new.tsx — populated — suspended — phone
- apps/web/src/routes/boards/$id_.new.tsx — empty — anonymous — desktop
- apps/web/src/routes/boards/$id_.new.tsx — empty — anonymous — phone
- apps/web/src/routes/boards/$id_.new.tsx — empty — member — desktop
- apps/web/src/routes/boards/$id_.new.tsx — empty — member — phone
- apps/web/src/routes/boards/$id_.new.tsx — empty — suspended — desktop
- apps/web/src/routes/boards/$id_.new.tsx — empty — suspended — phone
- apps/web/src/routes/boards/$id_.new.tsx — long content — anonymous — desktop
- apps/web/src/routes/boards/$id_.new.tsx — long content — anonymous — phone
- apps/web/src/routes/boards/$id_.new.tsx — long content — member — desktop
- apps/web/src/routes/boards/$id_.new.tsx — long content — member — phone
- apps/web/src/routes/boards/$id_.new.tsx — long content — suspended — desktop
- apps/web/src/routes/boards/$id_.new.tsx — long content — suspended — phone
- apps/web/src/routes/boards/$id_.new.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/boards/$id_.new.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/boards/$id_.new.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/boards/$id_.new.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/boards/$id_.new.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/boards/$id_.new.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/boards/$id_.new.tsx — error — anonymous — desktop
- apps/web/src/routes/boards/$id_.new.tsx — error — anonymous — phone
- apps/web/src/routes/boards/$id_.new.tsx — error — member — desktop
- apps/web/src/routes/boards/$id_.new.tsx — error — member — phone
- apps/web/src/routes/boards/$id_.new.tsx — error — suspended — desktop
- apps/web/src/routes/boards/$id_.new.tsx — error — suspended — phone
- apps/web/src/routes/curate/presentation.tsx — populated — member — desktop
- apps/web/src/routes/curate/presentation.tsx — populated — member — phone
- apps/web/src/routes/curate/presentation.tsx — populated — owner or curator — desktop
- apps/web/src/routes/curate/presentation.tsx — populated — owner or curator — phone
- apps/web/src/routes/curate/presentation.tsx — populated — suspended — desktop
- apps/web/src/routes/curate/presentation.tsx — populated — suspended — phone
- apps/web/src/routes/curate/presentation.tsx — empty — member — desktop
- apps/web/src/routes/curate/presentation.tsx — empty — member — phone
- apps/web/src/routes/curate/presentation.tsx — empty — owner or curator — desktop
- apps/web/src/routes/curate/presentation.tsx — empty — owner or curator — phone
- apps/web/src/routes/curate/presentation.tsx — empty — suspended — desktop
- apps/web/src/routes/curate/presentation.tsx — empty — suspended — phone
- apps/web/src/routes/curate/presentation.tsx — long content — member — desktop
- apps/web/src/routes/curate/presentation.tsx — long content — member — phone
- apps/web/src/routes/curate/presentation.tsx — long content — owner or curator — desktop
- apps/web/src/routes/curate/presentation.tsx — long content — owner or curator — phone
- apps/web/src/routes/curate/presentation.tsx — long content — suspended — desktop
- apps/web/src/routes/curate/presentation.tsx — long content — suspended — phone
- apps/web/src/routes/curate/presentation.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/curate/presentation.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/curate/presentation.tsx — preparing / unavailable — owner or curator — desktop
- apps/web/src/routes/curate/presentation.tsx — preparing / unavailable — owner or curator — phone
- apps/web/src/routes/curate/presentation.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/curate/presentation.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/curate/presentation.tsx — error — member — desktop
- apps/web/src/routes/curate/presentation.tsx — error — member — phone
- apps/web/src/routes/curate/presentation.tsx — error — owner or curator — desktop
- apps/web/src/routes/curate/presentation.tsx — error — owner or curator — phone
- apps/web/src/routes/curate/presentation.tsx — error — suspended — desktop
- apps/web/src/routes/curate/presentation.tsx — error — suspended — phone
- apps/web/src/routes/index.tsx — populated — anonymous — phone
- apps/web/src/routes/index.tsx — populated — member — phone
- apps/web/src/routes/index.tsx — populated — suspended — desktop
- apps/web/src/routes/index.tsx — populated — suspended — phone
- apps/web/src/routes/index.tsx — empty — anonymous — desktop
- apps/web/src/routes/index.tsx — empty — anonymous — phone
- apps/web/src/routes/index.tsx — empty — member — desktop
- apps/web/src/routes/index.tsx — empty — member — phone
- apps/web/src/routes/index.tsx — empty — suspended — desktop
- apps/web/src/routes/index.tsx — empty — suspended — phone
- apps/web/src/routes/index.tsx — long content — anonymous — desktop
- apps/web/src/routes/index.tsx — long content — anonymous — phone
- apps/web/src/routes/index.tsx — long content — member — desktop
- apps/web/src/routes/index.tsx — long content — member — phone
- apps/web/src/routes/index.tsx — long content — suspended — desktop
- apps/web/src/routes/index.tsx — long content — suspended — phone
- apps/web/src/routes/index.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/index.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/index.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/index.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/index.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/index.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/index.tsx — error — anonymous — desktop
- apps/web/src/routes/index.tsx — error — anonymous — phone
- apps/web/src/routes/index.tsx — error — member — desktop
- apps/web/src/routes/index.tsx — error — member — phone
- apps/web/src/routes/index.tsx — error — suspended — desktop
- apps/web/src/routes/index.tsx — error — suspended — phone
- apps/web/src/routes/logs/$id.tsx — populated — suspended — desktop
- apps/web/src/routes/logs/$id.tsx — populated — suspended — phone
- apps/web/src/routes/logs/$id.tsx — empty — anonymous — desktop
- apps/web/src/routes/logs/$id.tsx — empty — anonymous — phone
- apps/web/src/routes/logs/$id.tsx — empty — member — desktop
- apps/web/src/routes/logs/$id.tsx — empty — member — phone
- apps/web/src/routes/logs/$id.tsx — empty — suspended — desktop
- apps/web/src/routes/logs/$id.tsx — empty — suspended — phone
- apps/web/src/routes/logs/$id.tsx — long content — anonymous — desktop
- apps/web/src/routes/logs/$id.tsx — long content — anonymous — phone
- apps/web/src/routes/logs/$id.tsx — long content — member — desktop
- apps/web/src/routes/logs/$id.tsx — long content — member — phone
- apps/web/src/routes/logs/$id.tsx — long content — suspended — desktop
- apps/web/src/routes/logs/$id.tsx — long content — suspended — phone
- apps/web/src/routes/logs/$id.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/logs/$id.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/logs/$id.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/logs/$id.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/logs/$id.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/logs/$id.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/logs/$id.tsx — error — anonymous — desktop
- apps/web/src/routes/logs/$id.tsx — error — anonymous — phone
- apps/web/src/routes/logs/$id.tsx — error — member — desktop
- apps/web/src/routes/logs/$id.tsx — error — member — phone
- apps/web/src/routes/logs/$id.tsx — error — suspended — desktop
- apps/web/src/routes/logs/$id.tsx — error — suspended — phone
- apps/web/src/routes/offers/$id.tsx — populated — anonymous — phone
- apps/web/src/routes/offers/$id.tsx — populated — member — phone
- apps/web/src/routes/offers/$id.tsx — populated — suspended — desktop
- apps/web/src/routes/offers/$id.tsx — populated — suspended — phone
- apps/web/src/routes/offers/$id.tsx — empty — anonymous — desktop
- apps/web/src/routes/offers/$id.tsx — empty — anonymous — phone
- apps/web/src/routes/offers/$id.tsx — empty — member — desktop
- apps/web/src/routes/offers/$id.tsx — empty — member — phone
- apps/web/src/routes/offers/$id.tsx — empty — suspended — desktop
- apps/web/src/routes/offers/$id.tsx — empty — suspended — phone
- apps/web/src/routes/offers/$id.tsx — long content — anonymous — desktop
- apps/web/src/routes/offers/$id.tsx — long content — anonymous — phone
- apps/web/src/routes/offers/$id.tsx — long content — member — desktop
- apps/web/src/routes/offers/$id.tsx — long content — member — phone
- apps/web/src/routes/offers/$id.tsx — long content — suspended — desktop
- apps/web/src/routes/offers/$id.tsx — long content — suspended — phone
- apps/web/src/routes/offers/$id.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/offers/$id.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/offers/$id.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/offers/$id.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/offers/$id.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/offers/$id.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/offers/$id.tsx — error — anonymous — desktop
- apps/web/src/routes/offers/$id.tsx — error — anonymous — phone
- apps/web/src/routes/offers/$id.tsx — error — member — desktop
- apps/web/src/routes/offers/$id.tsx — error — member — phone
- apps/web/src/routes/offers/$id.tsx — error — suspended — desktop
- apps/web/src/routes/offers/$id.tsx — error — suspended — phone
- apps/web/src/routes/orders/$id.tsx — populated — anonymous — phone
- apps/web/src/routes/orders/$id.tsx — populated — member — phone
- apps/web/src/routes/orders/$id.tsx — populated — suspended — desktop
- apps/web/src/routes/orders/$id.tsx — populated — suspended — phone
- apps/web/src/routes/orders/$id.tsx — empty — anonymous — desktop
- apps/web/src/routes/orders/$id.tsx — empty — anonymous — phone
- apps/web/src/routes/orders/$id.tsx — empty — member — desktop
- apps/web/src/routes/orders/$id.tsx — empty — member — phone
- apps/web/src/routes/orders/$id.tsx — empty — suspended — desktop
- apps/web/src/routes/orders/$id.tsx — empty — suspended — phone
- apps/web/src/routes/orders/$id.tsx — long content — anonymous — desktop
- apps/web/src/routes/orders/$id.tsx — long content — anonymous — phone
- apps/web/src/routes/orders/$id.tsx — long content — member — desktop
- apps/web/src/routes/orders/$id.tsx — long content — member — phone
- apps/web/src/routes/orders/$id.tsx — long content — suspended — desktop
- apps/web/src/routes/orders/$id.tsx — long content — suspended — phone
- apps/web/src/routes/orders/$id.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/orders/$id.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/orders/$id.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/orders/$id.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/orders/$id.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/orders/$id.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/orders/$id.tsx — error — anonymous — desktop
- apps/web/src/routes/orders/$id.tsx — error — anonymous — phone
- apps/web/src/routes/orders/$id.tsx — error — member — desktop
- apps/web/src/routes/orders/$id.tsx — error — member — phone
- apps/web/src/routes/orders/$id.tsx — error — suspended — desktop
- apps/web/src/routes/orders/$id.tsx — error — suspended — phone
- apps/web/src/routes/realms/$id.tsx — populated — suspended — desktop
- apps/web/src/routes/realms/$id.tsx — populated — suspended — phone
- apps/web/src/routes/realms/$id.tsx — empty — anonymous — desktop
- apps/web/src/routes/realms/$id.tsx — empty — anonymous — phone
- apps/web/src/routes/realms/$id.tsx — empty — member — desktop
- apps/web/src/routes/realms/$id.tsx — empty — member — phone
- apps/web/src/routes/realms/$id.tsx — empty — suspended — desktop
- apps/web/src/routes/realms/$id.tsx — empty — suspended — phone
- apps/web/src/routes/realms/$id.tsx — long content — anonymous — desktop
- apps/web/src/routes/realms/$id.tsx — long content — anonymous — phone
- apps/web/src/routes/realms/$id.tsx — long content — member — desktop
- apps/web/src/routes/realms/$id.tsx — long content — member — phone
- apps/web/src/routes/realms/$id.tsx — long content — suspended — desktop
- apps/web/src/routes/realms/$id.tsx — long content — suspended — phone
- apps/web/src/routes/realms/$id.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/realms/$id.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/realms/$id.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/realms/$id.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/realms/$id.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/realms/$id.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/realms/$id.tsx — error — anonymous — desktop
- apps/web/src/routes/realms/$id.tsx — error — anonymous — phone
- apps/web/src/routes/realms/$id.tsx — error — member — desktop
- apps/web/src/routes/realms/$id.tsx — error — member — phone
- apps/web/src/routes/realms/$id.tsx — error — suspended — desktop
- apps/web/src/routes/realms/$id.tsx — error — suspended — phone
- apps/web/src/routes/realms/index.tsx — populated — anonymous — phone
- apps/web/src/routes/realms/index.tsx — populated — suspended — desktop
- apps/web/src/routes/realms/index.tsx — populated — suspended — phone
- apps/web/src/routes/realms/index.tsx — empty — anonymous — desktop
- apps/web/src/routes/realms/index.tsx — empty — anonymous — phone
- apps/web/src/routes/realms/index.tsx — empty — member — desktop
- apps/web/src/routes/realms/index.tsx — empty — member — phone
- apps/web/src/routes/realms/index.tsx — empty — suspended — desktop
- apps/web/src/routes/realms/index.tsx — empty — suspended — phone
- apps/web/src/routes/realms/index.tsx — long content — anonymous — desktop
- apps/web/src/routes/realms/index.tsx — long content — anonymous — phone
- apps/web/src/routes/realms/index.tsx — long content — member — desktop
- apps/web/src/routes/realms/index.tsx — long content — member — phone
- apps/web/src/routes/realms/index.tsx — long content — suspended — desktop
- apps/web/src/routes/realms/index.tsx — long content — suspended — phone
- apps/web/src/routes/realms/index.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/realms/index.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/realms/index.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/realms/index.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/realms/index.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/realms/index.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/realms/index.tsx — error — anonymous — desktop
- apps/web/src/routes/realms/index.tsx — error — anonymous — phone
- apps/web/src/routes/realms/index.tsx — error — member — desktop
- apps/web/src/routes/realms/index.tsx — error — member — phone
- apps/web/src/routes/realms/index.tsx — error — suspended — desktop
- apps/web/src/routes/realms/index.tsx — error — suspended — phone
- apps/web/src/routes/settings.tsx — populated — member — phone
- apps/web/src/routes/settings.tsx — populated — owner or curator — phone
- apps/web/src/routes/settings.tsx — populated — suspended — desktop
- apps/web/src/routes/settings.tsx — populated — suspended — phone
- apps/web/src/routes/settings.tsx — empty — member — desktop
- apps/web/src/routes/settings.tsx — empty — member — phone
- apps/web/src/routes/settings.tsx — empty — owner or curator — desktop
- apps/web/src/routes/settings.tsx — empty — owner or curator — phone
- apps/web/src/routes/settings.tsx — empty — suspended — desktop
- apps/web/src/routes/settings.tsx — empty — suspended — phone
- apps/web/src/routes/settings.tsx — long content — member — desktop
- apps/web/src/routes/settings.tsx — long content — member — phone
- apps/web/src/routes/settings.tsx — long content — owner or curator — desktop
- apps/web/src/routes/settings.tsx — long content — owner or curator — phone
- apps/web/src/routes/settings.tsx — long content — suspended — desktop
- apps/web/src/routes/settings.tsx — long content — suspended — phone
- apps/web/src/routes/settings.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/settings.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/settings.tsx — preparing / unavailable — owner or curator — desktop
- apps/web/src/routes/settings.tsx — preparing / unavailable — owner or curator — phone
- apps/web/src/routes/settings.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/settings.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/settings.tsx — error — member — desktop
- apps/web/src/routes/settings.tsx — error — member — phone
- apps/web/src/routes/settings.tsx — error — owner or curator — desktop
- apps/web/src/routes/settings.tsx — error — owner or curator — phone
- apps/web/src/routes/settings.tsx — error — suspended — desktop
- apps/web/src/routes/settings.tsx — error — suspended — phone
- apps/web/src/routes/threads/$id.tsx — populated — anonymous — phone
- apps/web/src/routes/threads/$id.tsx — populated — member — phone
- apps/web/src/routes/threads/$id.tsx — populated — suspended — desktop
- apps/web/src/routes/threads/$id.tsx — populated — suspended — phone
- apps/web/src/routes/threads/$id.tsx — empty — anonymous — desktop
- apps/web/src/routes/threads/$id.tsx — empty — anonymous — phone
- apps/web/src/routes/threads/$id.tsx — empty — member — desktop
- apps/web/src/routes/threads/$id.tsx — empty — member — phone
- apps/web/src/routes/threads/$id.tsx — empty — suspended — desktop
- apps/web/src/routes/threads/$id.tsx — empty — suspended — phone
- apps/web/src/routes/threads/$id.tsx — long content — anonymous — desktop
- apps/web/src/routes/threads/$id.tsx — long content — anonymous — phone
- apps/web/src/routes/threads/$id.tsx — long content — member — desktop
- apps/web/src/routes/threads/$id.tsx — long content — member — phone
- apps/web/src/routes/threads/$id.tsx — long content — suspended — desktop
- apps/web/src/routes/threads/$id.tsx — long content — suspended — phone
- apps/web/src/routes/threads/$id.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/threads/$id.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/threads/$id.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/threads/$id.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/threads/$id.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/threads/$id.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/threads/$id.tsx — error — anonymous — desktop
- apps/web/src/routes/threads/$id.tsx — error — anonymous — phone
- apps/web/src/routes/threads/$id.tsx — error — member — desktop
- apps/web/src/routes/threads/$id.tsx — error — member — phone
- apps/web/src/routes/threads/$id.tsx — error — suspended — desktop
- apps/web/src/routes/threads/$id.tsx — error — suspended — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — populated — anonymous — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — populated — member — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — populated — suspended — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — populated — suspended — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — empty — anonymous — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — empty — anonymous — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — empty — member — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — empty — member — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — empty — suspended — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — empty — suspended — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — long content — anonymous — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — long content — anonymous — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — long content — member — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — long content — member — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — long content — suspended — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — long content — suspended — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — preparing / unavailable — anonymous — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — preparing / unavailable — anonymous — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — preparing / unavailable — member — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — preparing / unavailable — member — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — preparing / unavailable — suspended — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — preparing / unavailable — suspended — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — error — anonymous — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — error — anonymous — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — error — member — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — error — member — phone
- apps/web/src/routes/threads/$id_.$slug.tsx — error — suspended — desktop
- apps/web/src/routes/threads/$id_.$slug.tsx — error — suspended — phone
