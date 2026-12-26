# Back to a ranked Realm directory window

[Current contract](../../../apps/web/docs/realm-access.md#public-realm-discovery)

From a second ranked window, open a community with Enter and go Back. Can the reader continue
from the same community if it is still public? Checking the sort alone misses both a reset to page one and
focus lost to the page body. Checking a repeated name can select a different community.## Public comparisons

| Journey | Observed in Chromium |
| --- | --- |
| Bangumi, group directory page 2 → 今天追番了吗 | At 390 and 1280 px, Tab and Enter opened the named group. Back restored page 2 and the visible link. Two other groups on the same page displayed the same name with different destinations. [Page 2](https://bangumi.tv/group/all?page=2) · [Group](https://bangumi.tv/group/zhuifan) |
| Lemmy, All / Top Week → Technology | At 390 px, Enter opened Technology. Back restored the ranked URL, selection and visible link. The inspected source includes the listing scope, sort and page cursor in its query. [Directory](https://lemmy.world/communities?listingType=All&sort=TopWeek) · [Community](https://lemmy.world/c/technology) · [Source](https://github.com/LemmyNet/lemmy-ui/blob/4c65e81674987a42a325505660a9cab9f016e704/src/shared/components/community/communities.tsx#L278-L328) |
| Python Discourse, Categories → Ideas | At 390 and 1280 px, Enter opened Ideas and its topics. Back showed the category list and the Ideas link. [Categories](https://discuss.python.org/categories) · [Ideas](https://discuss.python.org/c/ideas/6) |

All three restored list context. None restored keyboard focus to the source link in these visits. The links
were in the initial viewport, so these observations leave offscreen scroll restoration unmeasured.
