import type { ZoneImagePurpose } from '@rezics/composition';
import { resumeZoneImageUpload, uploadZoneImage } from './upload';

export type ZoneImageUpload = { file: File; key: string; mediaId?: string };

/** Preserve a known reservation on retry. Only an unconfirmed reservation needs the original key. */
export function uploadZoneArtwork(
  zone: string,
  purpose: ZoneImagePurpose,
  input: ZoneImageUpload,
  signal: AbortSignal,
) {
  return input.mediaId
    ? resumeZoneImageUpload(input.mediaId, input.file, zone, signal)
    : uploadZoneImage(zone, purpose, input.file, signal, input.key);
}
