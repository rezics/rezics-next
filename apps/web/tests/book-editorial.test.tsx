import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { platformRegistry, type BookEditorialEntry, type BookEditorialSection } from '@rezics/composition';
import { editorConfig } from '../src/features/pages/editor-config';
import { zoneEditorFixture } from '../src/stories/zones/owner-workspace/zone-editor-fixture';
import { ZoneEditorSession } from '../src/features/zones/editor/model';
import { BookEditorialEntries } from '../src/zones/book-editorial-editor';
import { withBookEditorialEditor } from '../src/zones/book-editorial-registration';
import { BookEditorialPlan, otherEditorialDays } from '../src/zones/book-editorial-plan';
import { editorialChapterTarget } from '../src/zones/book-editorial-chapter';
import { hostedBookHref } from '../src/books/reader/address';

const first = { id: 'a', workId: '018f0000-0000-7000-8000-00a000000001', note: { en: 'First.', ja: '最初。' } };
const second = { id: 'b', workId: '018f0000-0000-7000-8000-00a000000002', note: { en: 'Second.' } };

test('the Zone editor keeps exact references inside a disclosure and exposes a broken chapter pair', () => {
  const config = withBookEditorialEditor(editorConfig(platformRegistry, { locale: 'ja' }), 'ja');
  expect(config.components.BookEditorial?.defaultProps).toEqual({ section: 'featured', entries: [] });
  expect(config.components.BookEditorial?.resolveFields).toBeFunction();
  const fields = (section: BookEditorialSection, value: BookEditorialEntry[]) =>
    renderToStaticMarkup(
      <BookEditorialEntries
        id="editorial"
        name="entries"
        field={{ type: 'custom', render: () => <></> }}
        locale="ja"
        section={section}
        value={value}
        onChange={() => {}}
      />,
    );
  const featured = fields('featured', [first]);
  expect(featured).toContain('注目の作品');
  expect(featured).toContain('最初。');
  expect(featured).toContain('First.');
  expect(featured).toContain('editorial-a-collectionId');
  expect(featured).toContain('<details');
  expect(featured.indexOf('editorial-a-collectionId')).toBeGreaterThan(featured.indexOf('<details'));
  expect(featured).not.toContain('editorial-a-day');
  const day = '2028-02-29';
  const daily = fields('daily', [
    { ...first, day },
    { ...second, day },
  ]);
  expect(daily).toContain('UTC');
  expect(daily).toContain('type="date"');
  expect(daily.match(/aria-invalid="true"/g)).toHaveLength(2);
  expect(daily).not.toContain('editorial-a-collectionId');
  expect(fields('themed', [{ id: first.id, note: first.note }])).not.toContain('editorial-a-workId');
  const guide = fields('guide', [first]);
  expect(guide).toContain('editorial-a-catalogueId');
  expect(guide).toContain('editorial-a-chapterId');

  const pair = { catalogueId: first.workId, chapterId: second.workId };
  const partial = fields('guide', [
    { ...first, catalogueId: pair.catalogueId },
    { ...second, chapterId: pair.chapterId },
  ]);
  expect(partial).toContain('選んだ章 (1/4)');
  expect(partial).toContain('古典 (1/3)');
  expect(partial).toContain('editorial-a-chapterId-pair');
  expect(partial).toContain('editorial-b-catalogueId-pair');

  const classics = Array.from({ length: 3 }, (_, i) => ({ ...first, id: 'classic-' + i }));
  const chapters = Array.from({ length: 4 }, (_, i) => ({ ...second, ...pair, id: 'chapter-' + i }));
  expect(fields('guide', classics)).toContain('古典の上限');
  expect(fields('guide', chapters)).toContain('章の上限');
  expect(fields('guide', [...chapters, ...classics])).toContain('選んだ章 (4/4)');
  const excess = fields('guide', [...chapters, ...classics, first, { ...second, ...pair }]);
  expect(excess).toContain('古典が多すぎます');
  expect(excess).toContain('章が多すぎます');
  expect(excess).toContain('editorial-b-chapterId');
  expect(excess).toContain('First.');
});

test('the private daily plan orders draft notes by UTC day without changing entry order or linking to a reader', () => {
  const entries = [
    { ...second, day: '2028-03-01' },
    { ...first, day: '2028-02-29' },
  ];
  const html = renderToStaticMarkup(
    <BookEditorialPlan section="daily" title="今日の一冊" locale="ja" entries={entries} />,
  );
  expect(html).toContain('最初。');
  expect(html).toContain('Second.');
  expect(html.indexOf('最初。')).toBeLessThan(html.indexOf('Second.'));
  expect(html).toContain('2028-02-29 UTC');
  expect(html).toContain(shortenIdentifier(first.workId));
  expect(html).not.toContain('href=');
  expect(entries.map(({ id }) => id)).toEqual(['b', 'a']);
});

