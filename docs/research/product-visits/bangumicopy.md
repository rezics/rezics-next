# Remembering which episode 4 was paired

[Current contract](../../capabilities/library/episode-progress.md#resume-bangumi-pairing)

A viewer brings one saved Bangumi page to a season with two episodes
called “4” on the first page and a third on the next. One source entry
is a special with the same title. In the Web checklist I paired one of
four watched entries and confirmed the change. The comparison offered
three more. Closing it and reopening the same file offered all four.
The first target was still marked, but the original source was available
to pair again with either of the other two episodes.

## What should survive a pause?

**Bangumi** specifies a [paged collection for one subject](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L1231-L1269).
A [collection entry](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L4081-L4097)
combines the episode with its own [watch state](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L2340-L2353).
At this revision, outer type 2 means watched. A special can have that
state and the same sort position as a regular episode. Neither the
response nor a REZICS mark supplies a relationship between the two
databases. Saving the last row reached would also lose the viewer's
out-of-order decisions.

**KoboToolbox** describes [manual uploads](https://support.kobotoolbox.org/manual_upload.html)
with per-record confirmation and server rejection of duplicate records.
That makes retrying a submission practical. Here two distinct targets
can both accept a mark from the same source. The service only sees
REZICS IDs. Replaying a previous batch cannot reconstruct the pairing.

**OpenRefine** describes [exporting a project](https://openrefine.org/docs/manual/exporting)
with its reconciliation information and history. Its warning about earlier
confidential values is particularly relevant to viewing records. In
[3.8.7](https://github.com/OpenRefine/OpenRefine/blob/3.8.7/main/src/com/google/refine/commands/project/ExportProjectCommand.java#L54-L69)
([BSD 3-Clause](https://github.com/OpenRefine/OpenRefine/blob/3.8.7/LICENSE.txt)),
the export command saves the project before writing an archive. A full
archive would be preferable for a researcher transferring a complete
cleanup project without access to the original. For a viewer who still
has the Bangumi file, a small separate record of confirmed pairs avoids
copying titles, account details and discarded choices into another file.
These observations use public documentation and source code, without
external accounts.

## A private record of decisions

The [Goodreads comparison](../../../apps/web/src/library/personal-goodreads-import/progress-file.ts)
holds repeated evidence apart from viable matches. The
[Letterboxd diary](../../../apps/web/src/library/activity/private-diary/film-transfer/progress-file.ts)
binds a file to a reader and distinguishes suggestions from entries
needing inspection. Here the task is narrower. Save one exact source
and target ID for each acknowledged pairing. Tie the file to one reader,
parent and viewing session, and require the unchanged original. Editing
or reformatting it means the comparison will need the original copy.
This tradeoff lets us reject a different page even when every visible
title is identical.

**Save pairing progress** downloads a private file on request. To return,
open **Compare episode marks** with the original and choose **Resume from
progress**. The current page is read again. The paired list compares
only against that inspection. Unmarked or missing targets and their
source entries stay reserved. Open another page to check its marks.
No saved ID is sent for lookup. A file is editable, so even a valid
pairing can never authorize a mark. Someone who loses the last download
must check later decisions by hand.

## A two-page return

In the local Web season with synthetic records, on desktop and phone,
I saved regular episode #101 against the first 4 and resumed with the
two files. The remaining list contained three watched entries. On the
next page I paired special #102 with the third 4 and saved again. The
new file kept both pairs. Back on the first page, I cleared the first
mark separately. Resuming showed that pair as unmarked and the special
as outside this page. Neither was offered again. The second 4 remained
available. Cancelling its review left the downloaded pairs unchanged.

I also tried a changed original, repeated identities and an access
denial on recheck. The first two stopped at file selection. Access loss
removed the comparison. A synthetic file with 100 pairs and one current
mark left the other 99 on hold. The person can still inspect that list
and carry it forward without fetching 99 targets.
