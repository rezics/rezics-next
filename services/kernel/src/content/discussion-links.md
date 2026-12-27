# Discussion links and independent triage

Two people report a missing paragraph on one model release. Open the newer report and follow
**Link discussion** to find the original in this Realm. Choose **Mark this discussion as a duplicate**
and check which title will be the original. Readers can still open and cite either report. They see
a direct **Duplicate of** destination on the newer one and a duplicate report under **Linked discussions**
on the original. For a similar symptom with a different cause choose **Link as related**.
A manager can remove the link from either end.

Keep the release attached to each opening. Filing uses [Realm choices](realm-discussions-contract.md)
on each report. For example, use one optional manager-controlled status with Open and Fixed.
A manager can set Fixed and return to the Open queue while the original still has its accepted
workaround. A moderator may separately [lock replies](boards-contract.md) on one report.
No link command changes classification, answers, discussion history, subscriptions or Inbox.

## Native contract

Under `/v1/realms/{realmId}`, read `discussionLinks/{threadId}` with the displayed
`openingRevisionId` and an optional `cursor`. The [private gate](../access/gates/README.md#admission)
is the same as for reading discussion classifications. The public counterpart
`publicDiscussionLinks/{threadId}` additionally requires the public directory to be open and the
Realm to be public. It has no management affordance. Keep any signed-in visitor on that read.
Neither route requires configured fields.

The [reader](discussion-links.ts) checks the edge and both live openings in one snapshot.
It uses [native Board disclosure](reads.ts) for the viewer, Realm, publication policy, Threads,
opening Posts and revisions. Reviews, unavailable or restricted openings, tombstones, drafts,
another Realm and Global never qualify. A missing source ends the read. An unavailable neighbor
contributes no identifier, title or link. The next read observes edits by Thread identity.
No cached title or revision travels with an edge.

`PUT discussionLinks/{threadId}` requires the private gate and current Realm management.
Provide `targetId`, `openingRevisionId`, `targetOpeningRevisionId` and `relation`.
`duplicateOf` points from this Thread to the selected original. `duplicate` points the opposite way.
`related` is symmetric. To withdraw, include the displayed `removeLinkId` as well.
The transaction rechecks governance and both disclosures before receipt replay. Repeat the
same command key after an uncertain result. A replay acknowledges the earlier change. Reread
for current state. A recreated edge gets a new identity, so an old removal cannot delete it.
A changed opening or conflicting pair requires a fresh decision.

## Cost

Each pair uses one Realm-home row and one unordered uniqueness key. Related pairs store the
smaller UUID first. A partial unique index allows one outgoing duplicate. Two indexed probes in
the serializable [insert](discussion-link-create.sql) prevent a duplicate becoming an original
and an original becoming a duplicate, including concurrent opposite changes. This rules out
chains and cycles without walking the graph or rewriting every report when a link changes.
There is one event per change. The event keeps both identities and direction without copying text.

A [window](discussion-link-page.sql) checks the canonical destination first, then other Threads
by ascending UUID. Seek at most five keys each on the source and target indexes before merging,
plus one canonical key. Check the source and at most four neighbors in one metadata batch.
The first read bounds later seeks with two descending [last-key probes](discussion-link-ceiling.sql).
The sealed cursor binds the audience, viewer, Realm, Thread, source opening, home epoch, upper
key and last examined neighbor. Four withheld neighbors can leave a blank first page.
Continue past them to reach the fifth. A stable set of n edges takes at most max(1, ceil(n/4))
reads. This is a live traversal. Restart to pick up insertions behind the cursor or a newly
chosen original. No read enumerates another Realm, loads document bodies or counts all links.

[Mounted cases](../../test/content/discussion-links-http.test.ts) cover both directions,
hidden openings, sparse continuation, independent decisions and an exact earlier reply citation.
Production latency and contention remain unmeasured.
