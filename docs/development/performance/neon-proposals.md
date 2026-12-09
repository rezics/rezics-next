# Neon proposal decisions

This register covers 130 separately decidable rows. **99 are closed**, with 60 adopted and 39 excluded. The remaining 31 are open. The 38 exclusions include the nine experiments already rejected in the original report. Overall capacity has its own acceptance gate.

Close each row when the branch adopts a verified change or rules out the proposed mechanism with a current contract or measured result. Use the phase plan for work items, the findings for remedies named only there, and separate rows where the option and its proposed default have different outcomes. The separately cited cost audit retains its own inventory.

Make the remaining decisions in batches. Reuse the pinned evidence for unchanged behavior and close documented exclusions without another run. Group new code around a shared fixture and run the smallest existing command that can change a decision. Reserve the single-A pair for a combined candidate with a plausible aggregate throughput gain. Report failed or skipped checks with the decision they still affect.

[Original Neon report](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/rezics-100x-performance-plan.md) ·
[Qualification and receipts](neon-qualification.md) ·
[Required effects and alternatives](audit-side-effects.md) ·
[Release capacity gates](../../goals/performance.md#acceptance)

## Phase 0

| Proposal | Decision | Branch evidence or remaining work |
| --- | --- | --- |
| Add an optional shared-port CLI listener group | Adopted | `28dcb763e489b` supplies the opt-in Linux topology and the combined worker budget. [Listener evidence](neon-qualification.md#matched-cli-listener-comparison) |
| Make four to six listeners the ordinary A default | Excluded | A's representative one-listener arm reached 110.95/s and the four-listener arm reached 77.95/s at the same configured totals. [Listener evidence](neon-qualification.md#matched-cli-listener-comparison) |
| Charge owner-parsed bodies against the shared ingress allowance | Adopted | `4fd49115be701` closes the reader boundary. [Ingress evidence](neon-qualification.md#owner-parsed-body-ingress) |
| Complete aggregate ingress and bearer load qualification across listeners | Open | The retained topology needs a matched total memory, bearer and body load case. |
| Remove repeated Normal admissions for ordinary Detail | Adopted | Mounted signed-in, anonymous and imported Source Detail passed single admission at `465bddc325225`. [Mounted cases](neon-qualification.md#direct-neon-follow-up) |
| Reuse the active release head observed on the Detail holder | Adopted | `838694888ac3c` reads both current Global heads in the authorized native snapshot. [Detail evidence](neon-qualification.md#preferred-book-continuations-and-held-detail-release-heads) |
| Reuse the original revision release proved on the Detail holder | Adopted | `e7be277afd8b9` extends reuse from Global to Context when the response uses the exact stored digest. An effective Context digest that differs from the stored revision requires current registration and owner eligibility evidence. [Detail evidence](neon-qualification.md#share-the-imported-detail-checkout-across-its-closing-cuts) |
| Derive the standing ballot role on the exact Subject | Adopted | `f46805780e1dd` and `424426a9f6437` remove the standing shared row and preserve explicit exceptions. [Authority](audit-side-effects.md#derive-the-standing-ballot-role-from-the-exact-resource) |
| Scope command retries to the actual home | Adopted | `45bff9f53c8eb` and `afa26addee0ac` remove the historical two-striping conflict. [Retry decisions](audit-side-effects.md#admit-retries-on-their-actual-home) |
| Release the command permit and backend while waiting for Create contention | Adopted | `9a0729ba29c38` restores bounded retry admission. [Retry evidence](audit-side-effects.md#admit-retries-on-their-actual-home) |
| Make queued Normal admission constant work | Adopted | `74fdc08df10fe` uses linked FIFO endpoints for insertion, cancellation, dispatch and tail replacement. [Admission evidence](neon-qualification.md#direct-neon-follow-up) |
| Expand or reserve the bearer waiting allowance for the current mix | Excluded | A measured zero bearer-lane refusals. Normal admission refused the measured Create and anonymous Search work. A representative authenticated workload reproducing bearer starvation would reopen the policy. [Observed bottleneck](neon-qualification.md#direct-proposal-decisions-at-the-current-bottleneck) |
| Rotate the shared Normal queue | Excluded | Matched A rejected rotation and `c5307c6c395ec` restores the shared FIFO. |
| Park ordinary Subject bulk transport and exact claimed retry I/O | Adopted | `9e4cea089cf62` and `6f6a83ec958ea` use the bounded home transport owner. [Transport evidence](neon-qualification.md#subject-ready-custody-and-ordinary-transport) |
| Enable the standalone durable-ready transport switch | Excluded | The installed transport retains independently verified result order and checkpoints. The switch did not qualify. [Transport decision](neon-qualification.md#subject-ready-custody-and-ordinary-transport) |
| Fold trusted Discovery maintenance notifications | Adopted | `4598bf4870391` consumes the notice with its checkpoint. [Publication effects](audit-side-effects.md#share-publication-work-while-keeping-logical-settlement-exact) |
| Fix the alleged unconditional empty relation statement result | Excluded | Source review confirmed the builder appends disclosed relation statements. The mounted singleton Book proof still improves eligible rank pruning. [Native keyword case](neon-qualification.md#sparse-keyword-candidates-on-the-ordinary-book-path) |
| Qualify general relation pruning and exact recall | Open | Singleton Book has a native one-window receipt. Arbitrary relation scopes and the general engine-round target remain open. |
| Remove the duplicate Subject Fact slot-order index | Adopted | `a61a76079d983` removes the duplicate after comparing definitions. [Schema decisions](neon-qualification.md#postgresql-partitions-and-index-constraints) |
| Remove the duplicate search Fact-terms index | Adopted | `a61a76079d983` removes the duplicate after comparing definitions. [Schema decisions](neon-qualification.md#postgresql-partitions-and-index-constraints) |
| Remove the duplicate History locator page index | Adopted | `a61a76079d983` removes the duplicate after comparing definitions. [Schema decisions](neon-qualification.md#postgresql-partitions-and-index-constraints) |
| Reuse completed public analyzer fingerprints | Adopted | `8217fe4e9a49c` shares bounded, confirmed tokens within the same physical incarnation. [Analyzer regression](neon-qualification.md#post-ranking-work-on-the-ordinary-book-path) |
| Bypass the owner check for an empty authenticated follow overlay | Excluded | The native fixture fences the Account after its first read. The empty overlay still requires the owner closure. [Native follow case](neon-qualification.md#direct-neon-follow-up) |
| Use the bounded active Definitions reader for the unretained relation observer | Adopted | The active non-retained observer already uses the bounded release reader. [Phase decision](neon-qualification.md#phase-and-contract-decisions) |
| Reuse the matching Discovery registry and observed omissions digest | Adopted | `6affe90b1515b` and `8c1b146c4af27` preserve current readiness and omitted-kind evidence. [Registry cuts](neon-qualification.md#native-book-candidate-cut-and-registry-reuse) |
| Bound retained Definitions and text caches, M05 and Q40 | Adopted | `2cb6698cfa2fb` and `8217fe4e9a49c` enforce count and byte limits. [Cache ownership](audit-side-effects.md#keep-definition-bodies-bounded-and-observe-committed-lineage) |
| Remove a repeated Discovery owner schema pass and wrapper copy | Adopted | `a3675bb0b4197` and `be09deda15a75` retain the external ownership boundary. |
| Remove the exact JSON check before framework coercion | Excluded | That check preserves error pointers and rejects malformed bodies before authentication. [Phase decision](neon-qualification.md#phase-and-contract-decisions) |
| Use an exact membership-only count input for `kindCountLeaf` | Open | A stable live Account match still refuses missing or invalid hydration. A cheaper count path needs the same owner membership and closure proof. [Count evidence](neon-qualification.md#current-membership-for-discovery-kind-counts) |
| Disable engine profile for bounded stock ranked Book serving | Adopted | The bounded path omits the profile. Other capture kinds still use iterator evidence. [Phase decision](neon-qualification.md#phase-and-contract-decisions) |
| Replace remaining engine profiles with hit and return counts | Excluded | A bounded list of returned hits can hide arbitrary iterator work. Prepared and retained paths charge the engine iterator measurement. A native equivalent measurement would permit removal. [Native metering](../../../services/kernel/src/search/public-filter-consumer.ts) |
| Use shard-local scoring for the current single-shard Book rank | Excluded | Exact parity held in the native engine comparison. Alternating timing windows showed no dependable gain. [Engine result](neon-qualification.md#direct-proposal-decisions-at-the-current-bottleneck) |
| Meet the general two-to-three OpenSearch call budget | Open | `6a6af89055831` qualifies the native Book PIT open with both UUID checks in one HTTP exchange. `4589fc5d01672` explicitly proves the live UUID in that response. `6fc2dac122d78` shares simultaneous rank and FINAL reads within their respective phases. The complete per-journey limit remains open. [Native Book PIT](neon-qualification.md#confirm-the-live-pit-identity-inside-native-open) |
| Bound document table allocation, M15 | Adopted | `6a9bc19d85ab0` enforces the table-map budget at the input boundary. |
| Bound hydrated History body bytes, M16 | Adopted | `a87f9e34be746` charges revision payload bytes before hydration. |

## Phase 1

| Proposal | Decision | Branch evidence or remaining work |
| --- | --- | --- |
| Remove avoidable timeout-control exchanges on warm native reads | Adopted | `75ddca3938f37` and `33a90df20c762` use the warm Definition exchange with bounded repair admission. [Read custody](neon-qualification.md#phase-and-contract-decisions) |
| Substitute a pool timeout for independent per-read deadlines | Excluded | Native controls observed a query finish 1,032 ms into a 600 ms lease after queueing. The bounded warm exchange already combines setup where the shorter deadline and checkout custody are proved. [Native timeout controls](audit-side-effects.md#share-application-alarms-within-the-owning-database-lease) |
| Share one JavaScript alarm to remove the hot-path timer overhead | Excluded | Alternating native comparison removed 18 alarms per lease and measured no useful CPU gain. [Timer result](neon-qualification.md#direct-neon-follow-up) |
| Name and compile every remaining hot native statement | Open | `2a318fd0026b7` removes the extra SQL exchange from the cold Account and delegated Bearer paths. Other hot statements need representative evidence. [Compiled owner reads](neon-qualification.md#compile-the-bearer-owner-statements) |
| Use universal stateless cursors with zero read-path WAL, Q2 | Excluded | Complete rank retirement, lost replies, disclosure and recoverable effect state require durable witnesses. [Decision](neon-qualification.md#phase-and-contract-decisions) |
| Reduce retained read-state writes with equivalent owned witnesses | Adopted | `2b1dfc0af0663`, `ac5cd68345fca`, `11af549861a45` and `8b2361f566bd4` retain bounded immutable Home and Book rank reuse. [Ordinary Book ranks](neon-qualification.md#ordinary-book-rank-retention) |
| Replace recursive custody RPC round trips with the owned canonical copy | Adopted | Current custody consumers use `copyCustodyInput` for the recurring RPCs and preserve validation and input ownership. [Codec](../../../services/kernel/src/search/public-filter-codec.ts) |
| Remove duplicate native encoding while retaining work accounting | Adopted | `edb8ac1c404e2` computes the same native validation bytes without re-encoding. The later binary Book proof passed locally and was withdrawn with the slower mixed candidate. [Meter result](neon-qualification.md#native-validation-byte-accounting) · [Paired decision](neon-qualification.md#matched-a-result-for-binary-book-proof-and-birth-setup) |
| Disable production work accounting as a substitute for reducing encoding | Excluded | Native admission and settlement use the measured bounds. [Required effect](audit-side-effects.md#move-read-work-to-the-smallest-provable-boundary) |
| Store new prepared Search results in append-only segments, Q07 | Adopted | `5a916e4d1e97e` and `3ecdad5e7dc97` cover bounded appends, interruption and indexed deep windows. |
| Consolidate anonymous Detail permission time and proof with its native read | Adopted | The installed Detail increments share the holder clock and remove repeated setup where the existing native read proves it. [Holder clock](neon-qualification.md#anonymous-detail-preparation-uses-one-native-holder-clock) |
| Reach one checkout and one or two SQL exchanges for general Detail, Q3 | Open | `b1f28b2f40fa4` shares one checkout between ordinary imported Source hydration and final withdrawal. Universal Link, Source and related payload still need a full-route proof. [Detail evidence](neon-qualification.md#share-the-imported-detail-checkout-across-its-closing-cuts) |
| Adopt one common post-rank snapshot for first and retained Book pages | Excluded | Matched A cut presentation work and lowered aggregate timely goodput by 10.77%. `4503a586b7d1d` restores the control. [Matched result](neon-qualification.md#matched-a-decision-on-the-book-snapshot-batch) |
| Reuse Book candidate Access and the keyword closing projection | Adopted | Matched A improved exact Search goodput from 5.05 to 7.30/s. [Accepted result](neon-qualification.md#matched-a-result-for-the-book-content-closing-packet) |
| Replace general independent owner checks with a constant-size version fence | Open | The bounded Book row-version experiment increased paired native opening and closing time by 16.2%. A viable fence still needs complete current coverage and less total work. [Content proof comparison](neon-qualification.md#book-candidate-content-row-versions) |
| Cache feature gates, active Definition heads, alias metadata, Rating questions and freshness with exact invalidation | Open | Installed caches cover selected verified identities. The broader control-plane cache still needs owner-specific expiry and revocation proof. |
| Share verified ES256 results across requests | Adopted | `286968559dcef` reuses a successful verification within one fresh key set. C proved the saved key selection alongside current account revocation, delegation, retirement and token expiry. [Bearer evidence](neon-qualification.md#reuse-bearer-signature-verification-inside-the-current-key-set) |

## Phase 2

| Proposal | Decision | Branch evidence or remaining work |
| --- | --- | --- |
| Reduce erasure to one transaction pointer per original | Excluded | Immutable Source roles and artifact identities remain independently discoverable through replay and erasure. [Erasure decision](audit-side-effects.md#keep-book-birth-atomic-and-make-its-effects-explicit) |
| Coalesce duplicate Book birth source effects | Adopted | `77b0409a7d9e4` and `bd361cf327856` reuse the original birth proof and retain immutable source membership and authored effects. [Authorship proof](neon-qualification.md#reuse-source-enrollment-for-original-authorship) |
| Put the initial canonical Book name in the insert | Adopted | `d6d0140b77541` and `77532b472e657` seed the correct name and retain invalidation. |
| Replace durable attempt-rate custody with a local asynchronous token bucket | Excluded | Lost or rolled-back work must retain the established accepted-attempt budget. [Side-effect decision](audit-side-effects.md#keep-book-birth-atomic-and-make-its-effects-explicit) |
| Share the Create permit with its existing rate charge | Adopted | `7295471e9ff99` shares admission while keeping the native rate effect. |
| Coalesce authority bumps and initial Subject home counts | Adopted | `165b7e422b6c0` and `dc91cab5c9b62` merge exact same-home writes. [Native Book counts](neon-qualification.md#apply-exact-book-counters-once-at-initial-label-close) |
| Acquire a History account seal in one exchange | Adopted | `4f45166d5e980` and `0588ff6e91d80` retain the native seal and terminal receipt. [History seal proof](neon-qualification.md#history-seal-acquisition-in-one-native-exchange) |
| Merge duplicate native Subject, Revision and authorship checks | Adopted | Native enrollment and the initial label closure reuse their exact original proof. [Authorship proof](neon-qualification.md#reuse-source-enrollment-for-original-authorship) |
| Eliminate redundant finalization SQL when native Source captured the command | Adopted | The command finalizer has zero SQL at that boundary and awaits the actual committed fence. [Command owner](../../../services/kernel/src/command/README.md) |
| Collapse the current global canonical sequence to one advance per transaction | Excluded | The sequence becomes visible before commit. A reader can bind an old negative result to the sole advance and miss a later committed edge. Keep the coalesced same-home Book writes. Reduce global invalidations only after the negative readers own a commit-visible fence or a current native proof. [Sequence decision](neon-qualification.md#global-sequence-coalescing-and-retained-absence) |
| Complete the whole Create procedure in one or two submissions | Open | `792d39f9bee81` fuses the initial-label body. The later transaction setup batch was withdrawn with the slower mixed candidate. Authority, Source, durable receipt and outbox still own their end-to-end branches. [Paired decision](neon-qualification.md#matched-a-result-for-binary-book-proof-and-birth-setup) |
| Batch effect receipt admission, O03 | Adopted | `c983f9575c006` groups contiguous receipt admissions without changing the admitted order. [Maintenance effects](audit-side-effects.md#bound-maintenance-without-moving-its-authority) |
| Bound remaining effect workflow enqueue and historical fallback work, O03 | Adopted | `5759268ea6cd1` removes the superseded Realm alias and its two startup indexes. C measured native effect enqueue and persistence, exact Work reads and actual Realm leave recovery. [Work receipts](../../research/performance-cost-audit.md#work-enqueue-and-exact-workflow-reads) |
| Move Global relation Context repair to a bounded native worker, M11 | Adopted | `1eacbebb65240` and `be443686df82d` retain exact Context settlement and Source roles. [Context owner](audit-side-effects.md#derive-context-relation-overlays-from-current-global-changes) |
| Bound Auth consent cleanup per account and client | Adopted | Native consent maintenance advances bounded account and client pages. Fan-out qualification remains tracked by its owner. [Maintenance evidence](audit-side-effects.md#bound-maintenance-without-moving-its-authority) |
| Require one physical Subject and Discovery index and one checkpoint, Q5 | Excluded | The two owners keep separate visibility, withdrawal and recovery proofs. [Publication decision](audit-side-effects.md#share-publication-work-while-keeping-logical-settlement-exact) |
| Dispatch ready publication work without artificial dwell | Adopted | `bb565b71a9f10` dispatches the ready cohort immediately with bounded custody. |
| Release Discovery relay grants during reverse-credit reads | Adopted | `6aef64da5ecba` parks that wait and keeps the exact credit check. |
| Share cross-home bulk transport and refresh while proving each owner checkpoint | Open | Bounded portions are installed. The unified ordinary cross-home path still needs proof of crashes and lost responses. |
| Skip reverse-credit lookup solely because the Book is new | Excluded | A current authoritative absence witness is required for an ID that can already have incoming credit effects. [Transport decision](neon-qualification.md#subject-ready-custody-and-ordinary-transport) |
| Replace the colliding freshness write with detached checkpoint updates | Excluded | The matched mixed variant regressed throughput. Fewer occupied commits and independently verified advances remain a separate proposal. |
| Reduce repeat empty-generation work via certified coverage | Adopted | `17481685cd043` and `9147dfcc499c4` share exact certified empty Discovery turns. [Coverage contract](audit-side-effects.md#replace-empty-generation-work-with-certified-coverage) |
| Replace all per-home cold initialization with one generation watermark | Open | Five native producers still require absent-key, replay and withdrawal proof. Subject and Discovery stock timings remain above the target. |
| Increase the ordinary Subject sparse-cut ceiling through equivalent proof | Open | At 131 raw Subjects the installed held proof exceeded 92 keys. A larger bound must fund actual native input and witness work. |
| Eliminate the tested stock Subject restart by retaining the fence while Source progresses | Excluded | `88515b88f53b9` accepted native progress during the first drain and held scan. The original Source later returned a real binding mismatch and required another pass. The candidate failed the two-pass criterion and the branch restores the control. [Cold decision](neon-qualification.md#direct-neon-follow-up) |
| Eliminate the general second cold pass through proven incremental catch-up | Open | The attempted held-fence variant was withdrawn. A catch-up path must establish current physical evidence across the observed Source binding change. |

## Phase 3 and parallel work

| Proposal | Decision | Branch evidence or remaining work |
| --- | --- | --- |
| Serve cached bytes or 304 from the existing Subject revision ETag alone | Excluded | A mounted withdrawal changed a returned imported label and Source record while preserving that ETag. [Current invalidation proof](audit-side-effects.md#move-read-work-to-the-smallest-provable-boundary) |
| Implement a bounded Detail byte cache with an exact current dependency cut, Q4 | Open | Holder versions, absent Source and related current authority must cover bytes and 304. |
| Use asynchronous invalidation as the only public withdrawal fence | Excluded | Current disclosure precedes any bytes or 304. Asynchronous notice can evict storage but cannot grant use. [Detail invalidation](subject-detail-invalidation.md) |
| Remove the anonymous causal session envelope | Excluded | Public Detail still owes a causal response envelope, including on an accepted future cache path. [Required effects](audit-side-effects.md#move-read-work-to-the-smallest-provable-boundary) |
| Remove another general transport validation pass | Adopted | `5d0d831354219` checks the detached Discovery snapshot and serializes it directly. Paired 20-hit wire CPU fell 50.24%, with exact JSON and native pre-signing and mounted behavior retained. [Wire evidence](neon-qualification.md#close-the-discovery-wire-in-one-response-pass) |
| Move all proposed PostgreSQL owners to local physical partitions | Open | Routed erasure work landed. Placement, existing topology, cross-owner constraints and nonresident I/O remain open. |
| Use 64 erasure leaves for the current physical placement | Excluded | The native candidate used more storage and returned indexed cursors more slowly. [PostgreSQL decision](neon-qualification.md#postgresql-partitions-and-index-constraints) |
| Replace the native temporal Access exclusion constraint with an application check | Excluded | The native constraint prevents overlapping intervals across concurrent writes and native replay. [Ownership decision](audit-side-effects.md#preserve-logical-ownership-when-physically-partitioning) |
| Drop the current transaction-ID indexes for incremental readers | Excluded | These paths still need ordered suffixes and in-flight writer discovery. [Schema decision](neon-qualification.md#postgresql-partitions-and-index-constraints) |
| Consolidate the remaining Fact indexes under current and historical readers | Open | Verified duplicates are already removed. Other indexes require representative plans and preserved cursor access. |
| Reduce non-HOT updates of indexed control-table fields | Open | Existing readers still depend on the hot fields. A physical proof must price changed lookups and write amplification. |
| Configure and rebuild multiple OpenSearch primary shards | Adopted | `9dd06ad60c6c0` and the mounted follow-up verify both publishers, exact Search and a one-to-two-primary rebuild. [Shard evidence](neon-qualification.md#primary-shard-layout-for-both-search-families) |
| Preserve document routing during publication, lookup and erasure | Adopted | Both published families use the existing document identifier as their routing key. [Shard evidence](neon-qualification.md#primary-shard-layout-for-both-search-families) |
| Flatten all nested matching atoms | Excluded | Flattening loses same-value identity and phrase semantics. A candidate retaining those semantics remains a different design. |
| Reduce ranked text postings and retain attributed excerpts | Adopted | `0461a82c505c3` saved about 3% in paired segments with exact rank and excerpt parity. [Ranking evidence](neon-qualification.md#ranking-text-postings-and-attributed-evidence) |
| Remove unnecessary index sorts and autocomplete shingles | Adopted | `2c614301af002` drops three unused Discovery autocomplete fields. The paired engine store fell 63.30% with exact query parity. Subject retains its sort and postings for active readers. [Mapping evidence](neon-qualification.md#discovery-autocomplete-postings) |
| Change background refresh defaults to a longer cadence | Open | Both publishers must meet visibility and queue-age targets under the new interval. |
| Replace Reader ancestor traversal with `partPath` | Adopted | `5c07b25862c29` uses the installed exact Hosted Catalogue route. [Reader evidence](neon-qualification.md#reader-and-community-round-trips) |
| Start both Reader closing checks together | Adopted | `79e449e7ac048` preserves both native authority results and their failure order. [Reader evidence](neon-qualification.md#reader-and-community-round-trips) |
| Compose the anonymous Global Subject subview and Book frame | Adopted | `13dfce6160353` uses one Web server function and two native page reads for the tested Global Book case. [Subview evidence](neon-qualification.md#anonymous-global-subject-subview) |
| Allow a fixed subview TTL with client invalidation to satisfy a new visit | Excluded | A separate writer can change the current profile, withdraw data or move the canonical address before the reader receives an invalidation. The visit contract requires a fresh current read. Native version-proved cache reuse remains open in Q4. [Visit lifetime](../../subject-pages.md#views) |
| Cache validated Web Definitions by active release and digest | Adopted | The current Web display cache bounds the active pointer and retains validated immutable release bodies. [Web decision](neon-qualification.md#reader-and-community-round-trips) |
| Fetch Search facets unconditionally in parallel | Excluded | The current Search result decides applicable operands and a native facet refusal can invalidate that visit. [Facet dependency](neon-qualification.md#reader-and-community-round-trips) |
| Return applicable facets in the same Search response | Open | The merged read must retain native applicability, scope and refusal semantics. |
| Combine the duplicate native Space opening reads | Adopted | `641503697b1fb` closes on the carried Realm binding and current Space lifecycle. [Mounted Space evidence](neon-qualification.md#reader-and-community-round-trips) |
| Split route feature graphs from root assets and qualify the first-screen budget | Open | `739be91f0aacb` defers the purchase component graph to the Subject slot. C emitted a separate 27.64 kB gzip client chunk. The complete first-screen transfer and hydration budgets still need a browser receipt. [Asset evidence](neon-qualification.md#subject-purchase-assets) |
| Wake Messaging from its committed owner effect | Adopted | `07130bf576972` and `e09311e3d5ecc` preserve recipient validation and committed wake. |
| Establish Economy matching growth costs | Adopted | `4faf100a0f93c` batches order updates. C measured constant statements across 64, 512 and 4,096 unrelated instruments and closed orders, including real contention and exact replay. [Matching growth](../../research/performance-cost-audit.md#economy-spot-matching-growth) |
| Establish Geo query growth costs | Adopted | `69d4e34c7f148` and `b2981f1026b44` use exact scoped keys and bound dense radius work. The three-scale native audit and mounted Kernel Geo, Search, Zone and withdrawal checks pass. [Geo growth and mounted receipt](../../research/performance-cost-audit.md#geo-scoped-native-work) |
| Establish Messaging growth costs | Adopted | `6d98e6e437db5` measured native send, exact replay and one-item delivery at 64, 512 and 4,096 unrelated inboxes. The existing mounted receipt covers committed wake, cursor and permission. [Messaging growth](../../research/performance-cost-audit.md#messaging-delivery-growth) |
| Establish Footprint growth costs | Open | Include external Steam latency and connection lifetime in the owner receipt. |
| Establish Incentive growth costs | Open | The mounted domain needs a three-scale receipt. |
| Establish Achievement growth costs | Open | The mounted domain needs a three-scale receipt. |
| Establish Launcher growth costs | Open | Include mounted launcher reads and recovery. |
| Establish Zones growth costs | Open | B passed resource point and owned-list growth at 64, 512 and 4,096. Mounted membership still needs its three-scale receipt. [Zone evidence](../../research/performance-cost-audit.md#zone-growth-and-prerequisite-checks) |
| Bound reverse membership inspection, Q01 | Open | The membership owner needs a retained current-authority growth receipt. |
| Bound Hosted Catalogue whole-tree snapshots, M12 | Open | Current Realm-mounted serial operations passed the 10,000-scale fixture at `35a564016b688`. The 12,001-occurrence cross-parent move returns HTTP 400 and still needs a native snapshot diagnosis. [Mounted growth](neon-qualification.md#hosted-catalogue-growth-and-cross-parent-moves) |
| Exercise adverse Commerce provider reconciliation, R09 | Open | Mount the provider fake and verify wrong, duplicate, reordered and lost evidence, recovery and concurrency. |
| Stream and recheck Library export custody and time, Q14 | Adopted | `f12a46a3f9a3c` and `97f7b3d9c3ba7` close the export control. [Library evidence](audit-side-effects.md#reuse-locked-library-export-capture-and-recheck-time) |
| Preserve exact decimal range semantics, Q30 | Open | `22d22885bc3ff` refuses imprecise native candidates. The mounted decimal oracle and final response comparison remain open. |
| Use three-valued text and prefix assertions, Q31 | Adopted | `66a9584af4271` passes mounted current-text coverage under index lag and negation. |
| Bound relationship, reverse-credit, sitemap and importer cost findings | Open | Follow each owner in the cost audit. Coverage for some producers leaves that cross-domain audit open. |
| Close the separately tracked cost-audit omissions | Open | The audit is an independent inventory. The report's 83 cited omissions require their own receipts. [Cost audit](../../research/performance-cost-audit.md) |

## Previously excluded experiments

| Proposal | Decision | Branch evidence or remaining work |
| --- | --- | --- |
| Rewrite only Access strategy evaluation | Excluded | The isolated policy experiment lowered mixed throughput. [Read comparison](read-paths.md) |
| Increase only PostgreSQL shared buffers | Excluded | The matched buffer comparison lowered throughput. [Capacity](capacity.md) |
| Name statements without removing native exchanges | Excluded | The named-only experiment lowered throughput. [Read comparison](read-paths.md) |
| Split the Subject table in two solely to fix serialization | Excluded | The experiment retained the serialization conflicts. [Transaction evidence](transactions-and-web.md) |
| Widen only the four writer lanes to sixteen | Excluded | Mixed throughput fell with the same per-Book serialized writes. [Relay evidence](indexing-and-relays.md) |
| Introduce a batching dwell or hold a grant while waiting for another home | Excluded | The skewed production-shaped fixture produced no useful cohort and the two-home settlement regressed. [Relay evidence](indexing-and-relays.md) |
| Tune an isolated trigger or term scan as the primary throughput fix | Excluded | The measured saving fell orders of magnitude short of the workload gap. [Detail evidence](subject-detail-hydration.md) |
| Optimize only one route as the mixed throughput strategy | Excluded | Even with Search cost removed, Detail and Create exceed the recorded CPU budget. [Capacity bounds](capacity.md) |
| Preload hydration JavaScript and CSS together | Excluded | The measured Web control worsened LCP. [Web evidence](transactions-and-web.md) |
