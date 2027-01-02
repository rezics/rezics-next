# Private requests across venues

A person can save a request from a Subject even when no venue has published a date.
Only the acting account can list, change, move or remove it. Return to Saved requests
to check again. The directory, organizer budget, inbox and other participants receive
nothing from this record. Saving it creates no notification, attendance, order or hold.

## Matching

Use [the shared fields and keys](../../../../../packages/openings/src/standing.ts).
One account has one request per Subject, region and version. Both text keys use NFC
and fold runs of whitespace. Region ignores case. Version retains case and punctuation.
There is no geographic inference, version alias, conversion between currencies or rescaling.
An omitted availability boundary is open. Both ends of a candidate activity must fit.
Dates are UTC milliseconds. The named zone controls local entry and display.

Only listed, active venues with an explicit region and Subject link can appear.
An activity must fit the group. Without a bid the posted price applies. An explicit
per-seat bid is the exact offer, at least the posted price and at most the private
ceiling. Zero is a valid bid on a free activity. A ceiling alone never raises the offer.

An empty match window list means the venue has published no dates. Moving to this
pool preserves the time limits and notice period for future dates. Once a venue lists
any dates it must have at least one eligible interval after conflicts. Filtering out
every interval never turns a dated venue back into an undated one. No date or
resource availability is inferred for an undated venue.

Check all linked Subjects again at the same boundary as a new venue request. When a
Subject stops being public, the owner can remove the saved row without reading its
former terms. Expired dates stay editable. Reopen from the first page to see newly
published listings. A match means the terms fit at read time. A venue might still
fall short of its minimum, have a proposal in progress or fail to book a date.

## Conflicting saves

If a create or edit collides with the active target key, roll the command back. A separate
owner-only read seeks that same key once and checks the account and public Subject again.
Only a still-visible duplicate adds `duplicateStandingId` to the 409 conflict. No terms
travel in the problem. A stale revision remains a plain conflict. Open the existing request
in another tab for review. The draft stays here even when the duplicate is beyond row 20.

## Moving a request

Review the venue, activity, date status, posted price, optional bid, total and saved limits.
A move consumes the saved revision once and creates one ordinary venue request.
The [command owner](../commands.ts) pins the public Subject check to the venue version,
locks the venue, checks intake capacity and existing participation, and supplies
[available windows](../planning.ts). [Conversion](writes.ts) locks the saved row under
the actor, checks its revision and repeats the same eligibility predicate with the
current notice clock. It copies the selected activity and attendance terms, including
any explicit bid. Hosts may infer bids from small group totals. The private ceiling
remains visible only to its owner.
The saved row becomes inactive and admission commits under the same receipt. A failure rolls both
back. Retry an uncertain result with the same key. The ordinary venue lifecycle now owns
later responses, cancellation and release. A different saved request never changes state
as a side effect. The booking exclusion on attendee intervals still applies.

## Recovery

An explicit removal retains the target in [account Trash](../trash.ts) for owner recovery until
cleared or expired. Restoring advances its revision. If another active target now occupies the
same Subject, region and version, restore returns a conflict. Neither clearing nor expiry removes
the stored terms. A completed transfer already created a separate venue request and stays inactive.
Recovery never re-enrolls anyone, books a seat or carries over replies.

## Cost

- Save, revise, remove and move address one account key. A second unique key prevents
  duplicate targets across pages. Erasure follows the account and route through the
  saved primary key. Publication, revision and retirement reconcile at most six distinct
  [offer keys](index-offers.sql) per venue. No operation copies a request to venues or
  scans interested accounts. Storage grows by one row per saved or retired target and at most six
  rows per listed venue, independent of the number of possible matches.
- One owner list seeks 21 records and returns at most 20. One [discovery page](reads.ts)
  reads one saved target and seeks 21 exact offer keys in descending venue order.
  Membership probes are owner-specific and each live count examines at most 2,000
  current cohort rows. At most 20 venues pass to eligibility, each with six activities,
  16 windows and 24 resources. A single [conflict read](conflicts.sql) checks at most
  320 half-open intervals against the indexed venue and viewer exclusions and at most
  25 operator activation keys per interval. The actor and up to 20 owners need live
  account checks. At most 121 distinct Subjects need disclosure after the checkout ends.
  Nothing runs a planner search or expands an open interval into dates.
- The first 20 candidates may all conflict. The next cursor names the last examined
  key even on an empty page. It binds the account, operation and saved identity and revision.
  A changed request requires starting from the first page. For N stable raw keys,
  max(1, ceil(N / 20)) page reads reach the end. New publications and concurrent edits
  are visible on fresh reads. A page has no global total or completion guarantee under
  continuous changes.
