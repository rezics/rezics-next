# Which interviews still need a name?

[Current contract](../../capabilities/knowledge/research-table.md#find-incomplete-sources)

**Save a review of the answers that are still missing.** On Friday an
archivist needs the 1954 interviews with a known witness count and an
evidence classification, but no interviewer. A count of zero is a useful
observation. A classification called “No value” is a deliberate entry
in this archive. Asking for blank counts or selecting that classification
would send the archivist to the wrong sources.

## What counts as empty?

I read the public help pages and tagged source below. I did not sign in
to a competing service or run a private database.

- [Airtable conditions](https://support.airtable.com/articles/9290731839-Filtering-records-using-conditions)
  combine fields, operators and values. Groups can require every condition
  or let one suffice. The guide also explains why a condition such as
  “is not empty” cannot supply a specific value for a new record. Keep
  the operator separate from the answer. An exact choice can prefill
  an editor. Requiring an answer to Evidence gives us no basis for
  choosing Direct on the researcher’s behalf.
- [Baserow filters](https://baserow.io/user-docs/filters-in-baserow)
  belong to views and offer different comparisons for different field
  types. In [Baserow 1.33.3](https://github.com/bram2w/baserow/blob/1.33.3/backend/src/baserow/contrib/database/views/view_filters.py#L1575-L1633)
  ([open source edition, MIT Expat](https://github.com/bram2w/baserow/blob/1.33.3/LICENSE)),
  `EmptyViewFilterType` delegates to the field type’s empty query and
  the opposite filter uses negation. That distinction matters for
  numbers, dates, checkboxes and single selections. In Notes, Year is
  a number or unknown. A checkbox selects a record for a later action.
  A project answer is a count, a choice or short text. Testing the
  stored representation avoids guessing from a formatted label.

## The Friday list

Open [Weekly Source Review](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx).
Survey opens with 18 of 19 records in title order. Switch to Weekly review.
The first twelve titles look the same. On page two, crossings 13 and 14
remain. Number 14 has the literal classification “No value”. Number 16
has no classification and 17 lacks a count. The first page includes the
recorded zero on number 1. The two named interviews have dropped out.

Enter an interviewer on 14 and apply. The list falls from fourteen to
thirteen. Undo brings 14 back to page two. Export **Current results**
including Witnesses, Evidence and Interviewer to get fourteen data rows
in title order. A checked record outside the list can change the initial
export choice. Check the scope before downloading. Only a JSON copy
keeps the comparison itself.

For a different task, require Witnesses to be answered but ask for
missing Evidence and Interviewer. Requiring both gaps finds only 16.
Allow either gap and fifteen interviews qualify. The year and count
requirements still hold. Keeping this one choice local to the missing
fields makes the difference visible in the summary on a phone.

**Choose a different tool** for a queue such as “missing an interviewer
and uncited, or missing a count and due this week”. Each branch has
its own condition. A single group of missing fields would misclassify
records. This private file also has no typed due date or reminder.
