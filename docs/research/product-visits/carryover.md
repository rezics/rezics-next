# Can I check a translation and return to my paragraph?

[Current contract](../../../apps/desktop/README.md#downloaded-chapters)

A reader writes a field note, checks two downloaded translations of
*The crossing* and tries to reconnect. The chapter and publication titles
are identical. The reader needs to recognize the copy before opening it
and return to the passage after comparing the translations.

## Two kinds of return

[KOReader’s user guide](https://koreader.rocks/user_guide/#userinterface)
describes **Go back to previous location** after a jump. The
[2025.10 reader](https://github.com/koreader/koreader/blob/8726233277a86575c3139b7bcb1ce735361dafc9/frontend/apps/reader/modules/readerlink.lua#L786-L809)
keeps backward and forward locations and clears the forward path on a
new jump. Its [license is AGPL v3](https://github.com/koreader/koreader/blob/8726233277a86575c3139b7bcb1ce735361dafc9/COPYING).
The [calibre viewer](https://manual.calibre-ebook.com/viewer.html#keyboard-shortcuts)
uses Alt+Left and Alt+Right for history. Its [location control](https://manual.calibre-ebook.com/viewer.html#navigating-by-location)
addresses a different need, referring to a place outside the current visit.
These are manual and source observations. I did not run either application.

[Android](mobilebooks.md) has to choose a valid download before opening a
packaged document. Desktop can open the library over a still-active Web
editor. It already has separate histories for the two views. Returning
from a reading detour needs neither a new bookmark nor an account write.

## What the writer lost

In a Linux Electron window I opened a local library with eight copies.
Four shared the same visible chapter and publication titles. After a
switch from English to French, Back and Forward opened the right texts
at the beginning. Reopening the library from the File menu discarded
the entire local history. On another visit I tried Reload from a passage
while an unfinished note was still open behind the reader. The host
destroyed the local view before Web could ask whether to leave. **Stay**
kept the note but lost the passage. Back at the library entrance then
left the note hidden.

## A return lasts for this visit

The [local reader](../../../apps/desktop/src/offline-book-place.ts) keeps
a vertical offset on its own nonpersistent navigation entry. Opening the
chapter list is a detour. Scrolling the list must not move the remembered
passage. The text must be available again before the offset can take effect.
An offset works best at the same window width and type size. It cannot
identify a sentence after a layout change.

I checked two translations in a 386 by 464 content area. Back returned to
the eighth entry in the English log and Forward to the fifth in French.
Opening the library through File and taking Back also restored the French
passage. In a larger window I pressed Escape in the native prompt. The
reader stayed on the eleventh entry. Back through the local library
returned to the original note and I continued typing at the same cursor.

A narrow-window revisit caught an exception. After closing the native
prompt the app could display the correct page without having keyboard
focus. Returning focus to the owner after the decision let me press
Escape, Alt+Left twice and type directly into the unfinished note.

Another attempt while disconnected used to replace the local view and
restart at the top. The [host](../../../apps/desktop/src/offline-book-host.ts)
now hides the exact reader during the Website request. A second transport
failure still requires a valid offline session and a fresh read. After
reconnecting I tried both a retained and a missing chapter. Both requests
carried the original return cursor. A Website refusal remained visible
even when the matching copy was on disk.

The visit used Electron 45.8.2, actual Notes and reader components, synthetic
sessions and eight fixture downloads. A local adapter supplied the packaged
reader assets and simulated transport loss and a Website refusal. This covers
Linux interactions within one visit. I did not exercise a packaged release,
real accounts, Android hardware, macOS, Windows or sync.
