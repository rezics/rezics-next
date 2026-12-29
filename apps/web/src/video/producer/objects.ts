import {
  VIDEO_MAX_BYTES,
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_PARTS,
  type VideoPlan,
  type VideoTrack,
} from '@rezics/definitions/video';
import { jpegLimit, readCaptions } from './profile';
import type { ProducedPart, VideoChoices, VideoProduction } from './types';

export async function checksum(bytes: ArrayBuffer) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function inventory(plan: VideoPlan, admit: (object: ProducedPart) => Promise<void>) {
  let total = 0;
  let parts = 0;
  const counts = new Map<number, number>();
  // Mediabunny waits per playlist. Serialize before hashing so overlapping finalize
  // callbacks cannot overtake each other or claim the same worker acknowledgement.
  // A rejected admission also rejects every waiter with that original reason.
  let admitted = Promise.resolve();
  return {
    emit(trackId: number, index: number, bytes: ArrayBuffer) {
      admitted = admitted.then(async () => {
        const byteCount = bytes.byteLength;
        total += byteCount;
        if (!byteCount || byteCount > VIDEO_MAX_PART_BYTES || total > VIDEO_MAX_BYTES || ++parts > VIDEO_MAX_PARTS) {
          throw new Error('Video exceeded its upload budget.');
        }
        const sha256 = await checksum(bytes);
        await admit({ part: { trackId, index, byteCount, sha256 }, bytes });
        counts.set(trackId, index);
      });
      return admitted;
    },
    async finish(): Promise<VideoProduction> {
      await admitted;
      return {
        counts: plan.tracks.map(({ id }) => {
          const count = counts.get(id);
          if (!count) throw new Error('Missing package track.');
          return { trackId: id, count };
        }),
      };
    },
  };
}

export async function sidecars(
  file: Blob,
  choices: VideoChoices,
  plan: VideoPlan,
  image: (track: VideoTrack, ms: number) => Promise<ArrayBuffer>,
  emit?: ReturnType<typeof inventory>['emit'],
) {
  let caption = 0;
  for (const track of plan.tracks) {
    if (track.kind === 'poster' || track.kind === 'preview') {
      const n = track.intervalMs && emit ? Math.ceil(plan.durationMs / track.intervalMs) : 1;
      const posterMs = choices.posterMs ?? Math.min(3000, Math.floor(plan.durationMs / 10));
      for (let index = 1; index <= n; index++) {
        const data = await image(track, track.intervalMs ? (index - 1) * track.intervalMs : posterMs);
        if (!data.byteLength || data.byteLength > jpegLimit) throw new Error('Invalid JPEG size.');
        await emit?.(track.id, index, data);
      }
    }
    if (track.kind === 'subtitle') {
      const data = await readCaptions(choices.captions![caption++]!.file, plan.durationMs);
      await emit?.(track.id, 1, data);
    }
    if (track.kind === 'master' && emit) {
      for (let offset = 0; offset < file.size; offset += VIDEO_MAX_PART_BYTES) {
        const data = await file.slice(offset, offset + VIDEO_MAX_PART_BYTES).arrayBuffer();
        await emit(track.id, 1 + offset / VIDEO_MAX_PART_BYTES, data);
      }
    }
  }
}
