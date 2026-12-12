# Subject detail page story acceptance

This matrix covers the installed Book, Screen, Game and Software Subject pages. It records which existing fixtures exercise each reference pattern and which behaviors still need browser evidence. The [Subject page owner contract](../subject-pages.md#reading-first-overview) governs the content the page can publish.

Use authored fictional Subjects and original or locally authored artwork in the showcase. Give each populated fixture enough admitted data to reach every supported section. Keep sparse, signed-out, multiple-contributor, short and long text, and independent unavailable or withheld examples discernible. A fixture should exercise existing admission and recovery semantics. Keep data absent when the installed read has no field or authorized link.

## Shared browser checks

- In each family, mount the populated and sparse Subject routes at desktop and phone widths. Use the installed Subject views navigation. Tab to an available destination, press Enter, check the current link changes and verify Back and a direct visit to the canonical destination. Open the overflow menu on phone when it holds the destination. Record visible or disclosed section order, horizontal overflow and any layout changes when optional data is absent.
- On Book desktop, measure the cover and tabs at the start, during page scroll and as the tab boundary passes. Inside the two-column region, the page owns vertical scrolling and the cover rail stays bounded. The real tabs follow that region. About the author, related and community sections follow the tabs. The author section shows only the first admitted author in native order. At 390 px, verify the centered cover scrolls with the document above title, byline and rating. The full-column action group follows, then synopsis and facts, real tabs, and first-author and community sections. Check that Contents, Reviews and Details remain routable and that the phone fits without horizontal overflow.
- On the rich Book overview, count ten visible review articles at desktop and phone widths. Verify distinct titled links in native order, a short review shown in full, and a longer review with a named disclosure that expands in place. Compare the published rating score and rating count with the fixture. Open the native Reviews view, follow its continuation, and use Back to restore the first window. Match any published review total with continuation evidence.
- Navigate with the dense-facts chevron to the canonical details view and use Back. Activate the named Read more control with the keyboard on the original view and confirm the expanded body stays on that route. Repeat on review or secondary descriptive prose where the fixture uses the shared expansion.
- Activate at least two independently admitted contributor links and verify different Subject addresses. Keep author, editor, translator, director, performer, developer and publisher roles attached to their own disclosed credits where the work supplies them.
- Exercise Book library state readback, online reading and exact return, and the progress destination. For signed-out visits check the installed sign-in return. For Screen, check the existing watch progress action on a member visit. For section failure, verify the independent retry and an unrelated section that remains usable. For withheld data, verify both the value and its destination stay absent.

In the tables, story IDs are iframe selectors under `/iframe.html?id=<story>&viewMode=story`. A listed fixture is a source witness. Treat a browser assertion as passed only when it runs against the integrated revision. The expanded IDs, file exports and acceptance status belong in the [page story coverage map](page-stories.md).

## Evidence for reference-only sections

Use three kinds of evidence. Mounted routed stories show installed user behavior and must exercise real Subject tabs and destinations. Sparse or withheld stories show that the installed page omits unavailable sections or fields. An illustrative reference-section story can show an authored specimen of a currently unsupported section. Its fixture establishes a design example, with no claim of native admission, data, destination or installed coverage.

| Family | Installed absence to verify | Illustrative reference-only specimens |
| --- | --- | --- |
| Book | Atlas `--sparse-data` and the edition story `pages-subjects-edition-work--hidden-target` cover missing literary data and withheld destinations at their respective grains. | Personalized recommendations, friends-only reviews and retailer links, if separately demonstrated. |
| Screen | Screen `--series` and `--sparse-season` keep trailer, gallery and box-office features absent when the profile lacks those fields. | Trailer/photo presentation, streaming offers, parents-guide narrative, trivia, box office, technical commercial data and related news. |
| Game | Game `--main` and `--sparse` omit storefront-only controls and unsupported technical sections. | Media gallery, storefront bundles, availability and prices, requirements, input/achievement matrices and store announcements. |
| Software | `pages-catalogue-software--sparse` witnesses missing artwork and project URLs. Fieldnotes rich demonstrates honest absence of unsupported package fields. | Install instructions, package size, downloads, verification, a typed screenshot gallery, change notes, safety and support links with illustrative roles. |

Look for the supplement under `apps/web/src/stories/subjects/reference-sections/` in the integration revision. Verify its published story IDs and its fictional fixtures before counting each illustrative section. These specimens still leave the corresponding gaps in the installed read.

## Book

Reference surfaces include the fixed reading actions and cover, edition metadata, contributor links, synopsis expansion, author, recommendations, ratings and discussion. Multiple-credit examples include both shared and differing roles. [One Hundred Years of Solitude](https://www.goodreads.com/book/show/320.One_Hundred_Years_of_Solitude), [The Big Book of Science Fiction](https://www.goodreads.com/book/show/29496116-the-big-book-of-science-fiction), [Dangerous Women](https://www.goodreads.com/book/show/17702284).

| Reference section or interaction | Mounted story and fixture | Acceptance or gap |
| --- | --- | --- |
| Cover, work identity, ratings and catalogued reading actions | `pages-library-books--home` uses The Atlas of Borrowed Days through `BookStory` and `kernel/fixtures/book-showcase.ts` | Measure the desktop left cover and action rail through scroll. Check the phone’s centered cover, lead order, full-column actions and links to the actual reading destination. Open `--rich-member` for the signed-in overview. Rate below the cover, edit or clear under Ratings and Reviews, and check that both placements agree. More stays at the top end of the overview as the cover scrolls. |
| Book review invitation | **Ratings and Reviews → Rate or write a review**, `pages-library-books--rich-member`, `--rich-signed-out`, `--permission-limited` | The centered five-star control sits beside one **Write a Review** link and stacks above it at phone width. The dedicated composer carries the Book, publication place and return to the review region through sign-in. A denied reader retains their rating and the denial notice. |
| Contributor byline and list of all credits | Atlas `--home` and `--credits` use independent author, coauthor, illustrator, publisher and translator fixture records | Verify two authors in the title byline from distinct admitted `schema:author` rows, plus only the first author in the below-tab About the author section. Open the canonical Credits tab for the complete roles and destinations. Exact edition credits follow the chosen edition. |
| Synopsis, genres, edition dates and compact facts | Atlas `--home`, `--editions`, `--details`; longer prose in `--long-multilingual-text`; sparse edition in `--sparse-data` | Confirm a real Details navigation link and in-place long text expansion. Open Editions and follow the selected edition. Keep word count, language, date and publisher truthful to the disclosed work or edition. |
| Author, related works, ratings, community and reader lists | `--credits`, `--relations`, `--reviews`, `--discussion` and `--lists` with authored rating fixtures | About the author must be shown below Book tabs in a populated story. Confirm any author image or description has an admitted author source. The rich fixture should show ten native review articles before any navigation. Verify the opening review order against the full Reviews windows and leave an undisclosed total absent. Relations are the supported counterpart to related works. A friends-only review feed or personalized recommendation stream has no slot in the Book Overview community projection in `features/pages/reading-community.tsx`. |
| Shelf state, collections, progress, chapters and history | Atlas `--member-readback-interaction`, `--nested-contents-return-interaction`, `--tab-navigation-interaction`, `--signed-out-navigation-interaction`, `--permission-limited-interaction` | Keep shelf readback, independently addressed Contents and exact return. Verify progress in the installed Library options and sign-in on the same Subject address. Retail buying, prices and merchandising are absent from the literary fixture and the release properties in `features/pages/subject-metadata.ts`. |
| Failed or withheld sections | Atlas `--section-retry-interaction`; `pages-subjects-literary-grain--withheld`; `pages-subjects-edition-work--hidden-target` | The independent edition retry covers the transport failure. The latter two witness admitted hiding at the literary or edition surface. Verify the integrated overview omits the hidden value and onward destination. |

The Book review reference was observed on December 2, 2026, on the English title at desktop width and the
Spanish edition at 390 px.
The community list reported rows 1–10 of 65,779. The separate headline reported 65,980 reviews and a 4.13/5 score
from 1,165,746 desktop ratings. The ten phone excerpts were capped at 160 px. Nine desktop excerpts reached the cap,
and the shorter desktop excerpt fit without a control. Expanding one phone review grew its excerpt from 160 to
3,059 px while the neighbouring excerpt stayed at 160 px. Dangerous Women reported rows 1–10 of 1,914, with
1,918 headline reviews and two spoiler gates in the first window. The Big Book of Science Fiction reported
rows 1–10 of 181, with 183 headline reviews and ten capped excerpts.
[English title](https://www.goodreads.com/book/show/320.One_Hundred_Years_of_Solitude)
[Spanish edition](https://www.goodreads.com/book/show/370523.Cien_a_os_de_soledad)
[Dangerous Women](https://www.goodreads.com/book/show/17702284)
[The Big Book of Science Fiction](https://www.goodreads.com/book/show/29496116-the-big-book-of-science-fiction)

Atlas `--home` uses the same five bucket counts as a separate synthetic rating population. The bounded review range
reads `threads` and `next` in `SubjectThreadsResponseSchema` in `services/kernel/src/content/schemas.ts`. That response
has no cross-window total. `--home` shows the loaded lower bound and the canonical continuation.
`--community-review-disclosure` exercises independent expansion. `--community-review-search` enters the canonical
Reviews view using a published title and starts a fresh window when the query changes.

## Screen

Reference surfaces include identity, watchlist, rating, synopsis, media, credited people, related works, reviews, details, technical facts, certifications, and community material. [IMDb title detail](https://www.imdb.com/title/tt4154796/).

| Reference section or interaction | Mounted story and fixture | Acceptance or gap |
| --- | --- | --- |
| Poster, identity, date, runtime, synopsis, rating and watch progress | `pages-library-anime--series`, `--signed-out`, `--member-progress`, `--rating-sources`; The Last Observatory in `kernel/fixtures/anime-showcase.ts` | Keep artwork, facts, watch progress and score in reading order. The authored companion `--film` shares Observatory artwork. `--cover-withheld` exercises `SubjectRead.summary.cover.withheld` and the existing reveal control. The film and series fixtures have no trailer or gallery stream. |
| Trailer, videos and photo gallery | `--film` and `--series` witness a poster; `--sparse-season` witnesses partial identity | Verify honest omission on the existing fixtures. The released Screen profile exposes admitted statement fields in `features/catalogue/screen-profile.ts` and renders them in `screen-profile-reader.tsx`; `screenReaderGroups` derives admitted properties from the released Screen Type. The installed profile read has no playable trailer or photo gallery collection. |
| Cast, crew, credits and characters | `--series`, `--credits`, `--film-credits`, `--characters`; the fixture has two independently linked directors and distinct writer, composer, studio, voice and character Subjects | Verify each supplied role and distinct href, a dense link to the credits view and the correct active tab. |
| Storyline, seasons, episodes, special entries and related titles | `--contents`, `--season`, `--episode`, `--later-episode-window`, `--sparse-season`, `--failed-episode-retry`, `--episodes-withheld`, `--relations`; `pages-screen-episode-reader--spoiler-choice` | Check available, sparse, continued and withheld windows. Leave unsupported or withheld members absent through the real read. The series synopsis and episode text are the supported counterpart to storyline. |
| Reviews, ratings, lists, discussion, contribution and source metadata | `--reviews`, `--rating-sources`, `--discussion`, `--lists`, `--details`, `--failed-page-retry`; `pages-subjects-reading-first--anime-section-failure` | Keep active reviews and lists reachable. Verify the independent failed screen window or review recovery. Related interests may map to admitted classification. Curated news, polls, trivia, FAQ, box-office metrics, filming-location galleries and viewer-specific streaming offers have no corresponding region in the mounted Screen reader or its installed public read. |
| Certifications, parents guide, companies, release and technical facts | `--details`, `--film-details`, `--sparse-season`; the installed catalogue editor cases in `catalogue/screen-works/catalogue-screen-profile.stories.tsx` | Verify facts only when the exact Screen kind admits them. The released Screen field model can expose admitted classification, runtime, dates and credits. It supplies no narrative parents guide, per-market theatrical revenue or a technical-format breakdown in the series fixture. |

## Game

Reference surfaces include media, the short summary and classifications, developer/publisher, release/platform, retailer and editions, add-ons, feature/language details, community, requirements and reviews. [Steam game detail](https://store.steampowered.com/app/960170/DJMAX_RESPECT_V/).

| Reference section or interaction | Mounted story and fixture | Acceptance or gap |
| --- | --- | --- |
| Artwork, title, synopsis, genre/tags, aggregate and reviews | `pages-library-games--main`, `--sparse`, `--short-about`, `--reviews-section-failure`; Harbour Lights in `kernel/fixtures/game-showcase.ts` and `kernel/fake/game-showcase.ts` | Check the selected media stage and the eleven-item Gallery, the linked external trailer, the initial About state and the community below Requirements. Exercise the separate short description, signed-out sparse state and independent review failure. |
| Developer, publisher, other credits and related titles | `--main` includes North Quay Studio, Paper Lantern Interactive, game director/composer, series, add-on and related-work fixtures | Verify each party's role and distinct subject link. `--subject-tab-journey` follows canonical Credits, Editions and Reviews links with the keyboard. Related admitted works support the corresponding recommendation affordance. |
| Platforms, languages, supported classifications, release dates and exact editions | `--main`, `--exact-release-return`, `--release-section-failure`, `--withheld-release-evidence`; `pages-catalogue-game-reader--visual-novel-unsupported-platform`; `pages-catalogue-work-release-comparison--withheld-age-rating` | The released Game model groups `schema:gamePlatform`, engine `wdt:P408`, `schema:inLanguage`, `schema:numberOfPlayers` and status and traverses the inverse `schema:exampleOfWork` window. Check available data, unsupported configuration, withheld age rating and independent retry. |
| Editions, add-ons and system requirements | `--main` and `--exact-release-return`; `--sparse` witnesses omitted values | Check the four visible release choices and the first page of 58 synthetic add-ons. Minimum and recommended requirements belong to the exact installed release and have a canonical Requirements view. The native catalogue supplies no shopping cart or entitlement state. |
| Community hub, announcements, curators and game reviews | `--main` and `--reviews-section-failure` | Exercise admitted Reviews, Discussion and Lists where available. Store announcements, curator recommendation feeds and lifetime sales are absent from the Game work and review reads. |

## Software

Reference surfaces include verification, project identity and developer, install options, size/statistics, screenshots, description, release notes, safety, and project links. [Flathub application detail](https://flathub.org/en/apps/org.mozilla.firefox).

| Reference section or interaction | Mounted story and fixture | Acceptance or gap |
| --- | --- | --- |
| Icon, identity, summary, project action, tabs and sparse fallback | `pages-catalogue-software--rich`, `--sparse`, `--signed-out-short-description` and `--canonical-details-tab` use fictional Fieldnotes and Paper Clock in `kernel/fake/software-showcase.ts` | Check the current project link, initially collapsed About, member Usage action and native Overview, Gallery, Releases and Details destinations. A sparse subject omits absent actions and values. |
| Screenshots and media inspection | `--rich` supplies three admitted synthetic screenshots; `--signed-out-short-description` shows withheld art; `--artwork-retry` shows failed and recovered media | Verify keyboard selection and recovery. Separate artwork uses its own disclosed source and credit. |
| Current and historical release, version and licence | Fieldnotes supplies the current release and a historical edition; Paper Clock has no current release | Current version, date and cited licence have individually resolved sources. The release section follows About, and the Releases tab opens the exact history. |
| Install and manual install, verified publisher, safety, size, downloads | Fieldnotes and Paper Clock omit these sections. | There is no admitted `schema:installUrl`, `schema:downloadUrl`, package size, stats or repository verification in the SoftwareApplication Type. The member Usage action filters personal footprints by the application ID. |
| Website, help, translation, issue and manifest links | Fieldnotes `--rich` and `--signed-out-short-description` expose admitted `schema:url` and `schema:sameAs`; `--sparse` omits both. | The released URL properties have no support/issue/manifest/translation role qualifier. Check each supplied URL opens its own destination with the released label. |
