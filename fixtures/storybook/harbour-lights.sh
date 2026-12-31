#!/usr/bin/env bash
# Rebuild the silent cut and two excerpts from the checked-in Harbour Lights gallery.
set -euo pipefail
cd apps/web/.storybook/media
stills=(2000 2005 2002 2007 2004 2001 2009 2006 2003 2008 2010)
prefix=0193d000-0000-7000-8000-00000000
out=video/play/harbour-lights
mkdir -p "$out"

# Each still starts an independently decodable six-second fragment and a preview.
# Quarter-second frames keep the buffered endpoint exact when Chrome truncates to microseconds.
for id in "${stills[@]}"; do
  cat "$prefix$id/webp-960"
done | (
  cd "$out"
  ffmpeg -v error -y -f image2pipe -framerate 1/6 -c:v webp -i pipe:0 \
    -vf fps=4 -c:v libx264 -profile:v high -level:v 3.1 -pix_fmt yuv420p \
    -crf 25 -bf 0 -g 24 -sc_threshold 0 -threads 1 \
    -f hls -hls_time 6 -hls_playlist_type vod -hls_segment_type fmp4 \
    -hls_fmp4_init_filename t1-0.m4s -hls_flags independent_segments -start_number 1 \
    -hls_segment_filename 't1-%d.m4s' -master_pl_name master.m3u8 t1.m3u8 \
    -vf scale=320:180 -q:v 5 't3-%d.jpg'
  sed -i '/^$/d' master.m3u8
)

poster() {
  ffmpeg -v error -y -i "$prefix${stills[$2-1]}/webp-960" -q:v 4 -frames:v 1 -update 1 "$1/t2-1.jpg"
}
poster "$out" 1

# Storybook serves the excerpts from the same static fragments. No extra encodes.
excerpt() {
  local dir="$out-$1" first=$2 last=$3
  mkdir -p "$dir"
  poster "$dir" "$first"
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
