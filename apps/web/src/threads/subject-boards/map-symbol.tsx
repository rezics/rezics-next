import type { MapLayer } from '@rezics/document';
import { Box, Flag, House, MapPin, Star, UserRound } from 'lucide-react';

export function MapSymbol({ icon }: { icon: MapLayer['icon'] }) {
  const Icon = { pin: MapPin, star: Star, flag: Flag, home: House, chest: Box, person: UserRound }[icon];
  return <Icon aria-hidden className="size-4 shrink-0" />;
}
