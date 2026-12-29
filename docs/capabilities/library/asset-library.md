# Manage personal and organization assets

Start in [Library](copies.md#personal-asset-library) at `/{locale}/library?assets=1`.
Use the ordinary shelf for saved Catalogue Subjects, wishes, labels and Copies. Open a Subject
to see the reviews, ratings and questions about that exact asset or release. Use the shop view to
check the buyer's current licenses and the [Wallet](../economy/asset-shop.md) to review the final price.

Use **Personal and organization assets** for restricted material and coordinated access in
development. Leave the organization field blank for a personal workspace or find an organization
by its handle or exact account reference. Search titles, types, versions and tags, or choose an exact project. Switch scopes
by submitting a fresh search. Opening one scope never imports another person's data.

| Question | Where to look |
| --- | --- |
| Which work, release or file is this? | [Catalogue](../../../packages/definitions/docs/software.md#creative-assets-and-packages) |
| Do I want it, have a copy or keep it on a list? | [Library](README.md) |
| Which issued copies or quantities can this account dispose of? | [Inventory](../economy/inventory.md), including reservations and sale restrictions |
| May the buyer obtain the file from the seller? | [Commerce](../economy/commerce.md) and current order or subscription terms |
| Where are my local files and which exact copies changed? | [Local index](../../../packages/distribution/LOCAL.md) |
| What does our team keep private and who has a seat? | The private workspace below |
| What did a particular project actually use? | [Project snapshot](../../../packages/distribution/PROJECT.md) and pinned files |

## Try a private team

From the checkout root, use the development database tooling described in the
[shop example](../economy/asset-shop.md#run-a-self-contained-example). Choose a new output path.

```sh
mkdir -p .temp
cd services/kernel
NODE_ENV=development bun scripts/library-workspace.ts --demo --output ../../.temp/team.json
```

Supply `--catalogue "$REPORT"` to include a [reviewed intake](../../../packages/distribution/INTAKE.md).
The command uses a disposable database with synthetic members and no external accounts. It records
a private reference, uploads a small file and assigns one seat on one project. The member can
download those bytes without seeing internal notes or the other project. The report records how
the assignment ends when the member leaves, including the result after rejoining.

## Enable a development workspace

The routes are disabled until a development host sets `KERNEL_TEST_LIBRARY_WORKSPACE_NODE` to
the local partition owner, for example `b` on the example fixture. Use a migrated Kernel database.
Keep the Global, participant and owner homes on this active node. Configure the normal local Auth
and Web stack with the mounted operation catalogue, enable personal Library access for each reader
and refresh the session. A shop is optional. Linking purchases requires the owner's matching
[development shop](../economy/asset-shop.md#configure-a-private-development-shop) on the same node.

| Account scope | What it enables |
| --- | --- |
| `asset_workspace:read` | Search records, inspect a private Catalogue and see admitted assignments |
| `asset_workspace:write` | Change a record, assignment or editor permission within the current role |
| `asset_workspace:upload` | Supply internal file chunks |
| `asset_workspace:download` | Retrieve admitted internal file chunks |
| `asset_shop:read` | Also required for an owner to link or confirm a settled shop order |

Every operation checks the authenticated account and `gate:personal_library`. The target workspace
also checks its own active account and current membership in the database transaction. An organization
ID alone supplies no authority. Use a current member's account to work with an organization. A
delegated caller can use the same scoped reads, file access and metadata edits as its principal.
Only a direct owner can add or remove a release, manage editors, assign seats or upload.

## Add and organize material

Choose the type of evidence for each immutable release.

- **Internal** stores file pins and permits uploads for material the owner may share privately.
  The owner supplies the usage terms and seat limit. The Web form handles one file up to 32 MiB.
  The [agent commands](../../../examples/assets/WORKSPACE.md) handle up to 16 files of 64 MiB each and
  resume from the last contiguous chunk. Only a complete, digest-verified file is available.
- **Reference** stores metadata, optional external file pins, terms and an owner-declared limit.
  Keep the original source and permission evidence. This entry has no hosted download.
- **Purchase** lets an owner browse settled shop orders by title, version, date and seat count,
  or look up an exact order. The workspace requests `view=licenses` for its current owner. It uses
  the same purchase admission and delivery rules as linking. Pages can be empty after filtering,
  so follow the returned cursor to see earlier orders. Linking rechecks the chosen order. The owner must have
  current purchase and Economy admission. Commerce supplies the title, product, release, terms,
  seats and file pins. Linking cannot transfer a personal order to a studio. An organization can
  assign seats on a current commercial multi-seat order. Commercial file delivery stays with
  Commerce. A workspace seat alone never authorizes it. Subscription periods and claims remain
  separate in Wallet.

The optional Global Subject and target IDs are private references. A private Catalogue contains
up to 512 locally identified Subject drafts and 256 KiB of JSON, checked against the bundled
Definitions release and each other's target types. The workspace keeps the graph separate from
public search and never follows file locations. Expand the Catalogue to search names, types, IDs
and statements inside it. Review labels, terms, project names and file references before sharing.
A reference or a draft cannot establish authorship or commercial permission.

An owner or editor can change tags, project names and notes. A change to content, rights or version
requires another record. Keep project names stable while assignments refer to them. Use a Project
snapshot to record an exact dependency selection. A workspace project name scopes an assignment and
organizes releases. It never proves use in a build.

## Team roles and seat limits

| Role | Visibility and actions |
| --- | --- |
| Organization owner | Manages the whole workspace and its members' assignments |
| Editor | Reads workspace assets and notes and edits organization metadata |
| Member | Sees only assigned releases, their terms, files, tags, draft graph and their assigned project |

An owner grants editor status to a current member. Assign a seat to one member on one named project,
optionally with an exclusive expiry instant. Reassigning the same member moves that seat. Owners
and editors also need a seat to download internal team material. Each chunk checks the current
entry revision and access. Removing membership or letting the assignment expire releases capacity.
A new membership needs a new assignment and editor grant. Revocation prevents further reads and
cannot recall existing copies. Remove assigned seats before dropping a project from an entry.

This development store allows 4,096 releases and 4 GiB of declared internal content per owner,
64 editor assignments and up to 256 active assignments on one record within its declared limit.
Each request returns at most twelve entries. A record removal discards its files, private draft graph
and assignments. Minimal command receipts retain retry identity. Use synthetic data on an isolated
development host. These tables have no production account-erasure or archival lifecycle yet.
