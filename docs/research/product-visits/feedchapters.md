# The same chapter arrived again. Did I read this version?

[Current contract](../../../apps/web/src/feeds/README.md#reading-book-updates)

The reader has finished the French chapter. A later correction to another
chapter keeps the original release date. Opening either row used to be the
only way to check for prior reading. Even an exact saved position cannot
say which chapters a reader has finished.

## Put the decision in the list

[FreshRSS](https://freshrss.github.io/FreshRSS/en/users/03_Main_view.html)
shows read state beside an article. Its [normal view](https://github.com/FreshRSS/FreshRSS/blob/edge/app/views/index/normal.phtml#L74-L76)
uses the entry's own read flag. That placement helps readers choose without
losing their position. In REZICS the signal belongs to the exact chapter.
Opening the article cannot mark it read. The reader chooses when to do that.

[Mihon’s update criteria](https://mihon.app/docs/faq/updates/smart) can
use completion to decide which series to check. A REZICS batch can contain
one chapter per publication and skip undisclosed results. A global count
would give the wrong impression. Keep the visible order, count the current
window, and let the reader jump past marked chapters. The discussion
[watch inbox](replydesk.md) has its own unread selection.

## Three different outcomes

In [Book updates](../../../apps/web/src/stories/library/following/book-updates.stories.tsx)
the first batch had three chapters. In an isolated browser we gave the
example reader a mark on the French text and one on a different body at the
second placement. A different account marked the third. Reloading showed
two unmarked chapters. The first link said **Read**. Choosing the count
focused the second link, labelled **Other version read**. Opening that
chapter and returning did not change the count. The third showed no sign
of the other reader's activity.

The visit continued to **Watched replies** with Unread selected. English
desktop and phone widths used a synthetic account and browser marks. The
feed fixture has no successful checkpoint write. This visit establishes
the handoff and interpretation of existing marks only.
