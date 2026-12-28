# A second download of the same file

[Current contract](../../../apps/web/src/products/README.md#open-an-export)

A reader has `rezics-bangumi-progress.json` and a second copy ending in
` (1).json`. Before the change, searching for the first brought up episode
marks. Searching for the second returned nothing. The reader needs both
the original file from Bangumi and the pairing record from REZICS.

## Which clues can the directory use?

[MDN describes the name conflict choices](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/downloads/FilenameConflictAction)
available to browser extensions. I followed the common numbered case into
[Chromium's reservation code](https://chromium.googlesource.com/chromium/src/+/main/components/download/internal/common/download_path_reservation_tracker.cc#193)
(BSD, blob `0c3079a80e4c29d9709115a7613b0604133bc8a2`). It tries a positive
decimal number in parentheses before the extension. It can also truncate
the base name or fall back to a timestamp. A number can tell us which
tool to suggest. It cannot establish which file has the most work.

[Anki's package guide](https://docs.ankiweb.net/manual/importing/packaged-decks)
distinguishes receiving someone's deck from carrying your own review
schedule across devices, even with the same extension. Apply that question
to REZICS. A guest can review a decision sheet against public reports.
Only the original reader can carry on pairing episodes. Mark those
conditions beside the task, before anyone picks a file.

## Try three repeat visits

- Search for **Bangumi**. The collection, episode checklist and saved
  pairing have separate instructions. Search for the numbered progress
  file. From the remaining choice open the active season, compare the
  original episode file and [resume pairing](bangumicopy.md). The example
  has several episodes numbered 4. Source 101 belongs to the item ending
  in 203. Restoring it offers three other entries and queues no mark.
  A record from another account fails here even under the same filename.
- Open `rezics-shelf (2).json` in **Copies**. A sign-in return includes
  only the Copies address. [Check shelf](shelffile.md) first shows North
  bookcase. Recheck from page one to find out which observations still fit.
- Open `rezics-decision-sheet (1).json` as a guest. The destination goes
  directly to the [decision sheet](sheetfile.md). In the example the
  first requirement exposes 84.5% for A and 0% for B after fresh reads.
  Close without adding it. Back restores the original spelling and focus.

Match a single counter of one to three digits only for a known file hint.
Keep the number in the input, multipart memo numbers, the JSON versus JSONL
distinction and both [destinations for a completed form](filemap.md).
The directory never opens a file or puts its name in the destination.
For a renamed download, search by task and review the actual contents
in that tool. Desktop also [checks where each download began](filehost.md).
