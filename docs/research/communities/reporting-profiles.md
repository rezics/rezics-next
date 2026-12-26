# What identifies a reported profile?

[Current contract](../../products/community/moderation.md)

Compare evidence for reporting the profile with evidence for reporting one of its posts. A reviewer needs to know which object was visible to the reporter. [Reports and appeals](../../products/community/moderation.md)

## Mastodon

- **File against an account.** The signed-in reporter opens the profile menu and selects **Report**. The modal
  displays the account's federated address. It binds the account's local database ID and starts without any
  status selected when opened from the profile. The flow takes a category, optional applicable rules and status
  selections, a note, and optional forwarding destinations for remote cases. The authenticated create handler
  resolves the target by ID and rejects an unavailable target. The report stores the target account key and the
  selected status IDs, category and comment. It has no submitted profile revision or copy of its display
  fields. A later account edit therefore leaves the case pointing to the same person while a current profile
  read can show different evidence. [User guide](https://docs.joinmastodon.org/user/moderating/#report) ·
  [profile action](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/javascript/mastodon/features/account_timeline/components/account_header.tsx#L552-L560) ·
  [account ID binding](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/javascript/mastodon/actions/reports.js#L9-L27) ·
  [form submission and receipt step](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/javascript/mastodon/features/ui/components/report_modal.jsx#L46-L76) ·
  [form and visible account label](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/javascript/mastodon/features/ui/components/report_modal.jsx#L150-L215) ·
  [server create](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/controllers/api/v1/reports_controller.rb#L3-L27) ·
  [report persistence](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/services/report_service.rb#L7-L42).
- **Receipt and withdrawal.** Successful submission returns a report ID, creation time, category, note, submitted
  evidence IDs and serialized target account. The modal shows thanks and offers separately invoked relationship
  actions. The ordinary API registers only report creation. The inspected client provides no durable reporter
  inbox or self-withdrawal route. Staff close or reopen the case under the separate report policy.
  [Response serializer](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/serializers/rest/report_serializer.rb#L3-L18) ·
  [ordinary route](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/config/routes/api.rb#L84-L92) ·
  [thanks and personal actions](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/javascript/mastodon/features/report/thanks.jsx#L27-L75) ·
  [staff report outcomes](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/controllers/admin/reports_controller.rb#L35-L48).
- **Account deletion.** The verified self-delete command signs the person out and schedules purge with the
  username reserved by default. Under that option the retained Account loses display name, bio, profile fields
  and images. An ordinarily unavailable profile stops rendering. Reports made by or against that account survive
  this branch of the purge, so staff can still open a case keyed to the retained account. That case can still
  hold the reporter's original free-text note. If there were unresolved reports with example statuses, the
  purge can preserve those statuses. The alternate purge that destroys the Account also destroys its incoming
  and outgoing reports. The two paths therefore have different retention consequences. The pinned reporter
  has only the original submit response. [Account deletion guide](https://docs.joinmastodon.org/user/moving/#delete) ·
  [self-delete](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/controllers/settings/deletes_controller.rb#L12-L42) ·
  [reserved username default](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/workers/account_deletion_worker.rb#L8-L16) ·
  [public unavailable response](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/controllers/concerns/account_owned_concern.rb#L36-L56) ·
  [hard-deletion associations](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/services/delete_account_service.rb#L56-L85) ·
  [profile scrub](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/services/delete_account_service.rb#L220-L246) ·
  [retained statuses and purge mode](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/services/delete_account_service.rb#L299-L316).
- **Enforcement.** `manage_reports` can inspect and resolve the report. A suspension from the same case is a
  separate account action. It reauthorizes the target, writes an action log and calls the native suspend command.
  The account policy requires both user and report administration privileges and role precedence over the target,
  and excludes the instance actor. The native action establishes the suspension.
  [Report policy](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/policies/report_policy.rb#L3-L14) ·
  [case action dispatch](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/controllers/admin/reports/actions_controller.rb#L11-L36) ·
  [account action](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/models/admin/account_action.rb#L140-L150) ·
  [account policy](https://github.com/mastodon/mastodon/blob/01cf5c103de6c46b649d4db38b517b51f8bdfb56/app/policies/account_policy.rb#L16-L25).

## Bluesky and Ozone

- **File against a DID.** A signed-in viewer of another profile opens the profile menu and chooses **Report
  account**, separate from **Report a link** and from post reporting. The form lets the reporter choose a reason,
  add optional detail and see the receiving labeling service. The client turns the displayed profile into
  an account `repoRef` holding its DID. Post reports use record coordinates including CID. The account path sends
  no profile record CID, display name, biography or avatar. The receiving Ozone service authenticates
  the submitter and commits a report event with that DID, reason and comment. A changed handle still addresses
  the same DID. Exact profile presentation would require an additional version reference. [Official reporting path](https://bsky.social/about/blog/09-04-2024-welcome) ·
  [profile action and separate link report](https://github.com/bluesky-social/social-app/blob/09f5d46c600a1d4acb1ca524baf45276d92d5ad7/src/view/com/profile/ProfileMenu.tsx#L525-L544) ·
  [form fields](https://github.com/bluesky-social/social-app/blob/09f5d46c600a1d4acb1ca524baf45276d92d5ad7/src/components/moderation/ReportDialog/index.tsx#L594-L626) ·
  [account versus record operands](https://github.com/bluesky-social/social-app/blob/09f5d46c600a1d4acb1ca524baf45276d92d5ad7/src/components/moderation/ReportDialog/action.ts#L61-L94) ·
  [client delivery to selected service](https://github.com/bluesky-social/social-app/blob/09f5d46c600a1d4acb1ca524baf45276d92d5ad7/src/components/moderation/ReportDialog/action.ts#L142-L169) ·
  [Ozone create handler](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/api/report/createReport.ts#L11-L64).
- **Receipt and withdrawal.** The pinned client shows success after the request, then closes the composer.
  Bluesky's inbox lets the reporter reopen the saved case. Ozone's point query selects the case ID and its
  authenticated creator. The authorized staff preview is a distinct exception. The reporter view surfaces
  pending or resolved status, original reason and note, and a separately mapped outcome. The inspected
  reporter inbox registers reads and preferences. Case closure is a staff command, and no self-withdrawal
  is exposed by these reporter paths. [Inbox product description](https://bsky.social/about/blog/10-30-2026-moderation-inbox) ·
  [submit feedback](https://github.com/bluesky-social/social-app/blob/09f5d46c600a1d4acb1ca524baf45276d92d5ad7/src/components/moderation/ReportDialog/index.tsx#L269-L299) ·
  [owner match](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/inbox/reports.ts#L36-L61) ·
  [staff preview exception](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/inbox/access.ts#L5-L17) ·
  [report and outcome mapping](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/inbox/reports.ts#L219-L279) ·
  [registered methods](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/api/index.ts#L103-L125) ·
  [staff closure](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/api/report/closeReports.ts#L13-L28).
- **Account deletion.** The standalone PDS delete path removes the account, sequences deletion and tears down
  the actor store. Ozone reads the reporter-owned case independently of the reported profile and can attach
  an authoritative deleted hosting status when known. The report detail shows current target status independently
  of its resolution. The other person's account preview fetches live data by DID and falls back to **Account
  unavailable** when the profile is absent. It has no current profile link in that state. An observed deletion
  can additionally show **Account deleted**. Staff can receive retained moderation status for a missing repo.
  This establishes behavior when a retained report and known deletion status exist. A deleted reporter loses
  their ordinary authenticated read path. The PDS deletion path gives no evidence that Ozone then purges
  the reporter's note. [PDS deletion](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/pds/src/api/com/atproto/server/deleteAccount.ts#L51-L81) ·
  [own-case read and optional status](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/api/inbox/getReport.ts#L13-L49) ·
  [hosting status mapping](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/inbox/report-subject-status.ts#L26-L48) ·
  [other-account preview input](https://github.com/bluesky-social/social-app/blob/09f5d46c600a1d4acb1ca524baf45276d92d5ad7/src/screens/ModerationInbox/components/ReportSubjectPreview/index.tsx#L54-L69) ·
  [profile fallback and link](https://github.com/bluesky-social/social-app/blob/09f5d46c600a1d4acb1ca524baf45276d92d5ad7/src/screens/ModerationInbox/components/ReportSubjectPreview/AccountSubjectPreview.tsx#L43-L84) ·
  [recipient status labels](https://github.com/bluesky-social/social-app/blob/09f5d46c600a1d4acb1ca524baf45276d92d5ad7/src/screens/ModerationInbox/components/util/reportedSubjectStatus.ts#L13-L27) ·
  [staff missing-subject fallback](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/api/moderation/getSubjects.ts#L78-L90).
- **Enforcement.** An account takedown or its reversal needs full moderator authority in Ozone
  `emitEvent`. The resulting action can create service-level labels and send downstream operations to
  configured services. A hosting account takedown by DID is a separate PDS endpoint with its own
  moderator-or-service check. Staff triage and report closure do not grant this authority.
  [Ozone authority](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/api/moderation/emitEvent.ts#L182-L203) ·
  [Ozone account effects](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/ozone/src/mod-service/index.ts#L949-L996) ·
  [PDS account authority](https://github.com/bluesky-social/atproto/blob/f80d3e37d6b1ece0e3229687d821dc114470fb1c/packages/pds/src/api/com/atproto/admin/updateSubjectStatus.ts#L8-L29).
