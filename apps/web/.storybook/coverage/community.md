# Discussions, notices and messages in Storybook

Trace publication and return paths across posts, the Inbox and direct messages. [Coverage map](README.md)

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

## Discussion authoring

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/discussions_.new.$placeId.tsx | empty composer | member | apps/web/src/stories/community/posts/post-editor.stories.tsx#NewThreadEmpty |
| apps/web/src/routes/discussions_.new.$placeId.tsx | open a Realm discussion | member | apps/web/src/stories/community/authoring/composition-destination.stories.tsx#Discussion |
| apps/web/src/routes/subjects/$id_.publish.$placeId.$kind.tsx | open a Subject review | member | apps/web/src/stories/community/authoring/composition-destination.stories.tsx#Review |

## Inbox notice

`apps/web/src/stories/account/inbox/notice-details.stories.tsx#Reply` opens the exact notice read using the reply from
the mixed Inbox fixture. `#ReportOutcome` shows a reporter receipt with unavailable target context and the captured
Unread return address. Both stories mount the signed-in Inbox Detail route with illustrative native responses.

## Messages

`apps/web/src/stories/account/messaging/messaging.stories.tsx#Inbox` renders a granted account's
conversation list with incoming and outgoing requests on desktop and phone. `#Empty`, `#RecoverInbox` and `#Closed`
show an empty inbox, recovery after a failed read and denial on a deep link. `#AcceptRequest` opens a request and
switches to the active conversation after acceptance. `#ExistingDirectFromProfile` opens an existing request from
the public profile's message address.

`#SameNameContacts` distinguishes read-only and writable conversations by handle, returns to the filtered
row and resumes the right draft from New message. `#UnconfirmedRequest` stops after the response to a
first message is lost. `#RetryFirstRequest` reuses the captured attempt, opens the sent request and returns
focus to its row without quoting private text. `#ExistingDirectDuringSend` preserves the unsent message if
a conversation appears during submission.

`#GroupConversation` shows group history and management at both widths.
`#RetrySend` checks replay of a failed send through the same command ID. `#LeaveGroup` withdraws an invitation
and checks that departure removes the conversation and its history from view. The stories mount the routed workspace
with illustrative Messaging port responses. Native SDK verification runs separately.

## Thread by ID

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/threads/$id.tsx | populated | anonymous | apps/web/src/stories/community/threads/thread-reading.stories.tsx#SignedOut | missing |
| apps/web/src/routes/threads/$id.tsx | populated | member | apps/web/src/stories/community/threads/thread-reading.stories.tsx#Populated | missing |
| apps/web/src/routes/threads/$id.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/threads/$id.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/threads/$id.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/threads/$id.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/threads/$id.tsx | error | anonymous, member, suspended | missing | missing |

## Thread by ID and slug

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/threads/$id_.$slug.tsx | populated | anonymous | apps/web/src/stories/community/threads/thread-reading.stories.tsx#SignedOut | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | populated | member | apps/web/src/stories/community/threads/thread-reading.stories.tsx#Populated | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/threads/$id_.$slug.tsx | error | anonymous, member, suspended | missing | missing |
