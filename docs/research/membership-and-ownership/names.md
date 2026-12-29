# Which account names can be reused?

[Current contract](../../capabilities/accounts/identity.md)

A name change can break a link or send someone to the wrong person. Compare the reservation, redirection and release choices below. [REZICS account identity](../../capabilities/accounts/identity.md)

## Characters, case and length

Lengths exclude an `@` presentation prefix. A hosted AT Protocol subdomain prefix is different from the entire DNS handle.

| Product | Alphabet and punctuation | Case and length | Primary evidence |
| --- | --- | --- | --- |
| GitHub | ASCII letters and digits, single hyphens; no leading/trailing or consecutive hyphens. | 1–39 characters. Case is preserved for presentation; API organization-name lookup explicitly ignores case. Enterprise managed-account suffix rules are a separate exception. | [Signup rules][gh-signup], [username normalization reference][gh-normalize], [organization API][gh-org-api]. |
| GitLab | Non-accented letters, digits, `_`, `-`, `.`; cannot start with punctuation or end in a period or reserved extension such as `.git`. | 2–255 characters. Route uniqueness is case-insensitive. | [Profile documentation][gl-profile]; `lib/gitlab/path_regex.rb` and `app/models/route.rb` in [GitLab source][gl-source]. |
| Mastodon | Local usernames contain ASCII letters, digits and `_`. | 1–30 characters; local uniqueness and lookup ignore case. | `app/models/account.rb` and `app/validators/unique_username_validator.rb` in [Mastodon source][ma-source]. |
| AT Protocol | ASCII DNS labels: letters, digits and internal hyphens, dot-separated, at least two labels. Each label is 1–63 characters; final label starts with a letter. No trailing dot. Internationalized names use ASCII punycode. | Lowercase normalization; entire handle at most 253 characters. The syntactic minimum is 3 (`a.b`), but syntactic validity does not establish a registrable or resolvable domain. | [Handle specification][at-handle], `packages/syntax/src/handle.ts` in [AT Protocol source][at-source]. |
| Bluesky/reference PDS hosted names | Protocol syntax plus provider restrictions. The inspected PDS accepts one prefix under a supported service domain, without another dot. | Hosted prefix 3–18 characters; protocol lowercasing still applies. This is a service restriction, not an AT Protocol-wide limit. | `packages/pds/src/handle/index.ts` in [AT Protocol source][at-source]. |
| Reddit | Historical official validator accepts word characters and hyphens, ordinarily giving letters, digits, `_`, `-`; its Unicode word-character expression must not be represented as a current ASCII-only specification. | Historical source: 3–20, case-insensitive account lookup with preserved spelling. Current help confirms finalized spelling, including capitalization, cannot change; it does not fully restate the current signup alphabet/limits. | `r2/r2/lib/validator/validator.py` and `r2/r2/models/account.py` in the [2017 archived source][rd-source]; [current username help][rd-rename]. |
| X | Published signup/change rules allow letters, digits and `_`; no spaces. | New names 5–15 characters. Uppercase letters are allowed; the inspected official rules do not specify the case-folding algorithm. Do not infer case-sensitive ownership or a Unicode folding rule from that omission. | [Change-handle help][x-rename], [registration rules][x-rules]. |
| Discord, after the username change | ASCII `a-z`, digits, `_`, `.`; no consecutive periods. Leading/trailing periods are allowed. | 2–32; forced lowercase and explicitly case-insensitive. Separate non-unique display names can contain other characters. | [New usernames and display names][dc-names]. |
| Lemmy | Inspected main-branch validator permits an ASCII Latin, Arabic or Cyrillic alternative, each with digits and `_`; it does not permit arbitrary script mixing or hyphens. | 2–20 UTF-16 code units; local lookup and collision checks lowercase the name. This snapshot is not a guarantee for older deployed releases. | `crates/utils/src/utils/validation.rs` and `crates/db_schema/src/impls/person.rs` in [Lemmy source][le-source]. |
| Discourse | Default ASCII letters, digits, `_`, `-`, `.`; starts with alphanumeric or `_`, ends alphanumeric; adjacent special characters and confusing file extensions are rejected. Unicode is an opt-in site setting with additional validation. | Default 3–20 grapheme clusters, configurable; validator also has a 60-character ceiling. Stores normalized spelling and lowercase lookup field. | `config/site_settings.yml`, `app/models/username_validator.rb`, `app/models/user.rb` in [Discourse source][di-source]. |

