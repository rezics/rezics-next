# Back to a ranked Realm directory window

December 2, 2026. From a second ranked window, open a community with Enter and go Back. Can the reader continue
from the same community if it is still public? Checking the sort alone misses both a reset to page one and
focus lost to the page body. Checking a repeated name can select a different community. The earlier Detail
review similarly checked the active control, destination and actual content after navigation at both widths.
[Detail acceptance](../development/detail-page-story-acceptance.md)

## Public comparisons

| Journey | Observed in Chromium |
| --- | --- |
| Bangumi, group directory page 2 → 今天追番了吗 | At 390 and 1280 px, Tab and Enter opened the named group. Back restored page 2 and the visible link. Two other groups on the same page displayed the same name with different destinations. [Page 2](https://bangumi.tv/group/all?page=2) · [Group](https://bangumi.tv/group/zhuifan) |
| Lemmy, All / Top Week → Technology | At 390 px, Enter opened Technology. Back restored the ranked URL, selection and visible link. The inspected source includes the listing scope, sort and page cursor in its query. [Directory](https://lemmy.world/communities?listingType=All&sort=TopWeek) · [Community](https://lemmy.world/c/technology) · [Source](https://github.com/LemmyNet/lemmy-ui/blob/4c65e81674987a42a325505660a9cab9f016e704/src/shared/components/community/communities.tsx#L278-L328) |
| Python Discourse, Categories → Ideas | At 390 and 1280 px, Enter opened Ideas and its topics. Back showed the category list and the Ideas link. [Categories](https://discuss.python.org/categories) · [Ideas](https://discuss.python.org/c/ideas/6) |

All three restored list context. None restored keyboard focus to the source link in these visits. The links
were in the initial viewport, so these observations leave offscreen scroll restoration unmeasured.

## What the ordinary REZICS journey needs

The localized `/realms/directory` route uses the public sort. A configured deployment replaces that entry with
its exact Zone home. Both mount the same directory, with the page title, sort controls and named result rows
above any continuation. Each row's one primary link leads by Realm ID to the community. When that Realm has a
canonical Space address, the Realm loader replaces the destination entry with its Space home. A second Back
step through the Realm alias would indicate a history error.
[Direct directory](../../apps/web/src/routes/realms/directory.tsx) · [Configured Zone](../../apps/web/src/routes/zones/$id.tsx) ·
[Realm route](../../apps/web/src/routes/realms/$id.tsx)

Before the change at `80db5bf86fc06`, a page's continuation belonged only to the mounted controller. Back
could reopen Popular with a fresh first page. The selected row needs its **requested** cursor, including the
first-page case. Its response's next cursor leads elsewhere. The sort is already in the URL. The bounded
return point stays with the source history entry on this router, along with the reader, locale, sort,
QueryClient and selected Realm ID. The public read still decides whether that Realm appears in the current
window. A renamed row can receive focus by ID. A withdrawn row cannot be recreated from the old list.
[Web decision](../../apps/web/README.md#public-realm-discovery) · [Native disclosure](../../services/kernel/src/community/README.md#public-realm-discovery)

Reopening the directory requires one fresh read of the selected window. A sparse result can still offer
Continue. When the rank window has expired, Restart lets the reader choose whether to begin again. A
temporary failure offers Retry on the same cursor. This keeps the existing single action per row on narrow
screens and avoids adding a destination-specific Back control or replaying earlier pages.

## Evidence boundaries

The existing native A receipt `mx0bnkpb-148927e3` covered public inventory, withdrawn/protected disclosure
and cursor behavior. The desktop and phone Storybook journeys now specify a Tab/Enter activation on the
second Popular window, the canonical Space, and the same sort, window and focused row after Back. The direct
story also checks the exact number of returning discovery reads. These are routed fixtures.
[Direct story](../../apps/web/src/stories/realms/directory/realm-directory.stories.tsx) · [Configured Zone story](../../apps/web/src/stories/realms/directory/browse-realms.stories.tsx)

The mounted return cases exercise the production result rows, router history and query observer with
controlled discovery responses. The original read sequence was first page, second page, first page. After
the change it was first page, second page, second page. Six return cases passed, including the exact renamed
link, an omitted row, a rejected cursor and focus moved during the read. Two of those cases use the actual
Shell while a Zone loader is pending. A reader typing in the header keeps focus. If the Zone loses its directory
role, the main region receives the resting focus and the directory issues no new read. Controller and adapter
cases cover atomic page replacement, retry, restart, sparse success and closure. The ordinary native browser run for the complete keyboard
round trip remains a separate acceptance receipt.
[Return regressions](../../apps/web/tests/realm-directory-return.test.tsx) · [Page controller](../../apps/web/tests/search-realm-page-progress.test.tsx) ·
[Native adapter](../../apps/web/tests/realm-discovery.test.ts)
