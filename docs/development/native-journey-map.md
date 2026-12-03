# Native journey map

This index is a starting map, not a coverage or passing-results certificate. The linked Goal inventories retain
authority over full coverage, including negative cases and promotion. Run these scenarios through their owning
package check. The Kernel path prefix is `services/kernel/test/`; use a single file or an exact Bun test name
when selecting the smallest real proof. No route listed here implies public activation.

| User journey | Native anchors | Next missing composition or performance evidence |
| --- | --- | --- |
| Author, publish, find and read a Book | `content/own-drafts-http.test.ts`, `content/hosted-publication-point-http.test.ts`, `content/hosted-chapter-languages.test.ts`, `content/hosted-version-navigation.test.ts`, `library/progress-http.test.ts` | Join authoring, explicit publication, anonymous translation reads and signed-in return to the same checkpoint in one native fixture. Measure authored and long-work paths separately. |
| Discover a Book or another catalogue Subject | `search/universal-subject-api.test.ts`, `search/discovery-user-cases.test.ts`, `search/released-relation-source.test.ts`, `performance/composed-discovery-user-cases.test.ts` | Search to exact literary identity, Edition and owned Library state in one native case. Match the same result set, ordering, rights and freshness before timing. |
| Browse public Zones and return to an admitted list window | `zones/directory.test.ts`, `zones/page-replay.test.ts`. Web coverage is in `apps/web/tests/native/zone-directory-introductions.host.test.ts` and `apps/web/tests/native/zone-single-list-return.host.test.ts`. | Check anonymous directory disclosure independently of the granted source read. The mounted return should resend the exact cursor, show the same member and retain the successor. |
| Create, join, manage and restore a Realm | `community/creation-membership-persona-http.test.ts`, `community/container-lifecycle.test.ts`, `community/ban-protected-http.test.ts` | Include settings delegation and revocation, role and ban outcomes, and real workflow acknowledgement. Keep Realm management separate from public browsing load. |
| Browse a Board, start a Thread, reply and moderate | `content/global-board-directory.test.ts`, `content/thread-persona-http.test.ts`, `content/thread-reading-page-native.test.ts`, `content/moderation-decisions-http.test.ts`. W29 in `apps/web/tests/native/first-public-community.host.test.ts`. | Confirm the mounted directory, Thread publication and exact reply on one selected revision. Keep the different personas and state transitions in the fixed workload. |
| Rate a Work and read its public figure | `rating/vote-http.test.ts`, `rating/public-figure-http.test.ts`. W30 in `apps/web/tests/native/subject-rating.host.test.ts`. | Use `^W30` to select signed-in save, reload and clear. Select the separate anonymous figure case to verify the five-vote threshold. |
| Continue reading, organize and transfer a Library | `library/continue-user-cases.test.ts`, `library/collection-http.test.ts`, `library/collection-publication-http.test.ts`, `library/list-import-vndb-http.test.ts`, `library/list-import-bangumi-http.test.ts`, `library/library-export-http.test.ts` | Stabilize account, profile, collection and import workloads with exact durable effects. Measure background job delay separately from enqueue and read time. |
| Follow a community and receive its updates | `library/zone-follows-http.test.ts`, `community/leave-follow-http.test.ts`, `content/feed-space.test.ts`, `content/realm-space-follow-journey.test.ts`. Web coverage is in `apps/web/tests/native/realm-following-feed.host.test.ts`. | Verify explicit Space Follow, later Realm Thread delivery in Home Following, and removal after explicit Unfollow. Realm membership and Board watch have separate state. |
| Manage account, session, privacy and authority | `access/account-profile-http.test.ts`, `access/public-identity-read.test.ts`, `access/session-revocation.test.ts`, `access/governance-reach-commands.test.ts`; Auth: `services/auth/test/growth-website-refresh.test.ts`, `services/auth/test/erasure-native.test.ts` | Establish combined Auth/Kernel operation rates. Distinguish receipt replay from a new governance command, and current revocation from expiry. |
| Pay, use and retain a purchase; reconcile balances privately | `commerce/exposure.test.ts`, `commerce/paid-content-journey.test.ts`, `economy/access-fence.test.ts` | Fixed-Edition baselines do not prove the [new Work and support jobs](../goals/commerce.md#private-consumer-capability-verification). Verify closed defaults and exact money/access effects before throughput. |

This initial pass does not enumerate all routes. For other product modules and extension surfaces, keep their
existing [Goal inventory](../goals/README.md) and applicable API, work, access, restore and performance evidence
explicit; add missing scenario bindings next to their owners rather than inferring them from this table.

The [W29/W31 Web host suite](../../apps/web/tests/native/first-public-community.host.test.ts) also contains the
focused CI-QA-01 Realm question selection. The keyboard and touch walks check the edited Post from Inbox and the
selected historical revision from the Answered Board, including both list returns.
