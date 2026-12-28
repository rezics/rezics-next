# Catching up with watched discussions

[Current contract](../../../apps/web/src/inbox/README.md#watched-replies) · [Reader guide](../../products/community/notifications.md#catch-up-on-watched-replies)

I watch a discussion about a translation. Others are replying to each other.
The latest twenty notices in my Inbox are mentions and direct replies on other
topics. Narrowing those twenty to watches returns nothing. The existing Reply
filter seeks direct replies and misses the exchange.

[Discourse’s notification levels](https://meta.discourse.org/t/configuring-default-notification-settings-for-users/285619)
distinguish watching a topic for every reply from tracking its new posts and
receiving direct replies and mentions. A separate watch choice should also
be recognizable when deciding what to read.

I inspected Discourse v3.4.0’s [notifications controller](https://github.com/discourse/discourse/blob/v3.4.0/app/controllers/notifications_controller.rb)
and [notification model](https://github.com/discourse/discourse/blob/v3.4.0/app/models/notification.rb)
under its [GPL license](https://github.com/discourse/discourse/blob/v3.4.0/LICENSE.txt).
The user menu can ask for notification types. The controller checks topic access,
and the model distinguishes posted, replied and mentioned events and carries a
post number. These are public documentation and source observations.

## Decisions

- Filter by delivery kind on the recipient index before applying the candidate
  limit. Use the existing All and Unread selections. A watch notice records why
  a reply arrived. It cannot establish today’s watch membership or read access.
- Let the reader open the first unread reply on a page, then continue in the
  same discussion or move to the next one. Retain the native thread and post
  destination. Two replies from the same author within one second need visible
  short references, separate return identities and separate read buttons.
- Keep the Inbox count account-wide. A page continuation can lead to more
  replies. A mark-through operation would affect unrelated conversations, so
  only an explicit one-notice acknowledgement belongs in this selection.