The common pattern is a distinct, constrained lookup identifier and a more expressive display name, with case variants prevented from becoming different owners. There is no common minimum or maximum: GitLab's 255 and DNS's 253 serve very different URL systems from Discord's 32 or X's 15. Restricting REZICS to ASCII avoids Unicode confusable and normalization policy in the handle; it does not prevent misleading ASCII names or impersonation through display names.

## Reservations and their maintenance

Route collisions and assertions of authority are different reasons to reserve a name. A service at `/@handle` need not reserve every ordinary root path: `/help` and `/@help` do not collide. It may still reserve `help` because visitors could mistake that profile for official support.

| Source | What is reserved or checked | Maintenance mechanism and limits |
| --- | --- | --- |
| GitLab | `TOP_LEVEL_ROUTES` and separate project/group path restrictions in `lib/gitlab/path_regex.rb`. | Version-controlled lists beside route validation; a comment requires top-level routes to be added. Apply the appropriate list for the path level, not every word in the file to every account. [Source][gl-paths]. |
| Mastodon | Local `UsernameBlock` records; exact or partial matching, normalization including common substitutions, and an option to permit use with approval. Authentication integrations can also reserve names. | Instance administrators manage records through the admin controller. This inspected version uses the model and validator, rather than relying on descriptions of an older `reserved_usernames` setting. [Model][ma-blocks], `app/validators/unreserved_username_validator.rb`. |
| AT Protocol / Bluesky PDS | Protocol disallows certain special-use suffixes for handles; the PDS separately checks a `reservedSubdomains` list containing service words, common reserved prefixes and famous accounts. | Code-reviewed service list with an explicit privileged override. Protocol syntax does not create a global registry of famous people or brands. [PDS list][at-reserved], [syntax source][at-syntax]. |
| Discourse | Configurable `reserved_usernames`, mandatory names, wildcard matching, watched words, user/group collisions and dynamic clashes with `/u/...` routes. | Defaults in site settings plus administrator configuration; `UsernameValidator.clashing_with_existing_route?` asks the router rather than relying solely on a copied list. [Settings][di-settings], [validator][di-validator], `app/models/user.rb`. |
| Lemmy | Creation checks an instance-configured slur expression and existing local people, including deleted records. | Instance policy and registration controls. No central famous-name or comprehensive route-reservation list was found in the inspected creation path. `crates/api/api_crud/src/user/create.rs` and [person model][le-person]. |
| GitHub, Reddit, X, Discord | Public policies cover inappropriate claims, platform/staff impersonation and availability. X explicitly restricts staff/platform-related names; Discord prohibits names impersonating its staff/system messages as well as other entities. | No complete, officially licensed public reserved-name list was located for these hosted services. Published eligibility rules are not an exhaustive dump of their internal reservations. [GitHub policy][gh-names], [Reddit impersonation][rd-impersonation], [X rules][x-rules], [Discord rules][dc-names]. |
| Generic open list | `shouldbee/reserved-usernames` supplies text, JSON, CSV and SQL representations. | Its README asks contributors to edit the text source, regenerate formats and submit a pull request. Last inspected commit is from 2021; it is a starting checklist, not authoritative routing data for REZICS. [Repository][reserved-source]. |

For REZICS, maintain one reviewed registry with canonical name, reason, scope and review notes. Derive actual route collisions from REZICS routing; add a short explicit list for official staff/support/security/brand identities. Check the same registry on human registration, organization creation and rename, including administrative operations unless a specifically authorized assignment is being made. Keep dynamic dispute holds separate from static routing reservations. Record changes and test them against routes when a route is added.

Do not automatically reserve every catalogue title or every well-known person's name. Ordinary names have legitimate shared uses, and the catalogue can contain fictional characters, products and works. A small preventive list can protect unusually high-risk identities; larger claims need evidence and review. The Bluesky famous-account list demonstrates that pre-reservation is possible, not that popularity creates universal ownership rights.

## Rename, redirection, reclamation and deletion

“Redirect” below distinguishes a public profile from a repository URL, an account-migration notice or an internal alias. A recovery window before deletion completes is not necessarily the handle's release deadline.

