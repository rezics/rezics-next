# Can I get the right copy back for Wednesday?

[Current contract](../../capabilities/library/loans.md)

**Use Loans for the agreements on a personal shelf. Keep Koha for a staffed lending desk.**
Camille has the illustrated paperback. Jun has the cloth copy with a star on its spine.
Both copies belong to the same edition. The group needs the illustrations on 18 November.
Extending Jun’s deadline by a week is harmless to that plan. Extending Camille’s could leave
the group without its book.

## What the references establish

**Find a loan from a book.** The [LibraryThing announcement and replies](https://blog.librarything.com/2015/02/new-feature-lending-a-k-a-circulation/)
describe opening Lending from a catalogue column or book page, recording an optional due
date, then reading transactions or a summary by patron or status. In the discussion of two
copies, the team recommends separate catalogue entries. That was the advice at launch in
2015. The same page discusses visitor visibility. I would take the short route from a holding
to its loan and leave patron directories and public status out of a private reading group.

**Find a book from a deadline.** Koha’s [Overdues report](https://koha-community.org/manual/latest/en/html/circulation.html#overdues)
requires staff permission and can expand to all checkouts. In
[Koha 24.11.00, circ/overdue.pl](https://github.com/Koha-Community/Koha/blob/v24.11.00/circ/overdue.pl#L270-L330)
([GPL-3.0-or-later](https://github.com/Koha-Community/Koha/blob/v24.11.00/circ/overdue.pl#L6-L18)),
a supplied upper bound changes which checkouts qualify before sorting by deadline and name.
The default comparison uses the current minute. The useful distinction is between an item
already late and one due by the next meeting. A personal agreement here has day precision.
At noon UTC a book due today still has the rest of the day.

**Repeat the question.** The [calibre search interface](https://manual.calibre-ebook.com/gui.html#search-interface)
documents custom columns, relative date expressions and saved searches. Its
[DateSearch in 7.26.0](https://github.com/kovidgoyal/calibre/blob/v7.26.0/src/calibre/db/search.py#L178-L202)
([GPL v3](https://github.com/kovidgoyal/calibre/blob/v7.26.0/src/calibre/db/search.py#L1-L7))
evaluates relative terms against the current clock. That is useful for a recurring review.
Here a reader can repeat **Overdue only** against a fresh list. A bookmarked meeting
keeps its actual date even after midnight. A date column alone cannot identify which
agreement an extension should change.

These observations come from the public post, manuals and versioned source. The
recommendations are my interpretation. I did not enter a private catalogue or operate
a circulation desk.

## Try to disprove the fit

The [illustrative Web visits](../../../apps/web/src/stories/library/copies/library-loans.stories.tsx)
use 14 November 2026 UTC. Follow **Copies → Loans**. With **Borrowed** selected, overdue
is empty. **By today** finds the physical copy of *Kokoro*. The following week also
includes an EPUB of the same book with a concealed counterparty. The reader can compare
the library stamp with the file note. No person lookup or licence transfer follows.

Switch to **Lent** and set the cutoff to the 18th. The [plan](../../../apps/web/src/library/loan-plan.tsx)
uses the [owner’s list](../../../services/kernel/src/library/loan-commands.ts) across pages.
Check the paperback’s 10 November deadline. Moving it to the 13th would still leave it
late. Back out. Review the cloth copy due on the 13th. One week from the 14th takes it
to the 21st, outside the meeting window. Save only after agreeing on the date. Close the
receipt, compare the paperback and open the exact loan to check the current day. Returning
to the filtered list drops the renewed copy. **All dates** finds it again.

The second-page example puts twenty earlier loans ahead of this pair. A lost reply
after choosing the 18th leaves the exact command available for retry. A receipt proves
which loan changed. A fresh first page supplies a usable continuation. Neither a stale
page nor a matching title can settle the retry.

**Counterexample.** Suppose another group has placed a hold on the cloth copy for the
19th. Koha’s [renewals](https://koha-community.org/manual/latest/en/html/circulation.html#renewing-checkouts)
can account for holds. REZICS knows the owner’s chosen cutoff and the current private
loan. It has no queue to reserve that copy or authority to notify the next reader.
If the group relies on that guarantee, use the circulation system even for two books.
