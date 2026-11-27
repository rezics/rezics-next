import { expect, test } from 'bun:test';
import { planReads, platformRegistry, validateZoneStarter, walkStructuralContent } from '@rezics/composition';
import { copyStarter, starterChoices } from '../src/features/zones/manage/starters';
import { zonesFixture } from '../src/features/zones/manage/fixtures';

test('Club is an opt-in ordinary Zone starter with a separate source-free overview', () => {
  expect(starterChoices.filter(({ id }) => id === 'club')).toHaveLength(1);
  const starter = copyStarter('club')!;
  expect(starter.labels['zh-Hant']).toBe('俱樂部');
  expect(starter.scope).toEqual([]);
  expect(validateZoneStarter(platformRegistry, starter, { filters: new Set() })).toEqual([]);
  expect(starter.pages.map(({ route }) => route)).toEqual(['', 'overview']);
  for (const { document } of starter.pages) {
    expect(planReads(platformRegistry, document, { subject: null }).reads).toEqual({});
    const links = [...walkStructuralContent(platformRegistry, document.content)]
      .filter(({ type }) => type === 'LinkGrid')
      .flatMap(({ props }) => (props.links as { href: string }[]).map(({ href }) => href));
    expect(links).toEqual(['/search', '/realms']);
  }
  const [home, overview] = starter.pages;
  expect(home?.document.content.some(({ type }) => type === 'Columns')).toBe(false);
  expect(overview?.document.content.some(({ type }) => type === 'Columns')).toBe(true);
  starter.pages.pop();
  expect(copyStarter('club')?.pages).toHaveLength(2);
});

test('the existing create adapter submits a private Club without changing authorization or mounting sources', async () => {
  const command = {
    starter: 'club',
    labels: { 'zh-Hant': '新俱樂部' },
    primaryLanguage: 'zh-Hant' as const,
    key: crypto.randomUUID(),
  };
  const active = zonesFixture();
  expect(await active.create(command)).toMatchObject({ kind: 'saved', zone: { visibility: 'private' } });
  expect(active.calls).toHaveLength(1);
  expect(active.calls[0]).toMatchObject({
    method: 'POST',
    path: '/v1/zones',
    key: command.key,
    authorization: 'Bearer synthetic-viewer',
    body: {
      configuration: {
        ...copyStarter('club'),
        labels: command.labels,
        primaryLanguage: command.primaryLanguage,
      },
      mounts: [],
      visibility: 'private',
    },
  });
  const closed = zonesFixture('closed');
  expect(await closed.create(command)).toMatchObject({ kind: 'closed' });
  expect(closed.calls).toHaveLength(1);
});
