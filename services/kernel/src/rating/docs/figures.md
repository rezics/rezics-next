# Aggregate votes and publish a figure

[Kernel Rating](../README.md)

[Aggregate reads](../aggregate-read.ts) expose one population at a time. [Publication](../public-figure.ts) produces a separate display value and a score only when the prior is active. See [HTTP disclosure](votes.md#http).

## Aggregates

An aggregate is kept per (question, population, target) as additive components: count, sum and a histogram over the
scale's units. Means, Bayesian scores and roll-ups are computed from components and never stored as inputs. The
standard question also publishes a separate current figure projection for search and display.

- A vote, change or clear updates the Global aggregate and the aggregate of each Realm whose population includes the
  voter, asynchronously and idempotently, by subtracting the previous value and adding the new one. The number of
  Realms a person's votes count in is capped, which bounds the work of one vote.
- An operator transfer moves an account's votes to its new controller's count through a paged recount.
- Joining a Realm adds the member's existing votes to that Realm's aggregates; leaving or a ban removes them. This
  runs as a resumable paged job; each page touches a bounded number of votes, and affected aggregates report that
  they are updating until it finishes.
- Every aggregate declares its freshness. A takedown or erasure of a vote, an account or a target reaches the
  aggregates within the declared bound.
- Hot targets keep sharded components that are summed on read.
- Imported scores (Bangumi, VNDB and other sources) are source statistics, kept and shown separately with their
  source. They are never merged into a native aggregate, and no native votes are invented from them.

Different questions, scales or grains are never combined. Episode ratings do not feed a series score; release
ratings do not feed a work score. A roll-up over members (for example a series over its works) is a named metric
with its formula, member count and coverage, and is shown only when it covers at least half its members.

## Bounded scale delivery

Native delivery accepts integer units from 0 through 4096, at most 4097 histogram bins, and exact
signed-BIGINT component arithmetic; Realm authoring and custom ranking remain on their current 0–20 contracts.

The durable vote event keeps its existing type, fields, source position and receipt identity; units remain an integer
or null, now bounded to 0..4096. Existing 0..20 event envelopes remain valid. Before target work, the worker reads the
exact question scale at its encoded home and checks every incoming unit against that question's minimum, maximum and
step. Supported scales have integer bounds with 0 <= minimum <= maximum <= 4096, a positive integer step that divides
the range, and no more than 4097 bins. Stored units and aggregate means remain in the question's original units.
Different questions keep separate revisions, scales, grains and populations; no scale conversion, mixed histogram,
shared prior or public custom-question figure is produced. Review citations preserve the original question, vote
revision and units, and accept only the author's current vote when its units match that question's exact scale.

The target transaction reads the voter’s existing population row by primary key before each change.
An edit or clear can arrive before the controller transfer page. Read the winners for the retained and
incoming keys in key order, apply the vote once, then update both winners and their population totals
in the same order. A removal only affects the retained key. A retry or an older transfer with no row
change contributes no delta. The [transfer interleavings](../../../test/rating/population-total-home.test.ts)
compare the result with the winning rows and the published display threshold.

A target command page contains at most 100 changes. Each change updates one aggregate-component histogram, or two
when a controller re-key moves winners. With at most 4097 bins, that bounds a page at 200 component-histogram
updates, and at most two histogram working arrays are live for one re-key. Aggregate reads sum at most 16 components,
costing at most 16 times the question's bin count. Signed population-total pages keep the existing limit of 200
question/shard deltas; each count delta is bounded by 200 and each stored-unit sum delta by 819,200. Component totals
are checked against PostgreSQL bigint limits before update. An invalid retained scale or off-step retained unit fails
delivery and keeps its durable obligation; it is never skipped or partially applied. The population-total receipt and
source identities and delivery order are unchanged.

`readAggregate` reads the question scale at the question's encoded home, population freshness at the population
home, and at most sixteen component shards at the target home, in three separate statements. Each home is bound
through the ordinary partition reader, so a missing or moved home is unavailable rather than an empty aggregate.
The default `/ratings` route uses `readAggregateFigure` through this reader; its thresholds and stored-unit mean
and histogram stay the same. An unknown question returns null without reading the population or target. A known
question with no components returns zero count, sum and a zero histogram sized by that question's scale.

For a pool caller, each home uses its own read-only repeatable-read observation and releases its connection before
the next checkout, including before the target read. A caller-owned `PoolClient` (or query-only snapshot client)
keeps its transaction lifetime: the reader binds each logical home separately on that physical database snapshot,
without nested checkout or transaction control, as supported by the shared read composition. Callers that need a
physical database snapshot supply the existing read executor's client; no atomic snapshot across databases is
promised. The reader never joins foreign tables into the target statement.

`appliedAt` is the latest applied time among the observed target shards, or null without components. `updating`
reports whether a population job was pending at the separate population observation; it is false without a pending
row. A job may start or finish between these observations. These fields describe those observations, not an atomic
membership-and-components snapshot or a guarantee that every asynchronous vote has been applied. Count, sum and
histogram components are decoded and added exactly as BigInts before the existing figure conversion.

## Counted population-total delivery

`applyRatingChanges` keeps its completion contract: successful return includes visible population totals. It first
captures each distinct immutable question scale in a separate anchored question-home repeatable-read observation,
releasing all those connections before target checkout. It groups changes by target partition in commands of at
most 100 changes. A target command touches only local counted votes, aggregate components, pending figures and
population-total delivery state. It captures the actual before/after counted winners, including both counting-key
shards on rekey, rather than raw vote units or a presumed one-voter increment.

Each target command atomically commits its components, immutable signed count/sum deltas, a target-local pending
obligation, and `com.rezics.rating.population-total.delivery.v1` through the native history/outbox contract. A
monotonic serial identifies each (source partition, population) stream. One event contains at most 200 distinct
question/shard deltas; a source page produces at most 100 deliveries plus its unchanged `aggregate.applied.v1`
event. Counts and sums remain exact BigInts. The sixteen private-key-selected total shards are unchanged.

The default rating work module registers `rating_population_total` with the existing effects registry and relay.
Its admission hook inserts an immutable destination inbox item using only the supplied short transaction, released
before enqueue. Foreground completion uses that same admission and population-home receipt implementation after
the target command releases. There is no extra worker or queue. An exact population-home command locks the stream
frontier, requires the next serial, updates the affected shards, marks the inbox applied and emits a durable received
continuation atomically. A separate source-home command acknowledges that exact obligation and emits the existing
aggregate-applied event to wake figure work. Duplicate receipt and acknowledgment are idempotent point operations.
The native relay also retains the ordinary history-event consumer custody until its effect finishes.

Reordered items remain in the inbox without advancing the frontier. A received continuation probes exactly one
successor and emits the next continuation on commit; an item admitted later can apply through its own effect. An
earlier contribution is never discarded because a newer serial arrived. Receipt and totals roll back together on
failure, including negative-shard constraint failures; totals are never clamped. Two source streams updating the
same shard use additive locked PostgreSQL updates, so neither replaces the other's contribution. A source crash
before delivery retains its outbox and pending obligation; a destination crash before acknowledgment retains its
applied receipt and continuation. Retrying a vote also drains previously committed obligations instead of attempting
to reconstruct their old deltas. Foreground completion selects only the caller's populations in batches of 100,
reading pending source obligations in pages of 100. It includes their necessary ordered predecessors; unrelated
population backlogs do not extend that call. Figure draining completes its source partition's pending pages before
publication. Total recovery work grows with pending page count; each individual effect replay performs fixed keyed
work without a receipt-history scan.

Installation retains every nonzero total as the cutover baseline. Use the ordinary worker revision rollout:
retire the old handlers, apply the migration, then start the new default work module to recover interrupted work.
Do not continue old handlers through their retry budget against the new fence. The migration locks the total
relation while installing an always-enabled writer fence. All old committed total writes precede that barrier;
any residual old transaction that reaches a changed total after it fails and rolls back its entire source command. New population-home commands set a
transaction-local writer marker. Prior-check-only updates remain permitted. Already applied old vote/segment
history is idempotent against its existing counted votes and emits no new delta; unapplied history goes through
the shared new writer. Legacy aggregate-applied history only wakes drains and never adds totals. New serials
start at one; no per-target baseline initialization, cross-home join, full scan or manager installation step is
needed. A missing predecessor is a gap, never a zero contribution.

Outstanding delivery is represented by source pending rows and their exact partition-local pending count and
generation. Figure preparation requires no outstanding delivery, then checks destination prior epochs and captures
priors in released population-home snapshots. The subject command rechecks that local generation and pending count;
a concurrent capture or acknowledgment invalidates the preparation and leaves figure marks pending. This prevents
an early target aggregate event from permanently publishing against its own undelivered totals. It does not promise
an atomic snapshot across source targets or populations. Population membership-job `pendingJobs` and aggregate-reader
`updating` retain their existing meaning; they do not claim to expose this delivery backlog. The existing declared
freshness bound still applies, including erasure and takedown. Recovery uses the installed runner's admission and
retry schedule; this protocol adds no stronger wall-clock latency guarantee.

## Public figure

A public figure is stored for each (standard question, population, subject) in the subject's anchor partition. It
contains the count and a display-scale mean rounded to four decimal places from the grain threshold (5 votes for work
or release, 10 for episode or character). Below threshold only count is published. Realm-defined questions have no
public figure.

Counted totals per (question, population) keep additive count and sum in sixteen population-home shards, delivered
through the durable protocol above. For the standard question, the serial figure drain checks those totals. The first prior epoch
starts at 50 counted votes. A later epoch starts when the total reaches twice or falls to half its count at the
current epoch's start. Each epoch freezes its display-scale mean `m` and grain threshold `C`. Falling below 50 ends
the active epoch. A figure's Bayesian score is `(C*m + sum)/(C + count)` when its own count reaches `C` and the
population has an active prior epoch; otherwise the score is null. Figure events and reads always carry the frozen
epoch mean, count and epoch number. An epoch start or end republishes every currently rated subject through durable,
resumable pages of at most 500 figures.

`population_prior_epoch` is the sole population-prior authority. Before a publication page, the drain selects at
most 500 exact pending figure keys in a subject-home read. It then reads each distinct (population route, question,
population) prior in that population home's own anchored repeatable-read snapshot, releasing every source connection
before any subject command. Republish marking captures its prior the same way. Each existing subject command
materializes `subject_home_prior_input`, keyed by subject partition and exact population route/question/population,
and uses only that local input, local components and question configuration. No subject transaction reads the
population authority. Absent, inactive and active inputs retain their exact generation, epoch and frozen `m`/`C`.
Only a strictly newer generation replaces a local input; equal or delayed older deliveries cannot change its values.
Publication requires the local generation to satisfy both the published floor and any pending generation, and labels
its values with exactly that generation. A stale capture leaves an unsatisfied mark pending. Epoch changes keep their
existing durable republish cursor and work events, so concurrent changes converge without locks across homes.

Aggregate applies mark affected figures pending with the anchor-partition position. A serial drain reads at most 16
shards per pending figure and publishes at most one changed-figure event per figure in each page of at most 500. A
published figure's revision increases for every changed snapshot; the event carries the same current fields returned
by the internal reads.

`readPublicFigures(client, { partition, questionId, populationId, subjectIds })` reads at most 256 current figures
with one statement. `pagePublicFigures(client, { partition, questionId, populationId, after, limit })` reads at most
500 current figures in subject order with one statement. The page directly constrains the equality prefix
`(partition_no, question_id, population_id)` and strict `subject_id > after` cursor beneath its ordered limit,
using `public_figure_population_subject_idx` and its `revision > 0` predicate. A null cursor starts before all
valid subject IDs. The batch retains exact full-key seeks for the requested IDs. Both reads retain the published
values, including numeric zero, revision, as-of time and position, while a newer publication is pending.
`publicFigureState(figure, grain, pending)` computes the shared consumer state from the published count and the
figure's pending mark: `ready` at the grain threshold, otherwise `updating` when pending and `insufficient_data`
when not. A ready figure remains ready during an apply and retains its last published numbers. No published row
means count zero; a pending, unpublished row reports `updating`.
`readPublicFigureViews(client, subjectIds)` reads the standard question and Global population for up to 256
subjects across partitions in one statement. The question scale, published fields and pending marks share that
statement's snapshot. A caller composing figures with other statements can supply its existing snapshot.
`observePublicFigureViews(pool, subjectIds, deadline)` owns one bounded standalone observation using the same
statement, including for a subject's public figure. Empty standalone calls use no connection. Every requested
subject receives a view when the question exists, including unpublished or absent rows. Realm populations,
votes and shard totals stay outside this read.

The search adapter `createPublicRatingSource` reads standard-question Global figures in batches of at most 256 anchored subjects.

## Thresholds and privacy

A mean is published from 5 votes on a work or release and from 10 on a finer grain (episode, character
appearance). Below that, only the count and how many more votes reveal the score are shown. A population below the
threshold also hides its histogram, so a small Realm never reveals its members' individual votes. Ranked lists use a
Bayesian weighted score whose prior comes from the same question and population, from at least 50 votes.

Aggregates of a readable subject are public facts. Anyone who can read the subject can read its Global figure; a Realm's
figure follows that Realm's read visibility. Each rating counts anonymously in the
aggregates of the populations they belong to: an aggregate at or above the threshold reveals no individual vote, and a
person who does not want to be counted clears the vote. Votes of suspended or banned accounts, and of members a Realm
has removed, leave the affected aggregates.

## Display

Every score is shown with its population and its count ("8.4 · 1,203 ratings on REZICS", "8.9 · 64 ratings in
Realm Name"). The rules are the same on every surface:

- **Headline.** The general site shows the Global population to anyone who can read the subject, including anonymous
  readers. A Realm-routed page or Zone shows that Realm's population and says so in one line, with Global next to it.
- **Several Realms.** The population picker pages through readable populations that rated the target. Anonymous
  readers see the headline and readable populations through the picker; there is no "viewer's Realms" list. Figures
  from different populations are never averaged, blended into a personal number, or substituted for one another when
  one is missing.
- **Cards.** A subject card (search, shelves, feeds) shows the headline population's figure for the site it is on,
  with a population mark whenever it is not Global.
- **Question.** The standard question is the default everywhere. A Realm's own questions are listed by name; the
  page never picks "the first" question of an unordered or partially read list.
- **Writing.** The score control writes the viewer's one vote for the question shown. It is the same control on the
  general site, on a Realm page and in a Zone.
- **No data.** With no votes, nothing is drawn: never a zero, never an empty histogram. Below the threshold, the
  count and "n more ratings to show a score".
- **Own vote.** The viewer's own rating is shown once, as theirs, and is the same value in every population.
- **Imported scores** appear after the native figures, labelled with their source and their own scale.
- **Search and sort.** Rating facets and rating sort use the Global population and the standard question, unless the
  search runs inside a Realm-routed site, which uses that Realm's population and says so. A query parameter never
  selects a population implicitly.

## Question and public-figure presentation

The subject headline and its structured metadata use the existing `/figure` PublicFigure; Search renders the
`figure` supplied on each hit without a second read. Display the published mean with Global, its count and its
0–10 display units. The separately explained Bayesian score determines rating order; it is never substituted for
the mean. A null mean is unknown, a published zero mean is valid, and a zero count draws no numeric figure.
Below threshold, show only count and the publication requirement. Pending publication is labelled, while an
already ready producer snapshot retains its published numbers. Native publication happens after processing, so a
successful private vote write does not claim the public figure has changed.

Load the standard question by its exact id for its label, revision, grain and stored scale. The standard question's
stored bounds map to the documented 0–10 display domain; its stored `displayStep` determines valid input steps.
Controls and server-side input validation use the returned bounds and step rather than hardcoded stored units.
Zero is a vote and clear is a separate DELETE. The own-vote read stays private and session-bound.
`/ratings` supplies distribution and labelled Realm details, never the headline or metadata value. Imported
statistics follow native figures with their independent source, scale, count, as-of date, licence and attribution;
they never supply or alter the native mean, vote count or ordering score.
