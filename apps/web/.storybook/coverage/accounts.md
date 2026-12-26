# Accounts, organizations and staff in Storybook

Check the active viewer, account recovery, route guards and privileged actions. [Coverage map](README.md)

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

## Profile by handle

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/@{$handle}.tsx | populated | anonymous | apps/web/src/stories/community/profiles/agent.stories.tsx#Reader | missing |
| apps/web/src/routes/@{$handle}.tsx | populated | member | apps/web/src/stories/community/profiles/agent.stories.tsx#VerifiedPerson | missing |
| apps/web/src/routes/@{$handle}.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/@{$handle}.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/@{$handle}.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/@{$handle}.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/@{$handle}.tsx | error | anonymous, member, suspended | missing | missing |

## Profile views

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/@{$handle}_.$view.tsx | populated | anonymous | apps/web/src/stories/community/profiles/agent.stories.tsx#Reader | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | populated | member | apps/web/src/stories/community/profiles/agent.stories.tsx#VerifiedPerson | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/@{$handle}_.$view.tsx | error | anonymous, member, suspended | missing | missing |

## Root shell

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/__root.tsx | populated | anonymous, member, suspended | missing |
| apps/web/src/routes/__root.tsx | empty | anonymous, member, suspended | missing |
| apps/web/src/routes/__root.tsx | long content | anonymous, member, suspended | missing |
| apps/web/src/routes/__root.tsx | preparing / unavailable | anonymous, member, suspended | missing |
| apps/web/src/routes/__root.tsx | error | anonymous, member, suspended | missing |

## Settings

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/settings.tsx | populated | member | apps/web/src/stories/account/settings/settings-page.stories.tsx#SignedIn | missing |
| apps/web/src/routes/settings.tsx | populated | owner or curator | apps/web/src/stories/account/settings/settings-page.stories.tsx#SignedIn | missing |
| apps/web/src/routes/settings.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/settings.tsx | empty | member, owner or curator, suspended | missing | missing |
| apps/web/src/routes/settings.tsx | long content | member, owner or curator, suspended | missing | missing |
| apps/web/src/routes/settings.tsx | preparing / unavailable | member, owner or curator, suspended | missing | missing |
| apps/web/src/routes/settings.tsx | error | member, owner or curator, suspended | missing | missing |
