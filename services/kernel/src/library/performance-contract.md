# Library native-operation authority

The [operation index](README.md#cost) lists SQL and command derivations. Start with the
[Kernel performance contract](../../performance-contract.md) for shared finite budgets and admission.

## Price one operation

1. Identify the exact owner, partition, command or read, projection, and caller. Start with the actual
   [Library schema](../../db/library/schema.sql), migrations and SQL.
2. Include the [command envelope and authorization](cost-mutations.md#command-envelope) unless the
   operation explicitly includes them. Charge retries, failure and rollback. Include retained work,
   final currentness checks and cross-module calls even when the result is empty.
3. Check the [identity plan](cost-identity.md) and [Source custody](cost-source-custody.md). A declaration
   describes the maximum work a participant may consume. It cannot issue capacity or prove that the caller
   funded the whole request.
4. For publication, distinguish [whole-query and selected work](cost-publication.md) from
   [snapshot reads](cost-snapshots.md). Include the current audience and all owner, Search and disclosure
   observations before making a claim about the completed request.

## Read the bounds

- `N` counts rows of the relevant kind. `P` counts that kind in the anchor partition. Library route-led
  indexes use B-trees. A unique probe examines constant rows with `L(N) = O(log(2+N))` shared blocks.
  Changing `k` indexed keys costs `O(k L(N))` blocks.
- Keep rows examined (`R`), shared blocks (`B`) and statements (`S`) separate. Include bytes, CPU,
  engine work and every other axis required by the caller’s bound. These are derived limits, independent
  of any one PostgreSQL plan.
- `M` counts raw Collection occurrences, with a design target of at least one million. Ordinary mounted
  member pages cap `s` at 100. A progress record names at most 100 unit IDs. One session admits at
  most 20,000 completed units. That limit leaves history length independent.
- [Listing count reads](listing-counts.sql) probe `subject_listing` by primary key with `LIMIT 1` per
  supplied ID in one partition. [Growth cases](../../test/library/listing-counts-growth.test.ts)
  cover foreign-route rejection and matching and unrelated populations.

## Verify a change

Trace the named tests in the [cost index](README.md#cost) to the operation actually invoked. Grow each
relevant relation and input dimension independently. Keep measured foreground and background work separate.
Preserve the captured statement, plan, backend, attempt, scale and source revision. A fixed page length,
successful compilation or an isolated primitive cannot establish the cost of the enclosing request.

If production bindings or an indexed access path are missing, record that limit. A declared ceiling,
a fixture and an unmeasured growth case each answer different questions.
