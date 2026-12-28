# Which day should a travelling memo appear on?

[Current contract](../../../apps/web/src/knowledge/memo-import.md)

Use the capture clock when the writer knows the offset in effect when they
wrote the entry. Keep the import date when that evidence is missing. A note
can preserve what the clock said even when it cannot tell us which instant
that was.

## What evidence comes with the file?

I read public documentation and source. I did not sign in to these products,
export a real account or run the other importers.

- [flomo’s export instructions](https://help.flomoapp.com/basic/storage.html#如何导出数据)
  describe account, search and tag exports as HTML. The
  [Flomo2Obsidian example](https://github.com/iBlinkQ/Flomo2Obsidian/blob/a0aabfddccf581451fce33920c0184ac16fd8560/PROJECT_SPEC.md)
  shows a calendar date and time to seconds without an offset. Its
  [reader](https://github.com/iBlinkQ/Flomo2Obsidian/blob/a0aabfddccf581451fce33920c0184ac16fd8560/src/archive.ts#L126-L145)
  uses a UTC round trip to validate the fields and returns the clock string.
  That implementation detail supplies no evidence that the writer was in UTC.
  [MIT license](https://github.com/iBlinkQ/Flomo2Obsidian/blob/a0aabfddccf581451fce33920c0184ac16fd8560/LICENSE)
- [Day One’s JSON importer](https://dayoneapp.com/blog/help_guides/importing-data-from-json-files/)
  expects its archive format. Its [support explanation](https://forums.dayoneapp.com/forums/topic/date-in-json-export/)
  distinguishes the UTC creation timestamp from the entry’s recorded time zone.
  With those fields a destination can recover both the instant and the local
  context. No equivalent pair appears in the flomo sample.
- [Obsidian Importer 3.2.0](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/docs/templates.md#L27-L36)
  distinguishes source creation, modification and template rendering. An
  unavailable creation time remains empty. Its template preview lets a writer
  inspect the result before writing. [MIT license](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/LICENSE)

## The day can change twice in one file

In the [first transfer](flomo.md), appending the filename and time preserved
words for later inspection. The timeline still ordered the memo by its new
creation time. A writer who reviews a particular week could miss the entire
trip.

Consider the following clocks on December 7, 2026. Journal is being read
in New York. The writer supplies the two offsets.

| Source clock | Offset at capture | Instant in UTC | Local Journal |
| --- | --- | --- | --- |
| First light, 00:15 | +05:45 | Dec 6, 18:30 | Dec 6, 13:30 |
| Ferry, 08:25 | +05:45 | Dec 7, 02:40 | Dec 6, 21:40 |
| Flight, 23:45 | −08:00 | Dec 8, 07:45 | Dec 8, 02:45 |

In Notes, select the two early entries. **Dates** shows the affected clocks
on this page. Check the local results before applying one offset. Review the
flight separately. On a phone the trip can be saved a few rows at a time.
The review on a larger display can compare each source with the proposed
day alongside it. Only **Save page** or **Save group** creates private copies.
Journal for Sunday should include both early entries. The seven-day review
ending on Tuesday should include all three.

Now suppose two entries both say 01:30 during a fall clock change and the
writer cannot tell which came first. Either offset could produce a plausible
instant. Even a city name would leave that repeated hour ambiguous. Keep
the original text and clock, and leave the date choice alone. For a diary
that must always open on the writer’s original civil date, retain the source.
Journal groups a known instant by the device’s current zone. It does not
store a travel itinerary or a permanent source calendar.

## What carried through to review?

I tried a synthetic `Harbour.html` in the Web Notes
[import fixture](../../../apps/web/src/stories/content/knowledge/knowledge-memo-import.stories.tsx)
with an in-memory account. In the earlier review, appending the source
preserved the clock in the writing while the timeline still used today.
With the offsets above, I could reach the Sunday pair and Tuesday flight
from Journal on both compact and desktop layouts. **Preview draft** showed
those three entries in chronological order.

A February 30 entry had no usable clock. A 2099 clock blocked applying a
group until I unchecked that entry. The first save lost its reply after
storage. Retrying settled just that one copy. I saved the remaining two,
downloaded progress and reopened the source. Changing a single space
prevented a match. The original restored three recorded decisions and
left the other two entries unresolved. Progress cannot tell a writer
which offset to use for remaining clocks. Keep the trip dates to hand.
