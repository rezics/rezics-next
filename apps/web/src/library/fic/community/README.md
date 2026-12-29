# Group recommendations in Lists

Start with [the reader](index.tsx) or the [composer](write.tsx). The [native contract](../../../../../../services/kernel/src/content/fic-post.md)
owns publication, current disclosure, notification and author withdrawal. [Library](../../../../../../docs/capabilities/library/fic.md)
owns private versions, progress and the ordered Post references a reader deliberately saves.

- The discussion handoff carries only `?view=fic&post=…`. A protected Realm can preselect itself with
  `?view=fic&realm=…`. Both use the normal locale-prefixed Lists route. A neutral document marker helps
  place the link. It proves nothing about access.
- [Current reads](entry.ts) use uncached, viewer-bound [server functions](actions.ts). A compact shelf
  row asks only for a card. Opening the recommendation and opening the chapter-specific message are
  independent choices. A changed revision, retired visit or page suspension closes both reveals.
  Unknown editions and incomparable reading routes stay visible as unresolved.
- The group composer starts blank. An original title can seed the editable fandom wording. Character
  selections, the recommended work and a waiting edition can retain actual Subject IDs. The reader
  reviews all fields, the protected group and any named account before one explicit publication.
  A selected account remains visible to the group. Only the native service decides notification delivery.
- A successful publication offers the exact Post. The discussion link locates it on its own page.
  Corrections retain the original role, parent and mention. A later note must first be opened for
  correction. Withdrawal affects the entire Post, including corrections. A creator can also withdraw
  it through the ordinary discussion when a linked source is no longer available.
- Reporting uses the standard current Post revision and Realm rules. [Report inspection](moderation.tsx)
  requires a fresh explicit read of that same revision. A superseded revision cannot silently show
  another version of the evidence.

## Browse one group

[GroupBoard](group.tsx) uses the existing Realm picker and [discussion reader](actions.ts).
The reader selects a group explicitly. A page considers up to five pinned and five ordinary
discussion openings. Search for the neutral title and check the marker, then read current
Fic cards in batches of three. Require agreement on the protected place, Thread, opening
Post, author and revision. Resolve author names in one optional batch. Recheck the group's
head before returning the rows. A current reply locator leads to that exact reply in the thread.

Retain only the visited cursor trail when opening one of the Posts. An empty page with a
continuation still offers navigation. An expired position offers the first page again.
Hiding the page cancels pending work and drops the visible rows. A new visit reacquires access.
For a direct request from Today, carry only `task=ask` through sign-in. Review the selected
place and complete message before publishing. Only a confirmed publication opens the new Post.

## Place a recommendation in a private list

[Add to a private list](private-list.tsx) works with the recommendation covered. Search your manual
private lists by title prefix. Continue even when a page has no eligible list. Matching titles show
distinct identifiers. **New list** opens the normal creation page in a separate tab. Return to the
recommendation and search again after creating a private list.

Check the selected list, choose the start or end and confirm **Add link**. The [server action](private-list-actions.ts)
rechecks the viewer, list owner, title, visibility, member creation permission and current protected
Post revision. The [ordinary placement](../../../../../../docs/capabilities/library/collections.md#one-collection-abstraction)
sends the Post identity, private audience guard and chosen position. A Collection holds a link to the
current Post. Opening it still depends on the reader’s current access. No protected wording, shelf
data, curator note or Favorite change travels with the placement.

The [native add](../../../../../../services/kernel/src/library/collection-mutation.md) checks the audience
inside the command. Concurrent additions can change the adjacent item. On a lost response retry the
same placement in this visit with its original key. **Open saved list** locates the exact occurrence,
including when the same Post already appears elsewhere. Follow the linked reply and **Open in Fic**
to return to the covered recommendation.

[Storybook cases](../../../stories/lists/fic-community.stories.tsx) use a synthetic protected discussion
and the ordinary browser, account and Post surfaces. The fixture includes an unavailable group and
a recommendation corrected between reading the card and asking for its details. List cases include
an empty destination directory, a lost receipt, a change of audience and a revoked group grant.
