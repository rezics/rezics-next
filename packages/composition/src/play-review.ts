// SPDX-License-Identifier: Apache-2.0
import { normalizeReviewTitle } from './subject-review-query.ts';

/** Player-authored lines remain ordinary editable review text. Never treat them as ownership evidence. */
export type PlayReviewFields = { from: string; through: string; platform: string; language: string; build: string };

function day(value: string) {
  return (
    /^\d{4}-\d\d-\d\d$/u.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

export function playReviewLine(fields: PlayReviewFields, filter: boolean) {
  const { from, through, platform, language, build } = fields;
  if ((!filter || from) && !day(from)) return;
  if (filter && through && (!day(through) || through < from)) return;
  const values = [platform, language, build].map((value) => value.trim());
  if (values.some((value) => value.length > 24 || /[·*\p{Cc}]/u.test(value) || value === '—')) return;
  const date = filter ? `played=${from}..${through}` : from;
  return [date, ...values.map((value) => value || (filter ? '*' : '—'))].join(' · ');
}

export function playReviewFilter(query: string | undefined) {
  if (!query?.startsWith('played=')) return;
  const [range, platform = '', language = '', build = ''] = query.slice(7).split(' · ');
  const [from = '', through = ''] = range!.split('..');
  const field = (value: string) => (value === '*' ? '' : value);
  const fields = { from, through, platform: field(platform), language: field(language), build: field(build) };
  if (playReviewLine(fields, true) === query) return fields;
}

/** Search only visible document runs. A title, quoted fragment or a different paragraph cannot supply a missing field. */
export function matchesReviewQuery(title: string | null, visible: () => readonly string[], query: string) {
  const filter = playReviewFilter(query);
  if (!filter)
    return (
      (title !== null && normalizeReviewTitle(title).includes(query)) ||
      visible().some((text) => normalizeReviewTitle(text).includes(query))
    );
  return visible().some((text) => {
    const [date, platform, language, build] = normalizeReviewTitle(text.trim()).split(' · ', 4);
    return (
      !!date &&
      day(date) &&
      date >= filter.from &&
      (!filter.through || date <= filter.through) &&
      !!platform &&
      !!language &&
      !!build &&
      (!filter.platform || filter.platform === platform) &&
      (!filter.language || filter.language === language) &&
      (!filter.build || filter.build === build)
    );
  });
}
