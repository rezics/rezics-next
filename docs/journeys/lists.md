# Lists and sharing

[All journeys](README.md) · [Filter this topic](README.md?topic=lists)

Each link opens a separate sample. Stay in one example to follow a change, then use Back to return.
The linked guides explain access and the checks needed in the product.

<a id="try-find-a-saved-reading-list-again"></a>

## Find a saved reading list again

<!-- terms: collection | favorites | bookmark | private | 收藏 | 书单 | 清单 | 私密 | 書單 | 清單 | 重新找到收藏的书单 -->

**Member saving a public list** · Save Mira’s list beside another with the same title. Find it in
Favorites and check what happens to your reminder if Mira makes the list private.

1. [Save Mira’s list](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--save-public-collection)
2. [Reopen it from Favorites](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--saved-collection)
3. [Find the private reminder](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--saved-collection-now-private)

Return to Favorites after access changes. Your private reminder still identifies the saved link
without exposing the contents of Mira’s list.

[Find a saved link or remove a shortcut](../products/personal/saved.md#find-a-saved-link-or-remove-a-shortcut) ·
[Saved list examples](../../apps/web/.storybook/coverage/collections.md#revisit-someone-elses-collection)

<a id="try-share-one-entry-in-a-list"></a>

## Share one entry in a list

<!-- terms: collection | link | duplicate | 分享 | 书单 | 重复 | 链接 | 書單 | 重複 | 連結 | 分享书单条目 | 分享书单里的指定条目 -->

**Curator and guest** · The Little Prince appears twice. Follow the link to its second appearance and
use the curator’s note to identify it after a reorder.

1. [Share from the grid](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--share-from-collection)
2. [Read the shared entry](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--read-exact-occurrence&globals=visitor:guest)
3. [Find it after a move](https://storybook.rezics.dev/?path=/story/pages-collection-exact-member-share--find-exact-occurrence-in-collection&globals=visitor:guest)

Open the list again from the shared entry. The note still identifies the same appearance of The Little
Prince even though its position changed.

[Read a shared guide](../products/personal/collections.md#read-a-shared-guide) ·
[Check the shared entry](../../apps/web/.storybook/coverage/collections.md#share-a-particular-occurrence)

<a id="try-search-inside-a-collection"></a>

## Search inside a collection

<!-- terms: keywords | filters | word count | 书单搜索 | 字数 | 筛选 | 合集 | 書單搜尋 | 字數 | 篩選 | 合集内搜索 | 只在一个书单里搜索 -->

**Collection reader** · Find Snow Country in a list that cannot filter by author. Remove just the author
and keep the keyword and word count.

1. [Choose search criteria](https://storybook.rezics.dev/?path=/story/patterns-library-collection-filters--reference)
2. [Fix an unsupported filter](https://storybook.rezics.dev/?path=/story/patterns-library-collection-filters--unsupported-filter)
3. [Check the remaining filters](https://storybook.rezics.dev/?path=/story/patterns-library-collection-filters--actual-combined)

Return to the filters. The collection, keyword and word count still narrow the results. The
unsupported author is gone.

[Search within one Collection](../capabilities/search/sources.md#search-within-one-collection) ·
[Check guest search](../areas/search.capabilities.md#guest-collection-search)

<a id="try-make-a-reading-plan-across-translations"></a>

## Make a reading plan across translations

<!-- terms: chapters | edition | download | 阅读计划 | 翻译 | 章节对比 | 閱讀計畫 | 翻譯 | 章節比較 | 跨译本制定阅读计划 -->

**Signed-in reader** · Compare editions of The Lantern Ships. Include both chapters numbered 3, download
the plan and reopen it in Lists.

1. [Compare the contents](https://storybook.rezics.dev/?path=/story/catalogue-subject-comparison--edition-contents)
2. [Choose the chapters](https://storybook.rezics.dev/?path=/story/catalogue-subject-comparison--chapter-selection)
3. [Reopen the plan](https://storybook.rezics.dev/?path=/story/catalogue-subject-comparison--open-edition-plan)

Open the plan in Lists. Both chapter 3 entries survive in your chosen order, each with its own edition
and chapter link.

[Pick up a story in your edition](../products/personal/collections.md#pick-up-a-story-in-your-edition) ·
[Check list order and access](../areas/library/collections.md#shared-curated-and-built-in-collections)

<a id="try-find-an-old-message-without-losing-a-draft"></a>

## Find an old message without losing a draft

<!-- terms: messages | inbox | discussion | chat | 消息 | 私信 | 訊息 | 聊天记录 | 聊天記錄 | 保留草稿同时查旧消息 -->

**Conversation member** · In Tuesday readers, find the welcome message. Close search, go one page newer
and return to the latest reply. Check that your note about the bilingual edition is still in the
composer.

1. [Search by speaker](https://storybook.rezics.dev/?path=/story/pages-account-messaging--find-in-loaded-history)
2. [Read the first message](https://storybook.rezics.dev/?path=/story/pages-account-messaging--long-reading-history)
3. [Return with the draft](https://storybook.rezics.dev/?path=/story/pages-account-messaging--return-to-latest)

Return to the latest message. The unsent note belongs to Tuesday readers and remains editable.

> **Large collections** A conversation can outgrow the messages held on screen. Check the search scope
> and the way back.

[Find a message by sender](../products/community/messaging.md#find-a-message-by-sender) ·
[Message search examples](../../apps/web/.storybook/coverage/community.md#messages)

<a id="try-look-up-a-private-note-in-favorites"></a>

## Look up a private note in Favorites

<!-- terms: favorites | private notes | 收藏 | 私人备注 | 私人備註 | 收藏搜索 | 收藏搜尋 | 在收藏中查找私人备注 -->

**Owner and guest** · Search for translation. Move to the next page to find the note on The Little
Prince. Return to the earlier note and check what a visitor sees.

1. [Filter loaded favorites](https://storybook.rezics.dev/?path=/story/interfaces-community-favorites--header-finder)
2. [Check the public view](https://storybook.rezics.dev/?path=/story/pages-library-saved-links--shared-links&globals=visitor:guest)

Return to the earlier page and check the private match. The guest can open a shared link without
seeing your note or search terms.

> **Large collections** The filter covers the current page. Turning the page keeps the search private.

[Find a saved link or remove a shortcut](../products/personal/saved.md#find-a-saved-link-or-remove-a-shortcut) ·
[Public and private examples](../../apps/web/.storybook/coverage/collections.md#public-library-activity)

<a id="try-check-which-saved-links-are-public"></a>

## Check which saved links are public

<!-- terms: favorites | privacy | visibility | audience | 收藏 | 公开 | 隐私 | 可见范围 | 公開 | 隱私 | 可見範圍 | 查看哪些收藏链接已经公开 -->

**Owner and guest** · Pick a link in Favorites and check who can see it. Compare your account’s list
with the links a guest can open.

1. [Browse Favorites](https://storybook.rezics.dev/?path=/story/pages-library-saved-links--saved-items)
2. [Review who can see each link](https://storybook.rezics.dev/?path=/story/pages-library-saved-links--manage-favorites)
3. [View the public links](https://storybook.rezics.dev/?path=/story/pages-library-saved-links--shared-links&globals=visitor:guest)

Switch back to your list. Private notes and unshared items remain yours even when the same destination
is visible in the guest view.

[Find a saved link or remove a shortcut](../products/personal/saved.md#find-a-saved-link-or-remove-a-shortcut) ·
[Public and private examples](../../apps/web/.storybook/coverage/collections.md#public-library-activity)
