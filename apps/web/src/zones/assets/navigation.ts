import {
  AudioLines,
  Box,
  Brush,
  Compass,
  Drama,
  Grid2x2,
  Layers,
  LayoutPanelLeft,
  ListPlus,
  Mountain,
  Origami,
  PaintBucket,
  Shapes,
  Sparkles,
  Type,
  Video,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { ZoneRailEntry, ZoneRailGroup } from '../zone-sidebar';
import { m } from '../../paraglide/messages.js';
import { assetFilter, assetPath, countFor, type AssetScope } from './model';

const marks: Record<string, LucideIcon> = {
  models: Box,
  model: Box,
  scenes: Mountain,
  scene: Mountain,
  materials: PaintBucket,
  surfaces: PaintBucket,
  material: PaintBucket,
  audio: AudioLines,
  sound: AudioLines,
  motion: Video,
  animation: Video,
  effects: Sparkles,
  illustration: Brush,
  interface: LayoutPanelLeft,
  fonts: Type,
  font: Type,
  graphics: Origami,
  performance: Drama,
  other: Shapes,
};
export function assetMark(id: string) {
  return marks[id] ?? Layers;
}

/** The same menu drives the rail, drawer, and an optional page-local category chooser. */
export function assetNavigation(
  scope: AssetScope,
  extra: ZoneRailEntry[] = [],
  sections: ZoneRailGroup[] = [],
): ZoneRailGroup[] {
  const { selection: s, facets, channels, categories, href } = scope;
  const filtering = !!(s.category || s.channel || s.author);
  const currentAll = !scope.initial && !scope.scoped && !filtering;
  const start: ZoneRailEntry[] = [
    { id: 'home', icon: Compass, label: m.zone_asset_discover(), href: scope.home, current: !!scope.initial },
    {
      id: 'all',
      icon: Grid2x2,
      label: m.zone_asset_all(),
      href: scope.all,
      current: currentAll,
      count: scope.initial ? facets.total : undefined,
    },
    ...extra,
  ];
  const path = new Set(assetPath(scope).map((item) => item.id));
  function branch(parent?: string): ZoneRailEntry[] {
    return categories
      .filter((item) => item.parent === parent && (path.has(item.id) || countFor(scope, item) !== 0))
      .map((row, index) => ({
        id: row.id,
        label: row.label,
        icon: !parent ? assetMark(row.id) : undefined,
        current: s.category === row.id,
        count: countFor(scope, row),
        expanded: !parent && !index && !s.category,
        children: branch(row.id),
        href: href(assetFilter(s, 'category', row.id)),
      }));
  }
  const channelLinks: ZoneRailEntry[] = channels
    .filter((row) => row.count !== 0 || row.id === s.channel)
    .map(({ id, label, count }) => ({
      id,
      label,
      count,
      icon: Wrench,
      current: s.channel === id,
      href: href(assetFilter(s, 'channel', id)),
    }));
  if (channelLinks.length > 4) {
    const remaining = channelLinks.splice(3);
    channelLinks.push({ id: 'more', icon: ListPlus, label: m.disclosure_more(), children: remaining });
  }
  return [
    { id: 'start', items: start },
    { id: 'tools', label: m.zone_asset_channels(), items: channelLinks },
    { id: 'categories', label: m.zone_asset_categories(), items: branch() },
    ...sections,
  ];
}
