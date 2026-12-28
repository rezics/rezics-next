import { expect, test } from 'bun:test';
import { projectZoneSlots } from '../src/zones/slots';
import { receiveZonePage } from '../src/zones/receive';
import { composedZoneMembersFake } from '../src/kernel/fixtures/static-zones';
import { disclosedZoneListReturn, zoneLocationSearch } from '../src/zones/visit';

const page = receiveZonePage(composedZoneMembersFake)!;
const zoneId = page.zone.id;
const locale = 'zh-Hant';
const route = 'guide';
const visit = { locale, zoneId, target: { kind: 'route' as const, route }, cursor: 'opaque-page-2' };
const member = { id: composedZoneMembersFake.reads.r0.body.subjects[0]!.id, label: 'Book' };
const address = (value: string) => new URL(value, 'https://rezics.invalid');
const via = (value: string) => '?' + new URLSearchParams({ via: value });

test('a reader entering the sole list member can return to its exact configured route and page cursor', () => {
  const slots = projectZoneSlots(page, visit);
  const subject = address(slots.memberHref(member));
  expect(subject.pathname).toBe('/' + locale + '/zones/' + zoneId + '/subjects/' + member.id);
  const back = disclosedZoneListReturn(subject.search, locale, zoneId, page.zone.navigation);
  expect(back).toEqual({ route, href: '/' + locale + '/zones/' + zoneId + '/guide?cursor=opaque-page-2' });
  // The browser restores the existing native cursor only. A backlink does not carry authority or query terms.
  expect(zoneLocationSearch(Object.fromEntries(address(back!.href).searchParams))).toEqual({ cursor: visit.cursor });
  expect(disclosedZoneListReturn(subject.search, locale, zoneId, [{ route: '' }])).toBeUndefined();
  expect(disclosedZoneListReturn(subject.search, 'en', zoneId, page.zone.navigation)).toBeUndefined();
  expect(disclosedZoneListReturn(subject.search, locale, member.id, page.zone.navigation)).toBeUndefined();
  expect(
    disclosedZoneListReturn(subject.search + '&' + subject.search.slice(1), locale, zoneId, page.zone.navigation),
  ).toBeUndefined();
  expect(disclosedZoneListReturn(via(subject.pathname), locale, zoneId, page.zone.navigation)).toBeUndefined();
  expect(
    disclosedZoneListReturn(via(back!.href + '&list=other'), locale, zoneId, page.zone.navigation),
  ).toBeUndefined();
});

test('a failed read, undisclosed route or two list nodes sharing one read cannot claim a single-list origin', () => {
  const node = page.document.content[0]!;
  const peers = {
    ...page,
    document: { ...page.document, content: [node, { ...node, props: { ...node.props, id: 'sibling' } }] },
  };
  const unreadable = { ...page, reads: { r0: { status: 503, body: null } } };
  const hidden = { ...page, zone: { ...page.zone, navigation: [{ route: '' }] } };
  expect([...projectZoneSlots(peers, visit).readableLists]).toEqual([node.props.id, 'sibling']);
  expect(projectZoneSlots(unreadable, visit).readableLists.size).toBe(0);
  for (const fixture of [peers, unreadable, hidden]) {
    expect(address(projectZoneSlots(fixture, visit).memberHref(member)).search).toBe('');
  }
  const home = { locale, zoneId, target: { kind: 'route' as const, route: '' } };
  expect(address(projectZoneSlots(page, home).memberHref(member)).search).toBe('');
  expect(
    address(projectZoneSlots(page, { ...home, cursor: 'page-2' }).memberHref(member)).searchParams.get('via'),
  ).toBe('/' + locale + '/zones/' + zoneId + '?cursor=page-2');
});
