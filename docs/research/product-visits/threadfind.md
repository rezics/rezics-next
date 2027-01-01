# Which discussion has the reply I meant to finish?

[Current contract](../../../apps/web/src/threads/actions.md#unread-markers)

Use **Discussions → More actions → Saved discussions** when you remember a title and
where you left off. Try **Search replies** in Discussions instead if you remember
words in the reply. Saving a place, marking something unread and opening a search
are three separate decisions.

## Compare the search controls

In [Discourse Meta](https://meta.discourse.org/search) I chose **Matching in title only**
in the advanced controls. The visible `in:title` term could be removed independently.
[Discourse search](https://meta.discourse.org/t/searching-for-content-effectively/273328)
also has a saved-content scope. The [bookmark implementation](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/search.rb#L493-L507)
restricts that post lookup to the current user's bookmarks. My guest visit established
the query control. I checked the personal scope in source.

[GitHub's inbox filters](https://docs.github.com/en/subscriptions-and-notifications/reference/inbox-filters)
distinguish saved from unread. In REZICS a person can mark an unread post without
saving a place in the thread. Each tab therefore keeps its own phrase and choice.
A title search does not promise that the particular reply can still be read.

## From a phrase to the right post

In the [reading places example](../../../apps/web/src/stories/community/discussions/global-discussions.stories.tsx),
search for *translation* under **Saved places** and select **Can resume**. The list
looks ahead without waiting for a second command. The next page is empty. A title on the third page matches but
its saved reply is unavailable. The fourth has *Which translation keeps the repeated
line?* with a readable reply. **Previous** and **Clear filters** explain the skipped
result. In **Unread markers** use *repeat* and **First unread post available**.
Returning to **Saved places** brings back *translation*.

Each filter change checks at most three subsequent pages, stopping at the first match,
an error or the end. An empty page can have a continuation. In the interrupted example,
stop while the third page is pending, then retry there. Closing clears the search.
This bounded scan uses fresh private list reads. It cannot rank an entire collection
or find a phrase that appears only in a post body.
