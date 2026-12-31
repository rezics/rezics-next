# Software details

Use the application reader for application works and their own `rezics:SoftwareRelease` history. A broad software
search can also return games. Those use the [game reader](../game-reader/README.md) and `wd:Q20631656` releases.

The shared Subject lead shows the application identity, excerpt, library controls and actions. One unambiguous
public `schema:url` supplies the project website. Multiple website assertions remain independent links. The
overview groups screenshots with the current release, cited licence, release history and other links. A release
shows its own facts, sources and application link. Missing or withheld designations never imply a current version.

The [shared Gallery](../subject-gallery/README.md) combines ordered screenshots, video and artwork on the
overview and Gallery tab. A screenshot or cover is shown once. Independent images keep their own spoiler
disclosures. A selected walkthrough opens its work or offers the currently authorized playback choices.
The Gallery tab supports adding the first video even when the gallery is empty.

## Routed examples

[Software stories](../../../stories/subjects/software/software-showcase.stories.tsx) open the existing app
routes. Rich and Current Release show the ordinary application and release. Gallery and About exercises the
long summary, image selection, inspection and focus return. Release History opens a release and returns to
the application. Extended History puts a newer preview and a same-name current release on the second
page. Release File Return and Withdrawn History Row cover keyboard return through a file and a changed
list. See [software releases](../software-releases/README.md) for the selection and return rules.
[Details and return](https://storybook.rezics.com/?path=/story/pages-catalogue-software--canonical-details-tab)
opens Details by keyboard and follows the title back. Sparse opens Paper Clock without a website or credits.
Empty gallery and return follows the gallery link from the same page and comes back via its title.
Signed Out Short Description, Artwork Retry, Release history with a withheld release and the Overview Video and Gallery Video Selection stories
cover alternate access.

The [synthetic fixture](../../../kernel/fake/software-showcase.ts) supplies fictional Fieldnotes releases,
URLs and media. Only Demo Installation adds the sample download and manual setup controls. Its download is
an inert text descriptor served by Storybook.

## Story artwork

Built-in ImageGen produced the [app icon](https://storybook-media.rezics.com/media/0193e100-0000-7000-8000-000000000010/webp-320),
[notebook screenshot](https://storybook-media.rezics.com/media/0193e100-0000-7000-8000-000000000011/webp-960),
[map screenshot](https://storybook-media.rezics.com/media/0193e100-0000-7000-8000-000000000012/webp-960), and
[archive screenshot](https://storybook-media.rezics.com/media/0193e100-0000-7000-8000-000000000013/webp-960).
The prompts request an original fictional Fieldnotes app with a deep-teal notebook sidebar and ivory editorial
canvas. The icon uses a cream botanical sprig. The screenshots show Weekend field log, Observation map and
Notebook archive. The images contain original notebook text and scenery.
