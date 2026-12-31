# Openings in Kernel

[Routes](routes.ts) expose one private read and one command at `/v1/openings`.
[The adapter](index.ts) binds the [portable types and planner](../../../../packages/openings/src/index.ts)
to PostgreSQL, current Account and Subject visibility, time, receipts and events.
The app supplies an authenticated account with a direct `gate:openings` grant and `opening:read`.
A change also needs `opening:write` on the same account. A venue belongs to its creator.
An organizer who participates gets the same single request as any other account.

Prices and limits are per person in integer minor units. The default offer is the posted price.
A participant may bid an exact amount on a venue request. Each acceptable activity must meet
its posted floor at that amount without exceeding the private ceiling. Ineligible alternatives can
wait for different terms. The [seat record](commit-seats.sql) pins the accepted unit price through
later cancellation, fulfillment or changes to the listing. Only that participant sees their price
in history. The host sees totals by activity, which can reveal the amount for a single party.

## Follow a request

1. [Save a private target](standing/index.ts) independently of the directory, or request one
   or more acceptable activities at a venue. A venue can publish before choosing any windows.
   A saved target moves into one venue by explicit review. The same transaction checks the
   listing version and saved revision, matches the activity again, creates a new request and
   retires the saved row in place. A failed transfer leaves it available. Removing a saved target
   separately moves it to account Trash. Restore returns a private target without contacting a venue.
2. [Poll](lifecycle.ts) a feasible set of windows. A new round receives a fresh ID. A reply
   lists acceptable windows. Leaving out an eligible start excludes that start on later rounds
   while it remains on the listing. Notice runs from the poll, or the request if it arrived later.
   Only starts after the poll deadline qualify. An automatic poll also reserves its full
   confirmation period. An offer must close before the start.
3. Invite a specific bundle after the time check. The planner sees only affirmative replies.
   The active round pins the definition, selected window and activity IDs. Its invitations
   reserve places until refusal, withdrawal, expiry or the end of the round.
   [Replies](commands.ts) bind the account, request ID, round ID and invited activity.
   Replacing a request changes its ID. A standby place needs an explicit acceptance and free capacity.
4. Deadlines stop new positive responses. The host can still invite after the poll deadline,
   book before the selected start, or release. A participant may revoke acceptance before booking.
   Release clears replies, keeps demand and preserves explicit refusals and expired invitations.
   Another poll starts with no confirmations, even when all terms are identical.
5. [Booking](planning.ts) rechecks the agreed bundle against live accounts, eligible accepted
   seats and current commitments. Send the reviewed `organizer.best.lines` with `book`.
   A change to seats or revenue for any activity requires another review even if the new
   budget still breaks even. The transaction stores an immutable snapshot, one seat record
   per party and the shared activations. It consumes only assigned demand. A booked request
   keeps its cohort place until [cancellation or fulfillment](resolve.sql), so cancellation can
   always restore it. Completion closes the request. Both outcomes keep the receipt.
   Retirement requires a closed round and no unresolved booking.

The operator may change terms between rounds. A live request pins its venue, region, currency,
scale and requested projects' titles, versions and Subject identities. History always uses original
prices, dates and terms. Withdrawals with no past bookings remove membership. A withdrawal with
a booking history retains its directory key. A [database trigger](../../db/openings/migrations/20261227194554_openings.sql)
retains the complete private terms before withdrawal, expiry or completion removes them from
live planning. Inactive requests never establish membership, reinstate consent or start a booking.
Resubmitting requires an explicit decision against the venue’s current terms.

## Automatic scheduling

An operator can enable two response periods in the definition. Each is an integer from
1 to 336 hours. A new listing starts with no demand. [Admission and changes](schedule.ts)
coalesce work on one indexed due time per venue. The [maintenance worker](work.ts) reads
up to 12 due venue keys per minute. All replicas claim the same UTC minute in PostgreSQL. The next
minute revisits any venue left due after a restart. At most 72 referenced Subjects need admission in that page.
Each decision locks one expected version and due time with `SKIP LOCKED`. A racing command,
replayed worker or earlier decision can invalidate that key. A failed decision is deferred.

Automatic events carry the locked venue owner in History. Requests, replies and host decisions
also carry the authorized actor on the original receipt and event. Standing changes use the owner
of that request. Booking parties and private notices retain their own native erasure obligations.

