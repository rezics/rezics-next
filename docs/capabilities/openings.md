# When is it worth opening the doors?

A cinema can afford to open for two screenings on the same night even if neither would
pay for a shift on its own. A workshop with two studios and one technician faces the same
decision. [Openings](../products/guides/openings.md) connects demand to a particular version
of an activity, a place, a time and the resources needed to run it.

This is an account-gated product. See [release scope](../products/scope.md) and [acceptance](../areas/openings.md).

## One shift, two rooms

In the [midnight cinema example](../../apps/web/src/openings-studio/examples.ts), the first
show costs ¥5,100 and the second costs ¥2,500. Staffing and opening the building costs
¥3,000 for the shift. The host can also leave the building closed.

| Plan for December 11 | Seats | Offers | Total cost | Balance |
| --- | ---: | ---: | ---: | ---: |
| Keep the building closed | 0 | ¥0 | ¥0 | ¥0 |
| Room 1 at ¥120 | 60 | ¥7,200 | ¥8,100 | −¥900 |
| Room 2 at ¥80 | 50 | ¥4,000 | ¥5,500 | −¥1,500 |
| Open both rooms | 110 | ¥11,200 | ¥10,600 | +¥600 |
| Both rooms after six people in room 1 fail to confirm | 104 | ¥10,480 | ¥10,600 | −¥120 |

One more confirmed seat at ¥120 would close the last gap. An existing group could also
make a higher explicit offer before a new poll. A private ceiling, even one far above the
posted price, contributes nothing extra. A missing screening permission blocks the plan
at any price.

The [multi-date estimate](../../packages/openings/src/calendar.ts) asks a second question.
After filling one shift, what can the venue still run? It removes the assigned parties
and overlapping intervals, then plans again with the remaining demand. Adjacent shifts
can both run. The order can affect total revenue, so the studio labels this a proposal.
Only an individual live round can ask people to commit.

## What persists

| Record | Decision it owns | What can change independently |
| --- | --- | --- |
| [Catalogue Subject](../products/model.md) | Which work the activity refers to | Scheduled dates, rights and venue terms |
| [Private saved request](../../services/kernel/src/openings/standing/README.md) | Which version, region, budget, party and interval interest one person | Whether any operator has published a matching listing |
| Venue definition | Activities, rooms, costs, shared resources and possible shifts | The people asking, their replies and actual bookings |
| Venue request | One party's acceptable alternatives, per-seat terms and notice | Repeated polls and failed attempts |
| Round | Which dates were offered and which single bundle each party was asked to accept | Earlier answers and later rounds |
| Booking and seats | The agreed time, version, activations, allocation and each party's price | New prices, listings or polls |

A venue may publish with zero dates. A participant can specify a single interval, a month,
one boundary, or neither. A window must fit completely inside that interval. A party asking
for either room counts at most once. A party of three stays together. One account cannot hold
overlapping bookings, even with different hosts.

A venue defines one operating unit per shift. Its window cost covers opening the unit once.
An activity pays its own cost once. Shared resources carry a capacity, a fixed activation cost
and a readiness flag. Running two activities that require the same technician consumes the
sum of their required units and pays the activation once. Separate rooms can run together.
Two activities in one room cannot.

## From interest to a booking

1. **Collect.** A participant may review a match and move a saved request into one listing,
   or join a venue directly. No global demand count is published. The operator sees aggregate
   feasibility. Saving privately never joins a queue on someone's behalf.
2. **Ask about dates.** The [planner](../../packages/openings/README.md) compares combinations
   with waiting. With automatic scheduling enabled, a feasible plan with enough lead time for
   both reply periods starts a poll. An operator can also start one manually.
3. **Offer exact terms.** Recalculate with affirmative time replies only. Each invitation
   identifies one activity, version, venue, window, party size and unit price. A vacant place
   can go to an eligible standby who explicitly accepts the offer.
4. **Decide.** Recheck the accepted roster against current commitments, minimums, costs and
   resource limits. The operator must explicitly book. A failed automatic round releases its
   holds. A fresh request or supply revision can wake a waiting venue. A new round needs new
   answers.
5. **Resolve.** Cancellation restores the assigned demand. Fulfillment after the end consumes
   it. Both retain the original receipt. Further compatible requests can support later shifts.

[Site Inbox](../../apps/web/src/openings/README.md) carries private prompts and outcomes.
A prompt takes the reader to the current decision. The booking receipt remains tied to its
original round. A host may infer an offer when an aggregate covers just one party.

## Where the authority lives

[Kernel](../../services/kernel/src/openings/README.md) owns the ledger of requests, locks,
rounds, conflict checks, receipts and notifications. The [Web studio](../../apps/web/src/openings-studio/)
can simulate choices with invented groups. Only supply can enter an editable listing draft.
The [agent interface](../../apps/web/public/agents/skills/rezics-openings/SKILL.md) covers a narrower
participant journey. [Service boundaries](../architecture/services.md#opening-a-venue) describe
what may move independently.

A booking records an operational decision in REZICS. No money is held, charged or paid out.
The operator supplies costs and declares whether the required rights, materials and resources
are available. The system does not obtain a print, verify a licence, reserve an external venue
or issue an admission ticket.
