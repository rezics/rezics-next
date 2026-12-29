# Where will the reader find this review?

[Current contract](../../../apps/web/src/threads/authoring.md#writing-a-work-review)

A reader has started a review of *Dream of the Red Chamber*. Two reading circles share
a name. The first appears in the reader's memberships, but the posting check fails.
The second allows the reader to write. The reader wants to share their text with
only the intended circle. Posting in Global would change where the review appears.

## What the author can decide

In the local Web editor, **Change destination** previously called Global “All REZICS
readers”. That label belongs to a rating comparison. It says little about where a
written review goes. The membership list gave both circles the same label. Choosing
one took an author with a draft to a confirmation that repeated only the name.

Keep the book, publication place and cited score separate. Compare the names in
the [current window](../../../apps/web/src/community/realm-place.ts). Where names
coincide, keep the address or a distinguishing reference beside the choice. Keep
that reference through the [draft decision](../../../apps/web/src/threads/write-review.tsx).
Only the current posting read supplies the destination's visibility. A failed read
can be retried or dismissed. A successful one allows the writer to decide whether
to carry a browser copy to that destination. A private score still needs an explicit
choice before its value appears in the published review.

In Traditional Chinese the same community had three labels between the directory,
picker and end of results. In Simplified Chinese the directory itself used two
names for the same destination. Use 社群 and 全域 in Traditional Chinese, 社区 and
全局 in Simplified Chinese. Keep a written 評論 or 评论 separate from a numeric
評分 or 评分. Keep the community's own name, even when it matches a system label.

## What transfers from other forums

- [Discourse category permissions](https://meta.discourse.org/t/understanding-groups-and-category-permissions/87678)
  distinguish seeing topics, replying and creating one. In
  [Discourse 0251c030a](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license)
  (GPL 2.0 or later), a configured [read-only parent](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/controllers/discovery/list.js#L106-L127)
  can direct a new topic to a writable child. The server checks the
  [actual category](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/guardian/topic_guardian.rb#L47-L61).
  This shortcut helps a forum that uses a parent as a directory. In REZICS a section
  is a [filing choice](../../capabilities/community/realm-classification.md). Changing Realm would cross
  a community boundary, so the author must choose it.
- [Lemmy's posting guide](https://join-lemmy.org/docs/users/01-getting-started.html)
  lets the author switch communities in the form. Its [visibility guide](https://join-lemmy.org/docs/users/04-moderation.html#community-visibility)
  distinguishes discovery, federation and restricted readership. In
  [Lemmy UI 4c65e8167](https://github.com/LemmyNet/lemmy-ui/blob/4c65e81674987a42a325505660a9cab9f016e704/LICENSE)
  (AGPL 3.0), a [changed selection](https://github.com/LemmyNet/lemmy-ui/blob/4c65e81674987a42a325505660a9cab9f016e704/src/shared/components/post/post-form.tsx#L221-L240)
  updates a community ID. The [community link](https://github.com/LemmyNet/lemmy-ui/blob/4c65e81674987a42a325505660a9cab9f016e704/src/shared/components/community/community-link.tsx#L92-L105)
  can distinguish remote homes by host. A local Realm can use its address when
  available. The membership response has no equivalent federation or visibility
  data. Showing a lock based on membership alone would be a guess.

These comparisons use public manuals and pinned source. Earlier [directory visits](../communities/directory-return.md)
followed real community links back to lists. The [forum review](../communities/forum-replacement.md)
also found that Global and individual Realms can make separate decisions about
answers. The editor observations here use local examples with no outside account
or live publication.

## When the first choice should stand

If the author wants to cite a reading circle's score in a Global review, choose
**Other ratings** and keep Global as the publication place. Moving the review would
be a mistake. If the circle has no visible row on this page, follow the continuation.
If there are no memberships at all, leave the current position intact. The
[original book return](../../../apps/web/src/features/pages/subject-community-navigation.ts)
survives the change. For a question from a [filtered Realm list](realmquestion.md),
return to that selection instead.
