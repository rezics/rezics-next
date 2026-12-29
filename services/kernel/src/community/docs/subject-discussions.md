# Find discussions about a Subject

[Kernel Community](../README.md)

[Realm selection](../subject-community-realms.ts) starts from adoption of an exact Subject. For the public discussion ranking see [discovery](discovery.md).

## Related Realms and Subject discussion sources

The Subject Discussion directory presents currently readable Realms that have adopted the exact Subject. It seeks
the existing inverse publication candidates at the Subject home by `(route, subject_id, realm_id)` and merges any
explicitly configured Realm identities. These sources supply only potential identity keys. Every returned title and flag relies on the Realm's native read and the
current adopted publication of that exact Subject. Withdrawal, removal, a protected Realm ban and current Subject
concealment retire their content from the next read. The directory continues from an encrypted viewer-, Subject-,
limit- and epoch-bound key and may return a sparse page. An unpublished candidate or tombstone contributes no
Realm metadata. Existing publication projection supplies cross-home discovery coverage.

One revision at the Subject home records up to four Realm-wide discussion sources and an independent optional
official Realm designation for that Subject. Editors with current Global `context:adopt` can change the settings
through `PUT /v1/subjects/:id/community-realms/config`. Writes check the exact Subject and every newly configured
Realm's current adoption and read authority. Each command carries the observed settings revision and an idempotency
key. A stale revision refuses instead of replacing concurrent work. Editorial steering supplies the official
designation, so adopting a Subject in a Realm never creates an official designation or a feed opt-in by itself.
An official Realm need not be a discussion source. Use a Realm-wide source where the Realm is dedicated to this
Subject. A Realm with several topics contributes directly attached posts through ordinary Content indexing.

The public `GET /v1/subjects/:id/community-realms` returns a page of Realm identities, titles, an optional
confirmed address and both editorial flags. A Works comparison uses the address to distinguish same-name
communities. Only an active claim observed for the same subsequently authorized head can accompany a title.
Management reads return the current settings revision and disclose only currently admitted configured
identity keys, with an explicit withheld state for any other slots. Content's feed reads the dedicated sources
from the exact settings row and checks current native adoption and Realm disclosure for each selected source.
Content retains the current publication-place, inherited audience and item-level disclosure checks for feed cards.

To check an exact publication place, supply `realmId` without a cursor. The directory checks that one
Realm directly and returns at most one row with no continuation. This skips the candidate seek and
uses the same adoption, Realm, Subject and settings checks as the list. A concealed or withdrawn
adoption contributes no row. Only `includeInFeed` establishes a dedicated source for a
[Subject return](../../../../../docs/capabilities/catalogue/community.md#ask-and-return).

**Cost.** Directory defaults to six and accepts at most ten returned Realms. One route-prefixed seek reads at most
`2 × limit + 1` candidate keys. The first `2 × limit` keys share one head batch and at most one active address
batch before admission. Admission checks run at most four at a time. Each observed key uses one ordinary
adoption read. Realm eligibility checks the viewer and any ban in the snapshot and again after release. The title
comes from that second check. The publication and Realm head must still match the original container binding.
A dedicated source read seeks the one settings row, observes at most four Realm adoptions, and rechecks the
Subject and settings revision. It does not enumerate Realm inventory or infer a publication relation from a
native role. The mounted regression covers unauthorized writes, distinct activation and official flags, protected sources, exact retry,
stale revision and relationship withdrawal. The [Character journey](../../../test/community/character-reuse-http.test.ts)
checks the same cited Subject before adoption, with two independent Realms and after withdrawal.
The [source withdrawal case](../../../test/community/character-reuse-source-http.test.ts) checks that a retracted
source disappears even with projection workers paused. The [growth check](../../../test/community/growth-character-reuse.test.ts)
holds the Character, first linked work and first Realm fixed as communities, inbound references, revisions,
discussion posts and reaction slots grow independently. The [concurrent editing test](../../../test/community/character-edit-race-http.test.ts)
races two reviewed selections against the same Global head while guests read Global and inherited facts and the
Realm owner reads a local selection. It repeats the same decisions with 4,096 more publications and references,
counts every scheduled read and verifies the public facts after both the winner and the independent recovery.
The default case schedules 24 offers at 25 ms intervals. Set `REZICS_CHARACTER_READERSHIP=1` on its managed
Kernel check to schedule 360 offers at 10 ms intervals with equal shares for the three readings and 12 reader
permits. In that diagnostic the two writers start one third of the way through the schedule. The receipt
separates dispatch delay, completed service time, elapsed wall time, reader permit occupancy and process CPU.
Process CPU covers the test and mounted application. PostgreSQL and worker CPU remain outside that number.
The provisional 100 ms diagnostic budget is separate from public network qualification.

The growth check measures the mounted `POST /v1/pages:read` alongside current Subject detail, the first
admitted Realm and one inbound credit. Each axis adds 64, 512 and 4,096 rows after the same leading keys.
Within that axis the selected facts, language and requested window stay fixed. Completed axes stay at 4,096.
Requests, response bytes, SQL calls and examined rows must remain bounded independently of unrelated inventory.
Index blocks may grow logarithmically. The first repetition identifies the largest physical reads, including any
sequential scans at small populations.

The conflict diagnostic reports exact Character and other revision counts, publications, incoming links, events
and unresolved Realm provenance witnesses on both sides of an edit. It checks the two user projection cursors,
failed workflows and pending user work separately from scheduled maintenance. The extra Realm rows share the
Character partition by default. Repeat with `REZICS_CHARACTER_REALMS=adjacent` to put their ownership on one
different partition while retaining the same link destination and inventory. Compare the pending witnesses,
actual retries and command phases before attributing a slowdown to shared editing.