| Product | Rename and old-name resolution | Can someone else claim it? | Deletion |
| --- | --- | --- | --- |
| GitHub | Rename is supported. Old **profile** URLs return 404; repository URLs and Git operations usually redirect. Certain widely used repository/action/container owner-name combinations are permanently retired. | Old username becomes available immediately. A later owner can override repository redirects by creating the corresponding repository. Retirement of a repository name is not retirement of the entire username. | Deleted personal account's username becomes available after **90 days**. [Changes][gh-rename], [redirect exceptions][gh-reference], [deletion reference][gh-deletion]. |
| GitLab | Namespace changes redirect affected project web/Git URLs while the original path remains unclaimed; not a fixed-duration promise of a profile alias. | A user, group or project reclaiming the original path ends the relevant redirect. | Pending deletion blocks the name; after actual deletion anyone can register it. Completion is generally 1–2 hours but can take up to seven days for accounts with many contributions. [Repository paths][gl-redirect], [account deletion][gl-delete]. |
| Mastodon | An existing username is not edited in place. A redirect or migration points the old account to a different account; the old account remains the owner of its name. Redirect can be canceled; there is no fixed expiry in the documented process. | Migration is not release of the old username. | Deleted profile's username remains unusable indefinitely, including by its former owner. [Moving and deletion][ma-moving]. |
| AT Protocol / Bluesky | Handle can change while DID remains identity. Protocol specifies resolution, not old-profile HTTP redirects or alias duration. Hosted Bluesky explicitly reserves the **most recent** `.bsky.social` name when switching to a custom domain. | That hosted reservation does not retire every previous name. A custom domain can change hands according to its domain lifecycle; no platform can promise permanent control of all former DNS names. | No protocol-wide hold. Reference PDS deletion removes actor/account records; selected hosted Bluesky policy pages give no general deleted-name retention guarantee. Do not equate the reference implementation with a hosted-service promise. [Specification][at-handle], [hosted reservation announcement][bs-domain], `packages/pds/src/account-manager/helpers/account.ts` in [source][at-source]. |
| Reddit | A finalized username cannot be renamed, including capitalization. No rename alias mechanism is needed. | An inactive or deleted username is not a new-name opportunity under the documented policy. | Deleted username cannot be reused by anyone, even the original owner. [Username help][rd-rename]. |
| X | Ordinary rename preserves the account's followers/messages, with no protective old-profile redirect promise. | Previous username is immediately available under ordinary change rules. **Handle Marketplace** is a distinct current path for eligible requests for inactive handles; its transfers freeze the former handle for an unspecified period. | Deactivation has a 30-day recovery window before permanent deletion. This does not guarantee a particular name will be claimable exactly on day 31; suspended/deactivated names and marketplace decisions also affect availability. [Change][x-rename], [deactivation][x-delete], [availability][x-rules], [marketplace][x-market]. |
| Discord | New global usernames may change twice per week. The transition from `name#discriminator` included temporary legacy friend lookup and an optional old-name badge; those are not permanent username redirects. | Inspected official help does not promise an ordinary rename quarantine length or permanent reservation. Frequently repeated 14-day reuse claims are not established by this source. | Current help specifies **15 days** pending deletion, then irreversible deletion. It does not specify exactly when, or whether, the old username becomes claimable. [Username transition][dc-names], [deletion][dc-delete]. |
| Lemmy | Settings update display name, not actor username; no self-service username rename/redirect was found in the inspected settings path. | Current and deleted local person rows are considered by collision checking. | Normal `Person::delete_account` retains name while erasing profile information and marking deleted, so that path has no time-based release. Administrative physical purge should not be assumed to have the same retention guarantee. [Person model][le-person], `crates/api/api/src/local_user/save_settings.rs`, `crates/api/api_crud/src/user/delete.rs` in [source][le-source]. |
| Discourse | Default self-service username-change period is three days after account creation; staff can change names. Inspected changer updates the current username and schedules reference updates; it creates no protected old-name alias. | Availability checks current user/group names and reservations, not a retired-name ledger; an unreserved old name is therefore reusable in the inspected implementation. No durable old-profile redirect guarantee was found. | Ordinary `UserDestroyer` destroys the user row without a username hold. Anonymization is a separate operation. Explicit site reservations can still block a name. [Settings][di-settings], [changer][di-changer], [destroyer][di-destroyer], `app/models/user.rb` in [source][di-source]. |

The inspected GitLab source also records vacated/deleted **project** paths in `Authn::BurnedProjectRoute`, keyed by organization and original project ID. This is an additional project-path protection, not a permanent user-handle reservation; the documented namespace redirect/reclamation rule should not be read as unrestricted reuse of every project URL. See [the model][gl-burned] and `app/models/route.rb`.

These policies form several families, not one majority rule that can dictate REZICS retention:

- Immediate reuse with weak or no profile continuity: GitHub and ordinary X rename.
- Conditional forwarding until takeover: GitLab namespace paths.
- Stable account identity beneath a mutable handle: AT Protocol's DID; within other products, account IDs and retained relationships serve a similar purpose.
- Strong non-reassignment: Reddit and Mastodon deletion, and the inspected Lemmy tombstone path.
- Operator-defined or undocumented release details: Discord and instance-administered software.

