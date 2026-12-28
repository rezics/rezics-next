# How do three saved chapters fit before the same scene?

[Current contract](../../products/creation/studio.md#add-several-saved-chapters)

**Choose the destination once.** An author has two drafts called *The crossing* and
a third chapter from an earlier writing session. All three belong together inside
the second part called *The island*. Adding each draft at the end and moving it
afterwards makes it easy to split the group or disturb the first part.

## Moving a chapter and choosing a group

The [Reedsy Studio guide](https://reedsy.com/studio/resources/book-writing-software-faq/)
describes dragging a chapter by its handle in the left panel. This suits an author
who can see both the chapter and its neighbour. In our example the author needs to
find three saved texts across pages before any of them has an outline position.

[novelWriter’s manuscript tool](https://novelwriter.io/docs/user_interface/manuscript.html)
previews included documents. Its [open-source selection logic](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/manuscript/buildsettings.py#L441-L493)
can exclude a whole root before considering individual documents. That distinction
between selection and structure also matters in Studio. Use a
[reading copy](manuscriptout.md) for a temporary sequence. Changing the private
outline should require a separate decision about its destination and order.

## The second island

I opened the [Studio manuscript story](../../../apps/web/src/stories/content/studio/studio-manuscript.stories.tsx)
at 1280 and 390 pixels. It used the signed-in Web controls, the full
[outline organizer](../../../apps/web/src/studio/book-structure.md#native-author-outline)
and synthetic account and Content responses.

- Two parts shared a name. Each contained *A ticket for two*, pinned to an earlier
  version of the same chapter. The private and public outlines each had four positions.
- I picked both copies of *The crossing* on page one and *Night 1* on page three.
  I chose part 3 and the item at 4, moved the bus scene ahead of the river scene
  and gave it the outline title *The last bus*. The review showed the different
  opening lines, document and revision references, and the new positions.
- One confirmation placed all three at 4, 5 and 6. The private outline now had
  seven positions. The public outline still had four. The two existing uses at 2
  and 7 still showed their difference from the newer saved text. The original
  private title *The crossing* remained visible beside *The last bus*.

## What the review protects

[Manuscript overview](serialdesk.md) must finish its independent reads. A hidden
draft position or a full outline prevents this group edit. A draft outside visible
main texts can still be a translation. Check it before including it.

The editor reads the complete draft revision again and compares its positions with
the list. It checks each selected save during review and again when preparing the
write. The command pins exact versions and the expected outline revision. A later
private save cannot silently replace those words. An uncertain response retains
the same command for retry. The walkthrough covered the successful save and readback
with synthetic data. It did not publish a book or exercise a live account.
