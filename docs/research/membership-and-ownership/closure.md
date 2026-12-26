# Account closure, cancellation and public contributions

[Current contract](../../accounts.md)

Losing access, closing an account and withdrawing published work have different effects. These product comparisons illustrate the distinction. Use [Accounts](../../accounts.md) for the current contract.

## Method and evidence boundaries

Official product documentation, the GDPR, EDPB material and pinned upstream source were inspected. No reference repository was installed, built or executed. Shallow reference clones are under `.temp/account-deletion-refs/{mastodon,discourse,keycloak,hydra,zitadel}/`. The task's suggested external clone directory conflicts with its worktree-only write restriction; this report follows the write restriction and AGENTS.md's `.temp/` rule.

REZICS was examined at base commit `b83e8ec43c3056755cc6593b35dafa2e52f2e7f0`. Local links below refer to that design as inspected. The consent cleanup rule supplied with the research question is treated as intended companion work, not as an already implemented sweeper. Absence of a documented product guarantee is reported as such, rather than filled in from third-party answers.

## Product comparison

| Product | Cancellation and export | Public contributions and attribution |
| --- | --- | --- |
| GitHub | Personal deletion is irreversible; back up first. The personal-data archive and repository backups are distinct. Organization deletion is also irreversible. A 90-day name-reuse restriction is not a recovery window. | Owned repositories and their contents are deleted. Contributions to other people's repositories need separate treatment: Enterprise Server explicitly retains issues, pull requests and comments under `ghost`. This is an Enterprise Server guarantee, not proof that every GitHub.com surface behaves identically. Distributed Git copies are outside a profile deletion's reach. |
| Mastodon | Self-deletion marks the account deleted, queues cleanup and signs out immediately; it has no cancellation stage in that path. CSV relationship/list exports and a requested posts/media archive are available beforehand. The documented 30-day migration cooldown is not a deletion window. | Deletes profile, posts and media and sends federated deletion activities; reserves the username. Unresolved reported posts can remain soft-deleted as moderation evidence. Deletion propagation cannot guarantee destruction of independently retained remote copies. |
| Reddit | Permanent and unrecoverable; request and download the data export first. Requests may take up to 30 days, which is export processing time. | Posts and comments remain but are disassociated from the account; delete them separately before closing if removal is wanted. Messages/chats can also remain. This is a deleted-user attribution model, not a guarantee that identifying text has become anonymous. |
| X | Deactivation lasts 30 days; logging back in can reactivate. Permanent deletion follows without reactivation. Download the archive before deactivation. Third-party application access should be revoked to avoid unintended reactivation. | The public profile becomes unavailable during deactivation; after deletion the old account/posts cannot be accessed through that account. Other people's mentions of the old handle remain without a profile link. Sent direct messages are deleted after the window. Search-engine and independently held copies are not removed by this process. |
| Discourse | No universal cooling-off period in the inspected paths. Self-deletion eligibility depends on site settings and post count; an archive export job exists. Staff have distinct delete and anonymize operations. | Delete refuses an account with posts unless the caller also requests post deletion; that path invokes the post destroyer. Anonymize preserves the account ID and posts, generates an `anon…` username, replaces identity/profile fields and removes authentication associations. IP treatment is optional and staff logging can retain prior identity. |
| Wikipedia | Courtesy vanishing is a rename and lock process, not account deletion or a timed cancellation scheme. MediaWiki's page export can include revision history; it is not an account-wide private-data export. | Contributions and usually old talk signatures remain. The account is renamed to `Renamed user …`, locked and its email removed. Attribution/history obligations explain this policy, but vanishing does not promise anonymity, erase sanctions, or replace statutory privacy requests. |
| Google | Offers download before deletion. Recovery may be possible for an unspecified period; account help does not guarantee one fixed recovery duration. Google's general retention description says system deletion usually takes about two months, often including up to a month of recovery, and encrypted backup removal can take up to six months. | Account help describes loss of account content and access; product-specific rules still matter. Maps reviews are public, attributed and individually removable. The cited documentation does not settle the account-deletion fate of every Maps review or factual map edit; do not infer a universal catalogue-history cascade. |

Primary product sources:

