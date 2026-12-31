# Web journeys and entry routes

Use the [main-site product map](product-map.md) to follow a task across areas.
Find a task here, then follow its heading to a [route](../../apps/web/src/routes) and from there to
the renderer. Each entry gives a path through the interface to review. Use the
[placement rule](../../docs/design/README.md#information-placement) when deciding where a
new action belongs. See the [workspace guide](rezics-structure.md) for desktop and phone layouts.

Paths omit the locale. Parameters use the router's dollar sign notation. A trailing dollar sign captures a
remaining path. An index and its parent share an address. Some entries redirect to a canonical address.
One address can cover several tasks, including sections selected by a query or a fragment. Visibility still
depends on the current viewer and the data owned by that page.

These are review scenarios. Check the [routed stories](../../apps/web/src/stories) and
[behavioral tests](../../apps/web/tests) against the same integrated revision. Test sign-in returns, a direct
visit, Back, reload and a change of account. Use the native owner to check persistent results and permissions.

## Read and participate

### [Find a conversation](../../apps/web/src/routes/index.tsx)

Open the next discussion from Home or the forum. Follow a focused post and return to the same list. Keep a
readable title when the slug changes.

`/` `/discussions` `/threads/$id` `/threads/$id/$slug`

### [Search](../../apps/web/src/routes/search.tsx)

Enter a query, inspect a specialized result, then return with the same query and filters. The entry address
resolves to a results page. Check history against the current viewer.

`/search` `/search/list` `/search/characters` `/search/realm-author` `/search/releases` `/search/history`

### [Visit a Realm](../../apps/web/src/routes/realms/directory.tsx)

Start in the public directory or at a shared address. Read a fourth discussion. From Categories, open
Characters, Works and Concepts in turn, enter a Subject discussion and return to the supplying row.
Check the category follow destination and the independent Latest list. From Tags, choose a Concept and
read the matching openings. A Realm with no encyclopedia retains its discussion page. Join and membership
actions require current eligibility.

`/realms/directory` `/realms/by-address/$address` `/realms/$id` `/realms/$id/discussions`
`/realms/$id/members`

### [Write and inspect a post](../../apps/web/src/routes/discussions_.new.$placeId.tsx)

Start in the intended community, leave a draft, resume it and inspect an exact revision. Check refusal
after a grant changes. Keep the selected home through Back.

`/discussions/new/$placeId` `/drafts` `/posts/$id/revisions/$revisionId`

### [Find a work](../../apps/web/src/routes/books.tsx)

Follow a result to the canonical work. Check the discussion preview and reader questions, open a full list
and restore the source. A borrowed slug cannot change the Subject.

`/books` `/subjects/$id` `/subjects/$id/$slug` `/subjects/$id/$slug/$view` `/subjects/$id/relations`

### [Read a Book](../../apps/web/src/routes/books_.$id.read.tsx)

Open a permitted chapter, move through the outline and return to the same reading position. Check keyboard
navigation and loss of access during playback.

`/books/$id/read` `/books/$id/play`

### [Browse a Zone](../../apps/web/src/routes/zones/index.tsx)

Enter through the directory or a configured page. Follow a scoped work link and return to its Zone. Confirm
an unavailable section never switches to an unrelated source.

`/zones` `/zones/$id` `/zones/$id/$` `/zones/$id/subjects/$subjectId`
`/zones/$id/subjects/$subjectId/$view`

### [Browse a collection](../../apps/web/src/routes/collections/index.tsx)

Use public discovery, inspect a member and return to the source order. Open a published log directly and
check its current disclosure.

`/collections` `/collections/$id` `/collections/$id/members/$memberId` `/logs/$id`

## Manage an identity and personal work

### [Choose an identity](../../apps/web/src/routes/@{$handle}.tsx)

Follow a public profile, open the signed-in directory, choose a managed account and return. The current
person and the selected target stay distinguishable through paging.

`/@{$handle}` `/@{$handle}/$view` `/accounts` `/accounts/$accountId` `/accounts/$accountId/profile`
`/organizations/$organizationId`

### [Verify or review](../../apps/web/src/routes/accounts/$accountId.verification.tsx)

Submit for the selected identity. A reviewer opens a separate queue. Check a pending change, a stale target
and return to the same review window.

`/accounts/$accountId/verification` `/review/account-verifications`

### [Set preferences](../../apps/web/src/routes/settings.tsx)

Open the intended section directly, switch tasks with a dirty form and return. On a phone, dismiss
navigation with Escape and check the initiating button. Verify the section survives a valid sign-in return.

`/settings` `/settings/payment-methods`

### [Read updates](../../apps/web/src/routes/inbox.tsx)

Follow the selected notice or conversation, then return to its list. Change viewers while a read is pending
and confirm that prior private rows disappear.

`/inbox` `/inbox/notice` `/messages` `/messages/$conversationId`

### [Review personal activity](../../apps/web/src/routes/achievements.tsx)

Check a current achievement or visit record from a personal entry. Switch accounts and check the new
owner's disclosure before offering another action.

`/achievements` `/check-in` `/favorites` `/my/footprints`

### [Resume reading](../../apps/web/src/routes/library/index.tsx)

Resume one item, correct its session and return to the selected interval. Compare the personal reading
history with its own goal and coverage.

`/library` `/library/continue` `/library/progress` `/library/progress/$id` `/library/goals`
`/library/history` `/library/insights` `/library/logs` `/library/ratings`

### [Organize a shelf](../../apps/web/src/routes/library/collections.tsx)

Choose a saved collection, edit its rule and inspect the actions allowed for this viewer. Recheck
visibility when moving from a private shelf to publishing.

`/library/collections` `/library/labels` `/library/following` `/library/follow-counts`
`/library/classification-assessments` `/library/rules/new` `/collections/new` `/collections/$id/rule`
`/collections/$id/publish`

### [Manage copies](../../apps/web/src/routes/library/copies.tsx)

Open the selected copy, inspect the matching loan and return to its own window. An unavailable attachment
leaves the surrounding record usable.

`/library/copies` `/library/copies/$id` `/library/loans` `/library/loans/$id` `/library/media`

### [Move data](../../apps/web/src/routes/library/export.tsx)

Review a source, check the chosen records, then follow the exact operation to its result. Offer Undo only
for a supported operation. Check an expired preview and an interrupted return.

`/library/export` `/library/import-anilist` `/library/import-bangumi` `/library/import-goodreads`
`/library/import-mal` `/library/import-vndb` `/library/recover-archive` `/library/recover-collections`
`/library/recover-progress` `/library/operations/$id` `/library/operations/$id/undo`

### [Write notes](../../apps/web/src/routes/knowledge/index.tsx)

Choose a notebook, open an exact document, edit and recover from a conflicting change. Preserve the
writer's text while the same user remains admitted.

`/knowledge` `/knowledge/new` `/knowledge/documents/$id` `/knowledge/notebooks/$notebookId`
`/knowledge/notebooks/$notebookId/documents/$documentId`

### [Track places](../../apps/web/src/routes/geography.tsx)

Inspect a place, follow a permitted area or review a source, then return with the selection intact. Keep
missing geometry explicit.

`/geography` `/geography/review` `/geography/subscriptions` `/geo/annotations`

## Edit and publish

### [Find and improve an entry](../../apps/web/src/routes/catalogue/index.tsx)

Open the encyclopedia from Discover. Look up a Subject and inspect its history, sources or discussion.
Review proposals from the signed-in entry. The provider queue covers imported suggestions for one source
and editorial Context at a time. A public entry and a provider suggestion have different access rules.

`/catalogue` `/subjects/$id/$slug/changes` `/subjects/$id/$slug/sources` `/imports/review`

### [Review my withdrawn proposals](../../apps/web/src/routes/my/withdrawn-proposals.tsx)

Open the list from the encyclopedia, Account settings or a withdrawal receipt. Match a field and
proposal, inspect its deadline and confirm a restore. Compare with current facts after a fresh read.

`/my/withdrawn-proposals`

### [Create a Subject](../../apps/web/src/routes/catalogue/new.tsx)

Choose a kind from the creation directory. Check required facts and the proposed target before publishing.
Recover entered values after a refused change.

`/catalogue/new` `/catalogue/addon` `/catalogue/album` `/catalogue/character` `/catalogue/concept`
`/catalogue/file` `/catalogue/game` `/catalogue/literary` `/catalogue/manga` `/catalogue/music-context`
`/catalogue/people` `/catalogue/recipe` `/catalogue/screen` `/catalogue/story-arc`

### [Read related works](../../apps/web/src/routes/subjects/$id_.$slug_.graph.tsx)

Start with the current Subject. Follow a precise relationship and return to the originating item. Check a
second page of evidence and a target with limited visibility.

`/subjects/$id/$slug/graph` `/subjects/$id/$slug/relations` `/subjects/$id/$slug/work-parts`
`/subjects/$id/$slug/concepts` `/subjects/$id/$slug/quotations` `/subjects/$id/$slug/people`
`/subjects/$id/$slug/character` `/subjects/$id/$slug/character-relationships`
`/subjects/$id/$slug/authored` `/subjects/$id/$slug/producer`

### [Inspect a format](../../apps/web/src/routes/subjects/$id_.$slug_.addon.tsx)

Inspect a specific release, chapter, episode or track, then return to the work. Test missing details, a
long title and a second version of the same work.

`/subjects/$id/$slug/addon` `/subjects/$id/$slug/album` `/subjects/$id/$slug/file`
`/subjects/$id/$slug/game` `/subjects/$id/$slug/literary` `/subjects/$id/$slug/manga`
`/subjects/$id/$slug/music-context` `/subjects/$id/$slug/recipe` `/subjects/$id/$slug/release`
`/subjects/$id/$slug/screen` `/subjects/$id/$slug/story-arc`

### [Review a correction](../../apps/web/src/routes/subjects/$id_.$slug_.edit.tsx)

Check the exact subject, source and editable value before saving. Inspect a change and preserve the
writer's draft through a conflicting update.

`/subjects/$id/$slug/edit` `/subjects/$id/$slug/changes` `/subjects/$id/$slug/identifiers`
`/subjects/$id/$slug/terms` `/subjects/$id/$slug/sources` `/subjects/$id/$slug/relation-edit`
`/subjects/$id/$slug/context-review` `/subjects/$id/$slug/statement-consent` `/subjects/$id/$slug/value`

### [Coordinate editors](../../apps/web/src/routes/contexts/new.tsx)

Follow the selected editorial Context or the private directory. Compare the exact change, review a
candidate and return to the right list. Preserve the original account and context.

`/contexts/new` `/contexts/$id` `/my/contexts` `/my/contexts/new` `/my/contexts/$id` `/curate/presentation`
`/imports/review`

### [Publish catalogue changes](../../apps/web/src/routes/catalogue/definitions.tsx)

Inspect the definition or Subject, check the target place and inspect the result before returning. A
publish grant for one place gives no authority over a second.

`/catalogue/definitions` `/catalogue/definitions/publish` `/catalogue/publication`
`/subjects/$id/publish/$placeId/$kind`

### [Write a Book](../../apps/web/src/routes/studio.tsx)

Resume a known draft or choose a work. Check revision, preview and release state, then read the selected
chapter. In Insights compare complete intervals for the selected work, including an empty history.

`/studio` `/insights/studio`

### [Submit and review a video](../../apps/web/src/routes/studio_.video.tsx)

Start from a catalogue work or link one before verification. Inspect output tracks and resume an
interrupted transfer. Review the exact package, recover a lost decision reply, then schedule, replace or
withdraw a scoped release. Check that a second account sees only its own queues and allowed actions.

`/studio/video` `/studio/video?queue=review` `/studio/video?queue=managed`

### [Inspect an interactive Post](../../apps/web/src/routes/studio_.interactive.tsx)

Find an invited author's submission by status. Check the text and source before starting a preview.
Compare the review queue with the author's view of the same version. Follow an approval back to
the composer and a published submission to its exact revision. Check the denied route separately.

`/studio/interactive` `/studio/interactive?role=reviewer` `/studio/interactive?role=author&approvalId=$id`

### [Read replies to my writing](../../apps/web/src/routes/insights/conversations.tsx)

From Studio, filter discussions with public replies, open one and return to its row. Continue to the
next page, switch to reviews and distinguish an unconfirmed count from an exact zero.

`/insights/conversations` `/insights/conversations?kind=review`

### [Curate a Zone](../../apps/web/src/routes/my/zones.tsx)

Choose a starter, edit a section and follow its preview home. Check a draft departure and the return after
a successful save. Keep the public Zone separate from preview.

`/my/zones` `/my/zones/new` `/my/zones/$id/edit` `/zones/preview/$zone/$`

## Operate communities and services

### [Run a Realm](../../apps/web/src/routes/realms/index.tsx)

Enter from My Realms or a public home. Check reader, manager and narrow grants. Try an unsaved schedule,
publication rating questions and a return to public reading. Keep recovery separate from routine settings.

`/realms` `/realms/new` `/realms/$id/manage` `/realms/$id/questions` `/my/communities/$kind/$id/recovery`

### [Review activity](../../apps/web/src/routes/insights/participation.$realmId.tsx)

Compare newly disclosed discussions or report activity over complete periods. Change the range, open a
source and test partial data, a failed refresh and loss of the corresponding grant.

`/insights/participation/$realmId` `/insights/realms/$realmId`

### [Handle claims and access](../../apps/web/src/routes/realms/$id_.claims.tsx)

Review one request or recipient in the intended scope. After a change, confirm the current result and
return to the same resource. Test a revoked grant.

`/realms/$id/claims` `/realms/$id/claim-requests/$requestId` `/access/$resourceId`

### [Report and moderate](../../apps/web/src/routes/moderation/reports.index.tsx)

Follow a report to its receipt or enter the authorized review queue. Check evidence, a decision or appeal
and return to the filtered window. Keep reporter and moderator access independent.

`/moderation/reports` `/moderation/reports/$id` `/moderation/workbench` `/moderation/cases/$id`
`/moderation/decisions/$id` `/moderation/catalogue` `/moderation/publication-signals/$placeId`

### [Perform staff work](../../apps/web/src/routes/platform/accounts.$accountId.tsx)

Open the intended account, staff tool or operation directly. Verify identity, authority and consequences
before a change. Check a pending result and recovery without repeating a destructive action.

`/platform/accounts/$accountId` `/platform/accounts/$accountId/erasure` `/platform/achievements`
`/platform/exposure` `/platform/staff` `/operations/$id`

### [Publish and sell editions](../../apps/web/src/routes/editions/index.tsx)

Choose an edition and inspect its public detail. Compare the target and terms before an offer. Follow an
exact sale or statement, then return to the creator's own history.

`/editions` `/editions/new` `/editions/$id` `/creator/offers` `/creator/offers/new` `/creator/sales`
`/creator/statements` `/creator/statements/$id`

### [Buy and use access](../../apps/web/src/routes/offers/$id.tsx)

Inspect an offer, follow one order and check current entitlement before opening a reader. Review the
matching wallet or market entry. Verify unavailable, pending and expired states.

`/offers/$id` `/orders` `/orders/$id` `/entitlements` `/entitlements/$id` `/economy/market`
`/economy/wallet`

## Supporting routes

The [share card](../../apps/web/src/routes/cards/$id.ts), [OPDS feed](../../apps/web/src/routes/library/opds.ts)
and [crawler instructions](../../apps/web/src/routes/robots%5B.%5Dtxt.ts) serve consumers directly. Check the
response and its disclosure rule separately from page navigation.

`/cards/$id` `/library/opds` `/robots.txt`
