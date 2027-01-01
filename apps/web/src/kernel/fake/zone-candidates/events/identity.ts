import type { EventInstant } from '@rezics/filter';
import { GREGORIAN_CALENDAR } from '../../../../subject/native-time';
import type { Entry } from './catalogue';

type Qualifier = { propertyId: string; value: unknown };
type Assertion = Qualifier & { sourceUrl: string; qualifiers?: Qualifier[] };

function nativeTime({ year, month, day, before, after }: EventInstant) {
  const historical = year <= 0 ? year - 1 : year;
  const signed = (historical < 0 ? '-' : '+') + String(Math.abs(historical)).padStart(4, '0');
  const digits = (part?: number) => String(part ?? 0).padStart(2, '0');
  return {
    time: signed + '-' + digits(month) + '-' + digits(day) + 'T00:00:00Z',
    precision: day ? 11 : month ? 10 : 9,
    timezone: 0,
    before: before ?? 0,
    after: after ?? 0,
    calendarmodel: GREGORIAN_CALENDAR,
  };
}

const ordinal = (propertyId: string, number: number) => ({ propertyId, value: { amount: '+' + number, unit: '1' } });

/** The same public facts used by the Subject reader can be inspected as an agent creation draft.
 * Local predicates belong to their editorial Context and never enter Global identity proposals. */
export function eventIdentity(row: Entry, language: 'en' | 'zh-Hans') {
  const { date, source } = row;
  if (!source.url) throw new Error('Each example needs a citation');
  const sourceUrl = source.url;
  const facts: Assertion[] = [];
  function fact(propertyId: string, value: unknown, qualifiers?: Qualifier[]) {
    facts.push({ propertyId, value, sourceUrl, ...(qualifiers?.length ? { qualifiers } : {}) });
  }
  function clock(propertyId: string, instant: EventInstant) {
    fact(
      propertyId,
      nativeTime(instant),
      instant.approximate ? [{ propertyId: 'rezics:approximate', value: 'circa' }] : [],
    );
  }
  if (date?.axis === 'calendar') {
    clock(date.end ? 'schema:startDate' : 'wdt:P585', date.start);
    if (date.end) clock('schema:endDate', date.end);
  } else if (date) {
    const qualifiers: Qualifier[] = [ordinal('rezics:revealAt', date.revealAt)];
    if (date.date) qualifiers.push({ propertyId: 'rezics:storyDate', value: date.date });
    if (date.period) qualifiers.push({ propertyId: 'rezics:storyPeriod', value: date.period });
    if (date.position) qualifiers.push(ordinal('rezics:storyPosition', date.position));
    fact('rezics:storyWork', date.work, qualifiers);
  }
  for (const link of row.facts)
    if (!link.propertyLabel)
      fact(link.property, link.target.id, link.role ? [{ propertyId: 'wdt:P3831', value: link.role.id }] : []);
  const index = language === 'zh-Hans' ? 1 : 0;
  return { typeId: 'schema:Event', language, label: row.labels[index], description: row.description[index], facts };
}
