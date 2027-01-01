---
title: "Creative assets"
description: "Find the model, texture, sound or effect behind a work and inspect the exact version you want to use."
---

An item in a game might combine a lantern model, a glow effect and a sound. Each can have
its own [Catalogue](../knowledge/catalogue.md) entry, versions, creators and terms. A pack
can bring them together. Asset tools are in development, with no confirmed first public
release for the full asset workflow. The [Shop](../economy/shop.md) requires private test access.

## Browse an Assets Zone

With access to live Zone sources, open [Creative assets](../guides/creative-assets.md#browse-and-keep-an-exact-version).
Choose **3D models** on Home to find a lantern. Open **Asset versions** and choose **GLB**
to see versions recorded as `GLB` or `model/gltf-binary`. A model can have both GLB and FBX
versions with the same title. Open the version to check its details. Back returns to the
selected list and page. If a tab is empty, try **All versions** to include other formats.

**Packages** groups items distributed together. Open **Package releases** to check a specific
release. After signing in, **My assets** shows entries from your Library that are also readable
in this Zone. [Your Library](../personal/library.md) keeps the entries across sites.

To [make a site](../knowledge/zones.md#make-a-site), choose **Assets** in **Create Zone**.
You can edit the pages and sidebar. Each live source still needs
[separate access](../../capabilities/zones/README.md#public-exposure-boundary).

## Find a model or sprite sheet

In **Browse by type**, choose **3D model** or **Sprite sheets**. Search covers creative
assets and their versions. Each result must match using its own information. A version
may be the only entry that lists a format or licence. Match the format as recorded.
For example, **GLB (glTF) · model/gltf-binary** selects only `model/gltf-binary`.
Entries recorded as `glTF` or `GLB` have their own choices.

- Open **Model filters**. Under **Recorded triangles**, enter 35000 in **At most**
  and choose **glTF**. **Change search text** lets you add `lantern` to the same search.
  If the version uses a different name, try removing the text. The record may omit
  how it counts repeated meshes. For a scene budget, [inspect your local file](#inspect-a-local-file).
- In **Sprite sheet filters**, leave **Match a specific grid** off to see different
  layouts. For square 32 px tiles packed in four columns and two rows without gaps or
  margins, turn it on and enter 32, 4 and 2. Check the 128 × 64 px sheet size before
  applying. Removing the grid filter also brings back other layouts such as 8 × 4.

In public Global results, choose **Inspect specs** on a model or sheet. A model with
30,048 recorded triangles is 4,952 below a 35,000 limit. A newer reading may fall outside
your filters. A count with stated bounds shows those bounds without a calculated difference.

In the sample results, [inspect the matching North Quay lantern](https://storybook.rezics.dev/?path=/story/discover-search-creative-assets--lantern-version).
Check which [version and licence](../../journeys/discovery.md#try-find-a-reusable-3d-model) you would reuse.

Remove the limit to see a version with 46,080 triangles. Inspect one model and choose
**Keep for comparison**. You can turn the page before choosing **Inspect specs** on the other.
Both records are read again. Check each revision and link, especially if the first one changed.
If either is unavailable, retry to read both. **End comparison**, closing the comparison or
changing the search clears your selection.

A sprite sheet with a 4 × 2 grid has eight cells.
If evenly packed without gaps or margins, a 128 × 64 px sheet gives 32 × 32 px cells
and a 192 × 96 px sheet gives 48 × 48 px cells. Animation frame counts are separate.

Choose **Open record** for sources. For commercial use, check the cited terms on that version
and the file you plan to use. **Declared licence** only filters by the recorded name.
Back returns to your search.

## Inspect a version

Open an artwork from the game gallery. **Versions of this illustration** looks up
the artwork itself. For a model shown in the artwork or included in a kit, follow the
component link first. Check the model's version, format and licence under its title.

Choose **Versions of this model** to look for published versions. When two are
visible, compare their reported formats, specifications and terms. If several have
the same title, use the short record references to tell them apart. The **Version**
row shows any reported labels. The reference alone cannot tell you which release is newer.

When there are more choices, pick **Version A** and **Version B**. **Next page**
keeps the pair while you look for another version. **Differences only** hides
matching fields. Choose **Open record** or follow a linked title to see its sources.
Use the return link to retrace your steps to the artwork.

Where the item lists files or terms, **Files and reuse** takes you to that item's
evidence. A linked file record and a gallery preview can each have their own licence.
An unreported licence leaves permission to reuse the file unknown.

## Inspect a local file

Choose **Preview local file** on a supported item, then **Open local file** to select
a file on your device. **Use sample** opens a built-in example. The tools in **Discover**
start with that example.

In the image or model tool, choose **Compare with a local image or 3D model**. For example,
pause a model's animation in A and open a screenshot in B to compare silhouettes.
You can also start with the image, compare two images or open two models. Each file
can be up to 32 MiB. Models need all their resources embedded. The image stays
separate from the model's textures. For audio or particles, **Add a second local file**
opens another file of the same kind.

On a phone, choose **Go to B** or **Go to A** to move between files. Cancelling the
picker keeps the current file. If B cannot read a file, choose another one there or
select **Close pane B**. Your first file and view stay in place. Closing the preview
returns you to the item and releases both files.

| Tool | What to check |
| --- | --- |
| Model | Orbit the object, inspect the wireframe or step through an animation. |
| Image | [Check the clear border](#check-a-sticker-before-printing), look for seams or play a sprite grid. |
| Audio | Loop a section to hear the transition or [give yourself time to repeat it](#repeat-a-phrase). |
| Particles | Move the emitter and step through the effect. |

To see whether a shape stands out without colour, choose
[Channel → Grayscale](../../../apps/web/src/features/asset-tools/image/README.md#compare-in-grayscale)
in each image pane. Transparency stays visible over the checkerboard. Select a pixel
to see its original colour and alpha. Choose **RGBA** to restore colour at the same zoom.

For a texture, choose **3 × 3 tiles** and **Inspect joins**. Four corners meet at 1:1.
Use the arrow keys to cross the join. On a 512 px wide texture, moving left from
column 0 takes you to column 511. Zoom in or choose **Alpha** to examine the edge.
The swatch and RGBA values follow the decoded pixel in the local image.

For a sprite sheet, compare **Record** with **Local file** in A. Check the grid lines
for gaps or margins, even if the dimensions agree. A 128 × 64 px file under a 192 × 96 px
record gives 32 px cells on a tightly packed 4 × 2 grid. The record suggests 48 px.

**Cells to loop** starts at all eight. With an evenly divided sheet that fits the reported
size and grid, a six-frame record offers **Use first 6**. Play starts at the top left
after you set the length and moves right across each row.
You can enter any length from one to the number of cells. Changing the grid resets the
loop to all cells. Select cell 7 or 8 with the slider to inspect it or **Save RGBA cell**.

For a grid numbered from zero, open **Find by index** beside the cell count.
Enter 6 and press Enter to check cell 7. [The index](../../../apps/web/src/features/asset-tools/image/README.md#find-a-cell-by-index)
counts empty cells and continues beyond the loop. Select a cell to see its index.
When comparing two sheets, check the same number on both sides. Saved PNG names
include the pane letter and the cell number starting at 1.

For a walk with three poses in each of four directions, choose **Sprite sheet** and set
3 columns and 4 rows. Select cell 10, check **Loop this row back and forth** and choose
**Play 10 ↔ 12**. The preview repeats 10, 11, 12, 11. A blank pose stays blank.
Select another cell on the grid or slider to pause and switch rows. Set up each file
separately when comparing revisions. Clear the checkbox to return to your earlier loop length.

From a model version, open your own GLB or glTF in A and scroll below the controls.
When the version label and a single exact count are available, **Recorded triangles**
shows both. **Local scene triangles** gives the count for the file you chose.
Compare the local count with your room budget. The search limit stays in Search.
Samples, pane B and the standalone tools show only their own measurements.

When REZICS imports a glTF or GLB into a catalogue draft, it counts triangles once
per mesh definition. The local viewer counts vertices and triangles for every placement
in the default scene. For example, a single 30,048-triangle mesh placed twice gives
60,096 local scene triangles. The recorded figure can fit a 35,000 limit while that
scene exceeds it. The record may use a different counting method. Neither figure
predicts rendering cost on your device.

The tools work in your browser without fetching publisher files or uploading yours.
Measurements describe the open file or sample. Even identical counts cannot establish
that a file belongs to a published version. Previewing leaves the catalogue unchanged.

## Check a sticker before printing

Open the finished transparent PNG in **Images and sprites → Single image**.
Expand **Transparent margins**. Each number is the distance in clear pixels
from that side to the first pixel with any opacity. If one side looks short,
choose it to zoom there. Read the last number in RGBA. Even 1 out of 255 can
change the [measurement](../../../apps/web/src/features/asset-tools/image/README.md#transparent-margins).
Choose **Fit** to see where that pixel lies on the sheet.

Open the revised PNG in B. Compare all four numbers. An intentional shadow
counts too. Use the printer's preview to check the cut line and your drawing
app to make changes. The measurement leaves your files alone and can miss
stray marks inside the outer edges.

## Share an audio version

A recording identifies a take. The asset version identifies the specific file, terms and
loop settings you can use. Under [Open music](../guides/music-and-screen.md#find-music-for-a-new-scene),
start from either entry and check the version before downloading. A file on your device or
a catalogue link alone cannot authorize delivery.

For a new version in **Studio → Music**, enter the public source, license, attribution
and a citation. Each selected file gets a recording, an asset and a version. Give the file a
descriptive title, optional scene summary and applicable tags. Enter beats per minute when
known. To repeat only part of a file, choose **Loop** and enter both source frame numbers.
The first frame is included and the end is excluded. Leave both empty for whole-file repeat.
Previously catalogued versions must already identify their exact source recording.

## Repeat a phrase

Open **Browse by type → Asset tools → Audio player** or `/catalogue/tools?tool=audio`.
Try the chime or open a local recording of up to five minutes and 32 MiB.
Select a passage on the waveform. Set **Start (s)** to 0 and **End (s)** to 2.

Choose **Loop**, check **Leave 2 s after each play** and choose **Play**.
Repeat the phrase during **Your turn**. Changing speed changes both the pitch and the
length of the pause. Leave speed at 1× to hear the original pitch. Clear the checkbox
to hear continuous repeats. **Pause** in the gap cancels the next play.

To [move to another phrase](../../../apps/web/src/features/asset-tools/audio/README.md#move-to-another-passage),
type either time first. Press Enter or leave the field. If Start is past the old End,
enter the new End to enable **Play**. Press Escape in either field to cancel an unfinished edit.

[Playback](../../../apps/web/src/features/asset-tools/audio/README.md#leave-time-to-answer)
uses your selection. It records no response. Keep the times separately for your next visit.

For several WAV or MP3 passages, [prepare paired clips locally](../../../examples/assets/README.md#prepare-paired-listening-clips).
Choose start times independently for each pair. Keep the original recordings for editing.

## Compare two audio exports

In **Audio player**, open the approved take, choose **Add a second local file** and open
the revised export in B. Use two mono or two stereo files that start together.
[A vs B](../../../apps/web/src/features/asset-tools/audio/README.md#compare-two-files)
compares both full clips as this browser decodes them at 48 kHz, even with a passage selected.
It reports the first difference on each channel and any extra frames at the end.

If the right channel first differs near 0.999 s, choose **Select around 0.999 s** in B,
then **Right only → Play**. Try the same in A. A single changed sample can be inaudible.
If one export has a longer lead-in, find the corresponding passage by ear in each.

A match covers decoded samples. The files can still differ in their bytes and tags.
For a blind audition, check the final file's tags separately.

## Listen for a missing part in mono

In **Audio player**, open a local stereo clip. Select the transition you want to
check and choose **Loop → Play**. Switch from **Stereo** to **Mono** and back
while it plays. Mono averages left and right. A voice or instrument can get much
quieter or disappear. Check the same section in a new export before delivery.

The two waveforms and channel comparison still describe the [original clip](../../../apps/web/src/features/asset-tools/audio/README.md#compare-channels).
Each pane has its own choice. A new file starts in its original mode. A mono recording
has no channel choices. The preview cannot repair the file or predict a listener's equipment.

## Practise one part of a split recording

Open a short stereo practice file in **Audio player**. Loop the entrance at normal
speed. Try **Left only**, then **Right only**. Each sends the selected channel to both
ears on stereo headphones. Check which one carries your part. Another recording may
reverse them. Sing with the guide, then switch to the other voices without losing
your place. **Stereo** restores the original pair.

Try the [two recordings](../../../apps/web/src/features/asset-tools/audio/README.md#play-one-side-in-both-ears)
with rising and falling notes. Change one pane while the other keeps its choice.
The player leaves the file alone. A voice mixed into both sides remains audible.
Use separate stems for independent control of several parts.

## Keep track of what you use

Add a wish or record a copy in [Library](../personal/library.md). A private team workspace,
where enabled, can also keep restricted releases and seat assignments for an
[organization](../platform/organizations.md). For a pack, open **Dependency plan** on its
Overview to [check requirements and compare a saved project](distribution.md).
