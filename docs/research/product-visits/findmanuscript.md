# Which copy of The Last Ferry did I leave unfinished?

[Current contract](../../products/creation/studio.md#find-a-book-in-works)

**Search Works when the last manuscript you opened belongs to a different project.**
An author remembers the title and knows the opening was still private. The first
similar title belongs to an autumn edition. Three exact matches share the same
creation time. Only one has the unfinished chapter.

## What makes a useful book list

The [Google Play Books catalogue guide](https://support.google.com/books/partner/answer/3289328?hl=en)
pairs a title search with filters and an individual book page. Its status includes
availability for sale. A Studio writer needs different information. A published opening
can still have a private update, and the chapter outline has its own release.

The [WordPress Posts screen](https://wordpress.org/documentation/article/posts-screen/)
combines search with filters and page navigation. The open-source
[search box implementation](https://developer.wordpress.org/reference/classes/wp_list_table/search_box/)
passes ordering choices along with the search. Keep the writer's choices together here
too. A private title fragment stays in tab memory. The author directory returns only
the next page address, so a jump to an unvisited page or a total match count would be
misleading.

## Returning to the right draft

I used the signed-in [Studio Works story](../../../apps/web/src/stories/content/studio/studio-entry.stories.tsx)
at 1280 and 390 pixels with synthetic book and manuscript responses. On the former
page filter, I had to advance twice through an empty page to reach book 21. In the
larger library I entered *last ferry* once.

1. Books 1–80 included an autumn edition. The first five pages included an empty
   one. **Search more books** found two copies of *The Last Ferry* before a read
   failed. **Retry this page** kept both and added the third at book 101.
2. **Private draft** excluded the published opening. The references ending in
   `020071` and `000071` distinguished the remaining pair. I opened **Chapter drafts**
   on the latter and recognized my two drafts called *The crossing*.
3. **Works** returned to books 81–101 with the same words and filter. Focus returned
   to the title ending in `000071`, now marked **Last selected**. **Previous books**
   showed the autumn edition again. I could continue back to the pair.

The [inventory](../../../apps/web/src/studio/works.md#find-a-book-across-pages)
reads the group again on return. A retitled book can leave the results. This visit
covered the author controls, interrupted read and same-tab return using constructed
records. It did not use a live account or publish any text.
