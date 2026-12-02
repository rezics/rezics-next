# Software application overview

The ordinary REZICS Subject starts with its icon, name, short description and application website when supplied.
A compact strip reads version, publication date and application licence from the same released facts used in the
body. The Gallery preview precedes About. The current release and cited application licence follow About, followed
by independent catalogue links. Canonical Gallery, Releases, Details and Discussion tabs remain available as
admitted by the published view and native read.

## Reference and coverage

The [Firefox app page](https://flathub.org/en/apps/org.mozilla.firefox) was checked at 1,280 and 390 px on
2026-12-02. Its hero has a publisher, primary Install and secondary Manual Install. Its six metadata positions
are on one desktop row and in three two-cell rows on phone. Three screenshot selectors, previous/next and
fullscreen accompany the carousel. The About copy is two paragraphs, followed by one current-version panel
and five external link rows. The first screenshot started around y=396 at 1,280 px and y=702 at 390 px. The
prior public REZICS rich playback had account and catalogue controls ahead of the Images section, lacked the
native Gallery and Releases data, and opened About through its own story play function.

| Reference                    | REZICS rendering in the Software demo                                                                                                                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App identity and acquisition | A square native cover with the app name, supplied description, one cited type and the exact `schema:url` website action. The separate native usage action retains its sign-in gate and `softwareId` filter. |
| Compact metadata             | Version and supported publication date from the exact current release, and an independently cited application licence.                                                                                      |
| Screenshot carousel          | Three synthetic `rezics:galleryImage` entries with captions, positions and media credit. One selected image; numbered selectors, arrows and the native inspector.                                           |
| About and current version    | The existing Summary disclosure keeps About collapsed during the initial visit. An exact current release supplies version, a canonical release address and source evidence.                                 |
| External links               | Five disclosed web destinations in factory-projected URL and exact-match rows. The fixture supplies full URLs and the Details view links to the same facts.                                                 |
| Mobile                       | The same section order, a wrapping fact strip and usable numbered media controls.                                                                                                                           |

The released Software type lacks a typed install or package destination, publisher, verification, size, price,
risk, support, age, and download-population fields. A website or exact-match URL does not establish those facts.
The fixture exercises an application with a project URL and no install destination. Its URLs are reserved
fictional addresses. The release contract establishes the app relation, version, date and cited licence.

## Native boundaries

The overview uses the shared Gallery with `imagesOnly` and `previewSelectedImage`. Gallery uses the same
released projection, caption, and spoiler policy as its dedicated tab. One selected image may request existing
Artwork metadata when the current reader permits artwork. Reader authority, media availability, credit and retry
stay with the Artwork owner. A withheld, failed or disposed selection cannot expose image bytes through the
preview. The dedicated Gallery retains its native image and external video selector. A video has a separate
consent action before the privacy-enhanced provider frame.

When the current reading has no admitted Gallery image, the overview omits the Gallery. The dedicated tab owns
its empty state. An admitted asset that matches the cover or an admitted Gallery screenshot is omitted from
the generic Images section. Separate asserted Images retain their own native disclosure.

The existing `SoftwareApplicationFacts` node goes into `SoftwareOverview.afterAbout` through the shared
Summary adapter. It renders after the native About and before catalogue Links. The exact release keeps its
existing release-facts node. The shared frame keeps canonical tabs and places secondary Software actions under
`SoftwareSecondaryActions`, with Tags and purchase controls below the reading sections.

## Routed demo

[Software stories](../../../stories/subjects/software/software-showcase.stories.tsx) open the existing app
routes. Rich asserts the initial rendering. Gallery and About exercises selection, native inspection and focus
return. Release History opens an exact release and returns to the application. Sparse, Signed Out Short
Description, Artwork Retry, Withheld Current Release, Gallery Video Consent and Canonical Details Tab retain
their own native disclosure or route states.

Fieldnotes’s icon and three screenshot assets are invented. The [synthetic fixture](../../../kernel/fake/software-showcase.ts)
contains their positions, captions, credited media records, the two exact releases and the five URL facts.

## Story artwork

Built-in ImageGen produced the [app icon](../../../../.storybook/media/0193e100-0000-7000-8000-000000000010/webp-320),
[notebook screenshot](../../../../.storybook/media/0193e100-0000-7000-8000-000000000011/webp-960),
[map screenshot](../../../../.storybook/media/0193e100-0000-7000-8000-000000000012/webp-960), and
[archive screenshot](../../../../.storybook/media/0193e100-0000-7000-8000-000000000013/webp-960).
The prompts request an original fictional Fieldnotes app with a deep-teal notebook sidebar and ivory editorial
canvas. The icon uses a cream botanical sprig. The screenshots show Weekend field log, Observation map and
Notebook archive. The images contain original notebook text and scenery.

## Reference layout

The Software Overview follows the measured Flathub detail structure with REZICS controls and media. The content
rail is 90% through 1535 px and 1024 px from 1536 px. The reference header has a 128 px desktop icon and a
160 × 44 px joined acquisition group. At 390 px it stacks a centered 96 px icon, identity and full-rail action.
The stats wrap into 80 px tiles with 8 px gaps and a 24 px gap before media. The screenshot stage spans the route,
fits the source pixels inside a 16:9 stage capped at 500 px, and puts the 56 px selector band below it. On the
reference this makes the media band 556 px high at 1280 px and about 275 px high at 390 px. REZICS keeps its
own header, palettes, type, media attribution and canonical tabs.

Independently implemented after checking upstream
[Details](https://github.com/flathub-infra/website/blob/a644c819c2447fe995ce05b4c830a6025ae111c1/frontend/src/components/application/Details.tsx),
[AppHeader](https://github.com/flathub-infra/website/blob/a644c819c2447fe995ce05b4c830a6025ae111c1/frontend/src/components/application/AppHeader.tsx),
[SubHeader](https://github.com/flathub-infra/website/blob/a644c819c2447fe995ce05b4c830a6025ae111c1/frontend/src/components/application/sub-header/SubHeader.tsx),
[CarouselStrip](https://github.com/flathub-infra/website/blob/a644c819c2447fe995ce05b4c830a6025ae111c1/frontend/src/components/application/CarouselStrip.tsx),
[Releases](https://github.com/flathub-infra/website/blob/a644c819c2447fe995ce05b4c830a6025ae111c1/frontend/src/components/application/Releases.tsx)
and [Links](https://github.com/flathub-infra/website/blob/a644c819c2447fe995ce05b4c830a6025ae111c1/frontend/src/components/application/Links.tsx)
at Apache-2.0 revision `a644c819c2447fe995ce05b4c830a6025ae111c1`. The pinned source and live browser were
both checked on 2026-12-02. The implementation reuses the existing REZICS Gallery and image inspector.
The measured numbers and component order guided original code. Project artwork, logos, copy and code were
independently supplied.

The Rich story installs a subject-scoped presentation fixture. It makes six supported demonstration controls,
five labelled external rows, and the publisher, tags and architecture sample available. Install and Manual
install point to an inert text descriptor that the Storybook server really delivers. Those roles and metrics
use the explicit fixture context. The production data projection still renders its own website, software facts,
media and links. The dedicated Gallery owns external video consent.
