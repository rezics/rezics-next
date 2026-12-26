# Advance a projection on one home

[Kernel Command](../README.md)

Use [projection commands](../projection.ts) for native custody and settlement. Preserve [the ordinary command](execution.md) as the authority for domain effects.

## Projection commands

Each [positioned Subject custody command](../projection.ts) advances exactly one
owned position and appends one independently validated, non-personal writer event. The operation list and statement names are
fixed. The caller supplies a JSON object of at most 256 KiB. A projection cannot
carry an actor, user receipt, authorization callback, association, work reservation
or publisher capability. The [executor](../command.ts) retains its actual home gate,
bounded checkout, serializable transaction, event and history validation, deadline,
rollback, retry and uncertain-commit rules.

An attempt uses three client submissions. Begin with both local timeouts and the
authoritative transaction clock. Run the owning native function on the current
active home and conditionally advance **that same** epoch and position and append
the event. Then send the explicit commit. A miss at the fence rolls everything back.

The [operational reservation executor](../projection.ts) accepts only its
closed list of native functions. Each operation locks the identical active
home, epoch and position after its owner checks and holds the lock through
explicit commit. It cannot append an event, advance the position, acknowledge
work for another consumer or issue a positioned receipt. The
[initial Link holder](../../semantic/docs/links.md#links-projection-write) has
its own binding and owner checks.

For a pending singleton creation, [Search](../../search/subject-birth-custody.ts)
uses separate reservations to acquire its first writer token, commit the
exact dispatch intent and confirm a proved initial Book ACK. The first two
operations supply no coordinate on uncertain commit. Only an uncertain
confirmation exposes `projectionSettlementAttempt(error)` with the transaction
ID, owner epoch, partition and observed `through` cut. It neither authorizes
dispatch nor claims the event at that cut. It is distinct from
`projectionCommandAttempt(error)`, which applies to positioned commands.

The Search functions own generation, dispatch and settlement checks. Each phase
has a separate durable outcome. Count every native statement, trigger and retry in
addition to these three submissions. A lost settlement reply supplies only the attempted
native coordinate. Verify the actual writer before continuing. Only a definite
decline during enrollment permits the ordinary path to start from the beginning.
See [projection tests](../../../test/command/projection.test.ts) and the
[scheduled writer](../../../test/search/subject-guard-drain.test.ts).
