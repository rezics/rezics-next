# Library

Library owns private records, progress, physical Copies, follows and Collections. Start with the
[product contract](../../../../docs/capabilities/library/README.md) for what a person may do and the
[acceptance guide](../../../../docs/areas/library.capabilities.md) for the journeys to verify.
The [domain composition](composition.md) connects these decisions to native commands and reads.

For [guest Collection search](../../../../docs/capabilities/search/sources.md#search-within-one-collection)
compare [shared ranges](cost-collection-reads.md#shared-collection-ranges), the
[actual POST](../../../../docs/areas/search.capabilities.md#guest-collection-search) and
[the complete visit](../../../../docs/capabilities/search/filtered-list-cost.md#complete-collection-visits).

## Change a user journey

| When a person wants to… | Start here | Check before returning a result |
| --- | --- | --- |
| Find or edit a project, repository or launch target | [Portable resources](cost-personal.md#portable-resources), [Library ownership](../../../../docs/architecture/library.md) | Use the signed-in account and current scope. Follow empty pages with a continuation. Keep machine bindings on the device. |
| Change a record, label or score | [Entry identity and Undo](entry-retention.md), [viewer facts](visibility.md) | Match the current account, exact incarnation, release and audience. A private record alone contributes no public signal. |
| Describe a book or edition | [Reading feedback](../../../../docs/capabilities/library/reading-signals.md), [bounded totals](cost-progress.md#reading-feedback) | Keep the owner answer private by default and recheck author authority at disclosure. |
| Keep a Fic recommendation | [Private versions](../../../../docs/capabilities/library/fic.md), [page and write costs](cost-progress.md#private-fic-records) | Scope every operation to the reader and resolve a referenced Post through Content on each visit. |
| Continue a book or record progress | [Hosted reading and sessions](hosted-reading.md) | Preserve the checkpoint and its independent access checks. Keep published logs separate. |
| Find newly completed readings | [Private completion pages](../../../../docs/capabilities/library/records.md#newly-completed-readings), [bounded costs](cost-progress.md#newly-completed-readings) | Order live transitions across entries and sessions. Recheck each page under its original bounds. |
| Browse a shelf | [Shelf reads](shelf-contract.md), [ordering and FULL rows](shelf-ordering.md) | Use a complete generation and the current owner. Recheck enriched rows before serialization. |
| Record a Copy, loan or import | [Copy operations](cost-personal.md#private-physical-copy-loans), [import recovery](imports.md) | Check the accepting profile, exact source, loan or disposition guard and receipt. |
| Follow someone or inspect an audience | [Visibility](visibility.md), [Following](cost-follows.md) | Separate private follow relationships, target disclosure and explicit publication. |
| Edit a curated Collection | [Sources and order](collections.md), [mutations](collection-mutation.md) | Use the exact occurrence, revision and placement. Repeated Subjects are valid. |
| Open Everything, a state view or Liked | [Built-ins](builtins.md), [identity](identity.md) | Keep Content reactions, owner facts, exact pins and current identity evidence distinct. |
| Filter or edit many items | [Owner queries](owner-queries.md), [bulk commands](bulk-contract.md) | Bind the admitted selection through confirmation. A browser page cannot identify all matches. |
| Publish or discover a Collection | [Selected and whole-query publication](publication.md), [public discovery](discovery.md) | Activate only complete output. A listing or sitemap hint cannot grant access. |
| Remove data or undo a change | [Record policy](deletion.md), [retention work](retention.md) | Separate ordinary retention from terminal account deletion. Verify each shared store before acknowledgement. |

## Trace the native dependencies

- Use [composition and query plans](composition.md) for public entries, constructor identity, native bindings and missing producers.
- Follow [owner write ordering](owner-write-sequence.md) and [fact invalidation](owner-fact-version.md) when changing state. Include the [shelf projection](shelf-storage.md) and [maintenance runner](shelf-maintenance-ops-contract.md).
- For prepared reads, trace [bindings](preparation-bindings.md), [Types](type-preparation-contract.md) and [Members](members-preparation-contract.md). Distinguish unavailable evidence from a complete empty result.
- For shared data, check [public output](native-public-output-contract.md), [listing freshness](listing-freshness-contract.md), [retention inventory](retention-inventory.md) and [terminal participation](erasure-participant.md).

## Cost

Use the [performance contract](performance-contract.md) for notation, shared ceilings and evidence.
Choose the operation below, then include its command, authorization, retry and caller work.

| Operation | Derivations and evidence |
| --- | --- |
| Private records | [Entry lifecycle](cost-entries.md), [labels](cost-labels.md), [shelf pages and counters](shelf-contract.md#cost) |
| Reading and ownership | [Progress and logs](cost-progress.md), [physical Copies](cost-copies.md), [loans, personal operations and rebuilds](cost-personal.md) |
| Following | [Commands, pages and counts](cost-follows.md), [target composition](cost-follow-composition.md) |
| Collections | [Writes and order repair](cost-mutations.md), [reads and presentation](cost-collection-reads.md), [identity and directory](cost-identity.md) |
| Filters and bulk | [Preparation and bulk operations](cost-preparation.md), [saved rules](cost-saved-query-evaluation.md), [Source custody](cost-source-custody.md) |
| Publishing | [Selection and publication](cost-publication.md), [snapshots and pins](cost-snapshots.md), [listing and sitemap](cost-discovery.md) |

[`test/library/readme.test.ts`](../../test/library/readme.test.ts) checks this index and resolves named
growth checks in the linked cost guides. A resolved test title only establishes where to look for evidence.
