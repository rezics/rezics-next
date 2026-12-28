import { readPartPage } from '../part-page';
import type { KernelClient, SubjectMembersResponse } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { isCollectionMembership, type Release } from '@rezics/definitions/contract';
import { albumType } from '../contract/media-types';
import { validMusicReleaseAddress, type MusicReleaseAddress } from '../music-release-reader/model';
import { partLabels, partStreams, type PartRow, type PartStream } from '../work-parts';

type Definitions = Pick<Release, 'types' | 'properties'>;
export type AlbumTrackAddress = MusicReleaseAddress;
export type AlbumTrackRead =
  | { ok: false; reason: 'unavailable' | 'withheld' | 'invalid' }
  | {
      ok: true;
      album: { id: string; revision: number; digest: string; label: ReturnType<typeof pickText> };
      streams: PartStream[];
      stream?: PartStream;
      rows: PartRow[];
      labels: ReturnType<typeof partLabels>;
      types: Record<string, ReturnType<typeof pickText>>;
      next: string | null;
      count?: SubjectMembersResponse['count'];
      caughtUp: boolean;
    };
export type AlbumTrackTransport = (address: AlbumTrackAddress) => Promise<AlbumTrackRead>;
export const albumTrackLimit = 20;

export const validAlbumTrackAddress = validMusicReleaseAddress;

/** Only the installed canonical containment vocabulary; a label never makes a property a track relation. */
export function albumTrackStreams(release: Definitions, locale: string): PartStream[] {
  if (!release.types[albumType]) return [];
  return partStreams(release, albumType, locale).filter((stream) =>
    isCollectionMembership(release, albumType, stream.property, stream.direction),
  );
}

const failure = (status: number): AlbumTrackRead => ({
  ok: false,
  reason: status === 403 || status === 404 || status === 308 ? 'withheld' : 'unavailable',
});

/** One native window, with no refill, target read, sorting or inference from source names. */
export async function readAlbumTracks(
  client: KernelClient,
  definitions: Definitions | Promise<Definitions>,
  address: AlbumTrackAddress,
  locale: string,
): Promise<AlbumTrackRead> {
  if (!validAlbumTrackAddress(address)) return { ok: false, reason: 'invalid' };
  try {
    const [current, release] = await Promise.all([
      client.subjects({ id: address.id }).get({ query: { context: address.context, language: locale } }),
      definitions,
    ]);
    if (current.status !== 200 || !current.data) return failure(current.status);
    if (
      current.data.subject.id !== address.id ||
      current.data.subject.type !== albumType ||
      current.data.subject.context !== address.context
    )
      return { ok: false, reason: 'withheld' };
    const streams = albumTrackStreams(release, locale);
    if (streams.length > 64) return { ok: false, reason: 'unavailable' };
    const stream = address.stream ? streams.find((item) => item.key === address.stream) : streams[0];
    if (address.stream && !stream) return { ok: false, reason: 'invalid' };
    if (
      address.expectedRevision !== undefined &&
      (current.data.subject.revision !== address.expectedRevision ||
        current.data.subject.release !== address.expectedDigest)
    )
      return { ok: false, reason: 'invalid' };
    const album = {
      id: address.id,
      revision: current.data.subject.revision,
      digest: current.data.subject.release,
      label: pickText(current.data.subject.labels, locale),
    };
    if (!stream) return { ok: true, album, streams, rows: [], labels: {}, types: {}, next: null, caughtUp: true };
    const page = await readPartPage(
      client,
      release,
      current.data.subject,
      stream,
      locale,
      albumTrackLimit,
      address.cursor,
    );
    if (!page.ok) return failure(page.status);
    const { rows } = page;
    const types = Object.fromEntries(
      rows.flatMap((row) =>
        row.summary
          ? [
              [
                row.summary.type,
                {
                  ...pickText(release.types[row.summary.type]?.labels ?? {}, locale),
                  text: pickText(release.types[row.summary.type]?.labels ?? {}, locale).text || row.summary.type,
                },
              ],
            ]
          : [],
      ),
    );
    return {
      ok: true,
      album,
      streams,
      stream,
      rows,
      labels: partLabels(release, rows, locale),
      types,
      next: page.next,
      ...(page.count ? { count: page.count } : {}),
      caughtUp: page.caughtUp,
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
