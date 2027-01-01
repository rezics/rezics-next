# Library and Collections

A reader can finish a print edition, lend one of their two copies and put the edition in a public list
twice with different notes. Clearing **Finished** changes one record. The loan, both Copies and both
placements survive. The reader can still find the edition in **Everything**.

For instructions, start with [your Library](../../products/personal/library.md),
[progress](../../products/personal/progress.md), [saved items](../../products/personal/saved.md)
or [Collections](../../products/personal/collections.md). For a change to the model, start with the
decision below.

[Portable resources and device bindings](../../architecture/library.md) connect the desktop
application with personal records and team projects. [Product guide](../../products/applications/library.md)

## Find a Library contract

| Decision | Owner and related contracts |
| --- | --- |
| How can people open the same project or game from different machines? | [Portable resources](../../products/applications/library.md), [local links](../../../apps/library/src/renderer/resources/README.md), [Web](../../../apps/web/src/library/README.md#resources) and [agent operations](../../../apps/library/resources.md) |
| How do I compare translations, keep a plan or reorder my reading queue? | [Books by work and Read next](reading-shelf.md) |
| What survives a change of state, edition identity or profile? | [Personal records and progress](records.md), [profile meaning](profile-consumers.md), [state history and recovery](entry-state-history.md) |
| How can I record or share my experience of a book? | [Reader reports and verified author declarations](reading-signals.md) |
| How do I pick a book, interpret warnings or compare previous choices? | [Pick a book](reading-choice.md), [books by work](reading-shelf.md), [reading reports](reading-report.md), [reading days](reading-days.md) |
| How do I read with others? | [Find a reading partner](reading-matches.md), [meet in a Realm](realm-clubs.md), [follow a chapter and take a challenge](reading-clubs.md) |
| How can I continue on another device? | [Reader positions and Audiobookshelf](reader-position.md), [Kobo through calibre](reader-position.md#kobo-through-calibre), [progress measures](progress-measures.md) |
| How can I keep a private recommendation without a catalogue match? | [Private Fic records](fic.md) |
| Which work, edition or platform does someone hold? | [Copies, condition and personal assets](copies.md), [loans](loans.md), [Inventory](../economy/inventory.md) |
| What puts a work in Everything, a status list or Liked? | [Built-in membership](collections.md#built-in-membership), [labels](labels.md), [device alerts](wish-alerts.md), [Liked](liked.md), [owner queries](owner-queries.md) |
| How do albums, series and mixed lists share membership? | [Collections as Subjects](collection-subjects.md), [official designations](collection-designation.md) |
| Can a list show the same item twice? | [Collections and occurrences](collections.md), [presentation and editing](collection-presentation.md), [dynamic membership](dynamic-collections.md), [Collection Source](collection-source.md) |
| How does a reader keep a question when a guide changes? | [Matching readings and reviewing the private copy](guide-adaptation.md) |
| Can a guest search inside a shared Collection? | [Search within one list](../search/sources.md#search-within-one-collection), [source selection](collection-source.md#scoped-subject-search-integration) and [guest acceptance](../../areas/search.capabilities.md#guest-collection-search) |
| What can someone else see? | [Record visibility and public statuses](visibility.md), [filtering and disclosure](collections.md#indexed-filtering-and-disclosure), [private follow counts](private-follow-counts.md) |
| How does a reader return to a page, retry a change or Undo it? | [Visits and actions](visits.md), [Continue](continue.md), [pins](pins.md), [bulk actions](bulk.md) |
| Which personal details and controls can a signed-in reader see on a result? | [Viewer facts and actions](viewer-facts.md), [personal score ordering](personal-score-order.md) |
| What counts as progress, a repeat or time spent? | [Progress measures](progress-measures.md), [episode checklist](episode-progress.md), [diary](consumption-diary.md), [statistics](consumption-statistics.md), [Footprints](footprint.md) |
| What can leave or enter the Library? | [Imports, exports and recovery](portability.md), [personal archive](export.md), [review and merge](archive-merge.md) |
| What must be hidden, retained, removed or measured? | [Lifecycle, identity and evidence](lifecycle.md), [deletion](../accounts/deletion.md), [area acceptance](../../areas/library.md#dependencies-and-acceptance) |

## Ownership and behavior contracts

The [Library area](../../areas/library.md) owns the outcomes. The [Kernel module](../../../services/kernel/src/library/README.md)
owns native algorithms, execution and implementation limits. [Web](../../../apps/web/src/library/README.md)
owns the shell, navigation, interaction patterns and visual review. Shared rules here apply across Types.
Definitions supply the differences between books, games and other works.

- Semantic owns Subject identity, released definitions and shared filter meaning. Search owns catalogue plans.
  [Filtered lists](../search/filtered-lists.md) defines the common query rules.
- Accounts owns Access, scopes and account lifecycle. Content owns reactions, Rating and publication sources.
  Kernel owns receipts and durable work.
- [Commerce](../../areas/commerce.md) owns the [purchase contract](../../../services/kernel/src/commerce/README.md).
  Buying an offer creates no Library fact. Saving, removing or restoring a record cannot grant protected use,
  charge a payment or reverse an entitlement.

[Release scope](../../products/scope.md) distinguishes the initial built-ins from saved dynamic queries and
personal list imports in the second scope. A mounted route or published client type alone cannot
establish release qualification.

The [Library design study](../../research/membership-and-ownership/personal-libraries.md) explains the common model.
Use the [capability inventory](../../areas/library.capabilities.md) for the scope of individual features.
