# Realm discovery adapter

`createRealmDiscoveryAdapter` binds the Community Realm discovery source to the mixed Search generation and
query. It indexes only listed Realm keys and their current, publicly disclosable text with document identity
`discovery-v1:realm:<realm UUID>`. Each source page examines up to 100 keys in one partition. Its frontier
tracks the last examined key, including ineligible candidates. The generator re-reads page identities at the
current partition position before emitting versioned indexes or deletes.

Results use the current [Community introduction](../community/docs/discovery.md#preview-a-realm), including
the active address when available. A listed protected Realm contributes its title and explicit public
description. Every Realm presentation carries the current `visibility` and `joinPolicy` independently of
viewer actions. A protected result exposes no ordinary summary, image or viewer actions. The `preview` entry links to the
introduction by address or ID. Only public Realm hits request current viewer actions and Library follow
observations. The final check repeats the owner and follow observations before response admission.

`source.dependencies()` forwards Community's exact Context, media, exposure and source-tuple readiness. A zero
census or empty native page supplies no independent coverage proof. Community owns the native witness, source
fences and source cost. Search owns generation ordering, index actions, current disclosure and finalization.
