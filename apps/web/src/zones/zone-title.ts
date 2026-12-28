import { pickZoneName, platformRegistry, walkStructuralContent, type CompositionDocument } from '@rezics/composition';
import { pageText } from '../features/pages/reading-values';
import { m } from '../paraglide/messages.js';
import type { ZonePublic } from './appearance';

export function zoneLabel(zone: ZonePublic, locale: string): { text: string; lang?: string } | undefined {
  const label = pickZoneName(zone, locale);
  if (!label.text) return;
  return { text: label.text, ...(label.lang ? { lang: label.lang } : {}) };
}

export function zoneRouteHeading(route: string, locale: string): string {
  if (!route) return m.zone_home();
  const segment = route.split('/').at(-1) ?? route;
  return segment.replaceAll('-', ' ').replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase(locale));
}

// Only the current document is disclosed. Keep path context for links outside their parent menu.
export function zonePathLabel(route: string, locale: string) {
  return route
    .split('/')
    .map((part) => zoneRouteHeading(part, locale))
    .join(' / ');
}

export function zoneHeadline(document: CompositionDocument, locale: string) {
  const first = document.content[0];
  let title: CompositionDocument['content'][number] | undefined = first;
  // A composed opening may place its only h1 inside columns beside an illustration.
  if (first?.type === 'Slot' && first.props.name === 'hero') {
    title = undefined;
    for (const node of walkStructuralContent(platformRegistry, first.props.children)) {
      // Personal slots and interactive panels can have headings absent from the reader.
      if (node.type === 'Slot' && node.props.name === 'personal') return;
      if (node.type === 'Columns' || node.type === 'Stack' || node.type === 'Slot' || node.type === 'Text') continue;
      if (node.type !== 'Heading') return;
      if (node.props.level !== 1) continue;
      if (title) return;
      title = node;
    }
  }
  if (title?.type !== 'Heading' || title.props?.level !== 1) return;
  const heading = pageText(title.props.text, locale);
  const text = heading.text.trim();
  if (text) return { text, ...(heading.lang ? { lang: heading.lang } : {}) };
}

export function zonePageTitle(zone: ZonePublic, route: string, locale: string, headline?: string): string {
  const title = zoneLabel(zone, locale)?.text ?? m.zone_home();
  if (!route) return title;
  return `${headline && headline !== title ? headline : zonePathLabel(route, locale)} · ${title}`;
}
