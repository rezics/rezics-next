# Can two paragraphs survive the retirement of a browser?

[Current contract](../../capabilities/library/passage-notebook.md#transfer-passage-notes)

A reader wrote two paragraphs beside **The clock** on an old laptop.
Tomorrow she wants to continue that explanation at home. She wants to leave
one other note behind. Her home browser already has a different explanation
of the clock. A usable transfer must give her two decisions, what leaves the
laptop and which wording survives at home.

## Which copy will be useful tomorrow?

[Kobo’s annotation export instructions](https://help.kobo.com/hc/en-us/articles/29991333812631-Export-annotations-from-your-books)
start with syncing the reader or app. An eligible book in the account has
a choice of export formats. Kobo keeps the generated file for 30 days.
A PDF can be an excellent destination for someone who wants to read their
notes on another device. A reader who wants to resume editing at one exact
bookmark also needs a way to check the bookmark and attach the words there.

[Zotero data sync](https://www.zotero.org/support/sync) merges library data,
including notes, separately from file attachments. It can run on every
change or by request. For someone using two computers every day, that saves
work and reduces the chance of editing an old copy. Library passage notes
are private browser data. Signing in on another device only returns the
account bookmarks. A file lets the writer choose a subset without keeping
a server copy of every draft.

[KOReader’s annotation exchange at v2025.10](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerannotation.lua#L255-L323)
([AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING))
checks the device and paging mode, then compares locations differently for
flowing text and fixed pages. For matching annotations it compares edit
times. Depending on the keep-all setting, older local entries absent from
the incoming collection can disappear. That makes sense when the exchange
is intended to propagate deletions. On the laptop, leaving a private note
unchecked says nothing about deleting a separate note at home. A clock on
either device also cannot tell which interpretation the writer prefers.

These comparisons come from published instructions and source inspection.
I did not sign into the other services or test their files for compatibility.

## The omitted case in Library

The [bookmark archive](../../capabilities/library/passage-notebook.md) restores positions
under recipient identities. The [reading report](shelfnotes.md) prepares
reviewed comments for a memo. Neither carries an editable single note back
to its original bookmark. [Transfer pairs](pairtransfer.md) already puts a
file version beside the local wording and preserves unchecked rows. A pair
can intentionally step away from its bookmark. A [single note](singlepassage.md)
is pinned to the bookmark itself. Even a perfectly readable old block can
be the wrong target after that bookmark moves.

Take the clock and two other notes. On arrival, choose only the new ones.
One publication is withdrawn after the position check. The second check
must stop both writes. Read the warning, approve just the available one
and keep the other words in the file. When access returns, review the file
again. The saved entry is identical. Now compare the two explanations of
the clock before choosing either wording. A different body digest for the
same bookmark and block rules out replacement entirely. The existing local
note belongs to a different text.

A file can carry 128 personal notes. Checking all of their chapters just
to inspect the words would expose more reading choices and do more work
than the reader requested. Review up to ten selected positions at a time.
The fresh checks cost another pass before saving. They also catch a late
withdrawal. The browser checks local edit versions independently, so a
change in a second tab can stop even an otherwise valid transfer.
