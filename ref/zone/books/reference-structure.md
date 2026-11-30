# Live site structure and links

The trees below use descriptive component names derived from rendered elements and public document structure. They contain selected link targets and field names.

## Observation record

Guest Chrome sessions on 29 November 2026 (Asia/Shanghai). The desktop viewport was 1440 × 900. The phone viewport was 390 × 844 with touch and an iPhone device profile in Chrome. The phone sessions were collected independently during the initial parallel pass. Measurements describe one guest session and use CSS pixels. Ordering is visual top to bottom on the phone, and document order where explicitly identified. Rotating content and overlays varied between loads.

| Requested entry                                                     | Desktop browser result                                                                            | Phone browser result                                                                                                                                                                      |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [KadoKado home](https://www.kadokado.com.tw/)                       | HTTP 403, “Just a moment…” security verification at the requested URL. Ray ID `a61bacce2a495eaf`. | HTTP 200 at the same URL. Live layout and link targets inspected.                                                                                                                         |
| [WebNovel home](https://www.webnovel.com/)                          | HTTP 403, same verification screen at the requested URL. Ray ID `a61baccd8a3da1cb`.               | HTTP 200 at [the official mobile home](https://m.webnovel.com/). Cookie choices and a reading-preference prompt appeared.                                                                 |
| [WebNovel Urban](https://www.webnovel.com/stories/novel-urban-male) | HTTP 403, same verification screen at the requested URL. Ray ID `a61baccd9a9fd5b7`.               | HTTP 200 at [the official mobile Urban page](https://m.webnovel.com/stories/novel-urban-male). Live result rows and link targets inspected after using the site's cookie refusal control. |

Desktop browser inspection stopped at each security screen. A first-party document view supplies the desktop endpoint's visible text and anchors below. It gives no proof of the desktop fold, visual density or interactive behavior. Earlier handoff notes mention a KadoKado desktop screenshot and a WebNovel Urban viewport document. Those are historical observations with separate provenance. Prior handoff (`.temp/handoffs/books-zone-home-review-2026-11-28/two-page-design.md`, source worktree at time of review)

## Maintainer-supplied desktop geometry

The retained Dot measurements use a 2320 × 1311 desktop viewport and supply region coordinates and container counts. The entries below combine those coordinates with the independently inspected document. Heading labels are absent from the geometry itself. Container counts are inventories, including items outside the viewport, and should not be read as counts of fully visible cards.

| Page           | Supplied observation                                                                                                                                                                                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KadoKado home  | A 256 px sidebar reports groups of five links and six illustrated links beginning around y=407 and y=579. A 1312 px primary column reports a 15-image section beginning near y=533 and a second 15-image section at y=873. This is consistent with the prior handoff's topic/author shortcuts and compact work rows beside them.         |
| WebNovel home  | Two early regions begin at y=136, each 476 px wide, with four and three images. The document opens with weekly book and platform promotion groups. Another section containing eight images starts around y=556, followed by a region at y=912. The region export cannot confirm which elements within these containers occupy the fold.  |
| WebNovel Urban | A 230 px form column starts near x=663; result title positions form two columns at x≈1023 and x≈1406. The first pair of result titles begins at y≈481. Seven pairs of title positions are within the viewport (the last at y≈1297). This indicates a wide two-column result presentation; the direct phone observation shows one column. |

[Maintainer-supplied desktop measurements](dot-observed-desktop-shapes.json)

## KadoKado home

Phone, visually ordered. The author section occurs earlier in DOM order than its on-screen position. The footer follows several further reading blocks.

```text
Home
├─ App-download prompt / site header: brand, icon controls, guest sign-in
├─ Lead carousel: active campaign or release link, six slide indicators
├─ Genre shortcuts: horizontally clipped strip
├─ Announcement strip: rotating announcement link and close control
├─ Popular search: five keyword chips in the inspected fold
├─ Rotating recommendations: section label, refresh, horizontal work cards
├─ Latest works → Chinese originals → promising debuts
├─ Author recommendations → exclusive Japanese light novels
├─ Contest works → recent contests → rankings
├─ Editorial picks → award selection → comments
├─ Ticket-eligible works → further exclusive and featured reading
└─ Footer: creator entry, policies, support, app stores
```

- In the phone fold, the active lead runs to about y=269. Genre links, an announcement and keyword chips precede the first work row, whose covers start at about y=593. Three full 104 px card columns and the edge of a fourth fit geometrically. The download prompt, cookie notice and floating ticket promotion cover some content, including part of the work row. [KadoKado home](https://www.kadokado.com.tw/)
- Work-card fields sampled from the recommendation row are portrait cover, title, author and description in the rendered link. Author recommendations expose name, biography, featured work and follow affordance. The home supplies both a genre ID and free-form keyword/tag destinations. Genre links use `genreIds`, popular search uses `keyword` plus `tagFilter`, and the age shortcut has a separate `rRatedFilter`. [Romance genre](https://www.kadokado.com.tw/search?order=TitleScoring&rRatedFilter=All&genreIds=2) · [Fantasy keyword](https://www.kadokado.com.tw/search?order=TitleScoring&keyword=%E5%A5%87%E5%B9%BB&tagFilter=%E5%A5%87%E5%B9%BB)
- The active lead linked to a chapter with work and owner context. Work cards independently link to book details. Longer lists can link to a theme, chart, ticket programme or prefiltered search. The targets here were read from anchors. [Lead chapter](https://www.kadokado.com.tw/chapter/875928?titleId=87036&ownerId=237556) · [Work detail](https://www.kadokado.com.tw/book/32747) · [Chart](https://www.kadokado.com.tw/charts?tab=MostViewed&interval=Day) · [Theme](https://www.kadokado.com.tw/theme/410)
- The first-party document extraction, dated about five months before this review by the retrieval tool, exposes header links for rankings, serials, writers and activity plus headings for keyword discovery, recommendations, contests, ticket eligibility, ranking and promising debuts. Many dynamic cards are placeholders there. The current phone render is the source for ordering and card fields. [KadoKado home](https://www.kadokado.com.tw/)

## WebNovel home

Phone.

```text
Home
├─ Header: menu, search, brand, sign-in
├─ Reading entry links: Novel, New Novel, Comic, Fanfic
├─ Shortcuts: writing/reading promotions, ranking, free reading
├─ Weekly Featured: Switch, four covers per row, two rows
├─ Readers' Picks: Switch, wider three-column cards
├─ Further discovery: Cheering Reads → Completed Novel
│  → Limited Time Offer → You May Also Like
└─ Footer: service, policies, resources
Overlays: cookie choices; reading preference prompt; bottom policy notice
```

- Geometry puts the first card group at y≈221 and the next group at y≈608. With a clear view, eight covers with titles and the start of a three-card row fit in the fold. The guest prompt can obscure most of that inventory. The featured cards emphasize covers and shortened titles. Detailed decision fields live elsewhere. [Official mobile home](https://m.webnovel.com/)
- The four reading links open separate featured feeds, the chart shortcut has an explicit ranking query and book covers have direct work links. A feed's `Switch` is presented as a button. Its refresh behavior was outside the interaction sample. [Novel feed](https://m.webnovel.com/featured/62e0e647fa4dd01e0665854f) · [Ranking](https://m.webnovel.com/ranking/novel/all_time/golden_rank?bookType=0&bookStatus=0&sex=1&signStatus=0&timeType=4)
- The `www` document outlines a different presentation. Its order is global browse, ranking, create, library and sign-in → weekly work links with synopsis → platform or author promotions → weekly featured → fan-fiction charts and tags → novel ranking → reader picks → author/resource material → completed novels → popular tags → footer. The ranking groups enumerate up to ten positions each. A ranking row supplies rank, linked work title, linked category and rating when present. The Urban category anchor within the novel ranking was followed in the first-party document viewer and resolved to the requested Urban entry. This establishes a home-to-genre path in that document. [WebNovel home](https://www.webnovel.com/) · [Urban destination](https://www.webnovel.com/stories/novel-urban-male)

## WebNovel Urban

Phone and `www` document, respectively.

```text
Mobile Urban
├─ Header: back, page title
├─ Results toolbar: Filters, current sort (Popular)
└─ Single-column work rows
   ├─ Linked portrait cover and title
   ├─ Linked tags, author, genre, chapter count indicator
   └─ Separate Add to Library button
   Dialogs from toolbar: chapter ranges, origin, status; five sort choices

www Urban document
├─ Global site navigation
├─ Taxonomy: novels by lead grouping, then comics and fan fiction
│  └─ Genre links within each grouping
├─ Urban title and genre explanation
├─ Filters: translation/original/MTL and completion
├─ Sort: popularity, recommendation, collections, rating, update time
├─ Results: linked tags and title, synopsis, chapters, library action
└─ Next/end indicators, then footer
```

- On phone the results begin at approximately y=114, with five complete rows and part of a sixth in 844 px. The sampled row has a roughly 79 × 105 cover, one visually clipped tag line, title, author, category, a chapter indicator and a separate plus action. The phone rows shown contain no synopsis. The `www` document exposes synopses and chapter counts. Work ordering and the first results varied across the sampled versions and loads. [Phone Urban](https://m.webnovel.com/stories/novel-urban-male) · [www Urban](https://www.webnovel.com/stories/novel-urban-male)
- Opening **Filters** on phone revealed chapter-count buckets, origin, completion and a Submit control. Opening **Popular** revealed five sort choices (popularity, recommendation, collection, rating and updated) and its own Submit control. The review stopped at the open controls. [Phone Urban](https://m.webnovel.com/stories/novel-urban-male)
- Genre routes and work tags are distinct navigations. The `www` document lists sibling genre entries. On phone, inline work tags point to tag pages, while the title opens a specific work. `Add to Library` is a separate action, with account behavior unverified. The document's `NEXT` resolved to the current Urban URL in the extracted links. Paging behavior, URL restoration, mobile taxonomy paths and logged-in state remain unverified. [Work link](<https://m.webnovel.com/book/solo-leveling(only-i-level-up)_12507348206677105>) · [Tag link](https://m.webnovel.com/tags/action-novel) · [www Urban](https://www.webnovel.com/stories/novel-urban-male)