Redirecting a URL while allowing a new owner to override it creates a deliberate takeover boundary. Permanently forwarding every old name can also expose an unwanted identity connection. A product needs separate rules for continuity, privacy and allocation; a single expiring “reserved” state cannot express all three.

## Impersonation, catalogue identities and disputes

| Product | What the primary sources establish |
| --- | --- |
| GitHub | Similar names alone do not establish impersonation; misleading identity or affiliation does. Trademark confusion is evaluated in context, with a chance to clarify in some cases. A valid trademark complaint can lead to releasing a username, but apparent inactivity alone is not a release entitlement. Buying/selling or squatting can be enforced separately. [Impersonation][gh-impersonation], [trademark policy][gh-trademark], [username policy][gh-names]. |
| GitLab | Current GitLab.com policy treats user and top-level group names as first-come, with no automatic priority for a trademark holder; parties generally resolve trademark disputes themselves or through legal process. Separately, name-squatting review uses inactivity/ownership criteria, generally including two years since sign-in and whether the user solely owns active projects. Where data exists, notice and a two-week response period can precede release. [Intellectual-property and name-squatting policy][gl-ip]. |
| Mastodon | Moderation and username-block administration belong to each instance. Reports, warnings, suspensions and appeals are local mechanisms; there is no network-wide adjudicator awarding a celebrity's name across all domains. Migration is not proof of real-world identity. [Moderation documentation][ma-moderation], [username-block model][ma-blocks]. |
| AT Protocol / Bluesky | DNS control plus bidirectional DID verification proves control of a handle, not a legal or catalogue identity. Bluesky prohibits deceptive impersonation, handle squatting and deceptive identity changes; clearly labeled parody/fan/fictional accounts are allowed. Provider enforcement and appeals are separate from protocol syntax. [Handle specification][at-handle], [community guidelines][bs-guidelines]. |
| Reddit | Evaluate profile, avatar and activity for deceptive claims to be a person or entity; similarity alone is not the test. Clearly unofficial fan, parody and commentary uses can be allowed. Trademark reports require the rights holder or representative and concern confusion about source/affiliation; removal, notification and appeal do not establish an automatic right to receive a username. [Impersonation][rd-impersonation], [trademark overview][rd-trademark]. |
| X | Authenticity rules address deceptive impersonation, with conditions for parody/commentary/fan accounts. Impersonation and trademark have reporting routes. Squatting is prohibited, but an idle account alone does not prove it. The current marketplace is a separate allocation mechanism, so older blanket claims that inactive names can never be requested are incomplete. [Authenticity][x-authenticity], [reporting][x-report], [squatting][x-squatting], [marketplace][x-market]. |
| Discord | Username rules prohibit impersonation of an individual, group or organization, including Discord staff or system messages. The username rollout gave priority to some established/verified communities, not a general adjudicated property right over matching words. No automatic trademark-to-username transfer rule is specified in the inspected username document. [Username rules and rollout][dc-names]. |
| Lemmy | Instance registration controls, slur checks and moderation are the operational enforcement boundary in the inspected source. There is no protocol-wide famous-name allocation court. A local matching name alone is not evidence that the account represents a catalogue entity. `crates/api/api_crud/src/user/create.rs` and [person model][le-person]. |
| Discourse | Administrator reservations, watched words, staff username changes and local moderation are the mechanisms exposed by the inspected source. This is a site policy boundary, not a global Discourse trademark priority system. [Validator][di-validator], [settings][di-settings], [changer][di-changer]. |

The shared policy pattern is contextual deception review with operator enforcement, rather than automatically awarding every matching string to the most famous claimant. Trademark infringement, impersonation, inactivity and technical reservation are distinct grounds. GitHub and GitLab expressly differ on whether a trademark claim can produce an allocation remedy; that difference should be an explicit REZICS choice.

A catalogue entry is not an account, and its label is not proof of representation. A person may legitimately share a name with a known person; an organization may share a word with a work or product. “Official”, a matching avatar, false affiliation, linked-domain evidence and behavior provide context. Verified representation should attach the immutable account ID to the catalogue subject through governance review, not arise from owning its title as a handle.

