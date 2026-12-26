# Collections, saved items and sharing in Storybook

Check a shared item as a different viewer, including refusal and recovery. [Coverage map](README.md)

## Saved Shelf, private Knowledge, Reading Insights and device authorization

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Shared `/settings#shelf`, recover a Shelf layout save and read the stored version | apps/web/src/stories/account/preferences/settings-shelf-defaults.stories.tsx#SaveLayoutReadback | `pages-account-settings-shelf-defaults--save-layout-readback` |
| Web `/knowledge/new`, privately create a notebook and document and read its exact head, or withhold commands without the grants | apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#SignedInCreate, apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#CreateNotGranted | `pages-knowledge-create-entry--signed-in-create`, `pages-knowledge-create-entry--create-not-granted` |
| Web `/library/insights`, open a genuine empty year, retry the private overview and withhold it after refusal | apps/web/src/stories/library/progress/reading-insights-route.stories.tsx#OpenEmptyYear, apps/web/src/stories/library/progress/reading-insights-route.stories.tsx#RetryRead, apps/web/src/stories/library/progress/reading-insights-route.stories.tsx#DeniedReader | `pages-library-reading-insights-route--open-empty-year`, `pages-library-reading-insights-route--retry-read`, `pages-library-reading-insights-route--denied-reader` |
| Auth `/device`, signed-out return, explicit approval, missing platform grant and recovery from a stale review | apps/auth/src/stories/account/security/device-authorization.stories.tsx#SignedOut, apps/auth/src/stories/account/security/device-authorization.stories.tsx#GrantedApproval, apps/auth/src/stories/account/security/device-authorization.stories.tsx#MissingGrant, apps/auth/src/stories/account/security/device-authorization.stories.tsx#StaleReviewRecovery | `pages-account-device-authorization--signed-out`, `pages-account-device-authorization--granted-approval`, `pages-account-device-authorization--missing-grant`, `pages-account-device-authorization--stale-review-recovery` |

These stories use synthetic account responses.


