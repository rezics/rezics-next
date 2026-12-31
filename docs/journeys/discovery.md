# Discovery and reading

[All journeys](README.md) · [Filter this topic](README.md?topic=discovery)

Each link opens a separate sample. Stay in one example to follow a change, then use Back to return.
The linked guides explain access and the checks needed in the product.

<a id="try-pick-a-book-with-your-own-model"></a>

## Pick a book with your own model

<!-- terms: personal agent | reading | AI | mood | 帮我挑一本 | 幫我挑一本 | 选书 | 20万字 | 让自己的模型帮忙挑书 -->

**Guest or private shelf** · Find a light Chinese book up to 200,000 characters. Avoid tragedy. Compare
purchase and reading evidence.

1. [Review the public source](https://storybook.rezics.dev/?path=/story/books-choice--guest&globals=visitor:guest)
2. [Check book and edition evidence](https://storybook.rezics.dev/?path=/story/books-choice--my-shelf)
3. [Resume a search and an uncertain queue save](https://storybook.rezics.dev/?path=/story/books-choice--interrupted)

Return to the suggestions and inspect the evidence for the exact edition. Unconfirmed warnings or
unread status must stay uncertain.

> **Large collections** Read beyond an empty window. A later purchased edition can replace an earlier
> match.

[A light book for tonight](../capabilities/library/reading-choice.md#a-light-book-for-tonight) ·
[Follow the source reads](../../services/kernel/src/library/cost-entries.md#picking-a-book)

<a id="try-review-an-optional-hosted-suggestion"></a>

## Review an optional hosted suggestion

<!-- terms: usage | AI | Wallet | 计费 | 額度 | 确认托管模型的报价与请求 -->

**Platform Agent by individual grant** · Check the price and prompt. Inspect the difference between an old
quote, a pending hold and a replay.

1. [Inspect a proposed book introduction](https://storybook.rezics.dev/?path=/story/patterns-ai-hosted--book-preview)
2. [Refuse a stale prompt](https://storybook.rezics.dev/?path=/story/patterns-ai-hosted--changed-prompt)
3. [Read the previous receipt](https://storybook.rezics.dev/?path=/story/patterns-ai-hosted--lost-response)
4. [Look up a pending hold](https://storybook.rezics.dev/?path=/story/patterns-ai-hosted--unconfirmed)
5. [Stop waiting after submission](https://storybook.rezics.dev/?path=/story/patterns-ai-hosted--stop-waiting)
6. [Turn a request into filters, compare matches and review a queue change](https://storybook.rezics.dev/?path=/story/books-choice--platform-comparison)

Return to the receipt after a lost response. A pending hold needs reconciliation before another
approval. The example spends no money.

> **Large collections** One approval authorizes one bounded prompt. Retry a lost reply with the same
> key.

[Choose a provider](../capabilities/knowledge/ai.md#choose-a-provider) ·
[Reconcile a receipt](../capabilities/economy/inference.md#read-and-reconcile)

<a id="try-choose-book-lengths"></a>

## Choose two book lengths

<!-- terms: 10–20万 | 10-20万 | 50–100万 | 字数多选 | 字數多選 | 字数区间 | 字數區間 | 按字数找书 | 长短篇 | 非连续区间 | character ranges | quick filters | short novel | book length -->

**Guest** · Look for a short novel or a long one. Skip books in the middle without entering exact numbers.

1. [Choose 100K–200K and 500K–1M](https://storybook.rezics.dev/?path=/story/discover-search-book-results--complete-book-list&globals=visitor:guest)
2. [Start with both ranges applied](https://storybook.rezics.dev/?path=/story/discover-search-book-results--character-bands&globals=visitor:guest)

Three books match. Open The House of Small Repairs and go back. Remove only the shorter range.
Two books remain. Choose Any to bring back the four classics with no recorded length.

[Choose a length](../products/knowledge/search.md#choose-a-length) ·
[Check a separated selection](../areas/search.capabilities.md#choose-two-lengths)

<a id="try-compare-translations"></a>

## Choose a translation

<!-- terms: editions | printing | publisher | translator | 译者 | 譯者 | 按出版社 | 找法语版 | 法文版 | 区分版本 | 區分版本 -->

**Guest with advanced filters enabled** · Compare printings of The Mapmaker’s Winter. Find the French edition from Slate Press.

1. [Compare the two printings from 2017 on page two](https://storybook.rezics.dev/?path=/story/discover-search-book-results--winter-catalogue&globals=visitor:guest)
2. [Choose French and Slate Press in Filters](https://storybook.rezics.dev/?path=/story/discover-search-book-results--edition-filters&globals=visitor:guest)

Open the large-print edition. Go back and remove the publisher alone. Both French translations
should now be visible.

[Find a translation](../products/knowledge/search.md#find-a-translation) ·
[Check the right edition](../areas/search.capabilities.md#find-the-right-book)

<a id="try-find-books-by-tags"></a>

## Find books by tags

<!-- terms: search | filters | 搜索 | 标签筛选 | 搜寻 | 搜尋 | 標籤篩選 | 长篇 | 篇幅与标签 | 字数 | 字數 | 萬字 | 万字 | 章数 | 100万 | 筛选字数 | 找长书 | Length & tags | Set length and tags | book length | character count | chapter count | word count | 筛选小说 | 排除战争 | 按字数和标签找长篇 | 按字數和標籤找長篇 | 長篇 | 篇幅與標籤 | 章數 | 排除戰爭 | 100萬 -->

**Guest with advanced filters enabled** · Find The Glass Almanac with at least a million characters and
100 chapters. Require Stargazing and exclude Warfare.

1. [Find The Glass Almanac](https://storybook.rezics.dev/?path=/story/discover-search-book-results--glass-almanac&globals=visitor:guest)
2. [Add a tag exclusion](https://storybook.rezics.dev/?path=/story/discover-search-book-results--length-and-tags&globals=visitor:guest)
3. [Check matching books](https://storybook.rezics.dev/?path=/story/discover-search-book-results--matching-almanac&globals=visitor:guest)

Remove only Warfare to see two matches. Return from Mira Vale’s book and check the title, Stargazing
and both minimums.

> **Large collections** Keep a short suggestions list. An exact choice must survive changes to another
> filter.

[Find a long book](../products/knowledge/search.md#find-a-long-book) ·
[Check filter changes](../areas/search.capabilities.md#refine-and-recover)

<a id="try-choose-the-ninth-tag-named-cat"></a>

## Choose the ninth tag named 猫

<!-- terms: search | namesakes | filters | 复杂标签 | 複雜標籤 | 同名标签 | 同名標籤 | 标签搜索 | 標籤搜尋 | 从同名标签中选出需要的那个 -->

**Guest with advanced filters enabled** · Open Length & tags. Add a tag and search all matches for 猫.
Inspect the eighth tag, go back and require the ninth tag on page two. Apply and reopen the filters.

1. [Try a tag filter](https://storybook.rezics.dev/?path=/story/discover-search-book-criteria--title-and-tags&globals=visitor:guest)
2. [Find 猫 on page two](https://storybook.rezics.dev/?path=/story/discover-search-book-criteria--namesakes&globals=visitor:guest)
3. [Verify the applied tag](https://storybook.rezics.dev/?path=/story/discover-search-book-criteria--revisit-ninth-tag&globals=visitor:guest)

Return to the selected tag’s details. The identifier ends in 000009 and the scheme is Settings. The
eighth result belongs to Themes.

> **Large collections** The eight suggestions are a shortcut. The selected entry keeps its own
> identifier.

[Edit a Book search](../../apps/web/src/search/criteria.md#edit-a-book-search) ·
[Check filter changes](../areas/search.capabilities.md#refine-and-recover)

<a id="try-share-a-filtered-book-search"></a>

## Share a filtered book search

<!-- terms: save search | genre | filters | 分享搜索 | 保存搜索 | 类型 | 分享搜尋 | 儲存搜尋 | 類型 | 书籍搜索 | 书籍 | 作品搜索 | 分享条件 | 找书 | 分享筛选 | 分享筛选后的找书结果 | 書籍搜尋 | 分享篩選 | 分享條件 | 找書 -->

**Member and guest** · Choose Literary fantasy in the book results. Review the search link and check
which filters a visitor gets when opening it.

1. [Browse the book results](https://storybook.rezics.dev/?path=/story/discover-search-book-results--complete-book-list)
2. [Review the genre filter](https://storybook.rezics.dev/?path=/story/discover-search-book-results--member-criteria)
3. [Open the shared search](https://storybook.rezics.dev/?path=/story/discover-search-book-results--shared-book-search&globals=visitor:guest)

Reopen the link as a guest. Check the genre and the guest’s own access before comparing the results
with the member’s list.

[Query sharing](../../apps/web/src/search/reuse.md#query-sharing) ·
[Check a reader’s visit](../areas/search.capabilities.md#find-the-right-book)

<a id="try-choose-an-edition-to-read-online"></a>

## Choose an edition to read online

<!-- terms: translations | Japanese | versions | 在线阅读 | 版本 | 译本 | 日文 | 線上閱讀 | 譯本 | 看哪个版本 | 选择能在线阅读的版本 -->

**Guest and signed-in reader** · On page two of Editions, check how many of the paperback’s 120
chapters are online. As a member, save different places in the serial and bunko editions.

1. [Compare available chapters](https://storybook.rezics.dev/?path=/story/pages-library-books--edition-coverage&globals=visitor:guest)
2. [Choose a Japanese edition](https://storybook.rezics.dev/?path=/story/pages-library-books--reading-editions)
3. [Resume the bunko edition](https://storybook.rezics.dev/?path=/story/pages-library-books--saved-editions)

Only three paperback chapters are available online. Reopen the bunko edition at its saved passage
and check that the serial keeps its own place.

[What can I read now?](../products/personal/progress.md#what-can-i-read-now) ·
[Check a chapter return](../areas/content/books.md#resume-a-translated-chapter)

<a id="try-read-ahead-without-losing-your-place"></a>

## Read ahead without losing your place

<!-- terms: continue reading | bookmark | progress | resume | 继续阅读 | 进度 | 书签 | 繼續閱讀 | 進度 | 書籤 | 跳读 | 续读 | 跳读后回到保存的位置 -->

**Signed-in reader** · Choose The Meridian Register, Volume 01 from three books at chapter 2. Read ahead
to chapter 3 and use the saved link to return.

1. [Find the right volume](https://storybook.rezics.dev/?path=/story/pages-library-continue--matching-chapters)
2. [Resume chapter 2](https://storybook.rezics.dev/?path=/story/pages-book-installed-reader--continue-reading)
3. [Return from chapter 3](https://storybook.rezics.dev/?path=/story/pages-book-installed-reader--saved-place-after-turn)

Return to the saved passage in chapter 2 of Volume 01. Reading ahead left the saved place in that
volume intact.

[Resume or start again](../products/personal/progress.md#resume-or-start-again) ·
[Check a chapter return](../areas/content/books.md#resume-a-translated-chapter)

<a id="try-find-a-note-in-the-current-branch"></a>

## Find a note in the current branch

<!-- terms: Notebook | outline | knowledge | 笔记 | 筆記 | 文档树 | 文件樹 | 在当前分支里找笔记 -->

**Private notebook** · Browse documents under The promise and its cost. Filter by the book The Little
Prince and use More to reach The last ferry home. Clear the filter to return to Lantern signal 1.

1. [Explore the outline](https://storybook.rezics.dev/?path=/story/pages-knowledge-workspace--nested-outline)
2. [Find note 129](https://storybook.rezics.dev/?path=/story/pages-knowledge-workspace--filter-branch)

The later match and the original note both belong to the selected branch. Return to the outline and
check that its parent is still open.

> **Large collections** The first 128 notes have no match. Continuing and clearing both keep the
> current branch.

[Write in a notebook](../products/personal/knowledge.md#write-in-a-notebook) ·
[Notebook examples](../../apps/web/.storybook/coverage/collections.md#saved-shelf-private-knowledge-reading-insights-and-device-authorization)

<a id="try-find-a-reusable-3d-model"></a>

## Find a reusable 3D model

<!-- terms: asset | licence | license | search | 模型 | 素材 | 授权 | 搜索 | 授權 | 搜尋 | 找可以复用的三维模型 -->

**Asset reader** · Find a glTF lantern with at most 35,000 triangles and a CC BY 4.0 licence. Compare
North Quay lantern 1.2 with version 1.1.

1. [Browse creative assets](https://storybook.rezics.dev/?path=/story/discover-search-creative-assets--browse)
2. [Check the matching model](https://storybook.rezics.dev/?path=/story/discover-search-creative-assets--lantern-version)
3. [Compare reuse terms](https://storybook.rezics.dev/?path=/story/pages-library-games--reusable-lantern)

Return from the reuse terms to the matching version. Check the licence, format and triangle count for
that version before choosing a file.

[Find a model or sprite sheet](../products/creation/assets.md#find-a-model-or-sprite-sheet) ·
[Asset search examples](../../apps/web/.storybook/coverage/discovery.md#creative-assets)

<a id="try-trace-a-fictional-event-to-its-source"></a>

## Trace a fictional event to its source

<!-- terms: wiki | encyclopedia | timeline | Siltglass Meridian | 百科 | 时间线 | 出处 | 時間線 | 出處 | Zone | 专区 | 追溯故事事件的出处 -->

**Encyclopedia reader** · Why did the ferry logs agree? Follow the winter hearing to “One clock” in
chapter 7 of A Chart for the Drift, then return to the hearing.

1. [Start in the series wiki](https://storybook.rezics.dev/?path=/story/zones-work-encyclopedia--home)
2. [Check the cited chapter](https://storybook.rezics.dev/?path=/story/zones-work-encyclopedia--volume-article)

Check the chapter’s wording against the hearing account. On return, the winter hearing in the same
series should still be selected.

[Visit a Zone](../products/knowledge/zones.md#visit-a-zone) ·
[Check Zone navigation](../areas/web.capabilities.md#zones-as-routed-sites)
