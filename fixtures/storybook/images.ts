import { developmentSites } from '../../scripts/development-sites.ts';

/** Public, authored examples shared by the catalogues. Object keys are immutable. */
export const imageOrigin = developmentSites.storybookMedia;

export function artworkUrl(name: string) {
  return `${imageOrigin}/art/${name}.webp`;
}

export function variantUrl(id: string, width: number) {
  return `${imageOrigin}/media/${id}/webp-${width}`;
}

/** Six seconds per original gallery illustration in the silent trailer. */
export const harbourFrames = [2000, 2005, 2002, 2007, 2004, 2001, 2009, 2006, 2003, 2008, 2010].map(
  (id) => '0193d000-0000-7000-8000-00000000' + id,
);

// File-picker inputs are exact public examples. User file names never enter the request URL.
type SampleFile =
  | 'attachment.png'
  | 'avatar-fixture.png'
  | 'beacon.png'
  | 'courier-32.png'
  | 'courier-48.png'
  | 'editor.png'
  | 'intake-sprite.png'
  | 'intake-still.png'
  | 'landscape.png'
  | 'ordinary.jpg'
  | 'ordinary.png'
  | 'oversized-axis.jpg'
  | 'oversized-axis.png'
  | 'paper-boat-revised.png'
  | 'paper-boat.png'
  | 'pixel.png'
  | 'pond.png'
  | 'portrait.png'
  | 'signal-lantern.png'
  | 'star-forest.png'
  | 'star-lime.png';

export async function sampleImageFile(key: SampleFile, name: string = key) {
  const response = await fetch(`${imageOrigin}/input/${key}`, {
    credentials: 'omit',
    signal: AbortSignal.timeout(15_000),
  });
  const type = key.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  if (!response.ok || response.headers.get('content-type') !== type) {
    throw new Error(`Cannot load sample image ${key} (HTTP ${response.status})`);
  }
  return new File([await response.blob()], name, { type, lastModified: 1 });
}
