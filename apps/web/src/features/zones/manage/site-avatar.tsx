import { ZoneHeaderBrand } from '../../../shell/zone-header';
import { zoneImageSrc, type ZonePublic } from '../../../zones/appearance';

export function SiteAvatar({ zone }: { zone: Pick<ZonePublic, 'avatar' | 'headerArtwork'> }) {
  return (
    <ZoneHeaderBrand
      avatar={zone.avatar && zoneImageSrc(zone.avatar)}
      artwork={zone.headerArtwork && zoneImageSrc(zone.headerArtwork)}
    />
  );
}
