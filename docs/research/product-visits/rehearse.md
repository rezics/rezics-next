# Did the same two readers see the repair?

[Current contract](../../../apps/web/src/atlas/studio.md#recheck-a-repair)

**Keep the comparison inputs for one visit to the atlas editor.** An author
checking a chapter reveal needs the current answer to the earlier question.
A new preview should still start from the place being edited. Reopening a
comparison of that scene and rechecking the earlier pair are separate actions.

## The misleading zero

In the [Reveal comparison example](../../../apps/web/src/stories/community/authoring/atlas-editor.stories.tsx),
two events have the same title, date and number within their sheets. Both
markers say Old Town. One points to a city clock and the other to a locker on
the station plan. The two markers share reader progress.

1. In Preview compare Ferry at −5 on both sides, first with no chapter,
   then with chapter five. Include unchanged items and search for *spare key*.
   One of two entries changes. The city note is already visible to a new reader.
2. Give the city event a chapter-five condition. Opening a fresh comparison
   can now show zero of twenty changed. It is comparing −6 with −5, with no
   chapter on either side. That result says nothing about the repair.
3. Instead, choose **Keep for recheck** before editing. After the change,
   choose **Preview** and **Recheck views**. Both entries now change. One
   waits for the event rule and the other for the station marker. The two
   notes still appear in the draft for the author to inspect.

The [first comparison](worldcompare.md) explains why a map and its timeline
can disclose different details. Rechecking repeats that evaluation across
the entire current list. A former result count or a screenshot would miss
another early clue added during the edit.

## Which parts of a visit belong in a recheck?

- [Inky 0.15.2](https://github.com/inkle/inky/blob/0.15.2/README.md#features)
  describes remembering choices and advancing through the story again after
  recompilation. Its README includes the MIT license. Repeating the path
  saves work, but replaying a manual spoiler reveal here would change what
  the author sees as a new reader. Keep the explicit hypothetical chapter.
  Leave private reading history and manual reveals out.
- [Tableau custom views](https://help.tableau.com/current/pro/desktop/en-us/customview.htm)
  preserve interactions with an underlying visualization that can change.
  An update can invalidate a view. Tableau also supports defaults and links.
  Worlds keeps the ordinary preview available and gives the pair a separate
  action. A draft comparison has no shared address or default for future visits.
- [Power BI report bookmarks](https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-bookmarks)
  separate filter state, display and page scope. The report author can update
  an existing bookmark. In Worlds, changing a filter to investigate an odd row
  should be reversible by reopening the kept pair. **Replace kept views**
  makes the new question explicit.
- In [QGIS 3.40.0 map themes](https://api.qgis.org/api/3.40/qgsmapthemecollection_8cpp_source.html#l00658)
  the removal handler checks layer IDs and removes the corresponding records.
  The source header specifies GPL v2 or later. In an atlas a missing event
  leaves other events comparable. A missing drawing removes the basis of the
  entire marker list. In that case disable rechecking rather than silently
  switching to the first sheet. A replacement drawing may reuse every label.

These are observations of the public documentation and QGIS source. The
Old Town journey uses local fictional material. No vendor account or
third-party implementation was used.

## When to choose a different tool

Suppose an editor needs to reproduce a reported spoiler after a reader took
three particular Book choices and manually revealed a marker on a private layer.
The same date and chapter cannot establish what that reader saw. Use a
controlled story playthrough with those choices. A comparison scoped to this
draft cannot reconstruct the path or establish access to a Post. For a later
review of a released version, cite the exact version and describe the
conditions separately. The kept views disappear when the editor closes.
