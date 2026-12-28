# Getting back to Contents after a train ride

[Current contract](../../../apps/mobile/README.md#retry-a-packaged-chapter)

A reader opens the English chapter *The crossing* from a link to the eighth
page of a part’s Contents. The phone is offline. Later the reader opens the
removal review, switches apps and returns just as the train picks up a signal.
Should the reader be back on the Website, in Contents, or still deciding
whether to keep the download?

## What a reconnect tells us

[Android’s activity lifecycle](https://developer.android.com/guide/components/activities/activity-lifecycle#onresume)
describes a return to the foreground after an interruption.
[MDN’s online event](https://developer.mozilla.org/en-US/docs/Web/API/Window/online_event)
reports a change in connectivity. A particular site can still be unreachable.
Neither signal tells us whether the reader wants to leave a paragraph.

The following comparisons come from the public guide and tagged source,
without an installed-device comparison.

- [Libby’s recent places](https://help.libbyapp.com/en-us/6285.htm) let
  readers deliberately return from a detour within a title. Closing the
  title clears those places. The useful boundary here is the current visit.
  A return to a page of Contents need not become lasting reading progress.
- [KOReader v2025.10’s progress sync plugin](https://github.com/koreader/koreader/blob/v2025.10/plugins/kosync.koplugin/main.lua)
  ([AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING))
  handles resume and network connection separately when automatic sync is
  enabled. Its resume handler accounts for Wi-Fi restoration also causing a
  network callback. It can prompt before moving to another position.
  Consolidating duplicate signals is useful for an opted-in progress pull.
  Even one automatic navigation would still close our removal review.

## Two addresses for one chapter

In REZICS, [the exact copy](offlineplace.md) has a canonical address. It
identifies the release, occurrence, body and selected language. The Website
link can also carry a parent and continuation cursor. Reloading the copy’s
address alone loses the page of Contents. Putting those values in the
download would give another visit a browsing history it never had.

Leave the review open. Cancel, then choose **Retry this reading** when
ready. Android checks the active packaged document and the original link.
The Website [resolves the chapter again](../../../apps/web/src/books/reader/visit.ts)
before using that link’s return coordinates. A refusal ends the online
attempt. The reader cannot fall through to stale text based on a title match.

If the reader first chooses the French copy, its matching title and chapter
number do not preserve the English link. Retry now opens French. Choosing
English again later cannot recover the old cursor from a download.

## When an automatic refresh is necessary

A hosted reader returning to an account-bound chapter may have changed
accounts while the network was down. Keeping the old viewer’s page visible
instead of checking access would be wrong. Keep the hosted route’s
connectivity checks and revalidate restored documents. The uninterrupted
case is a still-open packaged copy of text already authorized for retention.
