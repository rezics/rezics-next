import { pageText } from '../features/pages/shared';
import type { ZonePublic } from './appearance';
import type { ReceivedZonePage } from './receive';
import { validZoneFocus, zoneRouteHref } from './visit';
import { continueZonePageRequest } from './zone-read';
import { zoneHeadline, zonePathLabel } from './zone-title';

type Text = { text: string; lang?: string | undefined };
export type Passage = {
  route: string;
  href: string;
  page: Text;
  heading?: Text;
  paragraphs: Text[];
};

export function guidePage(page: ReceivedZonePage) {
  return (
    !Object.keys(page.reads).length &&
    page.document.content.every(
      ({ type, props }) =>
        type === 'Heading' ||
        type === 'Text' ||
        (type === 'Section' && Array.isArray(props.children) && !props.children.length),
    )
  );
}

// Keep only the displayed translation. Only nodes in the reader's section index can start a deep link.
function passages(page: ReceivedZonePage, locale: string, route: string) {
  const title = zoneHeadline(page.document, locale);
  const common = { route, page: title ?? { text: zonePathLabel(route, locale) } };
  let current: Passage = { ...common, href: zoneRouteHref(locale, page.zone.id, route), paragraphs: [] };
  const entries = [current];
  for (const [index, { type, props }] of page.document.content.entries()) {
    if (!index && title) continue;
    const text = pageText(type === 'Section' ? props.title : props.text, locale);
    if (!text.text.trim()) continue;
    if ((type === 'Section' || (type === 'Heading' && props.level === 2)) && validZoneFocus(props.id)) {
      current = {
        ...common,
        heading: text,
        href: zoneRouteHref(locale, page.zone.id, route, undefined, undefined, props.id),
        paragraphs: [],
      };
      entries.push(current);
    } else current.paragraphs.push(text);
  }
  return entries;
}

export type GuideScan = {
  state: 'reading' | 'stopped' | 'changed' | 'done';
  checked: number;
  skipped: string[];
  entries: Passage[];
};

export async function readGuide(
  zone: ZonePublic,
  locale: string,
  signal: AbortSignal,
  publish: (scan: GuideScan) => void,
) {
  const entries: Passage[] = [];
  const skipped: string[] = [];
  let checked = 0;
  for (const { route } of zone.navigation) {
    if (signal.aborted) return;
    publish({ state: 'reading', checked, skipped: [], entries: [] });
    const result = await continueZonePageRequest({
      data: { id: zone.id, target: { route }, locale, credentialMode: 'anonymous' },
      signal,
    }).catch(() => undefined);
    if (signal.aborted) return;
    checked++;
    if (result?.kind !== 'page') {
      skipped.push(route);
      continue;
    }
    const page = result.page;
    const head = page.zone;
    if (
      head.id !== zone.id ||
      head.revision !== zone.revision ||
      head.visibility !== zone.visibility ||
      page.template.key !== route ||
      page.alias !== undefined ||
      head.navigation.length !== zone.navigation.length ||
      head.navigation.some((item, index) => item.route !== zone.navigation[index]?.route)
    ) {
      publish({ state: 'changed', checked, skipped: [], entries: [] });
      return;
    }
    if (guidePage(page)) entries.push(...passages(page, locale, route));
    else skipped.push(route);
  }
  publish({ state: 'done', checked, skipped, entries });
}

export function guideMatches(entries: Passage[], query: string, locale: string) {
  const normalize = (value: string) => value.normalize().toLocaleLowerCase(locale).replace(/\s+/g, ' ').trim();
  const needle = normalize(query);
  return entries.flatMap((entry) => {
    const { route, page, heading, paragraphs } = entry;
    const label = heading?.text ?? page.text;
    const position = (part: Text) => normalize(part.text).indexOf(needle);
    const match = needle && paragraphs.find((part) => position(part) >= 0);
    if (!match && !normalize(label).includes(needle) && (heading || !('/' + route).includes(needle))) return [];
    const sample = match || paragraphs[0];
    const text = sample?.text.normalize().replace(/\s+/g, ' ').trim() ?? '';
    const start = match ? Math.max(0, position(match) - 42) : 0;
    const end = start + 172;
    return [
      {
        entry,
        excerpt: {
          lang: sample?.lang,
          text: (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : ''),
        },
      },
    ];
  });
}
