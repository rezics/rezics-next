# Can two flomo captures survive a move to Notes?

[Current contract](../../../apps/web/src/knowledge/memo-import.md)

Use Notes to bring selected writing into an existing private timeline. Keep the
export if the distinction between two captures depends on a recording, a picture
or their exact order in time. A clock reading in the file does not identify an
instant. A title or a day is a poor unit of transfer.

## What the source offers

I read flomo’s public Chinese help and the two implementations below. I did not
open an account, obtain someone’s archive or run the importers.

- [Export](https://help.flomoapp.com/basic/storage.html#如何导出数据)
  from account details for everything. Start at a tag or search for a smaller
  set. Stay on the page until the local HTML export is ready. The latter path
  makes splitting a large file practical, but two searches can return the same
  writing.
- [Nested tags](https://help.flomoapp.com/basic/tag.html#如何新建多级标签)
  occur in the writing. A slash adds a level. Tags separated by spaces can
  appear mid-sentence. A source tag can be reorganized without making a new
  capture. Inferring identity from a path would break that operation.
- [Reimport in Web Labs](https://help.flomoapp.com/basic/import.html#重新导入-flomo-导出的文件)
  takes a standard ZIP or, in Chrome, an export folder. It restores text and
  offers to skip duplicates or include them. The guide gives neither a stable
  HTML schema nor a rule for deciding equality.

Two MIT projects agree on a useful subset. The
[Flomo2Obsidian specification](https://github.com/iBlinkQ/Flomo2Obsidian/blob/a0aabfddccf581451fce33920c0184ac16fd8560/PROJECT_SPEC.md)
shows an account-named HTML file next to a file directory. Each `div.memo`
contains `div.time`, `div.content` with multiple paragraphs and `div.files` with
relative image references. Its
[archive reader](https://github.com/iBlinkQ/Flomo2Obsidian/blob/a0aabfddccf581451fce33920c0184ac16fd8560/src/archive.ts#L91-L171)
reads calendar text to seconds, separates lists and inline breaks, and resolves
images and audio against archive members. It can skip a memo with a bad clock.
[License](https://github.com/iBlinkQ/Flomo2Obsidian/blob/a0aabfddccf581451fce33920c0184ac16fd8560/LICENSE)

The other [Obsidian importer](https://github.com/jia6y/flomo-to-obsidian/blob/8a556b0a6b848079828b554e0bf2c4a51ab1a40f/lib/flomo/importer.ts#L37-L100)
looks for an HTML suffix because the name changed. It can group by day or
write separate files. Its
[reader](https://github.com/jia6y/flomo-to-obsidian/blob/8a556b0a6b848079828b554e0bf2c4a51ab1a40f/lib/flomo/core.ts#L66-L88)
also takes the clock, content and files from each memo.
[License](https://github.com/jia6y/flomo-to-obsidian/blob/8a556b0a6b848079828b554e0bf2c4a51ab1a40f/LICENSE.md)

## Try an overlapping export

Choose the extracted HTML alone in Notes → Import & export → Import files.
The filename may identify the account. Inspect it before appending it.
On a phone, expand the second memo to see its last line. On desktop, compare
the clocks and proposed tags in the list. A second paragraph stays with its
first. A path such as `#Sea/Pier` remains in the text. Keeping tags adds
one editable label, with no implied parent collection. The save creates a
private copy with today’s date. Appending the source keeps the clock as
writing. Neither choice needs access to flomo or the media folder.

Suppose two counts at 01:30 and 01:53 both read “Two terns”. They might
be two observations, even when one also has a photo. Keeping both can be
correct. Inspect the flagged repeat, select it separately and keep the
source line if the times matter. Conversely a second search may return
the first sighting again. Compare active pages and check the full text.
A renamed export or changed footer can defeat a short excerpt match.
No choice replaces prior work. Retry a lost response in the open review,
then return to Recent memos and inspect the saved writing.

In a separate synthetic Web visit, Notes rejected a 2,049-entry file.
A smaller selection reached a second page. After a lost response the exact
retry left one copy of the first memo. A fresh Notes JSON export contained
the chosen tag paths and clock line for two entries. A third retained its
inline hashtag without a filing label. None had an original capture instant.

If the research question is whether the second bird had a leg band,
even perfect text and clock agreement cannot replace a close look at
the photo. Keep the original files together or choose a destination with
verified media transfer. An auditable mapping from each capture to its media
and a reliable source offset could change that decision.
