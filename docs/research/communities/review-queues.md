# Measuring the quality of a moderation queue

[Current contract](../../products/community/moderation.md)

To understand whether prioritization helps, separate the outcome of a review from the speed of reaching a case. The examples below use different units and denominators.

## Open-source precedents

### MediaWiki FlaggedRevs

BrowserOS opened English Wikipedia's live **Pages with edits awaiting review** and **Review log**. The queue offered
a **Since** column, page links and a **Review** diff link. Following the Since link flipped the exposed sort
direction. Only one pending row was present at that observation, so direction was verified at the control level.
The separate public log showed dated review entries. This publication workflow provides a visible way to find older
work and separately inspect past actions. Its public disclosure reflects that wiki's content model.
[Live pending queue][wiki-queue] · [live review log][wiki-log] · [extension guide][wiki-guide].

At the pinned REL1_45 revision, the tracked page row retains the stable revision and the timestamp of the first
edit after it. A later edit is grouped under the same page and does not reset that timestamp while the first edit
remains pending. The pager selects non-null pending timestamps and lets the user sort on that field. The displayed
age derives from the stored timestamp. The diff link compares the stable revision with the current one, so its
destination can change between list read and inspection. The submit path checks current `review` authority on that
title, resolves the selected revision and can reject a conflict with the supplied prior review timestamp. In the
approval path, a known prior review with identical flags returns without adding a second entry. A changed review
logs the performer, target, selected revision and previous stable revision. That branch demonstrates a duplicate
disposition guard at its observed state, with transport and concurrent replay remaining separate concerns.
[Pending clock][wiki-age-source] · [pager query][wiki-pager] · [sort control][wiki-sort] ·
[diff and age rendering][wiki-row] · [current submit check][wiki-right] ·
[duplicate approval guard][wiki-duplicate] · [audit event][wiki-audit].

Adopt the distinction between an open item's age and the date of a later edit or processing attempt. Use a
stable tie-breaker, explicit sort semantics and a bounded continuation if the owner later tests oldest-first.
Repeated edits can be useful to group in a wiki's page-level diff. Grouping all reports by target in REZICS
could hide a second independent report or attach an old review to a new exact revision. Use the native signal
and its exact target as the experiment's identity. A timestamp alone provides no evidence that the correct
old item remains reachable after a cursor move.

### Mastodon

The pinned Mastodon v4.7.7 staff flow opens Reports (`/admin/reports`), defaults to unresolved, pages by
report ID descending, groups the current Web page by target account, and opens an exact report. The detail shows report creation time,
assignment or resolver, and action history. The Web action can resolve or reopen the same report and calls the audit
logger after the report update. The role policy uses `manage_reports` for both viewing and updating reports. API
tokens additionally distinguish read from write scopes. Resolving sets actor and time, reopening clears those
current-row fields, and the retained action log supplies earlier actions. The authenticated workflow was traced
through official documentation and source in BrowserOS.
[Reports API design][mastodon-docs] · [UI list and grouping][mastodon-list] · [status filter][mastodon-filter] ·
[page ordering and commands][mastodon-controller] · [creation time][mastodon-time] ·
[role policy][mastodon-role] · [API admission][mastodon-api] · [row state and history][mastodon-state] ·
[audit fields][mastodon-audit].

An inbound ActivityPub Flag can pass its same-host report URI through to ReportService. That service creates a
report for each call. If another unresolved report targets the same account, it suppresses staff notification for
the new report. The schema stores `uri` without a unique URI index in this pin. This path demonstrates notification
coalescing while preserving distinct report rows. It supplies no evidence of a transport-wide exactly-once guarantee.
[Inbound Flag handler][mastodon-flag] · [write and notification][mastodon-create] · [report schema][mastodon-schema].

Recent-first intake can surface active cases quickly and bury low-volume older cases beyond the first page. Target
grouping reduces notification load while reviewers still need to recover individual evidence. Measure items by unique signal and count delivery attempts separately. Its Board read and command permissions must
remain independent in the trial. Borrow a searchable exact disposition, while retaining the existing Board and
target disclosure rules for history and replay. A muted notification or a closed item alone cannot stand in for
an auditable human decision. The Mastodon controller shows separate update and log calls. Verify REZICS's
pair of state and audit records after retry before counting a durable disposition.

[mastodon-api]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/controllers/api/v1/admin/reports_controller.rb#L8-L40
[mastodon-audit]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/db/schema.rb#L231-L245
[mastodon-controller]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/controllers/admin/reports_controller.rb#L7-L55
[mastodon-create]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/services/report_service.rb#L32-L53
[mastodon-docs]: https://docs.joinmastodon.org/methods/admin/reports/
[mastodon-filter]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/models/report_filter.rb#L41-L49
[mastodon-flag]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/lib/activitypub/activity/flag.rb#L6-L43
[mastodon-list]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/views/admin/reports/index.html.haml#L4-L38
[mastodon-role]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/policies/report_policy.rb#L3-L14
[mastodon-schema]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/db/schema.rb#L1076-L1095
[mastodon-state]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/models/report.rb#L102-L160
[mastodon-time]: https://github.com/mastodon/mastodon/blob/9ba2d5bba7c5bc09846951e4d0423a74fb7eecb2/app/views/admin/reports/_header_details.html.haml#L1-L59
[wiki-age-source]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/backend/FlaggableWikiPage.php#L473-L508
[wiki-audit]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/backend/FlaggedRevsLog.php#L56-L71
[wiki-duplicate]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/business/RevisionReviewForm.php#L461-L502
[wiki-guide]: https://www.mediawiki.org/wiki/Help%3AExtension%3AFlaggedRevs
[wiki-log]: https://en.wikipedia.org/wiki/Special%3ALog/review
[wiki-pager]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/frontend/specialpages/reports/PendingChangesPager.php#L93-L177
[wiki-queue]: https://en.wikipedia.org/wiki/Special%3APendingChanges
[wiki-right]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/business/RevisionReviewForm.php#L274-L315
[wiki-row]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/frontend/specialpages/reports/PendingChanges.php#L404-L443
[wiki-sort]: https://github.com/wikimedia/mediawiki-extensions-FlaggedRevs/blob/ead7ecc997a41b14737e96e0cedea7ab1cb0f1a8/includes/frontend/specialpages/reports/PendingChangesPager.php#L333-L364
