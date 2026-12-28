# Group recommendations in Lists

Start with [the reader](index.tsx) or the [composer](write.tsx). The [native contract](../../../../../../services/kernel/src/content/fic-post.md)
owns publication, current disclosure, notification and author withdrawal. [Library](../../../../../../docs/library/fic.md)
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

[Storybook cases](../../../stories/lists/fic-community.stories.tsx) use a synthetic protected discussion
and the ordinary browser, account and Post surfaces. The fixture includes an unavailable group and
a recommendation corrected between reading the card and asking for its details.
