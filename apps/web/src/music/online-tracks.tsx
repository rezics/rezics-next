import type { MusicRelease } from '@rezics/operations/music';
import { Facts, PlayButton, ReleaseActions } from './release';
import type { MusicAccess } from './transport';

export default function OnlineTracks({
  items,
  tracks,
  access,
  canSearch,
}: {
  items: MusicRelease[];
  tracks: { recording: string; occurrence: string; title: string }[];
  access: MusicAccess;
  canSearch: boolean;
}) {
  const rows = tracks.length
    ? tracks.flatMap((track) => {
        const item = items.find((row) => row.recordingId === track.recording);
        return item ? [{ ...track, item }] : [];
      })
    : items.map((item) => ({ occurrence: item.id, title: item.title, item }));
  const queue = rows.map((r) => r.item);
  return (
    <ol className="min-w-0 divide-y">
      {rows.map(({ occurrence, item, title }, i) => (
        <li key={occurrence} className="flex min-w-0 items-start gap-3 py-2">
          <PlayButton items={queue} index={i} call={access.music} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium wrap-anywhere">
              <bdi>{title}</bdi> · <bdi>{item.attribution}</bdi>
            </p>
            <Facts item={item} />
            <ReleaseActions item={item} access={access} canSearch={canSearch} />
          </div>
        </li>
      ))}
    </ol>
  );
}
