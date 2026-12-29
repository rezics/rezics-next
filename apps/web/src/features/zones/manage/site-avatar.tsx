import { ZoneHeaderBrand } from '../../../shell/zone-header';
import { zoneBranding, type ZonePublic } from '../../../zones/appearance';

export function SiteAvatar({ zone }: { zone: Pick<ZonePublic, 'avatar' | 'headerArtwork'> }) {
  return <ZoneHeaderBrand {...zoneBranding(zone)} />;
}