The [state machine](automatic.ts) takes one step per visit.

- Waiting venues need both reply periods before the start and a feasible allocation.
  With no plan they sleep until changed demand or supply makes another calculation useful.
- After the poll deadline, only positive replies can fund the offer. Compute the full
  confirmation period from the actual worker visit, even if it arrived late.
- After confirmation, a feasible bundle waits for the operator up to its start. A withdrawal
  or refusal can invalidate the result. When the plan fails, release the round and keep
  the requests. An operator can also take over by sending the exact offer manually.

Only the explicit book command can commit seats. The worker checks operator admission and
visible Subjects before advancing. A lost admission cannot turn a due poll into a booking.
Scheduling uses the maintenance queue and no backfill of missed prompts. The due index
survives restarts. More than 12 due venues or an outage can delay a round.

[Private notices](notices/index.ts) are written in the same transaction. One current
participant prompt, host update and booking outcome per account and venue bound the active
inbox. A later update replaces the notice ID. A dismissal addresses just that ID. The
[notice read](notices/page.sql) rechecks ownership, membership, round, deadline and booking
status after the raw page boundary. It leaves the general Inbox unread count unchanged.

## Disclosure and conflicts

[Reads](reads.ts) use one bounded venue snapshot. Listed venues appear in the directory.
Unlisted venues are accessible to admitted members with the link. Retired details remain with the
owner and existing participants. The operator sees aggregate counts and budgets. Participants see
only public terms, their own request, response and seat history. No planner assignments leave the
service. Subject checks run outside the venue checkout. Hidden Subject links disappear from
current and historical responses. New commitments require public links. Withdrawal, decline,
release, cancellation and retirement stay available.

The [schema](../../db/openings/migrations/20261227194554_openings.sql) keeps one booking authority
on route zero. Serializable commands lock the venue and compare host versions. A caller retries
the same command with the same idempotency key. The receipt contains only the ID and version.
The event carries the record ID and an empty payload. Read again after a retry to discover later changes.

GiST exclusions cover half-open intervals for each venue, account and operator activation. Two
listings for the same operator share a venue key when their names match after Unicode NFKC,
whitespace and case normalization. A resource ID can also be reused across that operator's venues.
Each activation belongs to one plan at a time. Operator declarations do not establish a physical
identity across unrelated operators. [Access cleanup](../access/retention-contract.md) handles
venue ownership, requests, activations and seats.

## Cost

- Directory, hosting, membership and history use indexed UUID seeks. A page reads 21 raw keys,
  returns up to 20, and seals the last examined key to account and query. Continue through empty
  pages. A stable set of N raw keys takes at most `max(1, ceil(N / 20))` visits. A listing change
  updates at most six Subject keys and six distinct saved-target keys independently of demand.
  Current Subject checks use batches of at most 100 IDs.
- An opening holds up to 2,000 requests including reversible bookings. Admission reports a full
  cohort and never plans a truncated prefix. An elapsed, unbooked request leaves the live count.
  An admission that needs space or a supply revision can retire elapsed rows within this bound.
  Accounts are checked in batches of 100. Private responses normally read one request. Standby
  and organizer views inspect the cohort to account for held places and current eligibility.
- A solve examines at most 16 windows, six activities per window and 24 shared resources.
  [Overlap probes](overlaps.sql) seek at most one conflicting seat per account and window
  and [one activation](activations.sql) per resource and window. That gives at most 32,000
  seat probes and 400 activation probes across three statements including venue occupancy.
  The [planner](../../../../packages/openings/src/planner.ts) reports whether the selection is optimal.
- A round changes at most 2,000 participant rows in a set operation. Booking adds at most
  2,000 seat rows, 25 activation rows and one attempt. Resolution revisits that booking by
  indexed keys. A replay adds no seats. The single scheduling home and venue lock constrain
  write throughput. These bounds do not establish measured capacity.

[Native lifecycle cases](../../test/openings/lifecycle.test.ts) cover stale invitations, withdrawal,
private transfer, cancellation, overlapping attempts and replay. [Erasure discovery](../../test/access/erasure-discovery.test.ts)
exercises each account role with the real indexes.