test('the guide keeps only catalogue and occurrence from a chapter link issued to the selected Work', () => {
  const origin = 'https://books.test';
  const catalogue = '018f0000-0000-7000-8000-00a000000003';
  const occurrence = '018f0000-0000-7000-8000-00a000000004';
  const release = '018f0000-0000-7000-8000-00a000000005';
  const bodyRevision = '018f0000-0000-7000-8000-00a000000006';
  const expected = { catalogueId: catalogue, chapterId: occurrence };
  for (const body of [{ bodyPost: second.workId }, { bodyDocument: second.workId }]) {
    const pin = { ...body, bodyRevision, bodySha256: 'e'.repeat(64) };
    const card = hostedBookHref(catalogue, 'ja', {
      view: 'chapter',
      subject: first.workId,
      release,
      occurrence,
      ...pin,
    });
    const reader = hostedBookHref(catalogue, 'en', {
      release,
      occurrence,
      ...pin,
      view: 'chapter',
      returnCursor: 'next',
    });
    expect(editorialChapterTarget(origin + card, first.workId, origin)).toEqual(expected);
    expect(editorialChapterTarget(reader, first.workId, origin)).toEqual(expected);
    expect(editorialChapterTarget(card, second.workId, origin)).toBeUndefined();
    for (const invalid of [origin + '.elsewhere' + card, card + '&extra=yes', card + '&occurrence=' + occurrence]) {
      expect(editorialChapterTarget(invalid, first.workId, origin)).toBeUndefined();
    }
  }
});

test('a separate editor reloads ordered choices while a stale session keeps its own draft and cannot publish', async () => {
  const { transport, calls } = zoneEditorFixture();
  const open = async () => new ZoneEditorSession(transport, await transport.load());
  const owner = await open();
  const stale = await open();
  const draft = structuredClone(owner.snapshot().draft!);
  const choices = { type: 'BookEditorial', props: { id: 'choices', section: 'featured', entries: [second, first] } };
  draft.configuration.pages[0]!.document.content = [choices];
  draft.configuration.scope = ['books/fiction'];
  const revision = owner.snapshot().saved!.zone.revision;
  owner.edit(draft);
  await owner.save();
  expect(calls.find((request) => request.method === 'PUT')?.headers.get('if-match')).toBe(JSON.stringify(revision));
  const reloaded = await open();
  expect(reloaded.snapshot().draft).toEqual(draft);
  expect(reloaded.snapshot().saved!.zone.visibility).toBe('private');

  choices.props.entries = [first];
  stale.edit(draft);
  stale.selectVisibility('unlisted');
  await stale.save();
  expect(stale.snapshot().failure?.status).toBe(412);
  expect(stale.snapshot().draft).toEqual(draft);
  await stale.publish();
  expect(calls.some((request) => request.url.endsWith(':publish'))).toBe(false);
  reloaded.selectVisibility('unlisted');
  await reloaded.publish();
  const latest = await open();
  expect(latest.snapshot().saved?.zone.visibility).toBe('unlisted');
  expect(latest.snapshot().draft?.configuration.pages[0]!.document.content[0]!.props.entries).toEqual([second, first]);

  // The earlier selection did not authorize saving the private draft to the wider audience.
  await stale.refresh();
  stale.resolve('reapply');
  expect(stale.snapshot().saved?.zone.visibility).toBe('unlisted');
  expect(stale.snapshot().draft).toEqual(draft);
  const before = calls.length;
  await stale.save();
  expect(calls).toHaveLength(before);
});

test('overlap in nested daily slots is rejected before a Zone write', async () => {
  const fixture = zoneEditorFixture();
  const owner = new ZoneEditorSession(fixture.transport, fixture.initial);
  const draft = structuredClone(owner.snapshot().draft!);
  const daily = (id: string, entry: BookEditorialEntry, day = '2028-02-29') => ({
    type: 'BookEditorial',
    props: { id, section: 'daily', entries: [{ ...entry, day }] },
  });
  const nested = { type: 'Slot', props: { id: 'nested', name: 'hero', children: [daily('conflict', second)] } };
  expect([...otherEditorialDays([daily('pick', first, '2028-03-01'), nested], 'pick')]).toEqual(['2028-02-29']);
  draft.configuration.pages[0]!.document.content = [daily('pick', first), nested];
  owner.edit(draft);
  await owner.save();
  expect(owner.snapshot().violations).toContainEqual({
    pointer: '/pages/0/document/content/1/props/children/0/props/entries/0/day',
    code: 'duplicate',
  });
  expect(fixture.calls).toHaveLength(0);
});
