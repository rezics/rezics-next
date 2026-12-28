# One chapter, two dates on the ticket

[Current contract](../../../apps/web/src/studio/book-structure.md#update-chapter-versions-together)

The ferry ticket appears in two parts. In the first, the narrator has only seen
the original. In the second, the reader needs to see the second date. The keeper’s
notebook must also change from midnight to dawn. After saving both drafts I had
three differences in **Manuscript overview**. Updating two of them meant opening
two editors and reviewing each outline change separately.

## From comparing text to choosing positions

- [Scrivener snapshots](https://www.literatureandlatte.com/blog/use-snapshots-in-scrivener-to-save-versions-of-your-projects)
  can cover several selected documents. [Compare](https://www.literatureandlatte.com/blog/how-to-manage-compare-and-restore-snapshots-in-your-scrivener-projects)
  shows changes against a particular snapshot. In Studio, each occurrence may start
  from a different version. Show that pair before allowing a choice.
- [Reedsy Studio’s Writing Timeline](https://reedsy.com/studio/write-a-book/) lets
  authors compare and restore past drafts. Here I need both versions in the book
  at once. Leave the saved draft intact and change only where the book uses it.
- In [novelWriter’s open-source selection code](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/manuscript/buildsettings.py#L441-L493),
  explicit choices use item handles before ordinary layout and activity filters.
  Studio keeps choices by outline occurrence across searches. Neither a shared
  document ID nor a matching title can select another position.

This comparison uses official documentation and source inspection. The
[Studio walkthrough](../../../apps/web/src/stories/content/studio/studio-manuscript.stories.tsx)
uses synthetic author and Book data.

## The second ticket

In the rendered Web story I chose **Update chapter versions**. I opened both
texts at position 4 and checked **Use saved draft here**, leaving the same
chapter at position 2 alone. At 5 I checked the change from *midnight* to
*dawn*. The review showed two version pairs and the outline title *From the
keeper’s notebook* above the saved draft named *The lighthouse log*.

I confirmed once. **Back to manuscript** showed one remaining draft difference
at 2 and two private changes against the existing publication at 4 and 5.
All five positions, including the two parts, stayed in place. The remaining
difference was intentional.

## Keeping a bonus chapter distinct

I repeated the Web visit with the first ticket marked **Main chapter** and
the second marked **Bonus chapter**. Both used the same document and initially
the same version. The review identified the bonus chapter at 4. After saving
and reopening the overview, position 2 still had the main role and its old
version. Position 4 kept the bonus role with the new version. The notebook
at 5 had no role before or after the edit.

The [author outline](../../../services/kernel/src/content/hosted-authoring.md#canonical-draft-initialization)
returns the role only for a visible chapter with an assigned role. Studio
copies roles by occurrence for all full outline edits and checks them again
on the saved revision. Looking up a role by document or version would give
both tickets the same role.
