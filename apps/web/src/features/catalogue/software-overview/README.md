# Software application overview

The Software detail view adapts the app identity, primary action, media, About and links progression of
[Flathub's Firefox page](https://flathub.org/en/apps/org.mozilla.firefox). It uses the ordinary REZICS Subject
reading and the released SoftwareApplication type. Automated accounts, Games, add-ons and software release
subjects keep their current readers.

## Story coverage

The [Software Application stories](../../../stories/subjects/software/software-showcase.stories.tsx) enter the
ordinary Subject routes. The [native-shaped fixtures](../../../kernel/fake/software-showcase.ts) use invented
apps and associations. Fieldnotes's app icon and illustrative image were generated with the built-in ImageGen
tool for Storybook. Interface text and the artwork are original to the fixture.

| Reference section                | REZICS source and interaction                                                                                                                                                                                                                         | Story                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| App icon, title, short lead      | Native Subject labels and descriptions plus its admitted cover summary. The normal cover viewer owns cover credit and suitability.                                                                                                                    | Rich, Signed Out Short Description, Sparse                |
| Primary and secondary actions    | One unambiguous publicly projected `schema:url` supplies Open link. The signed-in route's existing Usage footprints link filters `/my/footprints` by `softwareId`. Existing Subject actions stay in the same header.                                  | Rich, Signed Out Short Description, Sparse                |
| Screenshots and image inspection | `schema:image` supplies generic images. A statement matching the selected cover stays in the header. Other admitted media use the existing artwork controls with spoiler and suitability gates, attribution, a focused inspector and a bounded retry. | Rich, Signed Out Short Description, Artwork Retry, Sparse |
| About                            | The existing Summary component reads the disclosed description or synopsis, including its native text expansion.                                                                                                                                      | Rich, Signed Out Short Description, Sparse                |
| Project links                    | The released `schema:url` and `schema:sameAs` keep their native meanings. Each URL opens its own destination from a bordered label/value row.                                                                                                         | Rich, Sparse                                              |
| Subject navigation               | The canonical Overview and Details view links remain active in their respective routes. Existing Subject tabs retain their native admission.                                                                                                          | Canonical Details Tab                                     |

## Current release gaps

The effective `schema:SoftwareApplication.properties` in
[the shipped release](../../../../../../packages/definitions/release/rezics.json) contains
`schema:image`, `schema:name`, `schema:sameAs` and `schema:url`. The Type declaration is in
[the core catalogue](../../../../../../packages/definitions/catalogue/core.yaml). Rich and Sparse both exercise
the absence of the following reference sections. The public About and Links still render when supplied.

| Reference section                                                                                    | Contract gap                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Install, manual install, package ID, platform architecture and download size                         | No admitted `schema:installUrl`, `schema:downloadUrl`, package, architecture or download-size property. The route's `softwareId` navigation opens personal footprints.                     |
| Verification, developer/maintainer, rating, support status, donation and other distribution metadata | No released application property for developer/maintainer, verification, age/risk/support, donation, pricing or download counts. Account or Subject community data does not provide these. |
| Screenshots                                                                                          | `schema:image` has datatype `media` and no role qualifier. The image section uses the Images label and the existing Media visit.                                                           |
| Changes in a version and application licence                                                         | The Type does not admit `schema:version` or `schema:datePublished`, and there is no application licence or release-notes field. Media's credit and licence apply to that media.            |
| Support, issue and repository links, tags                                                            | The released URL properties have no role qualifiers, and the Type does not admit `schema:keywords`. The UI displays each disclosed link with its released label.                           |

## SubjectPage integration

Call `softwareOverviewReading(page, read, locale, reader)` for a successful, unframed Overview, using the existing
`subjectBody(page)` read. Keep the composition-owned SubjectHeader, square its existing cover at the small size
(96 px), and place `SoftwareOverviewLead` before the existing action group. Leave view tabs in their existing
slot. Replace the former agent publication overlay for this reading. Within the existing `PageData` and artwork
boundary, render `SoftwareOverview` with the native Summary composition as its children. Summary owns text
expansion through `@rezics/ui/native-disclosure`. Render other composition nodes in their original order outside
that region. One existing media metadata read occurs for each explicit selection or retry.

## Story artwork

Built-in ImageGen produced the two original assets. The Storybook copies are the
[app icon](../../../../.storybook/media/0193e100-0000-7000-8000-000000000010/webp-320)
and the [app illustration](../../../../.storybook/media/0193e100-0000-7000-8000-000000000011/webp-960).

App icon prompt

> Use case: logo-brand. Asset type: square raster icon for a fictional desktop notebook application called Fieldnotes, for a local Storybook test. A single warm ivory botanical sprig of six bold oval leaves and a fine curved stem, diagonally composed in the center, on a solid deep blue-green teal square background. Minimal flat app mark, strong at 32 px, symmetrical padding, full-bleed square background. No text, photography, border, shadows, gradients, gloss, frame, or real product branding.

App illustration prompt

> Use case: ui-mockup. Asset type: a single landscape raster product image for a fictional app in a local component test. Create the straight-on window of an original desktop notebook application named “Fieldnotes”, with a vivid, orderly editorial aesthetic. A narrow deep-teal notebook sidebar, ivory-white canvas, a large note heading ‘Weekend field log’, and a clean column of entries with two small muted botanical or landscape photo tiles. Format like a genuine polished app screenshot, readable typography, hard-edged full bleed composition, no device frame, no branding from real products, no extra marketing copy. This image is submitted as general illustrative application media. 3:2 landscape.
