# Four matches for River Lee, two books on the counter

[Current contract](../../capabilities/library/loans.md)

The visitor brings back the blue cloth edition of *The Little Prince*. Another
reader with the same name still has the paperback. The librarian also has a
book to give back to River. That one has no due date. A search for this week's
deadlines misses it, and “return everything for River” gets both the person
and the direction wrong.

## What to borrow from a circulation desk

The [Koha staff manual](https://koha-community.org/manual/latest/en/html/circulation.html#checking-items-in-returning)
describes two useful starting points. Staff can scan the barcode on the item
in hand, or open the patron's checkout summary and check specific rows for
return. [Patron search](https://koha-community.org/manual/latest/en/html/circulation.html#checking-out-items)
resolves ambiguous results before staff open a file. A desk with issued cards
and barcodes can often settle the question with a scan.

[Koha 24.11.00's checkout table](https://github.com/Koha-Community/Koha/blob/v24.11.00/koha-tmpl/intranet-tmpl/prog/js/checkouts.js#L2-L24)
saves the checked values across a table reload, restores the corresponding
boxes and recomputes which actions are enabled.
[Its check-in handler](https://github.com/Koha-Community/Koha/blob/v24.11.00/circ/returns.pl#L275-L278)
looks up the item by barcode
([GPL-3.0-or-later](https://github.com/Koha-Community/Koha/blob/v24.11.00/circ/returns.pl#L9-L20)).
These are observations of published documentation and code. No patron file
or live check-in was used.

## A name is a way to narrow the page

In REZICS a name can be an owner's private label. Even an exact text match
cannot resolve a patron. Keep the useful part of the checkout table by
letting the owner select specific records across pages. Key those choices
by loan, since a returned copy could be lent again before review. A row
number, a name or even the same copy would then select the wrong transaction.

In the Web example the ordinary deadline list fills a page before the blue
binding appears. **Find by name** starts with all open dates and both directions.
An empty result on page one still offers the next page. Keep the journal and
paperback, then the blue copy and the undated loan. Compare the shelf, binding,
direction and identifiers before opening each one.

Another session closes the journal and renews the blue copy. Reopen each exact
record to see the closure and the new deadline. Only confirm the copy in hand.
If the receipt goes missing, retry that same return before moving to the next
one. The undated record asks when the librarian gave the book back. The
paperback stays open. Close the search before the next visitor.

For hundreds of pages without a clue to the right window, manual paging is
slow. The owner can use an exact copy label when available. This search makes
no claim to have checked unvisited pages, linked names to accounts or verified
the identity of the person standing at the desk.