[at-handle]: https://atproto.com/specs/handle
[at-reserved]: https://github.com/bluesky-social/atproto/blob/66ce7c5fde851be67c0b36362ef75ea3b0a46df6/packages/pds/src/handle/reserved.ts
[at-source]: https://github.com/bluesky-social/atproto/tree/66ce7c5fde851be67c0b36362ef75ea3b0a46df6
[at-syntax]: https://github.com/bluesky-social/atproto/blob/66ce7c5fde851be67c0b36362ef75ea3b0a46df6/packages/syntax/src/handle.ts
[bs-domain]: https://bsky.social/about/blog/4-28-2023-domain-handle-tutorial
[bs-guidelines]: https://bsky.social/about/support/community-guidelines
[dc-delete]: https://support.discord.com/hc/en-us/articles/212500837-How-to-Delete-your-Discord-Account
[dc-names]: https://support.discord.com/hc/en-us/articles/12620128861463-New-Usernames-Display-Names
[di-changer]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/services/username_changer.rb
[di-destroyer]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/services/user_destroyer.rb
[di-settings]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/config/site_settings.yml
[di-source]: https://github.com/discourse/discourse/tree/589325e2b8466178ee83acac9ec411de555a0093
[di-validator]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/models/username_validator.rb
[gh-deletion]: https://docs.github.com/en/account-and-profile/reference/personal-account-reference
[gh-impersonation]: https://docs.github.com/en/site-policy/acceptable-use-policies/github-impersonation
[gh-names]: https://docs.github.com/en/site-policy/other-site-policies/github-username-policy
[gh-normalize]: https://docs.github.com/en/enterprise-server@3.19/admin/managing-iam/iam-configuration-reference/username-considerations-for-external-authentication
[gh-org-api]: https://docs.github.com/en/rest/orgs/orgs#get-an-organization
[gh-reference]: https://docs.github.com/en/account-and-profile/reference/username-reference
[gh-rename]: https://docs.github.com/en/account-and-profile/concepts/username-changes
[gh-signup]: https://github.com/signup
[gh-trademark]: https://docs.github.com/en/site-policy/content-removal-policies/github-trademark-policy
[gl-burned]: https://github.com/gitlabhq/gitlabhq/blob/d7b9a6176ab4e279465ba3ee09922cde2b74de47/app/models/authn/burned_project_route.rb
[gl-delete]: https://docs.gitlab.com/user/profile/account/delete_account/
[gl-ip]: https://handbook.gitlab.com/handbook/security/security-operations/trustandsafety/intellectual-property-on-gitlab-com/
[gl-paths]: https://github.com/gitlabhq/gitlabhq/blob/d7b9a6176ab4e279465ba3ee09922cde2b74de47/lib/gitlab/path_regex.rb
[gl-profile]: https://docs.gitlab.com/user/profile/#change-your-username
[gl-redirect]: https://docs.gitlab.com/user/project/repository/#repository-path-changes
[gl-source]: https://github.com/gitlabhq/gitlabhq/tree/d7b9a6176ab4e279465ba3ee09922cde2b74de47
[le-person]: https://github.com/LemmyNet/lemmy/blob/594ad08936b010edc949ebd716278529fe191d28/crates/db_schema/src/impls/person.rs
[le-source]: https://github.com/LemmyNet/lemmy/tree/594ad08936b010edc949ebd716278529fe191d28
[ma-blocks]: https://github.com/mastodon/mastodon/blob/4e7c02372b1e26e1a237739243ccdc4820c32fd5/app/models/username_block.rb
[ma-moderation]: https://docs.joinmastodon.org/admin/moderation/
[ma-moving]: https://docs.joinmastodon.org/user/moving/
[ma-source]: https://github.com/mastodon/mastodon/tree/4e7c02372b1e26e1a237739243ccdc4820c32fd5
[rd-impersonation]: https://support.reddithelp.com/hc/en-us/articles/360043075032-Impersonation
[rd-rename]: https://support.reddithelp.com/hc/en-us/articles/204579479-Can-I-change-my-username
[rd-source]: https://github.com/reddit-archive/reddit/tree/753b17407e9a9dca09558526805922de24133d53
[rd-trademark]: https://support.reddithelp.com/hc/en-us/articles/25476777729556-Trademark-overview
[reserved-source]: https://github.com/shouldbee/reserved-usernames/tree/0302214e8c1363fc5877ce3343ef6262e8852e96
[x-authenticity]: https://help.x.com/en/rules-and-policies/authenticity
[x-delete]: https://help.x.com/en/managing-your-account/how-to-deactivate-x-account
[x-market]: https://help.x.com/en/using-x/x-handle-marketplace
[x-rename]: https://help.x.com/en/managing-your-account/change-x-handle
[x-report]: https://help.x.com/en/safety-and-security/report-x-impersonation
[x-rules]: https://help.x.com/en/managing-your-account/x-username-rules
[x-squatting]: https://help.x.com/en/rules-and-policies/x-username-squatting
