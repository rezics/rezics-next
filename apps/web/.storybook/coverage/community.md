# Discussions, notices and messages in Storybook

[Publish in a particular Realm](#discussion-authoring), [return from a reply](#inbox-notice) or
[resume a message draft](#messages). [Coverage map](README.md)

Each story applies to both toolbar widths. The map describes fixture behavior. Browser observations
and live delivery have separate evidence.

## Content routes

- `/favorites` uses the shared Favorites list in `apps/web/src/stories/community/favorites/private-favorites.stories.tsx#PrivateList`
  and `apps/web/src/stories/community/favorites/private-favorites.stories.tsx#Empty`. The populated region covers private notes, manual order, date sort, removal, exact post links
  and withheld sources at `interfaces-community-favorites--private-list`.

- `/studio` mounts the actual signed-in entry with a constructed inventory response in `apps/web/src/stories/content/studio/studio-entry.stories.tsx#Empty`, `apps/web/src/stories/content/studio/studio-entry.stories.tsx#NewDraft` and `apps/web/src/stories/content/studio/studio-entry.stories.tsx#Unavailable`.
- `/editions`, `/editions/new` and `/editions/$id` have the routed examples `apps/web/src/stories/content/editions/creator-editions.stories.tsx#Editions`, `apps/web/src/stories/content/editions/edition-publication.stories.tsx#Selection` and `apps/web/src/stories/content/editions/content-edition.stories.tsx#Published`.
- The notebook and document routes are connected in `apps/web/src/stories/content/knowledge/knowledge-workspace.stories.tsx#Writing` and `apps/web/src/stories/content/knowledge/knowledge-workspace.stories.tsx#PublicReading`.
- The private editor history shows exact saved-revision backlinks in `apps/web/src/stories/content/knowledge/knowledge-history.stories.tsx#ExactBacklinks`.
- The installed public `/knowledge/documents/$id` route opens a synthetic live publication in
  `apps/web/src/stories/content/knowledge/knowledge-public-document-route.stories.tsx#SignInToExactPublication`
  (`pages-knowledge-public-document-route--sign-in-to-exact-publication`). The click observes the Website sign-in
  address with the exact revision, source digest and publication ID. `apps/web/src/stories/content/knowledge/knowledge-public-document-route.stories.tsx#WithdrawnPublication`
  (`pages-knowledge-public-document-route--withdrawn-publication`) reads the withdrawn exact publication with
  synthetic copy grants and checks that the source and its copy controls are withheld.

## Discussion authoring

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/discussions_.new.$placeId.tsx | empty composer | member | apps/web/src/stories/community/posts/post-editor.stories.tsx#NewThreadEmpty |
| apps/web/src/routes/discussions_.new.$placeId.tsx | confirm the Realm before writing | member | apps/web/src/stories/community/authoring/composition-destination.stories.tsx#Discussion |
| apps/web/src/routes/subjects/$id_.publish.$placeId.$kind.tsx | open a Subject review | member | apps/web/src/stories/community/authoring/composition-destination.stories.tsx#Review |
| apps/web/src/routes/subjects/$id_.publish.$placeId.$kind.tsx | choose a theme and whether to show a private rating when publishing a book review | member | apps/web/src/stories/book/works/review-composer.stories.tsx#WriteAReview |
| apps/web/src/routes/subjects/$id_.publish.$placeId.$kind.tsx | keep the draft when another tab published first | member | apps/web/src/stories/book/works/review-composer.stories.tsx#ExistingReviewConflict |
| apps/web/src/routes/discussions_.new.$placeId.tsx | publish in fox-west, read the opening and return to Recent | member | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#FirstThread |
| apps/web/src/routes/threads/$id_.$slug.tsx | remove one rating citation and save the review with its text intact | author | apps/web/src/stories/community/reviews/rating-citations.stories.tsx#Edit |
| apps/web/src/routes/threads/$id_.$slug.tsx | decide whether to keep a published 7/10 or cite the later 8.5/10 | author | apps/web/src/stories/community/reviews/rating-citations.stories.tsx#CompareSavedAnswer |
| apps/web/src/routes/threads/$id_.$slug.tsx | cite another question from a paged list of rating sources | author | apps/web/src/stories/community/reviews/rating-citations.stories.tsx#LargeRatingDirectories |
| apps/web/src/routes/threads/$id_.$slug.tsx | read, revise or reply to a book review and return to the book | author | apps/web/src/stories/book/works/review-composer.stories.tsx#PublishedReview |

The authoring examples and the Inbox use separate publications. They cover different steps of the journey.

## Inbox notice

In apps/web/src/stories/account/inbox/inbox-page.stories.tsx#LargeInbox choose **Unread → Reply → Next**.
Expand **Letters from B-612** on page two. The two 18:00 UTC notices from Mira open different posts.
Back returns to the chosen unread notice. Open the 12:45 UTC notice through **Options → Notification details → Open reply**.
Only that reply disappears. The discussion title receives focus. Return to the notification or choose
**Read from the beginning** to focus the opening post. Returning through the missing notice restores the
filtered page at its heading. Neither visit marks a notice as read.

Compare the same **Letters from B-612** link in `DiscussionLost`, `InterruptedReply` and
`ExpiredReplyPosition`. When the discussion is unavailable, **Back to inbox** explains the missing
notice. For a temporary failure or an expired reply position, **Try again** focuses the exact reply
with the spoiler still closed. **Back to inbox** then returns to that unread notice.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/inbox.tsx | compare replies with the same timestamp and a same-title discussion | member | apps/web/src/stories/account/inbox/inbox-page.stories.tsx#LargeInbox |
| apps/web/src/routes/inbox.tsx | return from details, mark that notification as read and continue | member | apps/web/src/stories/account/inbox/inbox-page.stories.tsx#UnreadReturn |
| apps/web/src/routes/inbox_.notice.tsx | inspect the sender and exact reply link | member | apps/web/src/stories/account/inbox/notice-details.stories.tsx#Reply |
| apps/web/src/routes/inbox_.notice.tsx | report receipt remains available without the reported content | reporter | apps/web/src/stories/account/inbox/notice-details.stories.tsx#ReportOutcome |
| apps/web/src/routes/threads/$id_.$slug.tsx | return from a watched opening to the unread notification | member | apps/web/src/stories/account/inbox/inbox-consumption.stories.tsx#KeyboardReturn |
| apps/web/src/routes/threads/$id_.$slug.tsx | return from one reply, then choose how to continue when another disappears | member | apps/web/src/stories/account/inbox/inbox-page.stories.tsx#WithdrawnReply |
| apps/web/src/routes/threads/$id_.$slug.tsx | lose access to the entire discussion after leaving Inbox | member | apps/web/src/stories/account/inbox/inbox-page.stories.tsx#DiscussionLost |

## Messages

The stories mount the routed workspace with illustrative Messaging responses at both widths.
Native SDK verification runs separately. The conversation reader gives the same answer for 403 and 404.
A direct lookup by account can separately report that there is no existing conversation.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/messages.tsx | distinguish incoming and outgoing requests without revealing private messages | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#Inbox |
| apps/web/src/routes/messages.tsx | read a peer's disclosed online and typing status | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#Typing |
| apps/web/src/routes/messages.tsx | start a new message from an empty inbox | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#Empty |
| apps/web/src/routes/messages.tsx | retry a failed inbox read | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#RecoverInbox |
| apps/web/src/routes/messages.tsx | distinguish two handles, return to the filtered row and resume the writable draft | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#SameNameContacts |
| apps/web/src/routes/messages.tsx | open an incoming request and reply after acceptance | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#AcceptRequest |
| apps/web/src/routes/messages.tsx | return to Muna's filtered request and focus the filter when acceptance removes the row | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#RequestReturn |
| apps/web/src/routes/messages.tsx | open an existing request from a public profile | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#ExistingDirectFromProfile |
| apps/web/src/routes/messages.tsx | stop when the response to a first message is lost | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#UnconfirmedRequest |
| apps/web/src/routes/messages.tsx | reuse the attempt, open the sent request and return to its row without quoting private text | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#RetryFirstRequest |
| apps/web/src/routes/messages.tsx | preserve the draft when a conversation appears during submission | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#ExistingDirectDuringSend |
| apps/web/src/routes/messages.tsx | reopen the same group and recover the draft | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#DraftReturn |
| apps/web/src/routes/messages.$conversationId.tsx | read group history and manage the group | group owner | apps/web/src/stories/account/messaging/messaging.stories.tsx#GroupConversation |
| apps/web/src/routes/messages.$conversationId.tsx | retry a failed send with the same command ID | member | apps/web/src/stories/account/messaging/messaging.stories.tsx#RetrySend |
| apps/web/src/routes/messages.$conversationId.tsx | withdraw an invitation and leave without retaining history | group owner | apps/web/src/stories/account/messaging/messaging.stories.tsx#LeaveGroup |
| apps/web/src/routes/messages.$conversationId.tsx | deny the workspace on a deep link | account without access | apps/web/src/stories/account/messaging/messaging.stories.tsx#Closed |
| apps/web/src/routes/messages.$conversationId.tsx | withhold one conversation and its history | nonparticipant | apps/web/src/stories/account/messaging/messaging.stories.tsx#NoMembership |

## Thread by ID

An ID without a title resolves the current slug. The redirect keeps the selected post, cursor, sort and
admitted return information. Only the [slug route](#thread-by-id-and-slug) displays the discussion.
A title of `null` already selects the slug `thread`. A 404 at title lookup leaves the ID address
in place. A temporary failure offers **Try again** before reading any posts.

In **Shared discussion links**, compare the ID-only address with the old title `the-blue-edition`.
Both links carry an expired page, Newest order and Mira’s reply about the postmark. The corrected URL
keeps the locator. The reader looks up the reply’s current page and focuses it. Only the member sees
the saved reading position.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/threads/$id.tsx | follow an ID-only link through the redirect to the intended post | anonymous | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#GuestById |
| apps/web/src/routes/threads/$id.tsx | follow an ID-only link through the redirect to the intended saved post | member | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#MemberById |
| apps/web/src/routes/threads/$id.tsx | title lookup cannot find the discussion | anonymous | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#GuestMissingTitle |
| apps/web/src/routes/threads/$id.tsx | title lookup cannot find the discussion for the current reader | member | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#MemberMissingTitle |
| apps/web/src/routes/threads/$id.tsx | retry a failed title lookup before redirection | anonymous | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#GuestInterruptedTitle |
| apps/web/src/routes/threads/$id.tsx | retry a failed title lookup and reach the intended post | member | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#MemberInterruptedTitle |
| apps/web/src/routes/threads/$id.tsx | offer sign-in when a credential is rejected during title lookup | member with a challenged credential | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#ChallengedTitle |

apps/web/src/stories/community/authoring/own-drafts.stories.tsx#StructuredPublishedReadback verifies
the outgoing ID-only link. apps/web/src/stories/community/threads/thread-media.stories.tsx#Thread starts
with a synthetic mention ID. Its thread and posts fixtures lack a matching reading-page recording.

## Thread by ID and slug

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/threads/$id_.$slug.tsx | read a public discussion | anonymous | apps/web/src/stories/community/threads/thread-page.stories.tsx#SignedOutDiscussion |
| apps/web/src/routes/threads/$id_.$slug.tsx | read the opening and replies with personal controls | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#PopulatedDiscussion |
| apps/web/src/routes/threads/$id_.$slug.tsx | vary reader and reply counts from zero to hundreds across a discussion and individual Posts | member | apps/web/src/stories/community/threads/thread-reading.stories.tsx#LiveDiscussion |
| apps/web/src/routes/threads/$id_.$slug.tsx | keep typing through new replies and changes in the number of writers | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#NewReplyDuringDraft |
| apps/web/src/routes/threads/$id_.$slug.tsx | choose a parent post before signing in | anonymous | apps/web/src/stories/community/threads/thread-page.stories.tsx#ReplyFromGuest |
| apps/web/src/routes/threads/$id_.$slug.tsx | resume at that parent with the editor focused | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#ReplyAfterSignIn |
| apps/web/src/routes/threads/$id_.$slug.tsx | read an opening with spoilers and no replies | anonymous | apps/web/src/stories/community/threads/thread-page.stories.tsx#ReadingSpoilers |
| apps/web/src/routes/threads/$id_.$slug.tsx | start the first reply to a long opening | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#LongWriting |
| apps/web/src/routes/threads/$id_.$slug.tsx | return to the beginning from an empty later window | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#SparseContinuation |
| apps/web/src/routes/threads/$id_.$slug.tsx | navigate sections of a long post in the reading region | anonymous | apps/web/src/stories/community/threads/thread-reading-region.stories.tsx#LongDocument |
| apps/web/src/routes/threads/$id_.$slug.tsx | read a discussion with 237 replies | anonymous | apps/web/src/stories/community/threads/thread-page.stories.tsx#LargeConversation |
| apps/web/src/routes/threads/$id_.$slug.tsx | start the long discussion without a saved position | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#LongDiscussionMember |
| apps/web/src/routes/threads/$id_.$slug.tsx | resume at a saved reply on a later page | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#LaterPage |
| apps/web/src/routes/threads/$id_.$slug.tsx | read but lack permission to reply | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#ReplyDenied |
| apps/web/src/routes/threads/$id_.$slug.tsx | recover reply controls after a public response | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#CheckReplyAccess |
| apps/web/src/routes/threads/$id_.$slug.tsx | read despite unavailable illustration and activity | member | apps/web/src/stories/community/threads/thread-page.stories.tsx#IndependentFailure |
| apps/web/src/routes/threads/$id_.$slug.tsx | preview the pending detail layout | member | apps/web/src/stories/community/threads/thread-reading.stories.tsx#Loading |
| apps/web/src/routes/threads/$id_.$slug.tsx | unknown discussion | anonymous | apps/web/src/stories/community/threads/thread-page.stories.tsx#MissingDiscussion |
| apps/web/src/routes/threads/$id_.$slug.tsx | follow an outdated slug with a post locator | anonymous | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#GuestOldTitle |
| apps/web/src/routes/threads/$id_.$slug.tsx | follow an outdated slug and focus the located reply with its saved marker | member | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#MemberOldTitle |
| apps/web/src/routes/threads/$id_.$slug.tsx | locate the same Inbox post again after its result window expires | member | apps/web/src/stories/account/inbox/inbox-page.stories.tsx#ExpiredReplyPosition |
| apps/web/src/routes/threads/$id_.$slug.tsx | restart an expired page with no target post and keep Newest order | anonymous | apps/web/src/stories/community/threads/thread-page.stories.tsx#ExpiredContinuation |
| apps/web/src/routes/threads/$id_.$slug.tsx | restart an expired page with no target post, keep Newest order and offer Resume reading separately | member | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#ExpiredMemberWindow |
| apps/web/src/routes/threads/$id_.$slug.tsx | retry the first discussion read from an exact Inbox post link | member | apps/web/src/stories/account/inbox/inbox-page.stories.tsx#InterruptedReply |
| apps/web/src/routes/threads/$id_.$slug.tsx | retry an unavailable reading page outside Inbox and focus the linked post | anonymous | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#GuestInterruptedPage |
| apps/web/src/routes/threads/$id_.$slug.tsx | find Try again when the linked page is unavailable outside Inbox | member | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#MemberInterruptedPage |
| apps/web/src/routes/threads/$id_.$slug.tsx | retire personal content after a credential challenge while resuming a saved post | member with a challenged credential (including suspension) | apps/web/src/stories/community/threads/thread-addresses.stories.tsx#ChallengedReader |

The previews in `apps/web/src/stories/community/threads/thread-reading.stories.tsx#Unavailable`
and `apps/web/src/stories/community/threads/thread-reading.stories.tsx#CurrentDenial` display prepared error and missing-page components.
The routed examples instead fail a title read, a post location or the reading page itself.
Without a target, an expired page restarts in the same order. With a target, a temporary failure retries
the selected post without requiring a notification.

The [suspension contract](../../../../services/kernel/src/access/accounts-contract.md) rejects an earlier
credential with HTTP 401 `invalid_credentials` and `WWW-Authenticate: Bearer error="invalid_token"`.
`ChallengedReader` starts with **Resume reading** and simulates that response when locating the saved post.
The page withdraws personal content and offers sign-in with the intended post. The response does not
identify the cause. Storybook exercises the reader’s recovery, without simulating account governance
or completing sign-in. [Account acceptance](../../../../docs/areas/accounts.capabilities.md#authentication)
owns actual suspension and issuance.
