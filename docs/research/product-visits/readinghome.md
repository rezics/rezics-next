# Which of my books has something to read tonight?

[Current contract](../../products/personal/progress.md#what-can-i-read-now)

Two editions both say *帰港*. In the digital edition it ends the book. In
the paperback a bonus chapter follows. Meanwhile a serial has added chapter
five and the French book has revised a passage under its old title. Opening
the most recent book answers only one of those questions.

## Keep the shortcut and expose the choice

[Kobo Home](https://help.kobo.com/hc/en-us/articles/360017640133-Kobo-eReader-Home-screen)
offers the four most recently opened books by cover.
[Apple Books Home](https://support.apple.com/guide/iphone/read-books-iphc1af7c57/ios)
puts current reading alongside suggestions and future choices. Keep the
one-tap return above discovery. When covers or titles match, show the
edition and the chapter together. A reader who saved a paragraph yesterday
can also start that chapter over today.

The public [WeRead reader](https://weread.qq.com/web/reader/ebe3211057b50bebef12f7d)
offers the shelf, contents and page turns as different choices. A reader
can consult another part of a book without declaring that every earlier
chapter is finished. Here a jump opens an exact chapter. Only a deliberate
save can move the passage.

## An addition and a read mark can both be true

[Komga’s On Deck](https://komga.org/docs/openapi/get-books-on-deck/) finds
the first unread book in a partially completed series when no book is in
progress. Its [per-reader progress](https://komga.org/docs/guides/read-progress/)
and [page-based implementation](https://github.com/gotson/komga/blob/83356fe962fa6f238ffd1291a963471cfb823ee9/komga/src/main/kotlin/org/gotson/komga/domain/service/BookLifecycle.kt#L410-L455)
can establish completion at the last page. Choose that model to track
whole issues. A saved paragraph in four cannot establish completion of five.

In [Reading now](../../../apps/web/src/library/continue/reading-now.tsx),
compare the same placement in the saved language. Only a confirmed earlier
end proves an addition. A different successor may reflect a reorder.
The same occurrence can have a revised body. A hidden first slot provides
neither a link nor an ending. Keep the saved version available separately.
After marking five in the reader, the browser can show the mark beside the
addition while four remains saved.

The initial Books strip uses its existing three-save page. Expanding it
checks at most two books at once, with no follow or sequel lookups. A fresh
page replaces those observations. For gaps further away use
[Catch up](chapterreturn.md). For a book without a saved place use its
catalogue entry or the feed for followed titles.
