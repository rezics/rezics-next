# What can I finish before the next ferry?

[Current contract](../../../apps/browser-extension/README.md#read-later)

I have a long walk to finish reading and a few minutes for a short field
report. I want to keep a line from the walk, see what's still waiting under
the same tag and pick the next report. Two copies have the same address.

## Where the loop broke

In Connect I could filter by reading state inside **Filters**. I had to
open each saved clip to queue it. Finishing a copy while filtering for
unfinished work had no direct return action. When a saved place moved a
copy out of **Unread**, the list looked for its ID, reported a missing
result and sent focus to search. Starting over would lose my saved word.

## Two useful distinctions

- [Readwise Reader's filtered views](https://docs.readwise.io/reader/docs/faqs/filtered-views)
  split the same result by library location. Its
  [filter guide](https://docs.readwise.io/reader/guides/filtering/syntax-guide)
  distinguishes progress from estimated reading time. Keep my exact tag
  while switching state. Offer **Single part** using Connect's actual
  reader boundary so the promise holds for code, short excerpts and prose.
- Wallabag 2.6.12 ([MIT](https://github.com/wallabag/wallabag/blob/2.6.12/COPYING.md))
  keeps archived and starred flags separately on the
  [entry](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/CoreBundle/Entity/Entry.php).
  Its [repository](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/CoreBundle/Repository/EntryRepository.php)
  selects unread entries by archive state. In Connect, keep completion
  separate from highlights and set selection. Removing the queue entry
  would erase the saved place and prevent a natural return.

These observations come from public documentation and tagged source.

## Choosing the next copy

**To read** includes unfinished copies. Narrow to **Unread** or **In
progress** before paging. **Mark read & return** saves once and returns
to the filtered page. Focus follows the copy if still visible, otherwise
the gap it left or the last row. Opening another article requires a choice.
**Read → Reopen** keeps the position and queue date. Immediate **Undo**
uses the prior place and the resulting clip revision. An intervening edit
requires a fresh decision.

Use the existing sparse queue index and bounded pages. A reading state
or length filter runs before the page fills. The queue, highlights and
private drafts remain in the same device copy.

## Walking the queue

I used the Connect library tab in isolated Chromium with 98 fictional
copies in device storage. I added a 39,328-character walk, filtered by
the Estuary tag and **Unread**, and saved “reeds” in Part 37. On return,
focus moved to the next article, which shared the walk's address. **In
progress** found just the walk and reopened at Character 22.

I highlighted the line about alders and added a private note. At 360 px
I used the keyboard to finish from **To read**. The tag stayed in place
and the next article took focus. Undo brought the walk back. After marking
it read again, reopening and reloading, the same word and note remained.
A newer edit to the second copy blocked a stale completion and survived.
The visit used the real device store and reader with simulated inputs.
It did not involve a signed-in browser or installed extension.
