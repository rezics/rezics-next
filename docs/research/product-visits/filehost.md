# Can I close the shelf check now?

[Current contract](../../../apps/desktop/README.md#save-a-web-export)

Four copies found, two missing. A reader requests a file before leaving for
lunch. The same action that produced a real download in Web originally left
no file on Desktop. Closing the check at that point would lose all six
observations.

## Separate the request from the result

[Firefox](https://support.mozilla.org/en-US/kb/where-find-and-manage-downloaded-files-firefox)
shows download size and status and lets a reader locate a completed file.
[Chrome](https://support.google.com/chrome/answer/95759?hl=en) lets the
reader choose a destination or cancel. These are two different decisions.
For a private inventory, keep the system chooser and ask the reader to
verify the copy while the original is still available. A second history
of filenames and locations would itself reveal private activity.

In [Electron 45.8.2](https://github.com/electron/electron/blob/829b69e8cb3579771a0412e5ba35f46aabc55de8/shell/browser/api/electron_api_download_item.cc#L170-L201),
the download item exposes Chromium’s size, type, gesture and suggested
filename. [An unknown size reads as zero](https://www.electronjs.org/docs/latest/api/download-item#downloaditemgettotalbytes).
The [native chooser](https://github.com/electron/electron/blob/829b69e8cb3579771a0412e5ba35f46aabc55de8/shell/browser/electron_download_manager_delegate.cc#L239-L273)
asks for a destination. [An empty path signals cancellation](https://github.com/electron/electron/blob/829b69e8cb3579771a0412e5ba35f46aabc55de8/shell/browser/electron_download_manager_delegate.cc#L309-L320).
Those signals belong to Desktop. Web still checks which records can travel.

## Try the file after lunch

In an isolated Linux Electron session I cancelled Save for
`rezics-shelf.json`, requested it again and saved the 750 bytes. The
[shelf reader](../../../apps/web/src/library/shelf-walk/observation-file.ts)
recovered six marks for North bookcase. It found the earlier blue binding
and loose map, withheld a changed guide and refused another reader.
The same bytes requested from Activity history produced no chooser.

The distinction also matters for [decision sheets](../../capabilities/benchmarks.md#decision-sheet).
The text records findings at review time. JSON carries the selection
for fresh checks. Saving the text alone cannot reopen the comparison.
Even a correct selection made on a report list instead of the sheet,
or sent after the gesture expired, received no offer.

The visit replayed actual Web downloads from synthetic records through
controlled pages and the Desktop handler under Xwayland. It covers the
Linux delivery step. The browser comparisons come from public manuals.
No packaged client or live account was involved.
