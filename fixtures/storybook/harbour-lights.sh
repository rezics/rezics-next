#!/usr/bin/env bash
# Rebuild the silent trailer and two excerpts from the published Harbour Lights gallery.
set -euo pipefail
out=apps/web/.storybook/media/video/play/harbour-lights
mkdir -p "$out"

# Each still starts an independently decodable six-second fragment.
# Quarter-second frames keep the buffered endpoint exact when Chrome truncates to microseconds.
bun -e 'import { harbourFrames, variantUrl } from "./fixtures/storybook/images"; for (const id of harbourFrames) console.log(variantUrl(id, 960))' |
while read -r image; do
  curl --fail --silent --show-error --max-time 30 "$image"
done | (
  cd "$out"
  ffmpeg -v error -y -f image2pipe -framerate 1/6 -c:v webp -i pipe:0 \
    -vf fps=4 -c:v libx264 -profile:v high -level:v 3.1 -pix_fmt yuv420p \
    -crf 25 -bf 0 -g 24 -sc_threshold 0 -threads 1 \
    -f hls -hls_time 6 -hls_playlist_type vod -hls_segment_type fmp4 \
    -hls_fmp4_init_filename t1-0.m4s -hls_flags independent_segments -start_number 1 \
    -hls_segment_filename 't1-%d.m4s' -master_pl_name master.m3u8 t1.m3u8
  sed -i '/^$/d' master.m3u8
)

# Storybook serves the excerpts from the same static fragments. No extra encodes.
excerpt() {
  local dir="$out-$1" first=$2 last=$3
  mkdir -p "$dir"
  {
    printf '%s\n' '#EXTM3U' '#EXT-X-VERSION:7' '#EXT-X-TARGETDURATION:6' '#EXT-X-PLAYLIST-TYPE:VOD' \
      '#EXT-X-INDEPENDENT-SEGMENTS' '#EXT-X-MAP:URI="../harbour-lights/t1-0.m4s"'
    for ((i=first; i<=last; i++)); do
      printf '#EXTINF:6,\n../harbour-lights/t1-%d.m4s\n' "$i"
    done
    echo '#EXT-X-ENDLIST'
  } > "$dir/master.m3u8"
}
excerpt journal 4 6
excerpt gameplay 8 11
