# Following composition budgets

[Library](README.md) · [Cost index](README.md#cost)

Account for target authorization and presentation along with the [Library follow operation](cost-follows.md).

## Follow operation composition

Bind original SQL operands at native dispatch. Entry consumes the same nested mutation
on its original transaction/client/time, without another runner or admission.

`follow-operation-bounds.ts` retains all nine axes and native adapter bind order. Mutation includes the installed
source hook's account probe, owner insert/lock, previous-source lock, replacement upsert and signed owner delta,
including legacy first touch. No-effect conflict fires no hook; dispatched row bounds remain charged. Count delivery,
bootstrap, target replacement and account withdrawal remain separate owner work, outside synchronous success.

Core retains its live client and native controls, time, partition, receipt, event fence, rollback and bounded retries.
One absolute deadline covers pre-run preparation and every attempted Collection/subject/Space candidate. Native Access
owns account/action/group and original/current disclosure through its accounting port. SQL-only leaves retain zero
engine requests alongside explicit eight-axis translation. Current account state/fence/authentication epoch/scopes
precede receipt replay; deferred target failure preserves original authorized recovery. Stored originals never move.

Create, refollow and removal bind the exact upsert, readback and event. Stored removal reads no target home.
An untyped removal without a stored edge uses the ordinary resolver. A [typed Page removal](cost-follows.md#page-follows)
without a stored edge acknowledges only the supplied ID, skips target resolution and writes no edge.
Typed Page requests and guarded removals retain a no-effect receipt on unchanged choices. Other unchanged
mutations roll back and read the current own edge. None of these no-ops emits an event.
Membership preserves trusted original account/space/step and implied intent. Explicit negatives survive implied calls.

Private reads retain mounted Authentication admission. First fetch is `min(100,size+1)` with a separate one-row probe
at size 100. Both indexed cursor arms charge discarded occurrences. Seals retain operation, owner, target and account selectors, following
state and native epoch; frontiers retain raw updatedAt/targetId. BASIC adds no disclosure. FULL composes native
summaries, indexed active-label fallback and Community actions; repeated original/current disclosure withholds a
changed source. Serialization never refunds hidden work.

FULL follow original/current Source mismatch or a non-current summary observation withholds that target
(`target: null`) and keeps the private edge; it does not 503 the list or point. Published-log and Label FULL
assignment pages withhold the same way (`subject: null`) and keep the raw frontier. Other FULL Library views still
refuse with `dependency_unavailable`. Create/unfollow freeze original actor, client, owner, edge, request key, typed target
body and absolute deadline before receipt replay; replay returns that acknowledged result. Empty exhaustion and
other-member/anonymous views use their own admission. Web binds list GET and the callable point separately; Following
return stores cursor, kind and target on the private list history entry with the current session.
Check the served Follow journey and independently scale each whole-request work axis.
Point FULL response composition also preserves this gate: agent contribution attribution is added only when the
FULL target survived the current-Source disclosure. If the embedded target is withheld, the point route skips the
attribution lookup and cannot replace `target: null` with the contributor identity. Ordinary lists keep the
native target summary. The account selector seeks a partial index of live Subject edges by account kind before
either cursor branch applies its limit. Account-filtered FULL pages read at most 100 distinct admitted terminal
IDs through [Access](../access/identity-contract.md#followed-account-attribution) before final owner admission. Preparation
of a live Subject follow uses the same bounded observation for one terminal key. No profile fields enter the
private index. A missing current account attribution leaves the selected row unavailable.

`test/library/following-kind-growth.test.ts` keeps the selected 102 Subject follows fixed. It measures first FULL
pages, the FULL continuation after the first 100, empty Space exhaustion, and denied list admission while unrelated
followers grow at 64, 512 and 4,096; it then holds that 4,096-row population fixed while Core receipt/outbox and
Editorial write-basis history grow independently at the same scales. The captures retain the whole HTTP/native
composition, emit dispatched page SQL and derived positional binds, plan nodes, result and relation rows, shared
buffers, statements, and native request/response bytes. The first and deep Follow leaves assert against
`followPagePlan`'s 108-row and 192-row native ceilings respectively; first/deep/empty/denied rows and statements
remain constant and blocks logarithmic. The page bound includes lookahead/discarded candidates and both cursor
arms; FULL additionally retains target, Source/currentness, summary and serialization work. Count delivery and
other independently owned background work remain visible separately.

`apps/web/tests/native/native-following.host.test.ts` now encodes the served Auth/browser path through Follow,
replay, FULL list reload, deep continuation, destination departure and exact cursor/row/focus return, removal,
private-target tombstone, same-context session replacement, and empty exhaustion. It uses keyboard controls on
desktop English and phone zh-Hans. Verify native operation growth separately.
