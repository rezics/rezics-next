import { guestDestination, guestWording, type GuideLink, type GuideReview } from './guide-links';
import type { EditorState } from './model';

export function occurrence(link: Pick<GuideLink, 'source' | 'block' | 'index'>) {
  return [link.source.id, link.block, link.index].join(':');
}

const guestKinds = ['guest', 'closed', 'absent', 'unconfirmed', 'wording', 'pending', 'confirmed'] as const;
export const kinds = [
  'all',
  'fix',
  'heading',
  'missing',
  'hidden',
  'unchecked',
  'alias',
  'rewrite',
  'label',
  ...guestKinds,
] as const;
export type Kind = (typeof kinds)[number];
export const guestKind = (kind: Kind) => guestKinds.some((status) => status === kind);
export type Filters = { from: string; to: string; kind: Kind; query: string };
export const initial: Filters = { from: '', to: '', kind: 'all', query: '' };

function normalize(value: string, locale: string) {
  return value.normalize().trim().replace(/\s+/g, ' ').toLocaleLowerCase(locale);
}

/** Compare the same grid position at the same address. A path rewrite is not a text-only edit. */
export function savedLabels(review: GuideReview) {
  return new Map(review.links.filter((link) => link.index >= 0).map((link) => [occurrence(link), link]));
}

export function indexLinks(
  review: GuideReview,
  originals: ReturnType<typeof savedLabels> | undefined,
  checks: EditorState['guideChecks'],
  locale: string,
) {
  return review.links.map((link) => {
    const id = occurrence(link);
    const original = originals?.get(id);
    const previous =
      original &&
      link.rewrite === undefined &&
      original.path === link.path &&
      original.suffix === link.suffix &&
      original.language === link.language &&
      original.label.text !== link.label.text
        ? original.label
        : undefined;
    const guest = guestDestination(link, checks);
    const words = guest === 'open' && checks && !guestWording(link, checks);
    const tags: Kind[] = ['all'];
    if (link.issue && link.issue !== 'unchecked') tags.push('fix');
    if (link.issue === 'hidden' || link.issue === 'heading' || link.issue === 'unchecked') tags.push(link.issue);
    else if (link.issue) tags.push('missing');
    if (link.alias) tags.push('alias');
    if (link.rewrite !== undefined) tags.push('rewrite');
    if (previous) tags.push('label');
    if (checks) {
      if (guest === 'open' && !words) tags.push('confirmed');
      else {
        tags.push('guest');
        if (words) tags.push('wording');
        else if (guest === 'missing') tags.push('closed');
        else if (guest === 'heading' || guest === 'source') tags.push('absent');
        else if (guest === 'unconfirmed') tags.push('unconfirmed');
        else tags.push('pending');
      }
    }
    const text = normalize(
      [
        link.label.text,
        previous?.text,
        link.title?.text,
        link.heading?.text,
        '/' + link.source.route,
        '/' + link.path + link.suffix,
        link.target && '/' + link.target.route,
        link.block,
        link.index >= 0 ? link.index + 1 : '',
      ].join('\n'),
      locale,
    );
    return { link, id, previous, guest, words, tags, text };
  });
}
export type Entry = ReturnType<typeof indexLinks>[number];

/** Count each choice with the other filters applied, before slicing any window. */
export function selectLinks(entries: Entry[], filters: Filters, locale: string) {
  const terms = normalize(filters.query, locale).split(' ');
  const from = new Map<string, number>();
  const to = new Map<string, number>();
  const counts = new Map<Kind, number>();
  const add = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  const matches = entries.filter(({ link, tags, text }) => {
    if (!terms.every((term) => text.includes(term))) return false;
    const source = link.source.id;
    const target = link.target?.id;
    const a = !filters.from || filters.from === source;
    const b = !filters.to || filters.to === target;
    const k = tags.includes(filters.kind);
    if (a && b) for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    if (b && k) {
      add(from, '');
      add(from, source);
    }
    if (a && k) {
      add(to, '');
      if (target) add(to, target);
    }
    return a && b && k;
  });
  return { matches, from, to, counts };
}
