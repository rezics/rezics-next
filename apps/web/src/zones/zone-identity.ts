import { pickZoneName, type ZoneImage } from '@rezics/composition';
import { coverSrc, validVariant } from '../media/cover-src';

/** Leave the fallback for a withheld name to the reader showing this Zone. */
export function zoneLabel(zone: Parameters<typeof pickZoneName>[0], locale: string) {
  const label = pickZoneName(zone, locale);
  return label.text ? label : undefined;
}

/** Use only the disclosed derivative for this slot, if the media route can serve it. */
export function zoneImageSrc(image: ZoneImage | undefined): string | undefined {
  if (!image || !validVariant(`${image.format}-${image.width}`)) return;
  return coverSrc(image.id, image.format, image.width);
}