The [Knowledge Notebook Directory story](https://storybook.rezics.com/?path=/story/pages-knowledge-notebook-directory--open-notebook-and-retry)
starts a synthetic owner at the installed Web `/knowledge` route. Open the owned notebook at
`/knowledge/notebooks/$notebookId`, then choose **Retry this page** after the initial outline read fails.
The recovered outline links to the exact document in that notebook.
The CSF export is `OpenNotebookAndRetry` in `apps/web/src/stories/content/knowledge/knowledge-notebook-directory.stories.tsx`.

## Exact Collection sharing and installed Settings recovery

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Web `/collections/$id`, share the selected occurrence from the ordinary public Collection and open the copied address | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#ShareFromCollection | `pages-collection-exact-member-share--share-from-collection` |
| Web `/collections/$id/members/$memberId`, copy and return to one occurrence among duplicates, with concealed missing and restricted addresses | apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#ReadExactOccurrence, apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#MissingOccurrence, apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx#RestrictedCollection | `pages-collection-exact-member-share--read-exact-occurrence`, `pages-collection-exact-member-share--missing-occurrence`, `pages-collection-exact-member-share--restricted-collection` |
| Shared `/settings#account`, recover the initial session read and recheck the session after an unconfirmed sign-out POST | apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#RetryInitialSession, apps/web/src/stories/account/settings/installed-settings-recovery.stories.tsx#ReviewSessionAfterSignOutPost | `pages-account-settings-installed-recovery--retry-initial-session`, `pages-account-settings-installed-recovery--review-session-after-sign-out-post` |

Collection requests use a synthetic fixture at the anonymous point-read boundary. Settings uses the installed
session guard and recovery control. The sign-out story captures the native form submission in
the iframe. The full sign-out redirect requires a product browser check.

## Collection detail

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/collections/$id.tsx | populated | anonymous | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor |
| apps/web/src/routes/collections/$id.tsx | populated | member | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Curator |
| apps/web/src/routes/collections/$id.tsx | populated | suspended | missing |
| apps/web/src/routes/collections/$id.tsx | empty | anonymous | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty |
| apps/web/src/routes/collections/$id.tsx | empty | member | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty |
| apps/web/src/routes/collections/$id.tsx | empty | suspended | missing |
| apps/web/src/routes/collections/$id.tsx | long content | anonymous | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor |
| apps/web/src/routes/collections/$id.tsx | long content | member | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates |
| apps/web/src/routes/collections/$id.tsx | long content | suspended | missing |
| apps/web/src/routes/collections/$id.tsx | preparing / unavailable | anonymous | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Preparing |
| apps/web/src/routes/collections/$id.tsx | preparing / unavailable | member | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Preparing |
| apps/web/src/routes/collections/$id.tsx | preparing / unavailable | suspended | missing |
| apps/web/src/routes/collections/$id.tsx | error | anonymous | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateNotFound |
| apps/web/src/routes/collections/$id.tsx | error | member | apps/web/src/stories/lists/collections/library-collection.stories.tsx#RestartAfterEpochChange |
| apps/web/src/routes/collections/$id.tsx | error | suspended | missing |
| apps/web/src/routes/collections/$id.tsx | curated | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateCurator |
| apps/web/src/routes/collections/$id.tsx | dynamic | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Everything |
| apps/web/src/routes/collections/$id.tsx | private | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PrivateCurator |
| apps/web/src/routes/collections/$id.tsx | unlisted | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#UnlistedVisitor |
| apps/web/src/routes/collections/$id.tsx | public | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor |
| apps/web/src/routes/collections/$id.tsx | curator | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Curator |
| apps/web/src/routes/collections/$id.tsx | reader | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicVisitor |
| apps/web/src/routes/collections/$id.tsx | empty | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#Empty |
| apps/web/src/routes/collections/$id.tsx | one page | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#OnePage |
| apps/web/src/routes/collections/$id.tsx | many pages | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#ManyPages |
| apps/web/src/routes/collections/$id.tsx | notes | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates |
| apps/web/src/routes/collections/$id.tsx | duplicate occurrences | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection.stories.tsx#NotesAndDuplicates |
| apps/web/src/routes/collections/$id.tsx | editing | member or visitor as applicable | apps/web/src/stories/library/collections/collection-editor.stories.tsx#OwnerEdit |
| apps/web/src/routes/collections/$id.tsx | reordering | member or visitor as applicable | apps/web/src/stories/library/collections/collection-editor.stories.tsx#Reordering |
| apps/web/src/routes/collections/$id.tsx | following | member or visitor as applicable | apps/web/src/stories/library/collections/library-collection-patterns.stories.tsx#FollowingEnabled |
| apps/web/src/routes/collections/$id.tsx | Everything | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Everything |
| apps/web/src/routes/collections/$id.tsx | state | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#State |
| apps/web/src/routes/collections/$id.tsx | Liked | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-dynamic.stories.tsx#Liked |
| apps/web/src/routes/collections/$id.tsx | property filters | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#Reference |
| apps/web/src/routes/collections/$id.tsx | concept selected | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#ConceptSelected |
| apps/web/src/routes/collections/$id.tsx | quantity range | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#WordRangeApplied |
| apps/web/src/routes/collections/$id.tsx | combined filters | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#ActualCombined |
| apps/web/src/routes/collections/$id.tsx | no matches | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#NoMatches |
| apps/web/src/routes/collections/$id.tsx | preparing / unsupported | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#Preparing |
| apps/web/src/routes/collections/$id.tsx | filter source unavailable | member or visitor as applicable | apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx#FilterSourceUnavailable |
| apps/web/src/routes/collections/$id.tsx | bulk | curator | apps/web/src/stories/library/collections/collection-editor.stories.tsx#Selection |
| apps/web/src/routes/collections/$id.tsx | export | curator | apps/web/src/stories/lists/collections/library-collection.stories.tsx#PublicItemListExport |
| apps/web/src/routes/collections/$id.tsx | Zone mounts | curator | missing |

## Create a Collection

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/collections/new.tsx | populated | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid |
| apps/web/src/routes/collections/new.tsx | populated | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid |
| apps/web/src/routes/collections/new.tsx | populated | suspended | missing |
| apps/web/src/routes/collections/new.tsx | empty | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#NewCollection |
| apps/web/src/routes/collections/new.tsx | empty | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#NewCollection |
| apps/web/src/routes/collections/new.tsx | empty | suspended | missing |
| apps/web/src/routes/collections/new.tsx | long content | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid |
| apps/web/src/routes/collections/new.tsx | long content | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateValid |
| apps/web/src/routes/collections/new.tsx | long content | suspended | missing |
| apps/web/src/routes/collections/new.tsx | preparing / unavailable | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreatePending |
| apps/web/src/routes/collections/new.tsx | preparing / unavailable | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreatePending |
| apps/web/src/routes/collections/new.tsx | preparing / unavailable | suspended | missing |
| apps/web/src/routes/collections/new.tsx | error | member | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateFailed |
| apps/web/src/routes/collections/new.tsx | error | owner or curator | apps/web/src/stories/library/collections/library-collections.stories.tsx#CreateFailed |
| apps/web/src/routes/collections/new.tsx | error | suspended | missing |
