# Can I follow a serial without losing my place?

[Current contract](../../../apps/web/src/library/activity/README.md#compare-an-updated-release)

**Use Saved chapters for “what comes after four?” and Book updates for “what has this book
published?”** This can replace a manual check for a hosted serial. Keep a dedicated serial reader
for automatic unread lists, paid unlocks or a subscription limited to one translation. An account
follow here names a catalogue subject. One saved passage pins a particular reading.

## Two different chapter fives

On the public [Qidian work page](https://www.qidian.com/book/1010868264/) I saw a completed
book, separate free and VIP groups, a sample, an action to add the work to a shelf and a
[latest link](https://www.qidian.com/chapter/1010868264/736925757/) advertising a bonus.
The contents listed both an [early fourth chapter](https://www.qidian.com/chapter/1010868264/402812591/)
and [another fourth chapter](https://www.qidian.com/chapter/1010868264/418488778/). The first
reader page offered shelf and bookmark controls and explained where to find progress. Its next link
targeted [this fifth chapter](https://www.qidian.com/chapter/1010868264/402845965/).
[The other fifth chapter](https://www.qidian.com/chapter/1010868264/418692241/) had a different address.
These are visible destinations. I did not sign in, store a bookmark or test subscription delivery.

The [Mihon Library guide](https://mihon.app/docs/faq/library) describes both manual checks for one
entry and updates to a collection. [Smart updates](https://mihon.app/docs/faq/updates/smart) can
take unread chapters and elapsed time into account. In the [Apache 2.0 source at 2c21221](https://github.com/mihonapp/mihon/blob/2c2122124d5d33981833919a424ca022a1afdfce/LICENSE),
the [reader](https://github.com/mihonapp/mihon/blob/2c2122124d5d33981833919a424ca022a1afdfce/app/src/main/java/eu/kanade/tachiyomi/ui/reader/ReaderViewModel.kt#L663-L711)
records a page position separately from the flag set on reaching the last page.
[Scheduling](https://github.com/mihonapp/mihon/blob/2c2122124d5d33981833919a424ca022a1afdfce/domain/src/main/java/tachiyomi/domain/manga/interactor/ReleaseSchedule.kt#L27-L60)
uses release patterns and previous breaks to space checks. I inspected the code, without running
the app. A calendar prediction can save network work. It cannot establish a successor.

## Take one trip through REZICS

1. At the end of the frozen fourth chapter, use **Save position**. Review the previous place if
   prompted. A short chapter can fit entirely on a phone. Showing its last line cannot tell
   [Progress](../../../apps/web/src/books/reader/progress.md) that someone finished reading.
2. Open **Updates and following**. Check the named book or edition and choose a follow audience.
   Cancel to keep only the save. A follow can supply the [Book updates feed](../../../apps/web/src/feeds/README.md#reading-book-updates)
   with related editions or volumes. Its newest visible title can belong to another publication.
   Following grants no reading access and does not schedule a chapter alert.
3. Later open **Continue → Saved chapters → Updates** on that book. The shelf is a preview.
   Page through the private list even if the first window has only unavailable rows. Compare one
   saved occurrence in its resolved language. On a phone the next link sits above the revision
   link and follow controls. On desktop another book can be checked without leaving the list.
4. Open five from the [comparison](../../../apps/web/src/library/continue/hosted-checkpoint-update.ts).
   It starts at the chapter opening. **Go to saved place** still points at four. To move instead,
   save in five and confirm replacement across releases. Back rereads the list. Unfollowing leaves
   five saved. A revised four alone offers another version of four. A hidden fifth chapter offers
   no substitute. An interrupted read can retry, while a changed save requires a fresh observation.

**What would change the recommendation?** Suppose the next publication inserts an interlude
after four, reuses the old fifth chapter twice and withholds the interlude in French. A feed may
legitimately surface a later English chapter. Skipping straight there would hide a gap. Keep the
French save usable where admitted. If the weekly task is to see every missed French installment
across a hundred followed novels, individual checks are a poor substitute. That job needs a
complete release history scoped to each publication and language, plus evidence of which
installments the reader marked read. A last page, a follow time and a most recent chapter cannot
reconstruct those choices.

The [Web examples](../../../apps/web/src/stories/library/continue/serials.stories.tsx) use local
publications and account fixtures for an appended chapter, a current ending, a failed read and a
withdrawn successor. They make no claim about Qidian account behavior or production delivery.
