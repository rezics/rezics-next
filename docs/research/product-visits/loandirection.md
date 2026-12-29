# Who gives the copy back?

[Current contract](../../capabilities/library/loans.md)

River lends me a blue cloth copy of *The Little Prince*. I lend River the
paperback with a red bookmark. The edition, name, start day and even the deadline
can match. If I take the paperback back and close the blue copy's loan, history
will say I returned a book I still have. A title and a person's name cannot
settle which record to close.

## Where the direction disappeared

In the Traditional Chinese Web form, choosing Borrow left a submit button
that meant “Save lending”. The receipt correctly showed Borrowed. Reopening the
very same copy warned of an outstanding **outgoing** loan. Following the button
literally and reversing the selection would have saved a valid record with
the wrong obligation. The register also described an empty list as an absence
of lending. Simplified Chinese used different words for a copy in the prompt,
destination and editor. English kept Save loan neutral but asked for the
“Other party’s name” in both directions.

## What a circulation desk knows

The [Koha staff manual](https://koha-community.org/manual/latest/en/html/circulation.html#checking-out-items)
starts checkout with a patron search. The staff member is already on the issuing
side. At check-in, [Koha 24.11.00](https://github.com/Koha-Community/Koha/blob/v24.11.00/circ/returns.pl#L275-L278)
looks up the item using its barcode and
[records the return against that barcode](https://github.com/Koha-Community/Koha/blob/v24.11.00/circ/returns.pl#L350-L360)
([GPL-3.0-or-later](https://github.com/Koha-Community/Koha/blob/v24.11.00/circ/returns.pl#L9-L20)).
That item check beats recognising a cover. A staffed desk can also identify
an authorised patron. A private name entered here cannot do that.

[LibraryThing’s 20 February 2015 lending walkthrough and discussion](https://blog.librarything.com/2015/02/new-feature-lending-a-k-a-circulation/)
show a quick in/out status on a catalogue entry, optional patron and dates, and
a summary by patron. A reader describes wanting to track books borrowed from
friends as well. An in/out flag works well for an owner asking what is away.
In the example above, a copy in my hands may be precisely the one I owe someone.
These are published examples and source observations, without live patron records.

## Three decisions for the household

1. Use the same name for the register in Products, Copies, empty states, save
   and recovery. Point to **Manage copy** and **Review loan** by their actual
   labels. A copy here means one holding, distinct from a duplicate file.
2. Ask for the lender when I borrow and the borrower when I lend. Show that
   relationship beside the name through review, extension and the receipt.
   Keep the binding, location and identifiers available. On return ask for
   the day I gave the blue copy back or the day I received the paperback back.
   A saved command receipt still needs a fresh read before the next action.
3. A shared calendar needs enough to distinguish two reminders. Keep the
   direction and short loan reference in the default title. Leave names and
   shelf notes inside the private review. A date change or a return still calls
   for [manual calendar correction](loanreturn.md).
