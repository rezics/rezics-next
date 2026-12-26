# When two reviewed identities change together

[Current contract](../../../services/kernel/src/semantic/identity-epoch-contract.md#reviewed-person-identity-precondition)

These schedules test what can happen if a reviewer’s comparison becomes stale before a merge. Keep the current writer and admission rules with [Semantic](../../../services/kernel/src/semantic/README.md).

## Counterexample schedules and required outcomes

| Schedule / endpoint | Existing behavior or insufficient design | Guarded first execution |
| --- | --- | --- |
| After review | Review A/B as Persons; ordinary `adoptCandidates` changes B's provider value and commits; merge still sees two Persons and redirects. Dependent credits now use an unreviewed identity. | Revision/value mismatch; no merge revision, redirect, count delta, outbox or success result. |
| During callback | M reads reviewed B slot without locks; W adopts another value, updates B and commits; M writes only A and commits. M-before-W is a valid serial order despite W physically committing first; SSI alone need not refuse it. | Lock B too. W waits until M commit, or an already-committed W makes M fail/retry under existing rules. |
| Survivor changed | A is redirected, B survives; only A is locked while W changes B. | Both subject locks required; mirror each race with endpoints reversed. |
| ABA | Review A; adoption selects B then A again before merge. Final strings match. | Changed all-kind revision refuses; review again. Hide/restore similarly changes security revision. |
| Missing | Missing claim, missing subject, no effective selected identifier or deleted assertion. | Concealed not-found/conflict as appropriate; no effect. No label fallback. |
| Wrong type | One endpoint is Organization, or type changed after review. | Reject even when both now have matching non-Person types; ordinary account-agent rules remain separate. |
| Conflicting | Expected identifier plus a different selected identifier, or claim points elsewhere. | Conflict, preserve original binding, withhold dependent credits. |
| Unavailable | Foreign/moved home, pending mapping, incomplete selection, contention/deadline. | Native unavailable / `atomic_guard_unavailable`; preserve review for recovery, no success claim. |

## Primary sources and provenance

- PostgreSQL source reused read-only at main checkout `.reference/library-shelf-maintenance/postgres`, commit
  `700b422af7e26cf310caf3fb76d78f4c8ca39c1f`: `doc/src/sgml/mvcc.sgml`, sections
  `transaction-iso`, `explicit-locking`, `applevel-consistency`; licence `COPYRIGHT`, PostgreSQL License.
  [Pinned source](https://github.com/postgres/postgres/blob/700b422af7e26cf310caf3fb76d78f4c8ca39c1f/doc/src/sgml/mvcc.sgml)
  and [licence](https://github.com/postgres/postgres/blob/700b422af7e26cf310caf3fb76d78f4c8ca39c1f/COPYRIGHT).
  Inspected as data only; designs here are repository recommendations, not proposed copied code.
- Official [row-lock documentation](https://www.postgresql.org/docs/18/explicit-locking.html#LOCKING-ROWS)
  establishes lock conflicts/lifetime and changed-row errors under SERIALIZABLE. Official
  [isolation documentation](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-SERIALIZABLE)
  establishes serial-order semantics and SSI. The concrete schedules and guard design are deductions from those
  semantics and the native writer boundaries above, not claims that PostgreSQL supplies an identity precondition.
- Repository source paths above are primary evidence at the inspected checkout. Semantic's
  `README.md#identity`, `identity-epoch-contract.md#existing-caller-compatibility` and command `README.md`
  own behavior; this report is evidence only. No external implementation is imported or relicensed.
