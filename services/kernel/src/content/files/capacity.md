# Storage responsibility and calculation

Start from the [native owner's resource](README.md#ownership). Keep the raw measurement, physical
custody, contribution credit, quota charge and access rules separate. A contributor can act for a
studio. The represented account owns the studio's files. Neither the operator nor an agent chooses a
payer by setting a free-form owner ID on an upload.

## Display allowances

Each game work (`schema:VideoGame`) starts with **1,000,000,000 bytes**. A game listed as both a visual
novel and a tactical RPG uses one balance keyed by its Subject ID. Changing a genre leaves the balance
and any per-game override intact. Applications, releases and genre Concepts have no display allowance.
This is a ceiling on eligible material. Creating an entry allocates no storage and creates no balance.
The following initial purpose ceilings overlap within that total. Zero closes a limit to new growth.

| Purpose | Total bytes | Files | Maximum bytes each |
| --- | ---: | ---: | ---: |
| Cover | 50,000,000 | 16 | 10,000,000 |
| Screenshot | 200,000,000 | 64 | 20,000,000 |
| Trailer | 900,000,000 | 24 | 900,000,000 |
| Gameplay | 500,000,000 | 16 | 500,000,000 |

- [Image selection](../media-contract.md#wiki-images) charges a native image once across the two
  current public slots. Cover wins. References to remote objects consume no stored bytes.
- [Video review](../video/operations.md#choose-display-custody) binds a verified package to one
  current Global placement on explicit submission. The video work keeps its own identity, cuts and
  publications. Another citation cannot move or duplicate that charge. An ordinary Studio upload
  continues using the account's video policy. A separate pending budget starts at 4,000,000,000 bytes
  and eight files per submitting account. It always enforces both limits. New reservations also
  check retained physical bytes plus reservations against four times that byte limit.
- The display limits never admit arbitrary attachments, game builds, source trees, installers,
  masters, distribution archives or private saves. Use the corresponding native product workflow.
  Its own hard limits, review, access and retention still apply.
- A transaction debits the total and one purpose under the same locks as the native write.
  Insufficient room rejects that write with HTTP 413. Existing data survives a limit reduction.
  Withdrawal releases logical usage. Retained physical data stays visible to accounting.

With the member's `account:read` and Drive read or administration grant, call `subjectCapacity`
with `subjectId`. A visible unsupported entry returns `{"subject":null}`. An inaccessible or
redirected ID cannot supply a holder. An administrator can request `usage` and `resources` with
`scope: { ownerKind: "subject", ownerId }` for the current holder. These reads check visibility.
Per-resource detail includes the assigned `purpose` and omits private names. Subject usage has
separate `wiki` and `video` totals.
Use the returned `subject` for the shared ceiling and the four purpose balances.
In the [Drive workspace](../../../../../apps/web/src/drive/README.md), choose **Storage** and
select a Subject by name or open `/drive?view=storage&subject={id}`.

Read `subjectRules` for the type default. To apply a limit immediately, send `subjectPolicy` with
the type, a null or exact Subject ID, the whole settings object and one limit per purpose. For a type
default use the read revision for both `expectedRevision` and `expectedDefaultRevision`. For one
entry use its `revision` and `defaultRevision`. Send null settings on an entry to resume inheritance.
A stale decision returns 409. Review the changed values before retrying. The [native case](../../../test/content/subject-capacity.test.ts)
illustrates a changed default while an override is active.

## Account charges and public costs

Byte and file ceilings govern admission immediately. The calculation rule governs how many measured
bytes count against a ceiling. The initial rule charges the entire logical size to the owner. One
new resource pins its calculation at first measurement, including a reservation. Additional child
files in that resource share its rule. An empty project keeps its pinned revision and undo history
after withdrawal of the last file. Restoration applies the current quota to the pinned charge.
A transfer selects again using the recipient and the same resource identity. An explicit resource
rule follows that identity. A change of payer grants no access and never moves an object.

1. `chargeRule` takes a category and nullable account and resource IDs. Select a category default
   with both IDs null, one account with just its ID, or one existing resource with both IDs.
   The most specific rule wins. Use the opaque storage key from `resources` for a cloud save.
2. Review `settings`, `effective` and `inherited`. Send `chargePolicy` with the same selector, new settings
   or null to inherit, and the three observed values as `expectedRevision`,
   `expectedEffectiveRevision` and `expectedInheritedRevision`. Refresh on 409. A reset of the category
   selects the original full charge. Publishing a rule requires no inventory walk.
3. A rule may move [reviewed current releases or history](releases.md) to public distribution.
   Reviewed history can also move to the archive pool. Private content and proposed releases cannot
   enter either pool. For a non-versioned product both targets must be `owner` and both percentages
   must agree.
4. After removing sponsored bytes, multiply current and historical bytes by their respective integer
   percentages (0 through 100). Add the results and divide by 100, rounding up once per resource.
   Deduct `allowanceBytes` once from this amount, with a floor of zero. A discount leaves all
   measurements intact. File limits continue to apply. An upload reserves its full declared size
   until settlement.
5. To change existing resources, [preview, apply or undo](repricing.md) the affected scope. A new rule
   alone leaves their pinned revisions in place. Treat new releases, transfers, concurrent edits and
   changes of policy during a preview as new evidence.

For example, a studio stores 8 GB of current game builds, 3 GB of private assets and 5 GB of older
releases. Initially it uses 16 GB of account quota. With both builds reviewed, the following settings
charge 3 GB to the studio, 8 GB to distribution and 5 GB to the archive after repricing.

```json
{
  "currentPercent": 100,
  "historyPercent": 100,
  "allowanceBytes": 0,
  "releaseTarget": "distribution",
  "historyTarget": "archive"
}
```

Removing the last approval restores the corresponding owner's charge even above its limit. A separate
release or retention decision determines availability. The all-zero platform scope of `usage` reports
global `platformPools` as decimal byte strings. These striped counters already include every account's
public portion. Do not add them again when summing account measurements.

## Cost and change boundaries

Native adapters maintain one replaceable binding per source. They pass measurements and trusted
classification to [the accounting functions](../../../db/content/migrations/20261229204552_video_on_demand.sql).
The same settlement path updates resource, owner, public and display balances. Admission reads a fixed
number of keys, even on a large account. Writes sharing a quota serialize on that balance. Platform
costs use 128 stripes. The work to reprice a whole category grows with its resource count, in bounded
pages. No policy write opens every file or walks the object store.

Change limits, percentages, allowances and the destinations above through Drive administration.
A new supported type or a new way to classify content needs an authorized native adapter and contract.
A calculation that needs facts outside today's measurements needs those facts collected before it can
apply to existing resources. Keep old rule meanings stable when adding a new calculation.
