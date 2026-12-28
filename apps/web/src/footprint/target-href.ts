import { footprintAddress } from './model';

// A rejected target would otherwise open an unfiltered activity history.
export function footprintTargetHref(locale: string, targetId: string, intent: 'history' | 'add') {
  const target = footprintAddress({ targetId }).targetId;
  if (!target) return;
  return `/${locale}/my/footprints?targetId=${target}${intent === 'add' ? '&add=true' : ''}`;
}
