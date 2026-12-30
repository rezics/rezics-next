# Accounts, organizations and staff in Storybook

Start with [a sign-out check in Settings](#settings) or compare [profile access](#profile-by-handle). [Coverage map](README.md)

## Installed Account, Search and Settings journeys

The following entries exercise the installed page components with synthetic sessions and responses. The same
source IDs apply at desktop and phone widths.

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Web `/my/footprints`, timeline, empty, unavailable read and exact correction replay | apps/web/src/stories/account/footprints/footprints.stories.tsx#Timeline, apps/web/src/stories/account/footprints/footprints.stories.tsx#Empty, apps/web/src/stories/account/footprints/footprints.stories.tsx#RetryRead, apps/web/src/stories/account/footprints/footprints.stories.tsx#RetryCorrection | `pages-account-footprints--timeline`, `pages-account-footprints--empty`, `pages-account-footprints--retry-read`, `pages-account-footprints--retry-correction` |
| Auth `/step-up`, current advice, retry, credential refusal and interrupted confirmation | apps/auth/src/stories/account/security/step-up-entry.stories.tsx#SignedIn, apps/auth/src/stories/account/security/step-up-entry.stories.tsx#AdviceUnavailable, apps/auth/src/stories/account/security/step-up-entry.stories.tsx#AdviceRetry, apps/auth/src/stories/account/security/step-up-entry.stories.tsx#CredentialRefusal, apps/auth/src/stories/account/security/step-up-entry.stories.tsx#InterruptedConfirmation | `pages-account-step-up--signed-in`, `pages-account-step-up--advice-unavailable`, `pages-account-step-up--advice-retry`, `pages-account-step-up--credential-refusal`, `pages-account-step-up--interrupted-confirmation` |
| Shared `/settings#display` and `/settings#search`, Editor save and Search operator toggle | apps/web/src/stories/account/preferences/settings-reading.stories.tsx#EditorAccountPreference, apps/web/src/stories/account/preferences/settings-reading.stories.tsx#SearchOperatorPreference | `pages-settings-reading-and-display--editor-account-preference`, `pages-settings-reading-and-display--search-operator-preference` |
| Web `/my/withdrawn-proposals`, find, restore and exact replay for a withdrawn catalogue proposal | apps/web/src/stories/catalogue/contributions/proposal-recovery.stories.tsx#Ready, apps/web/src/stories/catalogue/contributions/proposal-recovery.stories.tsx#Restore, apps/web/src/stories/catalogue/contributions/proposal-recovery.stories.tsx#RetryRestore | `pages-account-settings-proposal-recovery--ready`, `pages-account-settings-proposal-recovery--restore`, `pages-account-settings-proposal-recovery--retry-restore` |
| Web `/search/history`, synced results, empty and confirmed single removal | apps/web/src/stories/discover/search/search-history-page.stories.tsx#SyncedHistory, apps/web/src/stories/discover/search/search-history-page.stories.tsx#Empty, apps/web/src/stories/discover/search/search-history-page.stories.tsx#RemoveOne | `pages-discover-search-history--synced-history`, `pages-discover-search-history--empty`, `pages-discover-search-history--remove-one` |

## Staff workspace

Use [Staff in Storybook](../../src/stories/staff/README.md) for the operator catalogue.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/platform/staff.tsx | Overview | Operator | apps/web/src/stories/staff/workspace/staff-tools.stories.tsx#Responsibilities |
| apps/web/src/routes/platform/staff.tsx | Partial access and retry | Reviewer | apps/web/src/stories/staff/workspace/staff-tools.stories.tsx#PartialAccess |
| apps/web/src/routes/platform/staff.tsx | Find an account and return | Operator | apps/web/src/stories/staff/workspace/staff-tools.stories.tsx#FindAccount |
| apps/web/src/routes/platform/staff.tsx | Assignments and handoffs | Moderator | apps/web/src/stories/staff/moderation/tasks.stories.tsx#AssignmentsAndTransfers |
| apps/web/src/routes/moderation/cases.$id.tsx | Accept a handoff and add a note | Moderator | apps/web/src/stories/staff/moderation/tasks.stories.tsx#AcceptHandoff |
| apps/web/src/routes/platform/staff.tsx | Review a permission template | Grant manager | apps/web/src/stories/staff/platform/staff-permissions.stories.tsx#AssignAccountDuty |
| apps/web/src/routes/platform/staff.tsx | Filter activity | Auditor | apps/web/src/stories/staff/platform/audit.stories.tsx#NarrowHistory |
| apps/web/src/routes/review/account-verifications.tsx | Pending evidence | Reviewer | apps/web/src/stories/staff/accounts/verification-review.stories.tsx#Pending |
| apps/web/src/routes/platform/exposure.tsx | Review, confirm and return | Operator | apps/web/src/stories/staff/workspace/staff-tools.stories.tsx#ReviewAndReturn |

## Installed organization, operator and watch management

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Auth `/automated/open`, private review, retry and refused approval | apps/auth/src/stories/account/managed-accounts/opening-entry.stories.tsx#Ready, apps/auth/src/stories/account/managed-accounts/opening-entry.stories.tsx#PrivateReview, apps/auth/src/stories/account/managed-accounts/opening-entry.stories.tsx#ReviewRetry, apps/auth/src/stories/account/managed-accounts/opening-entry.stories.tsx#ApprovalRefused | `pages-account-operator-opening--ready`, `pages-account-operator-opening--private-review`, `pages-account-operator-opening--review-retry`, `pages-account-operator-opening--approval-refused` |
| Auth `/organizations/members`, owner and restricted roster, paging and selected-member review before submission | apps/auth/src/stories/account/organizations/membership-entry.stories.tsx#OwnerRoster, apps/auth/src/stories/account/organizations/membership-entry.stories.tsx#RestrictedRoster, apps/auth/src/stories/account/organizations/membership-entry.stories.tsx#ReviewSelectedMember | `pages-account-organization-membership-entry--owner-roster`, `pages-account-organization-membership-entry--restricted-roster`, `pages-account-organization-membership-entry--review-selected-member` |
| Shared `/settings#watches`, switch subscription kind and recover a removal | apps/web/src/stories/account/preferences/settings-watch-management.stories.tsx#Inventory, apps/web/src/stories/account/preferences/settings-watch-management.stories.tsx#RetryRemoval | `pages-account-settings-watch-management--inventory`, `pages-account-settings-watch-management--retry-removal` |

## Settings

Open **Account** to check which account is active. If Sign out leaves the page open, **Reload** checks
the Website session without repeating the submission. Compare the first two results below.
[Account safety](../../src/settings/account-safety.md#account-safety) describes the handoff and the local choices.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/settings.tsx | Check an uncertain sign-out and return to Sign in for Account with device controls available | Member now signed out | apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#SessionEndedAfterSignOutPost |
| apps/web/src/routes/settings.tsx | Check an uncertain sign-out and restore Sign out for the same account | Member still signed in | apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#ReviewSessionAfterSignOutPost |
| apps/web/src/routes/settings.tsx | Retry the initial session read and open Account | Member | apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#RetryInitialSession |
| apps/web/src/routes/settings.tsx | Inspect the sign-in redirect back to Notifications (guard preview) | Guest | apps/web/src/stories/account/settings/settings-page.stories.tsx#SignedOut |
| apps/web/src/routes/settings.tsx | Read current preferences | Member | apps/web/src/stories/account/settings/settings-page.stories.tsx#SignedIn |
| apps/web/src/routes/settings.tsx | Pause activity sharing and restore the previous privacy choices | Member | apps/web/src/stories/account/preferences/saved-defaults.stories.tsx#OnlineStatus |
| apps/web/src/routes/settings.tsx | Clear an empty section search and focus Notifications | Member | apps/web/src/stories/account/settings/settings-page.stories.tsx#SectionFinder |
| apps/web/src/routes/settings.tsx | Read a long publishing access list with another page | Grant owner | apps/web/src/stories/account/settings/publishing.stories.tsx#LongList |
| apps/web/src/routes/settings.tsx | Retry a delayed read while keeping an unsaved profile edit | Member | apps/web/src/stories/account/settings/settings-availability.stories.tsx#ResumeReading |
| apps/web/src/routes/settings.tsx | Edit a display name while avatar uploads are denied | Member | apps/web/src/stories/account/settings/settings-page.stories.tsx#AvatarUploadDenied |
| apps/web/src/routes/settings.tsx | Recheck a failed handle read and recover the rename link | Member | apps/web/src/stories/account/settings/settings-page.stories.tsx#AccountIdentityAndSafety |
| apps/web/src/routes/settings.tsx | Find the option to check again after a rename refusal (account pattern) | Account holder | apps/web/src/stories/account/security/account-safety.stories.tsx#Denied |
| apps/web/src/routes/settings.tsx | Read preferences while account writes are disabled (session pattern) | Member without a current write credential | apps/web/src/stories/account/settings/settings-session-recovery.stories.tsx#ReadWithoutWriteCredential |
| apps/web/src/routes/settings.tsx | Recover device choices and a Display sign-in link (session pattern) | Signed out after retry | apps/web/src/stories/account/settings/settings-session-recovery.stories.tsx#RecoveredSignedOut |

A guest opening Settings directly gets a [redirect](../../src/session/guard.ts#L62) with the approved section.
An indeterminate session has a [pathname-only sign-in fallback](../../src/session/unavailable.ts#L139).
A session ending after the page opens leaves device settings available. Personal Settings has no separate curator entry.

## Profile by handle

The [public profile read](../../src/accounts/public-profile/page-read.ts#L65) is anonymous for every viewer.
The reader’s own permissions control Follow, management and review actions. A verified person is the subject of a profile.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/@{$handle}.tsx | Read a reader’s published replies | Guest | apps/web/src/stories/community/profiles/agent.stories.tsx#Reader |
| apps/web/src/routes/@{$handle}.tsx | Read the same profile while signed in | Member | apps/web/src/stories/community/profiles/agent.stories.tsx#ReaderSignedIn |
| apps/web/src/routes/@{$handle}.tsx | View a verified person’s profile | Guest | apps/web/src/stories/community/profiles/agent.stories.tsx#VerifiedPerson |
| apps/web/src/routes/@{$handle}.tsx | Find the Follow sign-in link with the original query and fragment | Guest | apps/web/src/stories/account/profile/public-profile.stories.tsx#Human |
| apps/web/src/routes/@{$handle}.tsx | View another reader without management links | Member | apps/web/src/stories/account/profile/public-profile.stories.tsx#SignedIn |
| apps/web/src/routes/@{$handle}.tsx | Find profile editing and account management links | Profile owner | apps/web/src/stories/account/profile/public-profile.stories.tsx#Owner |
| apps/web/src/routes/@{$handle}.tsx | Find the lifecycle review link | Authorized reviewer | apps/web/src/stories/account/profile/public-profile.stories.tsx#LifecycleReviewer |
| apps/web/src/routes/@{$handle}.tsx | Retry a failed Follow visibility read and return focus | Member | apps/web/src/stories/account/profile/public-profile.stories.tsx#FollowReadback |
| apps/web/src/routes/@{$handle}.tsx | See no published activity (overview pattern) | Guest | apps/web/src/stories/account/profile/public-profile.stories.tsx#EmptyActivity |
| apps/web/src/routes/@{$handle}.tsx | See a profile with activity links withheld (overview pattern) | Guest | apps/web/src/stories/account/profile/public-profile.stories.tsx#PrivateActivity |
| apps/web/src/routes/@{$handle}.tsx | Read a long bio and five links (overview pattern) | Guest | apps/web/src/stories/account/profile/public-profile.stories.tsx#LongContent |
| apps/web/src/routes/@{$handle}.tsx | Profile is being prepared (status pattern) | Guest | apps/web/src/stories/account/profile/public-profile.stories.tsx#Preparing |
| apps/web/src/routes/@{$handle}.tsx | Profile read refused without Retry (status pattern) | Guest | apps/web/src/stories/account/profile/public-profile.stories.tsx#Denied |
| apps/web/src/routes/@{$handle}.tsx | Temporary failure with Retry visible (status pattern) | Guest | apps/web/src/stories/account/profile/public-profile.stories.tsx#Unavailable |
| apps/web/src/routes/@{$handle}.tsx | Retry an article author’s profile, distinguish namesakes and retain the exact Follow sign-in return | Guest | apps/web/src/stories/account/profile/public-profile.stories.tsx#RetryArticleAuthor |
| apps/web/src/routes/@{$handle}.tsx | Retry the author’s profile, then switch readers and replace editing with Follow | Profile owner to another member | apps/web/src/stories/account/profile/public-profile.stories.tsx#RetryArticleAuthorAsMember |
| apps/web/src/routes/@{$handle}.tsx | Personal reading choices fail to reload and media is withheld | Member | apps/web/src/stories/account/profile/public-profile.stories.tsx#RecoveringReading |

## Profile views

A [former handle or withdrawn view](../../src/accounts/public-profile/page-read.ts#L87) can redirect.
When the overview remains available, a missing named view can return there with `viewUnavailable=1`.
A missing account can reach [Not Found](../../src/features/pages/agent-actions.ts#L26).
The contribution patterns isolate one list. Use the routed return examples to exercise the address and history.

In Posts, `RecoveringReading` stops with the image withheld. `RestoredReading` retries the same reader’s
settings and opens the restored image credit beside the original profile identity.

The old Collections links enter the named route with a cursor. The public overview no longer publishes
Collections, so both readers see the unavailable-view notice on that profile. The redirect drops the cursor
and retains the unrelated query and fragment. The guest’s Follow link carries that return address.
The member can follow publicly. Neither example signs in or follows anyone.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/@{$handle}_.$view.tsx | Return to the exact Post or Thread from Posts | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#RoutedActivityBack |
| apps/web/src/routes/@{$handle}_.$view.tsx | Continue a sparse Posts page and return to the reply | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#RoutedSparseReplies |
| apps/web/src/routes/@{$handle}_.$view.tsx | Return after the selected reply was withdrawn | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#RoutedActivityBackAfterWithdrawal |
| apps/web/src/routes/@{$handle}_.$view.tsx | Read Posts with admitted profile media | Member | apps/web/src/stories/account/profile/public-contributions.stories.tsx#AdmittedReading |
| apps/web/src/routes/@{$handle}_.$view.tsx | See withheld media after a reading preference failure in Posts | Member | apps/web/src/stories/account/profile/public-contributions.stories.tsx#RecoveringReading |
| apps/web/src/routes/@{$handle}_.$view.tsx | Restore the media and credit after a failed preference reread | Member | apps/web/src/stories/account/profile/public-contributions.stories.tsx#RestoredReading |
| apps/web/src/routes/@{$handle}_.$view.tsx | See an empty Posts list without a next page (contribution pattern) | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#DedicatedEmpty |
| apps/web/src/routes/@{$handle}_.$view.tsx | See Retry on unavailable Posts (contribution pattern) | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#DedicatedUnavailable |
| apps/web/src/routes/@{$handle}_.$view.tsx | See an access refusal in place of Collections (contribution pattern) | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#DedicatedDenied |
| apps/web/src/routes/@{$handle}_.$view.tsx | Read the first full page of public Collections | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#LargeCollections |
| apps/web/src/routes/@{$handle}_.$view.tsx | Page through Collections and retain position on an access change | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#LargeCollectionsPagination |
| apps/web/src/routes/@{$handle}_.$view.tsx | Find the restart link for an expired Realms cursor (Realms pattern) | Guest | apps/web/src/stories/account/profile/public-realms.stories.tsx#ExpiredContinuation |
| apps/web/src/routes/@{$handle}_.$view.tsx | Find the next page when all current rows are hidden (Realms pattern) | Guest | apps/web/src/stories/account/profile/public-realms.stories.tsx#HiddenRows |
| apps/web/src/routes/@{$handle}_.$view.tsx | Open a withdrawn Collections link and recognize the overview fallback | Guest | apps/web/src/stories/account/profile/public-contributions.stories.tsx#WithdrawnCollections |
| apps/web/src/routes/@{$handle}_.$view.tsx | Open a withdrawn Collections link and recognize the overview fallback | Member | apps/web/src/stories/account/profile/public-contributions.stories.tsx#WithdrawnCollectionsAsMember |

## Root shell

The [application shell](../../src/routes/__root.tsx#L147) wraps the requested page. Page owners cover
empty content. These patterns isolate navigation and status. The [session model](../../src/reader/lifetime/contract.ts#L28)
has no separate suspended viewer. A refused action alone cannot establish account suspension.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/__root.tsx | Find Sign in and Sign up in the shell | Guest | apps/web/src/stories/site-shell/layout/app-shell.stories.tsx#SignedOut |
| apps/web/src/routes/__root.tsx | Reach Settings in the account menu | Member | apps/web/src/stories/site-shell/layout/app-shell.stories.tsx#SignedIn |
| apps/web/src/routes/__root.tsx | Find a long action label in Create and return focus | Member | apps/web/src/stories/site-shell/layout/app-shell.stories.tsx#LongLabelsCreate |
| apps/web/src/routes/__root.tsx | Wait for the viewer without showing Sign in | Session pending | apps/web/src/stories/site-shell/layout/app-shell.stories.tsx#RestoringHeader |
| apps/web/src/routes/__root.tsx | Find Sign in when the account check fails | Session unavailable | apps/web/src/stories/site-shell/layout/app-shell.stories.tsx#UnavailableHeader |
| apps/web/src/routes/__root.tsx | Read extended recovery text and reach Home | Guest | apps/web/src/stories/site-shell/recovery/prepared-route-states.stories.tsx#LongStrings |
