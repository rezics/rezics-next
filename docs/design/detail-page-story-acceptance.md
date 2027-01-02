# Subject detail page story acceptance

This matrix covers the installed Subject detail pages. It records which existing fixtures exercise each reference pattern and which behaviors still need browser evidence. The [Subject page owner contract](../capabilities/catalogue/overview.md#reading-first-overview) governs the content the page can publish.

Use authored fictional Subjects and original or locally authored artwork in the showcase. Give each populated fixture enough admitted data to reach every supported section. Keep sparse, signed-out, multiple-contributor, short and long text, and independent unavailable or withheld examples discernible. A fixture should exercise existing admission and recovery semantics. Keep data absent when the installed read has no field or authorized link.

[Review the specific outcomes for Books, Screen, Games and Software](../development/storybook/subject-outcomes.md).

## Routed Subject examples

Start with a full route. Compare its lead, active panel and first domain section at desktop and phone widths.
Use section and recovery stories for isolated behavior. Real content readers retain their own navigation.

| Family | Primary Storybook IDs |
| --- | --- |
| Books and literary series | `book-works-dream-of-the-red-chamber--home`, `pages-subjects-literary-grain-visit--series` |
| Games and visual novels | `pages-library-games--main`, `pages-library-games--releases`, `pages-library-games--game-release`, `pages-library-games--expansion`, `pages-library-visual-novel-detail--main` |
| Screen | `pages-library-anime--film`, `pages-library-anime--series`, `pages-library-anime--season`, `pages-library-anime--episode` |
| Manga and story arcs | `pages-subjects-manga-showcase--series`, `pages-subjects-manga-showcase--volume`, `pages-subjects-manga-showcase--story-arc` |
| Music | `pages-subjects-music-showcase--album`, `pages-subjects-music-showcase--edition`, `pages-subjects-music-showcase--recording`, `pages-subjects-music-showcase--concert`, `pages-subjects-music-showcase--venue`, `pages-subjects-music-showcase--area`, `pages-subjects-music-showcase--instrument` |
| People and organizations | `pages-subjects-people-profile-reading--complete`, `pages-subjects-character-profile-reading--complete`, `pages-subjects-organization-profile-reading--complete` |
| Software and files | `pages-catalogue-software--rich`, `pages-catalogue-software--current-release`, `pages-library-games--reusable-lantern`, `pages-library-games--festival-mod`, `pages-library-games--lantern-file` |
| Series and reference subjects | `pages-library-games--series`, `pages-subjects-reference-details--platform`, `pages-subjects-reference-details--concept`, `pages-subjects-reference-details--place`, `pages-subjects-reference-details--event`, `pages-subjects-reference-details--recipe`, `pages-subjects-reference-details--product`, `pages-subjects-reference-details--sparse` |

## Shared browser checks

- In each family, mount the populated and sparse Subject routes at desktop and phone widths. Use the installed Subject views navigation. Activate a local tab with the keyboard, return to Overview and check that the title and expanded content stay in place. Follow the full view link and check Back and a direct visit. Open the overflow menu on phone when it holds the destination. Record visible or disclosed section order, horizontal overflow and any layout changes when optional data is absent.
- On Book desktop, measure the cover and tabs at the start, during page scroll and as the tab boundary passes. Inside the two-column region, the page owns vertical scrolling and the cover rail stays bounded. The real tabs follow that region. About the author, related and community sections follow the tabs. The author section shows only the first admitted author in native order. At 390 px, verify the cover scrolls with the document beside title, byline and rating. The full-column action group follows, then synopsis and facts, real tabs, and first-author and community sections. Check that Contents, Reviews and Details remain routable and that the phone fits without horizontal overflow.
- Expand the Book author biography, advance the similar books carousel, switch panels, then return. Verify the open biography, carousel position and Follow state. Revisit Contents and switch browser tabs at the cover. Inspect the transition frames for duplicate panel height, loading text over a successful read or a shifted rating row.
- On the [Atlas overview](https://storybook.rezics.dev/?path=/story/pages-library-books--home), verify three distinct review links in native order at desktop and phone widths. Use the named disclosure to expand one long excerpt without opening its neighbour. Open Reviews from the compact score or the link after the third review. Find the fourth title and the search field there. Check a short review shown in full, the published score and count against the fixture, the distribution and the filters. Follow the continuation and use Back to restore the first window. Match any published review total with continuation evidence.
- Navigate with the dense-facts chevron to the canonical details view and use Back. Activate the named Read more control with the keyboard on the original view and confirm the expanded body stays on that route. Repeat on review or secondary descriptive prose where the fixture uses the shared expansion.
- Activate at least two independently admitted contributor links and verify different Subject addresses. Keep author, editor, translator, director, performer, developer and publisher roles attached to their own disclosed credits where the work supplies them.
- Exercise Book library state readback, online reading and exact return, and the progress destination. For signed-out visits check the installed sign-in return. For Screen, check the existing watch progress action on a member visit. For section failure, verify the independent retry and an unrelated section that remains usable. For withheld data, verify both the value and its destination stay absent.

In the tables, story IDs are iframe selectors under `/iframe.html?id=<story>&viewMode=story`. A listed fixture is a source witness. Treat a browser assertion as passed only when it runs against the integrated revision. The expanded IDs, file exports and acceptance status belong in the [page story coverage map](../../apps/web/.storybook/coverage/README.md).

## Evidence for reference-only sections

Use three kinds of evidence. Mounted routed stories show installed user behavior and must exercise real Subject tabs and destinations. Sparse or withheld stories show that the installed page omits unavailable sections or fields. An illustrative reference-section story can show an authored specimen of a currently unsupported section. Its fixture establishes a design example, with no claim of native admission, data, destination or installed coverage.

| Family | Installed absence to verify | Illustrative reference-only specimens |
| --- | --- | --- |
| Book | Atlas `--sparse-data` and the edition story `pages-subjects-edition-work--hidden-target` cover missing literary data and withheld destinations at their respective grains. | Personalized recommendations, friends-only reviews and retailer links, if separately demonstrated. |
| Screen | Screen `--series` and `--sparse-season` keep trailer, gallery and box-office features absent when the profile lacks those fields. | Trailer/photo presentation, streaming offers, parents-guide narrative, trivia, box office, technical commercial data and related news. |
| Game | Game `--main` and `--sparse` omit storefront-only controls and unsupported technical sections. | Media gallery, storefront bundles, availability and prices, requirements, input/achievement matrices and store announcements. |
| Software | `pages-catalogue-software--sparse` witnesses missing artwork and project URLs. Fieldnotes rich demonstrates honest absence of unsupported package fields. | Install instructions, package size, downloads, verification, a typed screenshot gallery, change notes, safety and support links with illustrative roles. |

Look for the supplement under `apps/web/src/stories/subjects/reference-sections/` in the integration revision. Verify its published story IDs and its fictional fixtures before counting each illustrative section. These specimens still leave the corresponding gaps in the installed read.
