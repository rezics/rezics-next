# Realms and Zones in Storybook

Check direct and named addresses, membership and scoped Subject views. [Coverage map](README.md)

## Realm directory

Use `/realms/directory` for public discovery. [My Realms](#my-realms) lists the reader’s memberships.
When a directory Zone is configured, the router carries the chosen view, sort and fragment to the
[Zone](#zone-detail). The direct directory and the configured directory have separate fixtures.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/realms/directory.tsx | distinguish same-name groups by address or ID | signed in | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#SameName |
| apps/web/src/routes/realms/directory.tsx | choose My Realms or create a group | signed in | apps/web/src/stories/zones/discovery/realms.stories.tsx#SignedInDirectory |
| apps/web/src/routes/realms/directory.tsx | read the first full page with more available | anonymous | apps/web/src/stories/zones/discovery/realms.stories.tsx#LargeDirectory |
| apps/web/src/routes/realms/directory.tsx | load the last group and reach the end | anonymous | apps/web/src/stories/zones/discovery/realms.stories.tsx#FinishDirectory |
| apps/web/src/routes/realms/directory.tsx | follow a quiet group through its empty feed to Categories and Characters | anonymous | apps/web/src/stories/zones/discovery/realms.stories.tsx#QuietRealmCategories |
| apps/web/src/routes/realms/directory.tsx | see that the platform has closed the directory | anonymous | apps/web/src/stories/zones/discovery/realms.stories.tsx#Closed |

## Realm detail

A verified address redirects the ID visit to the named home with its query and fragment (307).
Without confirmation, a readable group stays on its ID and omits the address. In SameName, manually
follow a group identified only by ID to see that case. In ConflictingAddress and MemberConflictingAddress,
`r/readers-realm` resolves to a different ID. Check the original ID in the header and the member’s
destination for starting a thread.
Both entry paths share the [home and reading choices](#realm-by-address).
Vary the active account count from zero to hundreds and compare it with the membership total in
apps/web/src/stories/realms/appearance/realm-home-presentation.stories.tsx#ActiveHere.

Compare ForwardedLink and UnknownId. The same reader gets the same missing page. Check the account
in Settings and use Back to return to the exact link. ReopenForwardedLink also visits the directory
without selecting the public namesake. Only a controlled change in readership followed by Try again
opens the original Night Readers at `r/tide-east`.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/realms/$id.tsx | reach the public discussions through a verified address | anonymous | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Guest |
| apps/web/src/routes/realms/$id.tsx | find the home actions menu | signed in | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Home |
| apps/web/src/routes/realms/$id.tsx | check the welcome guide and discussion notifications | member | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Member |
| apps/web/src/routes/realms/$id.tsx | read threads with both posting and joining denied | signed-in nonmember | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#ReadOnly |
| apps/web/src/routes/realms/$id.tsx | find the option to start a thread when joining is denied | signed-in nonmember | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#ParticipationWithoutJoin |
| apps/web/src/routes/realms/$id.tsx | stay on the ID when a reported address resolves elsewhere | anonymous | apps/web/src/stories/realms/membership/realm-home-recovery.stories.tsx#ConflictingAddress |
| apps/web/src/routes/realms/$id.tsx | stay on the ID and verify the new thread link when a reported address resolves elsewhere | signed in | apps/web/src/stories/realms/membership/realm-home-recovery.stories.tsx#MemberConflictingAddress |
| apps/web/src/routes/realms/$id.tsx | sign in with the original path and query, excluding the fragment | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#SignInFromLink |
| apps/web/src/routes/realms/$id.tsx | check the account privately without a Realm preview | signed in | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#ForwardedLink |
| apps/web/src/routes/realms/$id.tsx | see the same help for a missing UUID | signed in | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#UnknownId |
| apps/web/src/routes/realms/$id.tsx | return from Settings and reopen the same link after admission | same signed-in reader | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#ReopenForwardedLink |

## Private introductions, applications and invitations

Use the same identity through an ordinary link, then compare the signed-in manager’s queue.
The [admission stories](../../src/stories/realms/membership/realm-admissions.stories.tsx) supply
illustrative native responses, including the difference between a recorded decision and membership.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/realms/new.tsx | choose a searchable private Realm and supply separate internal and public descriptions | organizer | apps/web/src/stories/community/spaces/space-setup.stories.tsx#ListedPrivate |
| apps/web/src/routes/realms/new.tsx | keep publishing disabled when the reviewed draft changes | organizer | apps/web/src/stories/community/spaces/space-setup.stories.tsx#PublishingHistory |
| apps/web/src/routes/realms/new.tsx | hide the Realm before saving and omit the discarded introduction | organizer | apps/web/src/stories/community/spaces/space-setup.stories.tsx#DiscussionOnly |
| apps/web/src/routes/realms/by-address/$address.tsx | open the public introduction and find sign-in | anonymous | apps/web/src/stories/realms/membership/realm-admissions.stories.tsx#ListedIntroduction |
| apps/web/src/routes/realms/by-address/$address.tsx | send a join request to the current Realm | signed in | apps/web/src/stories/realms/membership/realm-admissions.stories.tsx#RequestByAddress |
| apps/web/src/routes/realms/$id.tsx | use an unlisted link to apply and check the result | applicant | apps/web/src/stories/realms/membership/realm-admissions.stories.tsx#PendingRequest |
| apps/web/src/routes/realms/$id_.members.tsx | review an applicant’s message and confirm their identity | manager | apps/web/src/stories/realms/membership/realm-admissions.stories.tsx#ReviewRequest |
| apps/web/src/routes/realms/$id_.members.tsx | choose between inviting and adding a named account | manager | apps/web/src/stories/realms/membership/realm-admissions.stories.tsx#InviteAccount |
| apps/web/src/routes/realms/$id.tsx | accept or decline the invitation without seeing the contents | invited account | apps/web/src/stories/realms/membership/realm-admissions.stories.tsx#HiddenInvitation |
| apps/web/src/routes/realms/by-address/$address.tsx | keep management available before accepting a personal invitation | nonmember owner | apps/web/src/stories/realms/membership/realm-admissions.stories.tsx#OwnerInvitation |
| apps/web/src/routes/realms/$id.tsx | reopen the ordinary Home after an invitation settles | new member | apps/web/src/stories/realms/membership/realm-admissions.stories.tsx#ReopenInvitation |

## Realm by address

Compare two visits to `r/tide-east` by the same signed-in reader. After a public miss, the reader’s
own result determines what opens. If both lookups miss, the page cannot establish membership or
identify a replacement. `ChooseAnotherGroup` opens Public Realms, selects the other Night Readers,
checks that the reader can join it and returns through the directory to the saved URL.

On `r/readers-realm`, compare two failures for the same signed-in member. If the public Home opens,
keep reading or choose Check membership. `CheckMembership` starts with Joined, loses the personal
read on refresh and restores the same group’s choices after a keyboard retry. If the first Home read
fails, Try again reloads the page. RetryGuestHome checks the original address, query and fragment
after that retry. A closed platform stops at the address lookup and offers Home and Search.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/realms/by-address/$address.tsx | open a public home directly | anonymous | apps/web/src/stories/community/spaces/space-home.stories.tsx#ByAddress |
| apps/web/src/routes/realms/by-address/$address.tsx | see Joined and the shelf in a protected group with no recent discussions | member | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#MemberBookmark |
| apps/web/src/routes/realms/by-address/$address.tsx | find the public directory after both lookups miss | same signed-in reader | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#MissingBookmark |
| apps/web/src/routes/realms/by-address/$address.tsx | choose r/tide-west by address and return without joining | same signed-in reader | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#ChooseAnotherGroup |
| apps/web/src/routes/realms/by-address/$address.tsx | get address guidance for the missing r/fox-east bookmark | anonymous | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#SavedAddress |
| apps/web/src/routes/realms/by-address/$address.tsx | inspect the separate r/fox-west group with no discussions or publications | anonymous | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#PublicNamesake |
| apps/web/src/routes/realms/by-address/$address.tsx | choose the public namesake and return to the original bookmark | anonymous | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#BrowseAfterMissingAddress |
| apps/web/src/routes/realms/by-address/$address.tsx | identify a group with a long name in the German Catalogue | anonymous | apps/web/src/stories/realms/appearance/realm-catalogue-navigation.stories.tsx#LongLocalizedName |
| apps/web/src/routes/realms/by-address/$address.tsx | see that a discussion-only group has no Catalogue | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#CatalogueNotConfigured |
| apps/web/src/routes/realms/by-address/$address.tsx | find an orphaned group whose Catalogue is unavailable | anonymous | apps/web/src/stories/realms/appearance/realm-catalogue-navigation.stories.tsx#UnreadableRealm |
| apps/web/src/routes/realms/by-address/$address.tsx | recognize a closed platform on entry | anonymous | apps/web/src/stories/realms/membership/realm-home-recovery.stories.tsx#PlatformClosed |
| apps/web/src/routes/realms/by-address/$address.tsx | recognize a closed platform on entry | signed in | apps/web/src/stories/realms/membership/realm-home-recovery.stories.tsx#SignedInPlatformClosed |
| apps/web/src/routes/realms/by-address/$address.tsx | recover when the first home read fails with 503 | anonymous | apps/web/src/stories/realms/membership/realm-home-recovery.stories.tsx#RetryGuestHome |
| apps/web/src/routes/realms/by-address/$address.tsx | retry the page when the first public Home read fails with 503 | signed in | apps/web/src/stories/realms/membership/realm-home-recovery.stories.tsx#HomeUnavailable |
| apps/web/src/routes/realms/by-address/$address.tsx | keep public discussions and find Check membership after the first personal read fails | signed in | apps/web/src/stories/realms/membership/realm-home-recovery.stories.tsx#MembershipUnavailable |
| apps/web/src/routes/realms/by-address/$address.tsx | lose member actions on a failed refresh and recover them beside a long group name with Check membership | member | apps/web/src/stories/realms/membership/realm-home-recovery.stories.tsx#CheckMembership |

### Reading and participation

A quiet feed can still lead to a populated shelf. An empty local reading belongs to the selected
Subject in `apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#NoStatements`.
The Loading and Unavailable patterns supply the membership control state directly.

| Decision | Viewer | Story |
| --- | --- | --- |
| Browse Categories, open Publications and return through the group name. | anonymous | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#BrowseFromHome |
| Load more Works, choose Lin Yu’s novel and [compare readings](subjects.md#realm-readings). | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#FromWorks |
| Return from Sources to the selected work using the keyboard. | member | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#KeyboardReturnInteraction |
| See the membership control loading. | control only | apps/web/src/stories/realms/membership/realm-participation.stories.tsx#Loading |
| See that membership status is unavailable. | control only | apps/web/src/stories/realms/membership/realm-participation.stories.tsx#Unavailable |
| Check membership after an accepted join. | signed in | apps/web/src/stories/realms/membership/realm-join.stories.tsx#AwaitingMembership |
| Confirm membership, reply and return to the group. | signed in | apps/web/src/stories/realms/membership/realm-join.stories.tsx#CheckAndReply |
| Choose whether to retry or discard a join without acknowledgement. | signed in | apps/web/src/stories/realms/membership/realm-join.stories.tsx#MissingAcknowledgement |
| Start a first thread in the chosen namesake. | signed in | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#FirstThread |
| Return to that group when posting access changes. | signed in | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#ReturnWhenUnavailable |

## My Realms

Signed-out entry redirects to sign-in with the localized return path and query (302). The
[account contract](../../../../services/kernel/src/access/accounts-contract.md) invalidates a suspended
reader’s old credentials. A Realm can also withhold a destination while
the reader still has a valid membership.

LostSession captures the private guard’s document redirect before any list read. Storybook simulates
sign-in and opens the routed membership page at the returned cursor. Realm fragments stay out of
the return address. Compare FirstPageUnavailable and ContinuationUnavailable. Both allow a retry.
Only the later page offers a fresh start from the first page.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/realms/index.tsx | find the first membership link in the private list | member | apps/web/src/stories/realms/your-realms/realms.stories.tsx#SignedIn |
| apps/web/src/routes/realms/index.tsx | reach the list by keyboard from Account or You | member | apps/web/src/stories/realms/your-realms/realms.stories.tsx#AccountMenuNavigation |
| apps/web/src/routes/realms/index.tsx | return to the focused membership and then the public directory | member | apps/web/src/stories/zones/discovery/realms.stories.tsx#DirectoryMembership |
| apps/web/src/routes/realms/index.tsx | return to a membership on a later page | member | apps/web/src/stories/realms/your-realms/my-realms-current-entry.stories.tsx#RoutedMemberEntry |
| apps/web/src/routes/realms/index.tsx | see a membership without an allowed destination | member | apps/web/src/stories/realms/your-realms/my-realms-current-entry.stories.tsx#RoutedWithheldDestination |
| apps/web/src/routes/realms/index.tsx | review leaving a specific group and cancel | member | apps/web/src/stories/realms/your-realms/my-realms-current-entry.stories.tsx#RoutedDeliberateLeave |
| apps/web/src/routes/realms/index.tsx | continue beyond an empty page with more available | member | apps/web/src/stories/realms/your-realms/my-realms-current-entry.stories.tsx#RoutedSparseContinuation |
| apps/web/src/routes/realms/index.tsx | recover a lost session on private entry | returning reader | apps/web/src/stories/realms/your-realms/realms.stories.tsx#LostSession |
| apps/web/src/routes/realms/index.tsx | see the first request fail without an empty list or pagination controls | member | apps/web/src/stories/realms/your-realms/realms.stories.tsx#FirstPageUnavailable |
| apps/web/src/routes/realms/index.tsx | recover when the first list request fails | member | apps/web/src/stories/realms/your-realms/realms.stories.tsx#RetryFirstPage |
| apps/web/src/routes/realms/index.tsx | choose between retrying a failed continuation and starting over | member | apps/web/src/stories/realms/your-realms/realms.stories.tsx#ContinuationUnavailable |
| apps/web/src/routes/realms/index.tsx | return to the first page after a continuation fails with 503 | member | apps/web/src/stories/realms/your-realms/realms.stories.tsx#RestartAfterContinuation |

| Decision | Viewer | Story |
| --- | --- | --- |
| Recognize the end of an empty list. | signed-in list only | apps/web/src/stories/realms/your-realms/my-realms-continuation-interface.stories.tsx#FinalEmpty |
| Read long entries alongside continuation links. | signed-in list only | apps/web/src/stories/realms/your-realms/my-realms-continuation-interface.stories.tsx#LongTextWithContinuation |
| Inspect the generic error region in isolation. | no session or loader | apps/web/src/stories/realms/your-realms/my-realms-continuation-interface.stories.tsx#Unavailable |

## Realm rules

Manage appearance under `/realms/$id/manage?section=appearance`. The rules editor pattern previews the
outline before publication.

| Decision | Viewer | Story |
| --- | --- | --- |
| Inspect the banner in Appearance. | Realm manager | apps/web/src/stories/realms/appearance/realm-presentation-page.stories.tsx#Management |
| Keep the rules selection across sections, cancel clearing and read the attached rules. | Realm manager | apps/web/src/stories/realms/appearance/realm-presentation-page.stories.tsx#ManagementInteractions |
| Review repeated headings while Publish is disabled. | Realm manager | apps/web/src/stories/realms/membership/realm-rules-authoring.stories.tsx#PublicationPreview |

## Zone detail

The Zone examples use controlled Web responses. A closed source at the root shows an error.
A direct Subject overview or details link shows a missing page before any global Subject read.
A return to the Zone requires a separately verified origin. Neither direct link supplies one.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/zones/$id.tsx | open the public Zone | anonymous | apps/web/src/stories/zones/reader/zone.stories.tsx#Guest |
| apps/web/src/routes/zones/$id.tsx | open the Zone home | signed in | apps/web/src/stories/zones/reader/zone.stories.tsx#Home |
| apps/web/src/routes/zones/$id.tsx | see a private or missing Zone | anonymous | apps/web/src/stories/zones/reader/zone.stories.tsx#UnknownZone |
| apps/web/src/routes/zones/$id.tsx | open a private Zone | owner | apps/web/src/stories/zones/reader/zone.stories.tsx#PrivateOwner |
| apps/web/src/routes/zones/$id.tsx | keep Trending selected after redirect to an empty directory | anonymous | apps/web/src/stories/zones/discovery/realms.stories.tsx#TrendingEmpty |
| apps/web/src/routes/zones/$id.tsx | enter from Popular and return to the focused group after loading more | anonymous | apps/web/src/stories/zones/discovery/realms.stories.tsx#SortAndEnter |
| apps/web/src/routes/zones/$id.tsx | see a closed source at the root | anonymous | apps/web/src/stories/zones/reader/zones-configured-static.stories.tsx#SourceReadClosed |
| apps/web/src/routes/zones/$id.tsx | see the Zone unavailable on entry (503) | anonymous | apps/web/src/stories/zones/reader/zone.stories.tsx#Unavailable |

## Zone subpage

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/zones/$id_.$.tsx | Filter BCE dates and inspect a source | member or guest | apps/web/src/stories/zones/discovery/mathematics.stories.tsx#Home |
| apps/web/src/routes/zones/$id_.$.tsx | Follow a curated history of a proof | member or guest | apps/web/src/stories/zones/discovery/mathematics.stories.tsx#Fermat |
| apps/web/src/routes/zones/$id_.$.tsx | Start at the first episode | member or guest | apps/web/src/stories/zones/encyclopedia/a-certain-magical-index.stories.tsx#Home |
| apps/web/src/routes/zones/$id_.$.tsx | Compare reveal order and story order through episode 19 | member or guest | apps/web/src/stories/zones/encyclopedia/a-certain-magical-index.stories.tsx#EpisodeNineteen |
| apps/web/src/routes/zones/$id_.$.tsx | Follow the publication dates of the novels | member or guest | apps/web/src/stories/zones/encyclopedia/a-certain-magical-index.stories.tsx#Publication |
| apps/web/src/routes/my/zones/$id/edit.tsx | Edit a topic scope or a curated page and preview the saved result | signed in | apps/web/src/stories/zones/owner-workspace/zones-configuration.stories.tsx#MathematicsTimeline |
| apps/web/src/routes/my/zones/$id/edit.tsx | Choose a story Work, unit and limit | signed in | apps/web/src/stories/zones/owner-workspace/zones-configuration.stories.tsx#StoryTimeline |
| apps/web/src/routes/zones/$id_.$.tsx | open the configured guide | signed in | apps/web/src/stories/zones/reader/zone.stories.tsx#Subject |
| apps/web/src/routes/zones/$id_.$.tsx | open an unknown configured path | anonymous | apps/web/src/stories/zones/reader/zone.stories.tsx#Preparing |
| apps/web/src/routes/zones/$id_.$.tsx | read unavailable on a configured subpage (503) | anonymous | apps/web/src/stories/zones/reader/zones-configured-static.stories.tsx#GuideUnavailable |
| apps/web/src/routes/zones/$id_.$.tsx | retry the saved guide after a 503 and read it on the same route | anonymous | apps/web/src/stories/zones/reader/zones-configured-static.stories.tsx#RetryGuide |

## Subject in a Zone

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/zones/$id_.subjects.$subjectId.tsx | find the link back to the Zone | anonymous | apps/web/src/stories/zones/reader/zone.stories.tsx#SubjectReturn |
| apps/web/src/routes/zones/$id_.subjects.$subjectId.tsx | open the overview directly when the source is closed | anonymous | apps/web/src/stories/zones/reader/zones-configured-static.stories.tsx#ClosedSubjectOverview |

## Subject view in a Zone

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/zones/$id_.subjects.$subjectId_.$view.tsx | open a valid details link directly when the source is closed | anonymous | apps/web/src/stories/zones/reader/zones-configured-static.stories.tsx#ClosedSubjectDetails |
