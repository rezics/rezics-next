# Account erasure acceptance

[Kernel Semantic](../README.md) · [Account erasure](../account-erasure-contract.md)

## Native acceptance

The two `account-erasure-user-cases.test.ts` suites use one actual kernel DB and native Auth host per fixture,
`test/support/account-deletion.ts`'s committed `deletePersona` with `{ version: 1, pool, auth }`, fresh human sign-in
and real `/account-operations/approve` then `/execute` deletion. They do not invoke lifecycle tombstone directly,
insert account/erasure/ACK rows, maintain a second registry or fake progress. They inspect exact known keys and the
real coordinator. The fixture's lack of Semantic worker deliberately leaves cleanup paused, not simulated complete.
`drainEffects(pool, partition, { deadlineMs })` is the committed checkpoint/head observer; without an actual bound
Semantic worker it cannot prove a participant ran or minimized anything.

Frozen available native scenarios cover current Context-owner anonymous reads; disclosed personal consent at its
source; a genuinely accepted/adopted public contribution alongside a private candidate; partial label clearing
and duplicate source effects; real private candidate/editorial custody remaining pending; live moderator reads;
unlisted anonymous Zone metadata and page rendering; live private Zone editor reads and late producer refusal;
and individually deleted Zone payload with final account T and forbidden restore. Additional physical-store
cases bind Context payload to its Semantic editorial transaction, and a Zone configuration edit to a nonowner
editor, retaining actual pending obligations after T without manufacturing a purge or ACK. Positive native creation/read
assertions precede negative reads. A missing driver, 404 or 503 is never a successful substitute for setup.

The approved stale-schema corrections assert the exact pending object. Original calls to agent synchronization
remain agent-only observations; the local runtime suite invokes the real default WorkModule in fresh processes.

Native setup currently exposes two authority gaps, independently of shared-history custody. Principal assignment
requires `access:delegate` on the principal account; neither native personal-account activation nor an existing
resource role or governance holder supplies that action. Context extension publication/activation checks
`definitions:publish` and `definitions:activate` on that Context, while its owner role lacks both and governance
holds them only on Global. The real grant command denies both setup paths even with client consent. The native
schedules retain their positive setup requirements. Choosing initial holders or expanding global reach requires
an Access policy decision; erasure work does not seed grants or change the authorization formula to bypass it.

The following are **REQUIRED NOT YET FROZEN** native schedules. Do not implement them with unconditional throws,
fictional driver signatures or a helper that calls ACK on the worker's behalf:

| Required schedule                                                                                                                                                  | Delivered local evidence and still-required closure evidence                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current AND former authors/editors/acting humans/delegates/operators; transferred Context owner; all archived/deleted versions and settings/custom relation copies | Native role capture and callable local stepping are delivered. The runtime suite retains real transfer, nonowner editor, principal assignment and Context publication schedules; every-role and historical coverage must pass before launch. Generic grants and forward joins alone are insufficient.                                   |
| Bounded children-before-parent purge over account records and independent unrelated populations                                                                    | The real default WorkModule, permanent checkpoints, native key/byte caps and narrow own-table guards are delivered. Native 64/512/4096 and owned-role/byte growth use shared SQL/pool measurement and exact physical keys; all required families remain subject to that bound.                                                          |
| Crash after local commit, before shared minimization; crash after minimization before ACK; replay with later effects                                               | The local runtime suite uses fresh default workers at locator, payload, late-resolution and last-page commit boundaries. A held final custody slot delays the native ACK across worker restart until receiving evidence is available. Agent synchronization alone does not prove these schedules.                          |
| Semantic remains pending until ALL actual local and shared minimization commits                                                                                    | Semantic exact same-transaction producer locators for direct copies, fence/late-item locators for effect-written foreign copies, Semantic editorial row minimization, and Accounts shared-history store-owned minimizer exports/receipts; Content delivery proof as applicable. None are inferred from research or a dispatcher return. |
| Final separate account-home ACK once, immutable duplicate replay, late effects cannot resurrect                                                                    | Bind the actual participant to the real WorkModule, then observe final local/shared commits followed by native ACK transaction and unchanged coordinator record on duplicate delivery. No direct test-generated semantic ACK can stand in for that worker.                                                                              |
| Private/deleted/archived export/count surfaces at T and public retained skeleton free of every private historical byte                                             | Actual owner enumeration and export/count producers where absent, plus final minimization driver and exact copy keys. Existing T/public cases freeze available native surfaces, not a new export API or a certification of final storage absence.                                                                                       |
| Genuine no-applicable-data account                                                                                                                                 | Indexed absence proof across ALL roles/stores and real registration/agent disposition. Unknown stores or missing cleanup may never return `none`.                                                                                                                                                                                       |

The positive native `account-erasure-shared-custody.test.ts` schedule requires the default worker to reach one
Semantic ACK after private candidate, source outbox, private/archived Zone and attribution minimization, retaining
an eligible accepted/adopted public contribution. It uses the supplied native fixture and worker; it never writes
ACKs, progress or proof rows.

The same worker processes a second real account tombstoned before its activation was delivered.
This case requires `none`, an independently consumed terminal and no shared roles. The authored
case checks every original event sequence and role, the opaque workflow input, the shared
commit of local closure and the participant ACK, and immutable replay after restart.
