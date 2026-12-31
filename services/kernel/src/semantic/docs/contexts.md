# Context discovery and private lists

[Kernel Semantic](../README.md)

The selected Context pins release meaning. A list or mount cannot grant access to its sources.

## Native Context discovery

Each `createContextApplication(port)` instance closes over its supplied Access port across directory
metadata, lifecycle, native reads, creation, public eligibility, role provenance and background preparation. Nested
read and preparation helpers receive that instance's port directly; application calls never rebind process state.
Standalone compatibility functions resolve the port installed by ordinary composition.

Directory paging, lifecycle reads and historical-party enrollment use the Semantic-owned Access port in
`context-access-port.ts`. `composeSemanticContext` installs the concrete native adapter for ordinary Kernel
composition, and `createContextApplication` binds that capability to each application's operations. Context reads do
not import Access, request admission or erasure implementations; composition binds those adapters. Qualified list
work-context helpers stay local: they have no Access operations and are not on this port.

`createContextDirectory({pool,access,tokens,clock?})` exports `list` and `lifecycle`, together with
`ContextDirectoryEntrySchema` and the corresponding exact types from `semantic/index.ts`.
`GET /v1/contexts` takes an optional case-insensitive NFC label/technical-ID prefix `query`, `limit` from 1 to 100
(default 20), an opaque `cursor`, and `deleted` (default false). It returns `{contexts,next}`. `deleted=true`
selects retained deleted Contexts; the default selects active readable Contexts. Each entry contains exactly
`id`, native `kind`, native `labels`, `state`, `deletedAt` and `purgeAfter`. Active timestamps are null.
`GET /v1/contexts/{id}/lifecycle` returns `{context:entry}` with the same current authorization and metadata.
Missing, purged, expired and denied identities share the existing concealed 404. No missing Context falls back to Global.

A deleted entry additionally requires the current direct native owner and the current `context:restore` formula,
including Auth/scopes, denials and the exclusive original thirty-day deadline. A hold never extends that deadline.
The metadata is a retained native read, not an owner flag or another grant. Global is its actual seeded row and
never has delete/restore availability. The existing viewerActions catalogue uses the same reader and native
state constraints for read, create on Global, delete on active community Contexts and restore on retained tombstones.
Realm/Space availability does not change independent Context discovery, authority or lifecycle.

The Source-owned candidate index stores bounded normalized label prefixes and technical keys, not authorization.
Only the backend reads native Context rows and batches the current Access decisions by home. It releases Source
before current owner Account anchors and revalidates native state/generation/owner evidence afterwards, including
with pool max=1. Confidential list cursors bind actor/client/scopes/authentication epoch/request principal, query,
deleted selection, page size and directory home epoch; rejected private keys never appear in plaintext.
A request examines at most 100 raw candidate rows, including rejected matches and lookahead. Short/empty progress
pages retain an opaque continuation. Native incomplete/moved/unknown coverage returns 503 `semantic_not_ready`,
never a fabricated empty EOF. The existing maintenance workflow and outbox effect populate retained Contexts,
including Global, and bridge creation, native label/owner changes, delete, restore and purge through retained
route/key frontiers. Each step selects one Source Context in numeric erasure-key order within a route.
The cursor preserves that key as decimal text. The request never enumerates all homes or history.
Native epoch/write-state changes invalidate that home's coverage synchronously. Empty installed homes are certified
at migration's writer cut. The existing worker starts a bounded initial population before relays start.

Every indexed language/key row inherits actual Source erasure roles, including former owners and acting humans,
through the existing locator/capture producer. Unknown or oversized Source role coverage remains preparing.
The registered physical stores have exact-key minimization and native removal/receiving disposition proof;
late fenced copies are rejected. Technical progress has no actor or private payload. This index establishes
neither Accounts/history completeness nor participant ACK/custody completion.
Erasure clears the exact copied prefix and retains only its technical repair coordinate. Reads stay preparing
until bounded maintenance can rebuild from the current native Context. Former erased roles can be omitted only
after the real Source minimizer's exact current-row disposition proves retained nonpersonal metadata.

## Private Everything Subject disclosure

`observePrivateSubjectDisclosure` takes the owner’s authenticated request, its original work ledger, a live read
time and up to 100 ordered original/terminal pairs. Library supplies the complete admitted canonical Source,
including aliases, rejected candidates and lookahead. It keeps responsibility for Source membership, current
identity publication, release meaning and cursor ordering. [Native batch](../private-subject-disclosure.ts)

Initial disclosure and final reauthorization each use one checkout and one of the ordinary page’s 12 statements.
The mounted public `subject:read` policy, a direct bearer, current
active account, complete empty membership inverse and exact resource denials qualify this plan. Hidden, taken-down
or denied endpoints with a proven directed mapping yield `withheld`. Missing evidence, unsupported authority or
a changed redirect yields `unknown` for the whole vector. A completed empty vector proves only the viewer check.

Register `privateSubjectDisclosureFootprint` with any enclosing SQL observer. Keep the observation through projection
and call `revalidate(freshTime)` after the last foreign read, outside any held checkout. This repeats every decision
on the original ledger and compares account, authority-home, Subject, revision and redirect versions and erasure keys.
An unknown batch, failed comparison or exhausted allowance supplies no partial page or cursor.

## Mounted Zone source composition

- Touches: the existing Zone head/current Access, original pinned saved Scope definitions, actual common Collection
  providers and canonical prefixes, current native membership and common page summaries. See the
  [runtime inventory](../../zones/README.md) for callable methods and explicit ordered-owner unavailability.
- Bound: original 16 scopes and 16 mounts; structural UUID work shares aggregate 256 raw keys including aliases,
  rejects, lookahead and final rereads. Name/count output uses the independently named direct/ready operation
  classes in [Filtered lists](../../../../../docs/capabilities/search/filtered-list-cost.md#cost), not UUID post-sorting or a universal 256.
  Common admission retains 16 reads/128 slots and native independent receipts; the shared summary cost stays in
  the [operation table](cost-model.md). Retained locators have bounded slots and bytes and use Accounts' encrypted profile.
- Growth check: exercise the native Zone union, current target, cursor and finite outcomes at three scales.
  Source publication, GET-list behavior, account cleanup and default workers require independent evidence.

## Zone account-owner fence

### Zone read and mutation owner fence

- Touches: after the exact Zone head lookup, read the current owner through the Access account primary key
  `(routeOf(owner_id), owner_id)`. The native account state and `fenced` bit are checked in the same database
  transaction as the Zone visibility decision or mutation. A missing owner fails closed. No owner, role, subject,
  history, or account-wide scan is used.
- Bound: at most two exact account point statements per Zone metadata/configuration/page read (eligibility plus the
  response guard) and one per mutation; constant rows and statements, O(log A + log Z) B-tree blocks where A is
  Accounts history and Z is Zone data. Zone-owned list already checks the requesting account once for the whole
  page and does not add a per-row owner lookup.
- Growth check: `test/zones/resource-growth.test.ts`: `Zone resource point metadata and bounded owned keys retain native growth bounds`, scales `[64, 512, 4096]`; native T behavior is covered by
  `test/zones/account-erasure-user-cases.test.ts`.
