# If I read seven first, where did five go?

[Current contract](../../../apps/web/src/library/continue/chapter-queue.md)

**For a few serials on one phone, use Catch up in Saved chapters.** You can keep
a passage in four, read seven tonight and find five tomorrow. Keep a dedicated
service if the decision depends on updates to every followed work, purchases,
or knowing what you read on a different device.

## Three ways to find seven

**Latest release.** On the public [Qidian work](https://www.qidian.com/book/1010868264/)
the shelf action sat beside a route to the
[latest announcement](https://www.qidian.com/chapter/1010868264/736925757/).
Contents linked separately to [a fifth chapter](https://www.qidian.com/chapter/1010868264/402845965/),
[another fifth](https://www.qidian.com/chapter/1010868264/418692241/) and
[a third](https://www.qidian.com/chapter/1010868264/434944961/). The work ID stays
fixed while the destinations change. A shelf can identify the work. Neither
“chapter five” nor sorting by publication time tells a reader which gap to fill.

**Contents.** From the [WeRead store](https://weread.qq.com/) I opened
[末日乐园](https://weread.qq.com/web/reader/ebe3211057b50bebef12f7d).
The reader offered shelf controls. Contents showed the finished status, a title
page and a numbered list. Choosing seven directly changed the heading and
[reader address](https://weread.qq.com/web/reader/ebe3211057b50bebef12f7dk8f132430178f14e45fce0f7)
and exposed previous and next page actions. I had never opened six. Preserve
that freedom to jump. These were guest visits. I did not test either account’s
sync, paid access or rules for marking chapters read.

**New chapter count.** I inspected the archived Android project Kotatsu at
[34f6e52, GPL v3](https://github.com/KotatsuApp/Kotatsu/blob/34f6e5232bf7f0bcdf8f3fbddb986697518e82a4/LICENSE)
without running it. Its [history write][history] resolves the chapter's branch,
stores chapter, page, scroll and percentage and passes the chapter ID to the
tracker. The [comparison][compare] takes the suffix after the previously tracked
chapter on that branch and can reject an unrecognizable boundary. When reading
inside the new suffix, the [update calculation][count] can reduce the count to
the number of chapters after the current one.

[history]: https://github.com/KotatsuApp/Kotatsu/blob/34f6e5232bf7f0bcdf8f3fbddb986697518e82a4/app/src/main/kotlin/org/koitharu/kotatsu/history/data/HistoryRepository.kt#L113-L135
[compare]: https://github.com/KotatsuApp/Kotatsu/blob/34f6e5232bf7f0bcdf8f3fbddb986697518e82a4/app/src/main/kotlin/org/koitharu/kotatsu/tracker/domain/CheckNewChaptersUseCase.kt#L123-L148
[count]: https://github.com/KotatsuApp/Kotatsu/blob/34f6e5232bf7f0bcdf8f3fbddb986697518e82a4/app/src/main/kotlin/org/koitharu/kotatsu/tracker/domain/CheckNewChaptersUseCase.kt#L47-L67

With nine chapters and five new ones, jumping to seven gives that calculation
two. If seven alone was read, four remain. Both numbers answer useful questions.
I would use the suffix for an append-only series read strictly in order. It loses
a gap after a jump and also misses an interlude inserted before the boundary.
Keep the branch distinction and replace the inference with a reversible choice
on an exact text. The [edition comparison](../reading-and-writing/windows-reading.md)
gives another failure case for matching by title or position.

## Take the decision back to Library

Start at [Continue](../../../apps/web/src/routes/library/continue.tsx) with two
saved serials. **Updates** compares a save with one successor and offers the
[existing follow](serials.md). **Catch up** instead looks in both directions
from each saved occurrence in the current publication. The saved passage
opens separately. An account bookmark, an earlier reading session and a feed
event each have a different owner. None supplies missing read marks.

In the [local Web example](../../../apps/web/src/stories/library/continue/serials.stories.tsx),
four ended the saved release. The first group now offers five, six, seven and
nine. Eight is unavailable. Mark seven. Three accessible chapters here remain
unmarked and eight stays visible as a gap. Open ten on the next page and
return. Choosing Read on seven again corrects the mark. If you deliberately
replace the save with ten, look **Before save** for the earlier chapters.
Another book can have a revision to its saved French text without a successor.
Opening that revision leaves the original available.

On a phone the second work follows the first. On a wider screen the two can
be compared alongside each other. Check more books or move to the next saved
page independently of a chapter page. Each step rechecks only a bounded group.
There is no background sweep or account-wide total. This example uses local
admission and publication fixtures, separate from the guest visits above.

**What reverses the recommendation?** A reader finishes six on a tablet,
deletes the saved position and returns to the phone after the translator
withdraws that edition. The phone has neither a current save to anchor the
check nor evidence of the tablet read. An English edition or a different
placement of the same text cannot stand in. A synchronized queue covering
that case needs durable account decisions and a way to enumerate authorized
releases independently of saved places.
