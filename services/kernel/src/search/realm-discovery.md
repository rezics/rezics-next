# Realm discovery adapter

`createRealmDiscoveryAdapter` binds the Community Realm discovery source to the mixed Search generation and
query. It indexes exact Realm keys and current Realm revision text with document identity
`discovery-v1:realm:<realm UUID>`. Each source page examines up to 100 keys in one partition. Its frontier
tracks the last examined key, including ineligible candidates. The generator re-reads page identities at the
current partition position before emitting versioned indexes or deletes.

Public query results use current anonymous Realm disclosure. The entry includes the Realm's active claimed
address when available. The returned identity stays the same after an address change. Private advice for the
exact reader uses current Realm viewer actions and Library follow observations. The final check reobserves both
before the response is admitted.

`source.dependencies()` forwards Community's exact Context, media, exposure and source-tuple readiness. A zero
census or empty native page supplies no independent coverage proof. Community owns the native witness, source
fences and source cost. Search owns generation ordering, index actions, current disclosure and finalization.
