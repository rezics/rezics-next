# Official designations

An official designation answers **who selected this list and for what purpose**.
For example, a verified artist can mark their own mixed playlist as their official series.
The label names that artist. A catalogue album selected by Global editors carries a Global
editorial label. Neither label asserts ownership of a track, verifies the individual entries
or changes who can read them.

## Who can issue one

| Target | Issuer | Required authority |
| --- | --- | --- |
| Public curated Collection | The curator’s publicly verified person or organization | The curator acting directly with `collection:read` and `collection:update` on that Collection |
| Visible catalogue Subject with a collection profile | Global editorial selection | `subject:read` on that Subject and `context:adopt` on Global |

The server derives the issuer. A delegated editor can revise a curated list without speaking
for its curator. A Global editor cannot use the catalogue operation to label a curated
`rezics:Collection`. Built-ins, dynamic queries, private and unlisted lists, hidden Subjects
and redirects have no designation endpoint result. Copying a list starts a new identity.

## Scope and freshness

One declaration covers one exact list revision. Choose `collection` for the list itself, or
`album`, `series` or `playlist` for a corresponding capability admitted by Definitions.
A music release with the album capability can also use `release`. A forward series or reading
list can designate its `order`. An inverse series changes through edits to the referenced
works, so its designation covers the series identity alone.

Readers see a claim only while the native target is public and readable, its revision matches,
and the issuer and purpose remain eligible. An edit to a curated occurrence advances the
Collection revision. For example, if an editor inserts a different recording, readers lose
the designation until the verified curator reviews the revised list. Withdrawal clears the
claim and advances its independent revision. Curator removal erases the association even if
the public list is retained.

## Read, set and withdraw

Use GET and PUT at `/v1/collections/:collectionId/designation` for curated lists under the
Collections gate, or `/v1/subjects/:id/designation` for catalogue lists. The [client](../../../packages/client/src/collection-designation.ts)
provides `readCollectionDesignation` and `putCollectionDesignation`. The Library agent topic
provides [the same operations](../../../apps/web/public/agents/skills/rezics-library/SKILL.md#review-an-official-designation).

1. GET the exact target. Display a non-null `designation` with its `issuer` and `purpose`
   only when `targetRevision` matches the displayed list. Use the viewer’s own response for
   `canManage` and the available `purposes`.
2. After review, PUT the returned `targetRevision` and `revision` plus the chosen `purpose`.
   A null `purpose` withdraws the claim. Keep a returned non-null `revision` even if no
   designation is visible. It prevents an old request from replacing a later withdrawal.
3. Use a fresh idempotency key for each change. After an uncertain response, retry only the
   identical input and key. A replay checks current authority and reads back the current list.
   On HTTP 412, reload and review both revisions before deciding whether to make a new change.

The [native HTTP scenarios](../../../services/kernel/test/library/collection-http.test.ts)
cover editorial selection, withdrawal, stale replay and denial of self-issued claims.
