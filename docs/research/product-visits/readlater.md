# Where did I stop in this copy?

[Current contract](../../../apps/browser-extension/README.md#read-later)

**Choose Connect to resume a passage in one browser profile when the
source can change or disappear.** The important case is a long article
without any highlights. The reader stops at the third identical paragraph,
changes the type size, closes the panel and returns in a wide tab. The
page address, the quoted words and even the part number can all match an
earlier occurrence.

## What the references establish

These are observations from public help and pinned source. I did not open
a personal library or exercise another product's sync.

- Raindrop ties [archived copies](https://help.raindrop.io/web-archive) to the bookmark
  and requires site access to [return to highlights](https://help.raindrop.io/highlights).
  Connect keeps source and saved words together without background archiving or automatic site checks.
- Readwise Reader [groups views by location](https://docs.readwise.io/reader/docs/faqs/filtered-views).
  Connect uses a searchable queue with an explicit return point.
- [Readwise Reader's progress explanation](https://docs.readwise.io/reader/docs/faqs)
  distinguishes the furthest point read from the last location. Skimming
  and rereading move the indicators differently. Its
  [appearance guide](https://docs.readwise.io/reader/docs/faqs/appearance)
  places progress and appearance near the reading surface in long-form
  view and describes separate text size and spacing adjustments.
  [Find in document](https://docs.readwise.io/reader/docs/faqs/searching#how-do-i-find-specific-text-within-a-document)
  is available by keyboard on desktop and through actions on mobile.
  Searching for repeated wording still leaves a choice of occurrences.
- Reader's [parsing guide](https://docs.readwise.io/reader/docs/faqs/parsing)
  explains why an article remains as originally saved and the cost of
  deleting and saving it again to refresh the content. Deletion also loses
  its highlights and notes. This matters more than the convenience of a
  refresh when comparing two versions of evidence.
- In wallabag [2.6.12, MIT](https://github.com/wallabag/wallabag/blob/2.6.12/composer.json),
  the [article initializer](https://github.com/wallabag/wallabag/blob/2.6.12/app/Resources/static/themes/_global/index.js)
  binds annotations to the article and loads them by entry ID. Separately,
  scrolling saves the window offset divided by document height, rounded to
  hundredths. The [storage helper](https://github.com/wallabag/wallabag/blob/2.6.12/app/Resources/static/themes/_global/js/tools.js)
  uses local storage keyed by entry, multiplies by current document height
  and animates on initial retrieval. The resize call passes a flag that
  skips that animation. This describes that Web implementation only.
- The [wallabag guide](https://doc.wallabag.org/user/articles/) describes moving
  unread articles to the archive. Its [2.6.12 controller](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/CoreBundle/Controller/EntryController.php)
  separates archiving from deletion. Connect keeps removed queue items in All clips, avoiding a second archive.

## Follow the reader

My decision is to preserve an explicit place independently of the
[highlight visit](clipdesk.md). Save a text offset only on request.
Keep the inexpensive part turn as the default. Opening a clip, scrolling
and inspecting a note give insufficient evidence of completion.

| Decision | Input, result and return in Connect |
| --- | --- |
| Start later | Save a reviewed article, passage or template with **Add to Read later**. The queue shows Unread. A citation without text has no reader. An existing saved copy can enter the queue directly from its reader. |
| Stop mid-part | Select words and choose **Save place**, or choose the command first and pick a line by its character number. The queue shows the exact place and a preview. Reopening focuses the word even inside a highlight. Change text size on the reading surface and reopen a second copy with the same preference. |
| Check another take | Jump from the desktop margin or the compact highlights list. **Saved place** returns from the detour. A page turn deliberately moves the place. **Mark read** keeps the copy. Filter by state or restart as unread. |
| Put a note aside | A paused edit leaves one private draft on the clip. Reopen the draft from the reader. Saving commits the highlight and clears the draft together. Discarding an edit leaves the earlier saved note. A conflicting edit needs a fresh read. |
| Lose the source | Reopen the offline copy after a failed passage match. Keep the original when clipping a changed page separately. Neither a stored offset nor a new capture proves that a sentence still exists on the live site. |

**Worked example.** In a document 40,000 pixels high, offsets 20,040 and
20,160 both round to 0.50. Reopening at 20,000 misses the distinction even
before reflow. In the sound walk, part two contains the same line at
characters 375 and 446. A draft belongs to 375. Resume at 446. A single
last-selected quotation would conflate the two. Offsets work because the
saved body stays fixed and each capture has its own identity.

**When the recommendation reverses.** A reader skims to the conclusion on
a phone and expects another device to know how far they actually read on
a laptop. An explicit place cannot reconstruct that distinction. Reader's
two indicators better fit that decision. A Connect [private backup](clipmove.md)
moves a snapshot, excludes unfinished edits and cannot reconcile devices.
For someone who never marks a stopping point, wallabag's automatic return
can be preferable even if approximate.

## Cost and evidence boundary

Use the existing queue index and clip revision. The new filter can visit
the entire queue if just one earlier item remains unread. Compute positions
against one bounded saved string. A page turn or draft checkpoint rewrites
one clip. A short pause between edits avoids a write per keystroke but a
window closed before acknowledgement may lose its final input. Continuous
scroll writes would increase both that cost and conflicts between views.

Local Chromium observations use fictional data, the extension's reader,
a simulated panel and an isolated library tab. The changed-source exercise
uses a static substitute page. These observations do not establish installed
host access, cross-device sync or recovery after deletion of the profile.
