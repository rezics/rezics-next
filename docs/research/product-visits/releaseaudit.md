# Did I leave the correction out of this serial?

[Current contract](../../../apps/web/src/studio/release.md#compare-outlines)

**Compare the two outlines before correcting a serial.** Start from the published Book
in Studio, open **Prepare and publish**, then **Review one chapter for publication**.
A serial writer can use **Compare outlines** to find the one occurrence whose default
text changed, open the reader at that placement and carry the correction into review.
Choose whole-Book preparation instead when readers need the new titles or order too.

## What the author has to distinguish

The [AO3 chapter controller](https://github.com/otwcode/otwarchive/blob/949d55044bd8c6cc7d15280d443a7942d838f0f1/app/controllers/chapters_controller.rb)
distinguishes a chapter draft inside a posted work from a draft of an unposted work.
Saving can lead to preview. Posting without preview sets the chapter's posted state
explicitly. That distinction matters even when the work is already visible.
I inspected the [GPL v2 source](https://github.com/otwcode/otwarchive/blob/master/LICENSE).
I did not submit a work or exercise AO3's account controls.

The [WordPress revisions guide](https://wordpress.org/documentation/article/revisions/)
lets an editor compare two saves and see the additions and deletions before deciding
whether to restore one. This is useful for choosing words once the correct chapter is
known. In Studio a newer save, the version chosen for the outline and the copy readers
can open may all differ. Automatically comparing the newest two saves could miss the
reader's version entirely.

[Docusaurus versioning](https://docusaurus.io/docs/versioning/) separates the current
working documentation from a version served as latest. Its
[version file resolver](https://github.com/facebook/docusaurus/blob/v3.10.2/packages/docusaurus-plugin-content-docs/src/versions/files.ts)
also scopes translated files by version. I read the
[MIT-licensed implementation](https://github.com/facebook/docusaurus/blob/v3.10.2/LICENSE)
and manuals, without building a documentation site. Studio can use the same distinction
between working and reader views. Here a translation belongs to one occurrence. Matching
default texts alone cannot settle the translation question.

## Three crossings with one name

In the original 201-chapter Studio visit, correction 42 sits between unchanged rows in a
full-release checklist. The point review requires the author to locate each side of the pair.
A sealed candidate can already show language changes, but first the author has to select
and prepare that candidate.

In the longer [routed example](../../../apps/web/src/stories/content/studio/studio-manuscript.stories.tsx),
three placements say “The quay”. The chapter now at 8 moved from 9. Number 42 changes
the keeper's signal from east to west. Number 60 still pins the earlier text of the same
document. Choosing by name would risk correcting 8. Choosing by document would also
change 60. Check the positions and the placement identifier, then compare translations
on 42. The French text is present in the draft and missing from the release. Opening
the correction carries only 42 to review. Returning keeps the filter and position.

The last draft row and the last published row also share a number. Their placement IDs
differ. They appear separately as draft only and published only. Treating the first 240
rows as a complete list would hide both.

## When this recommendation fails

If the job is to certify **every translation** before replacing the contents, use the
[prepared comparison](../../../apps/web/src/studio/release.md) and inspect the exact
candidate. Per-chapter checks here are voluntary. They do not certify a whole language
edition, establish permission, or promise that a reader can still open an old revision.
The local example exercises synthetic responses. It does not measure network speed,
real subscription delivery or production publication.
