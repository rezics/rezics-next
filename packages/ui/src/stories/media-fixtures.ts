import { artwork } from '../../../../fixtures/storybook/artwork.ts';
import type { MediaSrc, MediaSummary } from '../components/media-image-sources.ts';

// Two 30×45 gradients, encoded once with sharp, so stories load real AVIF and WebP bytes without a network.
const avif =
  'AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAADUAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAB4AAAAtAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAA9bWRhdBIACgk4EXtjSAhoNIAyJhxCYuThBBBBY4AA3Y9wwDlB/2BTSeiHMw7taUdryU6jU6ePHElM';
const webp =
  'UklGRmIAAABXRUJQVlA4IFYAAACwAwCdASoeAC0APxGAuFYsJ6UypWmaUCIJZACdOY2+AAUzg2m5eAD+2I64CTjGVx6UShS2E5rnEH3mw6Uof9G04DxfQPBC2VcSnnAOD8Q/wmpXnp0AAA==';

/** Builds the URL of a published variant; every width resolves to the same small image. */
export const fixtureSrc: MediaSrc = ({ format }) => `data:image/${format};base64,${format === 'avif' ? avif : webp}`;

/** Builds a URL that never decodes, as a deleted or corrupt object does. */
export const brokenSrc: MediaSrc = ({ format }) => `data:image/${format};base64,AAAA`;

/** A cover summary as the kernel returns it, with the variants the kernel publishes. */
export const summary = (media: string, overrides: Partial<MediaSummary> = {}): MediaSummary => ({
  media,
  width: 1200,
  height: 1800,
  placeholder: { color: '#5a4632' },
  variants: [320, 640, 960].flatMap((width) => [
    { format: 'avif' as const, width },
    { format: 'webp' as const, width },
  ]),
  ...overrides,
});

/** A picker or list uses one resolver for several different pinned images. */
const sources = new Map(Object.values(artwork).map(({ id, src }) => [id, src]));
export const coverSrc = (media: string) => sources.get(media) ?? '';
