# Record visibility and public statuses

[Library and Collections](README.md) lets one owner choose the audience of a status independently
of a Like, score or Collection. A reader can share that they finished a book, keep their rating private
and publish a reading list with a curator note. Closing profile access hides the live records. Changing
the published list takes a separate edit.

## Public and private records

An account can use both audiences in the same built-in view. Each current fact has one audience. All shows the
union for the owner. Public and Private narrow that same view, including a selected state. Moving a record between
them keeps its identity. There is still one exclusive entry state per owner and Subject. Personal notes,
exact progress, dates, history, labels and holdings stay private.

| Record | What a visitor can see |
| --- | --- |
| Explicit state | The accessible Subject and its current state |
| Like | The accessible Subject, thread or post |
| Rating | The accessible Subject, question and score |
| Follow | The accessible target |
| Favorite | Only a deliberately shared, currently accessible resource. The personal note and private list stay private |
| Upvote or downvote | No individual vote or voter identity |

### Change a record

In Library, **Record visibility** opens the owner's records. From My Collections, open Liked to browse
Subjects. **View all likes on Subjects, discussions and posts** opens the full list with visibility controls
and links to the original discussion or exact post. Everything and individual state Collections link to status visibility, preserving
the selected state. Following and Favorites also link to their records. All, Public and Private filter the
list. To change one record, open its current audience, choose a new one and save. For a rating,
manage the answer on its original question and edit the score and visibility together or separately.
Cancelling or keeping the original choice sends no change. A saved record can leave a filtered view.
Reopen it under All to see the current audience. Shortcuts are optional.

In a Subject’s Collections chooser, **Add to Liked** saves with the displayed preference.
The filled heart removes the Like. The separate Public or Private button opens audience choices
without changing membership. Choose an audience and confirm to override the default once or edit an
existing Like. Right-click, hold or press Shift+F10 on the heart for the same choices. On a discussion
or post, open **Add to collection** and select **Add to Liked** or **Liked** to review that target’s Like.
Public Likes can appear on the profile when Collections are shown and the target is public.
**Record visibility → Liked** also offers the audience of each Like. If confirmation is lost, refresh
the record before deciding whether to retry.

### Check a book or edition

Choose **Book privacy** in the status menu on the book or edition. A private status on a
paperback can coexist with a public status on the work. Check each separately. In
**What else can people see?**, the Like and Follow controls have their own saves. **Add to Liked**
shows the starting choice for a new Like. A missing follow has no audience to change.

On the work, the overall rating shows the audience of the standard answer. **My public ratings**
opens the account’s answers across titles, including edition and community questions. Match the
original title, edition and question before editing. **Your reviews** finds available reviews for
this title. A [quoted score](../products/community/reviews.md) can outlive a rating change.
Open **Public collections** for lists containing this title, including those curated by others.
Check **Collection privacy** for public and unlisted lists you own, and **My published logs** for
individual snapshots. Unavailable records and partial pages leave exposure unresolved.

Personal agents use the same signed-in [client](../../packages/client/README.md). Read
`libraryEntries({ subjectId })`, `follows({ targetId })` and `likes.get({ query: { targetId } })`
for the original Subject. Keep the status revision and incarnation for PUT, the follow transaction
ID for PATCH and the exact Subject kind and ID for the Like. Confirm each audience separately
and read it back. A missing follow cannot authorize a new follow. An audience change never
authorizes deleting a record or withdrawing a publication.

Opening the review adds at most one targeted Like read, one Follow read and one standard
`subjects({ id }).ratings({ questionId }).vote.get()` on a work. A change to a Like or Follow
adds one command and one point readback. Even a second published review can be in a different
community. Public collections reuse the current Subject page with 20 rows per continuation.
Expand the review list to read ten at a time via `accounts({ accountId }).threads`
with `kind: 'review'` and `reviewSubjectId`. Follow the native cursors of
`me['rating-votes']`, `collections` and `publishedLogs` independently, including after an empty
page. No opening scans the reader’s history.

### Check a Collection before sharing

In **Settings → Privacy → My collections**, open the title to check items and curator notes. Select an
audience and save the choice on that collection's row. **Use current visibility** discards an unsent
choice. The collection editor offers the same audiences under **Visibility and history**. Save item
removals and note edits before opening the collection to more people.

Anyone with a link can read an Unlisted collection. A Public collection can also appear in search.
On either page, **Visitor view** shows the items and curator notes available without signing in on
the current unfiltered page. **Back to collection** returns to the owner's view. A private collection
has no visitor view. Individual record choices leave the collection, its publication and membership rules
unchanged.

### Defaults and later edits

New records default to private. Favorites always start private. Other records have separate starting choices in Settings under Privacy.
Preferences apply to new interactive choices. Omitted audiences on creation, automatic state-triggered follows
and imports default to private. Omission on an edit preserves the stored audience. Changing a default never
publishes existing records. A state transition carries the previous audience unless the user chooses another.
Changing just the audience does not record another state transition or repeat a follow. Restoring a deleted
entry restores its audience. Both audiences contribute to ordinary aggregates under the existing counting rules.
An audience controls attribution in the live views.

### Profiles and publication

The public profile uses the Collections switch for every record type. Even the owner gets only the public view
when visiting a profile link. Each page checks the current audience, account eligibility, profile switch and
target access. Hiding a record or closing the switch removes it from subsequent public reads. A private record
never contributes a public count or a public page boundary. Returning to a previously published Collection,
post or log is a separate action. An explicit publication keeps its selected titles until the curator changes
or withdraws that publication.

### Public statuses on a work

A visitor can open the number of people reading a book or planning to read it. Games use playing and
want to play. The same two groups use the active and planned roles on other supported works.
Only explicit **public** Library states on that exact Subject qualify. A person contributes once, in
the group for their current state. An active status describes the person's choice. It says nothing
about whether they are online. A private wish, a Like, a session and a review never add someone.

The count and list share the same population. The Subject must be accessible and the record must
still have a known meaning on its original release. Only active human accounts with a current public
handle and Collections open qualify. Setting the entry to private, clearing it or closing Collections
removes that person from subsequent reads. An edition, game release or add-on keeps its own audience.

The preview shows up to three people per group. Signed-in visitors can see people they follow first,
filter the list to them or open a public profile. A Follow can remain private. The filter narrows the
list while the work's count continues to describe the whole public group.

### Public statuses from people you follow

A signed-in visitor can see up to two people they follow who have a public state on this exact
Subject. This separate preview checks up to twenty people in the reader’s existing Follow order.
Each person must still be an active human account with a publicly readable profile, a current
handle and the Collections switch open. Both their explicit state and the Subject must be available to
the visitor. The visitor's own Follow can remain private. A name opens that person's public profile.

The preview uses the same stored Subject as the public record. It never combines editions, redirects,
related works, seasons or releases. Reviews, ratings, wishes and progress supply no evidence here.
Omit records whose original meaning cannot be confirmed. The sample gives no total, rank or timing,
and its absence says nothing about a person's activity.

[Native reads](../../services/kernel/src/library/visibility.md#live-library-records),
[Web’s visibility controls](../../apps/web/src/library/records.md#record-visibility) and
[Subject pages](../subject-pages.md) consume these records. See [Liked](liked.md) for the private
Subject list, [Collections](collections.md#indexed-filtering-and-disclosure) for publication rules
and [lifecycle](lifecycle.md) for withdrawal and erasure.
