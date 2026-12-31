import type { PathFamily } from '@rezics/operations/paths';
import type { MenuEntry } from '@rezics/ui/menu';
import { Link2Icon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { pathManagerHref } from './address';

export function pathMenuEntry(target: { kind: PathFamily; id: string }): MenuEntry {
  return {
    type: 'link',
    label: m.paths_open_manager(),
    icon: <Link2Icon />,
    href: pathManagerHref(getLocale(), { family: target.kind, targetId: target.id }),
  };
}
