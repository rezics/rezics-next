# Media in Storybook

Every catalogue may use external images, illustrations, audio, video, animation, 3D models and other
media. Choose the material that makes the decision easiest to see or hear. Original and generated
work can share a scene with external material. A novel, anime, game or character can use an existing
asset when its use is permitted.

## Choose what should stay fixed

- For a real work, edition or person, verify the match. Keep the source ID on the shared fixture so a
  search result, shelf and destination agree. Use illustrations freely for invented records. Distinguish
  sample recordings or footage from the performances described in the story.
- For interchangeable examples, a random service or a search by topic is useful. Review the candidates,
  then keep a small selection. Choose by stable key or seed, independent of render count, viewport,
  sorting and pagination. Use a different seed to explore the same layout.
- For repeatable review and regression, pin the selection and keep the initial state usable offline.
  Prefer small local derivatives when redistribution is allowed. A story about streaming can request
  the stream on playback. Keep the player usable when the service is unavailable.
- Preserve distinct examples of missing, broken, removed and withheld content. Keep permission,
  privacy, codec and recovery fixtures specific to the behavior they demonstrate.

Web and UI Library expose **Images** for examples that opt in. Try Web **Library → Collections →
Cover Wall** or UI Library **Media → Cover Card → Grid**. **Original examples** is the default.
**Alternate artwork** uses local files. **Online photos (Picsum)** requests a reviewed set of fixed
photo IDs. The four classics on the wall keep their own jackets in every mode. With either alternative
selected, change **Image seed** in Controls to rearrange the sample jackets. To share a comparison,
include the story ID, globals and args, for example `globals=media:online&args=seed:7`.

## Find candidates

Run `bun run storybook:media --help` from the repository root. Each call requests one public metadata
page, with a 15 second timeout and a 2 MiB response limit. The command prints JSON with up to five
results by default. Use `--limit 1` through `--limit 20`. It never downloads the media, writes fixtures
or runs during a build. Only send public search terms, IDs and seeds.

| Looking for | Arguments after `bun run storybook:media` |
| --- | --- |
| Novels, manga, anime or games | `bangumi novel`, `bangumi manga`, `bangumi anime`, `bangumi game` |
| A specific work or its characters | `bangumi subject 400`, `bangumi characters 400` |
| Random book covers by topic | `openlibrary fantasy` |
| Open illustrations and photographs | `openverse "mountain castle"`, `cleveland dragon`, `met 45434` |
| A seeded photo or random anime scenery | `picsum harbour`, `wallhaven scenery` |
| Game thumbnails or series posters | `freetogame fantasy`, `tvmaze 1` |
| Field recordings from Freesound | `openverse-audio waterfall` |
| NASA video files listed in a JSON manifest | `nasa-video moon` |
| Khronos glTF samples with a GLB variant | `gltf fox` |

Inspect the original at `source`. Check the specific file, credits, license, modifications and hosting
terms before inclusion. A result may have no license information. Search filters and public URLs alone
cannot establish permission. Keep required credits and links with the fixture and where viewers can
find them. For a model, check its textures, rig and clips too. For a video, check all tracks.

Use reviewed HTTPS locations or import approved files locally. Keep secrets, user uploads, private
queries and account identifiers out of fixture data and remote requests. Follow the provider's caching
and hotlink rules. Bound requests to what the example uses. Keep discovery out of the render path,
especially in lists. Avoid arbitrary URL inputs and changes to production origins or upload policy.

## Fit the asset to the example

Keep actual pixel dimensions and only declare variants that exist. Let the component reserve its
frame. Set an authored crop and focal point for a jacket, contain a whole document or map, and use
the original ratio in a gallery. Review the subject, credits, readable text, contrast and loading state
at 390 px and 1280 px. The same landscape print can be a portrait jacket and a full-width illustration.

- [Shared artwork](artwork.ts) owns IDs, dimensions, alt text and source
  credits. Use `illustratedCover('wave')` for a fixed Web jacket. Web and UI Library mount the shared
  [WebP derivatives](media) at their catalogue's `/media` path.
- [Story helpers](../../scripts/storybook/media.ts) accept a named print or stable key. Pass
  `globals.media` to `storyImage`, `storyMedia` or `storyCover` only for interchangeable examples.
  Change the selected URL, credit, alt text and dimensions together. Use the returned resolver for
  that image. Keep product routes on their existing media resolver.
- [Audio samples](../../apps/web/src/stories/support/audio-samples.ts) describe two CC0 field recordings.
  The [listening story](../../apps/web/src/music/open-music.stories.tsx) requests MP3 ranges on demand.
  The [quality demo](../../apps/web/src/stories/support/video-stream.ts) uses Apple's Bip Bop test stream
  with a [local playlist](../../apps/web/.storybook/media/video/play/storybook/master.m3u8).
  Load large media on interaction and avoid autoplay with sound.
- [Local assets](../../apps/web/src/stories/catalogue/files-and-evidence/local-assets.stories.tsx)
  imports the credited Fox GLB on the model inspection path. A self-contained file exercises textures,
  joints and clips through the normal file picker without fetching remote dependencies.

## Harbour Lights

The [watch story](../../apps/web/.storybook/coverage/subjects.md#video-works-and-placements)
plays a silent 66-second cut of the eleven original Harbour Lights gallery illustrations.
The [local fixture](../../apps/web/src/stories/support/harbour-lights.ts) pairs each
six-second still with a preview and a line of narrative in English, Simplified Chinese
and Traditional Chinese. Two shorter cuts reference the same video fragments and have
their own posters. No media provider is needed.

Run `bash fixtures/storybook/harbour-lights.sh` at the repository root with FFmpeg 9 and
libx264 to regenerate the playlists, video fragments, posters and previews. Keep the
[WebVTT files](../../apps/web/.storybook/media/video/play/harbour-lights) and chapter
times in sync when changing the order or duration.

## Recreate a shared print

The source links in the artwork table identify each work. For the
[Cleveland Museum of Art](https://www.clevelandart.org/open-access), use the accession from the
object link in `https://openaccess-cdn.clevelandart.org/{accession}/{accession}_web.jpg`.
For [The Met](https://www.metmuseum.org/policies/image-resources), the wave uses
[DP130155](https://images.metmuseum.org/CRDImages/as/original/DP130155.jpg).
Both groups use CC0. Keep downloaded originals in `.temp/`. For each listed width, preserve the aspect
ratio and record the resulting dimensions. From the repository root, with an existing media directory,
the smaller variant can be made with the following command.

```sh
magick ".temp/$name.jpg" -colorspace sRGB -strip -resize 320x -quality 81 "webp:fixtures/storybook/media/$id/webp-320"
```
