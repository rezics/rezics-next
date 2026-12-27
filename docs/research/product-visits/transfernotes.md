# Can I bring the same notebook across twice?

[Current contract](../../../apps/web/src/knowledge/memo-import.md)

Import into Notes works for a writer
who wants to choose which captures to bring across. Keep the original export if the
goal is recovery. A private copy can preserve writing, its date, tags and pin. It cannot
restore a discussion, a shared Space or attachment bytes.

## From the source account

I read the public help pages and the linked source. I did not sign in, request an
export or run either service.

**Memos.** The [export guide](https://usememos.com/docs/usage/export-import) puts
account export with administrators since 26.10. A member may need to ask for a ZIP.
Settings → Export & Import on the destination uploads and validates it, shows counts
and warnings, then asks what to do with existing memos. Keeping the destination
version is the default. Replacement and creating separate copies are explicit choices.
The result distinguishes partial failures from skips.

The [format implemented in 0.31.0](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/docs/design/memos-export-format.md)
and [import cases](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/server/api/test/memo_export_test.go)
at d45e355 ([MIT](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE))
clarify how this works. The personal manifest records scope, export time and counts.
A record and its Markdown share a UID. The JSON points to the content and carries UTC
times, state, visibility, pin and optional filing information. Memos derives tags
from content. Its repeat-import case recognizes five existing records and skips
all five on the default path. That depends on an identity the destination understands.
An identical first line, date or filename gives Notes no such authority.

**flomo.** The [storage guide](https://help.flomoapp.com/basic/storage.html) describes
a browser-readable HTML export. Account details exports everything. Starting with
a tag or search exports that result set. Keep the page open while it prepares the
file. The [import guide](https://help.flomoapp.com/basic/import.html) describes
restoring its own export through Web Labs from a standard ZIP or, in Chrome, a folder.
It imports text and offers to skip or keep potential duplicates. The guide does
not specify the matching algorithm. Two filtered exports could include the same
entry. The writer needs to see overlap even if each file is internally unique.

## Try the second copy

In Notes → Import & export → Import files, choose the account ZIP or a small group
of extracted Memos pairs. Review the export account and date, then expand the second
capture. A comment under an archived parent becomes independent private writing.
Choose whether to use its original date and filing. Keep the source to recover an
omitted map. A flomo HTML archive has no supported reader here. If only a few
captured thoughts matter, transfer individual UTF-8 text files. Combining a day
into a single text file creates one entry and loses separate capture dates.

On a second pass, compare active excerpts and continue to older memos as needed.
A preserved date can put yesterday’s import behind years of newer writing. Filter
to possible repeats. A phone can inspect one candidate at a time, including its
capture time and labels. **Check full text** compares that example on request.
Return to all items, select the wanted entries and save one page. Acknowledged
copies stay saved after stopping. Retry a lost response before sending the next
group. After closing, use the timeline or Journal at the chosen capture date.

Consider two pier sightings written minutes apart. Their first 160 characters
describe the tide identically. One ends in “Heron”, the other in “Kingfisher”.
In a synthetic Web visit the old bulk choice omitted the second sighting after
matching the opening. A full-text difference is a reason to inspect and select it,
even when both came from the same UID. Conversely, two *identical* daily reminders
may both matter. Keep both by explicit selection. Formatting, dates and tags can
also differ despite equal text. A match never authorizes replacing the original.

For a writer who needs unattended replay after a browser crash, use the original
system’s recovery path. Notes retains the exact retry only during the current
review. A destination with durable source identities and verifiable per-record
receipts could change that recommendation. Today, even reaching the end of the
active list cannot prove a prior copy was never edited, trashed or moved.