- GitHub: [personal deletion](https://docs.github.com/en/account-and-profile/how-tos/account-management/deleting-your-personal-account), [personal-account reference](https://docs.github.com/en/account-and-profile/reference/personal-account-reference), [personal archive](https://docs.github.com/en/get-started/archiving-your-github-personal-account-and-public-repositories/requesting-an-archive-of-your-personal-accounts-data), [Enterprise Server user deletion](https://docs.github.com/en/enterprise-server%403.20/admin/managing-accounts-and-repositories/managing-users-in-your-enterprise/deleting-users-from-your-instance), and [organization deletion](https://docs.github.com/en/organizations/managing-organization-settings/deleting-an-organization-account).
- Mastodon: [moving, exports and deletion](https://docs.joinmastodon.org/user/moving/); source [self-deletion controller][m-controller], [worker][m-worker] and [deletion service][m-delete]. The controller queues deletion directly; a 30-day constant elsewhere in the deletion-request model must not be mistaken for this self-deletion path.
- Reddit: [deletion's effect on content](https://support.reddithelp.com/hc/en-us/articles/360043047932-If-I-delete-my-account-what-happens-to-my-username-posts-and-comments) and [data requests](https://support.reddithelp.com/hc/en-us/articles/360043048352-How-do-I-request-a-copy-of-my-Reddit-data-and-information).
- X: [deactivation and deletion](https://help.x.com/en/managing-your-account/how-to-deactivate-x-account), [detailed deactivation guidance](https://help.x.com/en/managing-your-account/how-to-deactivate-x-account?lang=ja) (the indexed variant includes English profile/mentions and application-access explanations), [reactivation](https://help.x.com/en/managing-your-account/how-to-reactivate-x-account) and [archive download](https://help.x.com/en/managing-your-account/how-to-download-your-x-archive).
- Discourse: [anonymizer][d-anonymize], [asynchronous cleanup][d-job], [destroyer][d-delete], [self-deletion authorization][d-guardian] and [archive export][d-export]. These are configurable implementation observations, not a promise about every hosted instance.
- Wikipedia: [English Wikipedia courtesy vanishing](https://en.wikipedia.org/wiki/Wikipedia:Courtesy_vanishing), [Wikimedia account vanishing](https://meta.wikimedia.org/wiki/Account_vanishing) and [MediaWiki export](https://www.mediawiki.org/wiki/Help:Export).
- Google: [account deletion](https://support.google.com/accounts/answer/32046?hl=en), [retention](https://policies.google.com/technologies/retention?hl=en) and [Maps review management](https://support.google.com/maps/answer/6230175). Google's published times describe its systems, not legal safe harbours for REZICS.

### Organizations and automated accounts

GitHub permits organization owners to delete the organization, warns about owned resources and recommends backup; its instructions do not require removing every member first. A person's deletion requires resolving organization ownership or membership first. Organization membership does not make the members' personal accounts disposable organization data. GitHub distinguishes organizations, personal accounts and customer-managed machine users; the inspected documentation does not establish an automatic machine-account cascade when an operator leaves. See [account types](https://docs.github.com/en/get-started/learning-about-github/types-of-github-accounts) and the deletion sources above.

ZITADEL uses a different tenant boundary: [organization deletion](https://zitadel.com/docs/reference/api/org/zitadel.org.v2.OrganizationService.DeleteOrganization) deletes its users, projects and grants. This is evidence for explicitly documenting ownership and cascade boundaries, not a suitable default for deleting independent REZICS members. The sources do not share a universal rule for bots or organizations. The common concern is avoiding orphaned authority and surprising deletion of somebody else's resources.

## Identity-provider deletion is a separate lifecycle

| Server | Observed deletion/revocation behaviour | What remains a separate responsibility |
| --- | --- | --- |
| Keycloak | User removal deletes JPA consents, role/group mappings and the user entity; credentials cascade. A user-removed event clears online/offline sessions, including persistence. Self-service deletion is an opt-in required action/permission rather than a universal cancellation stage. | Event retention is configured separately; a deletion event can itself contain identifying details. Federated stores and relying-party data require their own handling. Offline JWT verification cannot learn about deletion merely because a database row disappeared. |
| Ory Hydra | Hydra manages OAuth, not a person's credential/account store. Deleting login sessions explicitly does **not** invalidate tokens. Consent revocation and token-chain deletion are separate operations. | The application must coordinate its identity store, login sessions, grants/tokens, clients, application sessions and audit retention. Deleting an upstream identity alone is insufficient. |
| ZITADEL | Self-deletion is permanent; normal user reads stop finding the user and its sessions/tokens are invalidated. Source projections delete user, authentication-method and session rows on removal events. | Events remain auditable after deletion. Projection deletion is not evidence of physical erasure of historical event payloads, backups or external application sessions. Do not assume per-user cryptographic erasure without verifying it. |

Keycloak evidence: [server administration guide](https://www.keycloak.org/docs/latest/server_admin/), [self-deletion action and event][k-self], [user removal][k-user], [JPA removal][k-jpa], [credential entity cascades][k-entity], [session removal][k-sessions], [user-event listener][k-listener] and [event retention documentation][k-events]. The last source distinguishes event storage/expiration from user lifetime.

Hydra evidence: [login and consent API handlers][h-handler] and [SQL consent revocation][h-sql]. The public snapshot deletes token chains found through consent flows. Ory's [October 2026 release announcement](https://changelog.ory.com/announcements/ory-network-ory-hydra-ory-kratos-ory-keto-ory-polis-v26-4-4-released) describes broader subject/client revocation, including chains without surviving consent flows, and warns that stateless JWTs can remain valid until expiry. That announcement covers Ory Network and licensed releases; it is newer than the inspected July public-source snapshot. Do not claim that the snapshot already contains the announced fix. Test coverage of grant types and orphaned token chains matters more than assuming a single consent-delete endpoint covers everything.

ZITADEL evidence: [self-deletion guide](https://zitadel.com/docs/guides/manage/user/self-deletion), [append-only event-store overview](https://zitadel.com/docs/concepts/eventstore/overview), [removal command][z-remove], and [user][z-user], [authentication-method][z-auth] and [session][z-session] projections. The inspected source supports logical removal, not a claim that every historical identifier is physically destroyed.

[RFC 7009, sections 2 and 3](https://www.rfc-editor.org/rfc/rfc7009), requires refresh-token revocation support and recommends access-token revocation support. It discusses propagation and the difficulty of immediately revoking self-contained tokens without additional interaction. It does not prescribe account-deletion recovery windows or require keeping consent rows for a token lifetime. Immediate denial and eventual physical deletion are different requirements.

## Patterns the sources share

1. Account access, public contributions, and private identity records have separate lifetimes. A successful logout is not complete erasure; a surviving public contribution need not preserve a live identity.
2. Export precedes irreversible loss of access. Export availability is common, but its scope varies and its preparation time is not a cancellation period.
3. There is no common cooling-off duration: X has 30 days, several services make deletion irreversible immediately, and Google describes recovery without one universal account-help deadline.
4. Community/history systems often preserve contributions with replacement attribution; personal publishing systems can instead remove them. Neither approach establishes a universal rule for reviews or catalogue edits.
5. Ownership and delegation need explicit resolution. An organization/tenant boundary determines whether users are independent members or owned identities. Bots require an operator policy, not an inferred identity-provider cascade.
6. Revocation must cover sessions, refresh capability and all grant types. Audit/event retention and remote copies need separate rules. A generic deleted-user label is only one layer of privacy work.

[d-anonymize]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/services/user_anonymizer.rb
[d-delete]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/services/user_destroyer.rb
[d-export]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/jobs/regular/export_user_archive.rb
[d-guardian]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/lib/guardian/user_guardian.rb
[d-job]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/jobs/regular/anonymize_user.rb
[h-handler]: https://github.com/ory/hydra/blob/4174065ffb052799890f7480f5360a877a67ffc1/consent/handler.go
[h-sql]: https://github.com/ory/hydra/blob/4174065ffb052799890f7480f5360a877a67ffc1/persistence/sql/persister_consent.go
[k-entity]: https://github.com/keycloak/keycloak/blob/919a8316c3637adb1c9fbe82706309f5b31539e6/model/jpa/src/main/java/org/keycloak/models/jpa/entities/UserEntity.java
[k-events]: https://github.com/keycloak/keycloak/blob/919a8316c3637adb1c9fbe82706309f5b31539e6/docs/documentation/server_admin/topics/events.adoc
[k-jpa]: https://github.com/keycloak/keycloak/blob/919a8316c3637adb1c9fbe82706309f5b31539e6/model/jpa/src/main/java/org/keycloak/models/jpa/JpaUserProvider.java
[k-listener]: https://github.com/keycloak/keycloak/blob/919a8316c3637adb1c9fbe82706309f5b31539e6/model/infinispan/src/main/java/org/keycloak/models/sessions/infinispan/InfinispanUserSessionProviderFactory.java
[k-self]: https://github.com/keycloak/keycloak/blob/919a8316c3637adb1c9fbe82706309f5b31539e6/services/src/main/java/org/keycloak/authentication/requiredactions/DeleteAccount.java
[k-sessions]: https://github.com/keycloak/keycloak/blob/919a8316c3637adb1c9fbe82706309f5b31539e6/model/infinispan/src/main/java/org/keycloak/models/sessions/infinispan/InfinispanUserSessionProvider.java
[k-user]: https://github.com/keycloak/keycloak/blob/919a8316c3637adb1c9fbe82706309f5b31539e6/server-spi/src/main/java/org/keycloak/models/UserManager.java
[m-controller]: https://github.com/mastodon/mastodon/blob/4e7c02372b1e26e1a237739243ccdc4820c32fd5/app/controllers/settings/deletes_controller.rb
[m-delete]: https://github.com/mastodon/mastodon/blob/4e7c02372b1e26e1a237739243ccdc4820c32fd5/app/services/delete_account_service.rb
[m-worker]: https://github.com/mastodon/mastodon/blob/4e7c02372b1e26e1a237739243ccdc4820c32fd5/app/workers/account_deletion_worker.rb
[z-auth]: https://github.com/zitadel/zitadel/blob/697dce489fa42141d7b32aaf39a34febdbe888c7/internal/query/projection/user_auth_method.go
[z-remove]: https://github.com/zitadel/zitadel/blob/697dce489fa42141d7b32aaf39a34febdbe888c7/internal/command/user.go
[z-session]: https://github.com/zitadel/zitadel/blob/697dce489fa42141d7b32aaf39a34febdbe888c7/internal/query/projection/session.go
[z-user]: https://github.com/zitadel/zitadel/blob/697dce489fa42141d7b32aaf39a34febdbe888c7/internal/query/projection/user.go
