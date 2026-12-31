# Media in Storybook

All catalogues load example images over HTTPS. A story chooses its images when it defines the
records. There is no viewer setting, offline copy or build-time download. Leave missing, corrupt,
withheld and removed images in the examples that exercise those states. For uploads, paste and file
inspection, [sampleImageFile](images.ts) fetches a named R2 object under `input/` and creates a
browser `File`. Deliberately malformed headers for decoder rejection can be built in the story.

## Choose the image

Would changing the picture change what a reader should recognize or what the example proves?

- **Yes.** Use the exact image from the public R2 bucket `rezics-storybook-media` at
  `https://storybook-media.rezics.com`. This includes specific works and people, screenshots,
  credited illustrations and examples of a particular crop or encoding. Keep the same identity,
  dimensions, alt text and credit on the shelf, in search and at the destination.
- **No.** Use a public image service directly. [Photos](photos.ts) pairs reviewed Picsum IDs with
  dimensions and credits. Use `storyImage(record.id)` for an image and `storyCover(record.id)`
  for a card. The key selects the photo locally. Sorting, filtering, pagination and rerenders keep
  each picture stable and send no record identifiers to the provider. Use `archiveCover(index)` for
  a generated catalogue with stable record numbers. Do not mirror interchangeable photos to R2.

Open Web **Library → Collections → Cover Wall**. The four classics retain their own covers. Remove
a sample card and undo the removal. The other nine photos should stay with their titles. In UI Library
**Media → Cover Card → Grid**, compare the ordinary photos with the complete wide print and the
missing cover. Check the crop and credit at 390 px and 1280 px.

## Publish a specific image

The bucket is dedicated to publicly distributable examples. Keep user uploads, private material,
account identifiers, credentials and production objects out of it. The custom domain permits public
reads. CORS allows GET and HEAD so localhost and the hosted catalogues can read image bytes.
Keep the managed development domain disabled. [Cloudflare custom domains](https://developers.cloudflare.com/r2/buckets/public-buckets/)
and [CORS](https://developers.cloudflare.com/r2/buckets/cors/).

1. Check the exact source, licence and credit. Prepare derivatives under `.temp/`. Inspect
   the image and metadata before publication. Choose a new key for a changed image so already
   published catalogues keep working. Keep recovery originals in their durable owner location.
2. Upload with `cf`. For example, set `id` to a fresh media UUID and `file` to a 320 px WebP.
   Check the uploaded bytes through the public domain before referencing them.

   ```sh
   key="media/$id/webp-320"
   cf r2 objects put "$key" --bucket-name rezics-storybook-media --content-type image/webp --file "$file"
   curl --fail --silent --show-error "https://storybook-media.rezics.com/$key" -o .temp/storybook-check.webp
   cmp "$file" .temp/storybook-check.webp
   ```

3. For a Web media summary, register the published widths in the [preview image table](../../apps/web/.storybook/images.ts).
   For shared prints use [artwork](artwork.ts) and `illustratedCover`. Components that demonstrate
   a particular image use [storyMedia or artworkCover](../../scripts/storybook/media.ts). Standalone
   WebPs use `art/<name>.webp` and [artworkUrl](images.ts). Keep only URLs and presentation metadata in Git.
   The application still owns authorization, uploads and original or contextual reads.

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

Follow each provider's caching and hotlink rules. Bound requests to what the example uses.
Keep discovery out of the render path. Load large media on interaction and avoid autoplay with sound.

## Other media

- [Audio samples](../../apps/web/src/stories/support/audio-samples.ts) describe two CC0 field recordings.
  The [listening story](../../apps/web/src/music/open-music.stories.tsx) requests MP3 ranges on demand.
  The [quality demo](../../apps/web/src/stories/support/video-stream.ts) uses Apple's Bip Bop test stream
  with a [local playlist](../../apps/web/.storybook/media/video/play/storybook/master.m3u8).
- [Local assets](../../apps/web/src/stories/catalogue/files-and-evidence/local-assets.stories.tsx)
  imports the credited Fox GLB on the model inspection path. A self-contained file exercises textures,
  joints and clips through the normal file picker without fetching remote dependencies.

## Harbour Lights

The [watch story](../../apps/web/.storybook/coverage/subjects.md#video-works-and-placements)
plays a silent 66-second cut of eleven original Harbour Lights gallery illustrations.
The [source](../../apps/web/src/stories/support/harbour-lights.ts) pairs each six-second
still with narrative in English, Simplified Chinese and Traditional Chinese. Two shorter
cuts reference the same fragments. Storybook serves the media playlists, fragments and
subtitles. The [image table](../../apps/web/.storybook/images.ts) maps each poster and
preview to the corresponding published gallery illustration.

To rebuild the playlists and fragments, run `bash fixtures/storybook/harbour-lights.sh` at
the repository root with FFmpeg 9, libx264, Bun and curl. This manual step reads the public
gallery files in [frame order](images.ts). Keep the [WebVTT files](../../apps/web/.storybook/media/video/play/harbour-lights)
and chapter times in sync with the cut.
