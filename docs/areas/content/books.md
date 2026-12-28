# Publish a Book and keep reading

[Content acceptance](../content.capabilities.md) · [Author guide](../../products/creation/publishing.md) ·
[Reader journey](../../products/guides/books.md)

Use a nested serial with two chapters sharing a title, one translated chapter, an unpublished
sibling and a private Post offered for reuse. Work as an author with only manuscript permissions,
a separate Post author, a guest, a member and a moderator.

## Select and publish

1. Create a [manuscript](../../../services/kernel/src/content/manuscript.md), opening and chapter.
   Save and reopen the private text without creating a Thread, Post or posting permit. Try
   reusing a document from the same author’s second Book. Ownership alone cannot bind it.
2. Add, reorder and reparent parts and chapters. Preserve each occurrence ID, its source and
   its position relative to the selected anchor. Check no-op, deleted and foreign anchors,
   self-reference, cycles, opposite concurrent moves, depth limits and stale revision refusal.
   Inspect history, compare revisions and reopen the previous ordering.
3. Publish the opening independently. Confirm a reader can open it while chapter one remains
   private. Choose exact saved chapter versions and languages for the release. A newer private
   draft cannot replace a reviewed choice. Inspect the complete selection before activation.
4. Open the released table of contents, [previous and next links](../../../services/kernel/test/content/hosted-version-navigation.test.ts)
   and exact chapter from another session. Compare source identity, body, revision, digest, title,
   language and occurrence.
   Move the draft and save a correction. Old links retain the published selection. Selecting
   a corrected placement changes the draft outline. [Publishing it](../../../services/kernel/test/content/hosted-publication-point-http.test.ts)
   requires a separate decision.
5. Withdraw the opening. Recheck current and historical reading while the discovery index
   still lists the Book. Preserve the drafts and releases. On republication, verify the current
   authority on every source before making any earlier release readable.
6. As a member discover the Book through its Subject, add it to Library, save progress and
   continue from another visit. Check exact return after a move and release change. A stale
   personal position cannot reveal an unavailable chapter or a different reader’s progress.

Check explicit [chapter language associations](../../../services/kernel/src/content/hosted-authoring.md#chapter-body-languages).
Offer two [authored alternatives](../../../services/kernel/test/content/hosted-chapter-languages.test.ts). Opening one by
preference must identify the selected language. A pinned link retains the selected revision
despite later language preferences.
Changing language deliberately makes a new exact selection. A mismatched digest, translation,
source kind or document cannot substitute similar text. Compare a private working title with
the public placement title after a correction.

[Native manuscript journeys](../../../services/kernel/test/content/support/manuscript-journey.md) ·
[Served Book](../../../apps/web/tests/native/hosted-book-journey.host.test.ts) ·
[Reader progress](../../../apps/web/tests/native/hosted-book-library-progress.host.test.ts)

## Resume a translated chapter

From `services/kernel`, run both cases against the candidate’s mounted API and disposable
migrated databases. Each case creates its own Book Subject and delivers committed events to
the Subject projection. Record the source revision with the result. Confirm one matching
test ran in each file.

```sh
bun scripts/check.ts --tests-only test/content/manuscript-journey-readers.test.ts \
  test/content/book-publish-resume-journey-http.test.ts -- --test-name-pattern '^Book readers '
```

- [Original manuscript](../../../services/kernel/test/content/manuscript-journey-readers.test.ts).
  Publish one of two chapters with the same title. The guest follows the Subject listing to
  the reviewed French text despite a newer private draft. Save its second paragraph as a
  separate reader. Publish the correction and retry the earlier publication. Discovery must
  keep the correction. After signing in again, check the original release, language, bytes,
  block and offset through [Library](../../../services/kernel/src/library/hosted-reading.md#checkpoint-save-resume-and-export).
  Withdrawing the opening must close the exact link and resume even before the index updates.
- [Reused Post](../../../services/kernel/test/content/book-publish-resume-journey-http.test.ts).
  Revoke consent for the private Chinese translation. Its saved address must survive without
  a readable body. A guest can still open the English chapter.

## Reuse a Post without widening access

Start a separate Book from a Post and add a Post to an existing manuscript. Check a public
source and a private source. For a private Post require its author's consent to that exact
revision in the chosen Book. Two occurrences in that Book can reuse the permission. A second
Book needs its own permission. The direct Post, unselected revisions and private siblings
remain inaccessible to a guest. Test explicit revocation, erasure and loss of container access,
including on older releases. An unavailable placement cannot expose a title, body or newer
revision. Independent manuscript chapters remain readable.

Race a loss of eligibility with final activation and separately with a later read. A protected
reader that refuses the bytes establishes only reader safety. Publication must also establish
that the selected targets qualified at activation. Inspect the [native currentness cases](../../../services/kernel/test/content/hosted-publication-activation-currentness.test.ts)
and [actual HTTP activation](../../../services/kernel/test/content/hosted-publication-activation-http.test.ts)
independently.

## Release a large serial

Start from published A, prepare B and keep a later working draft C. Repeat before the first
release. Check the [release candidate](../../../services/kernel/src/content/hosted-preparation.md#release-candidate-disposition-and-acceptance)
in Studio and through native reads on the same revision.

| Situation | Decisive observation |
| --- | --- |
| Append or correct one chapter | Change only the selected chapter and its structural path. Do not copy or revalidate the whole Book. No private sibling or C becomes visible. An unpublished catalogue cannot advance. |
| Publish a whole Book or selected subtree | Include every required ancestor. Prepare bounded steps and interrupt a page. Resume with the exact choices and saved progress. Readers keep the complete A until one atomic switch to B. A first release remains private until complete. |
| Change an input | Modify a reviewed revision, move its placement, revoke author authority or withdraw consent after sealing. Recheck the current receipt authority and all required sources before activation. Stale review requires explicit reselection. Never auto-select C. |
| Retry a lost response | Recover the original result using the same command. No duplicate effects or reactivation of a superseded release. A cancelled, expired, incomplete or abandoned candidate cannot advance the pointer. Cleanup retains published versions, receipts, exact cursors and checkpoints. |
| Race across homes | Exercise two database connections and 21 targets in two pages. Revoke after sealing, keep A, restore eligibility and repeat only the authority check where valid. Include reversed lock order, rollback, an unrelated writer and loss of a conditional update. Compare one and 21 targets for zero final target reads or body copies. |

Count chapters and outline occurrences at 511, 512 and 513, then at 1,000 and 10,000.
Include 100,000 placements for the larger outline and complete-release cases. Total book size
has no 512-item ceiling. Vary sibling width, subtree size, depth and history independently.
Repeat inserts into a crowded gap and move a large unchanged subtree. Count logical probes,
examined keys and rows, ancestor work, descendant rewrites, authorization, validation,
physical reads and writes, expanded and returned bytes, retained history, events and cleanup.
Single-chapter work must stay local. Whole-release work is bounded per step with linear or
`O(n log n)` total work. Repeated scans or copies of a growing prefix fail.

[Serial growth](../../../services/kernel/test/content/hosted-serial-release-growth.test.ts) ·
[Activation growth](../../../services/kernel/test/content/hosted-publication-activation-growth.test.ts) ·
[Mounted comparison](../../../apps/web/tests/native/hosted-release-comparison.host.test.ts) ·
[Separate release checks](../content.md#acceptance)
