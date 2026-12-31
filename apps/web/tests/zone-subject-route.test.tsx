import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SubjectPageData } from '../src/features/pages/page-model';
import recordedSubject from '../src/kernel/recorded/zone-subject-page.json';
import type { PagePaths } from '../src/shell/head';
import type { ZoneSubjectRouteData } from '../src/zones/zone-shell';
import { locales } from '../src/paraglide/runtime.js';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { ZoneSubjectRoute } = await import('../src/zones/zone-shell');
const { renderSubject } = await import('./helpers/subject-render');

const zoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';

function data(outcome: ZoneSubjectRouteData['outcome']): ZoneSubjectRouteData {
  return {
    outcome,
    paths: Object.fromEntries(locales.map((locale) => [locale, `/subjects/${subjectId}`])) as PagePaths,
    view: 'overview',
  };
}

function render(outcome: ZoneSubjectRouteData['outcome']) {
  return renderToStaticMarkup(
    createElement(ZoneSubjectRoute, {
      data: data(outcome),
      id: zoneId,
      subjectId,
      locale: 'en',
      view: 'overview',
    }),
  );
}

test('a concealed Zone refusal does not become a Global Subject page', () => {
  const html = render({ kind: 'missing' });
  expect(html).toContain('data-route-state="missing"');
  expect(html).not.toContain('data-zone-shell');
  expect(html).not.toContain(subjectId);
});

test('temporary Zone unavailability has a distinct status and accessible retry action', () => {
  const html = render({ kind: 'unavailable', retryAfter: '1' });
  expect(html).toContain(m.zone_unavailable_heading());
  expect(html).toContain(m.zone_unavailable_message());
  expect(html).toContain(`<button`);
  expect(html).toContain(m.status_retry());
});

test('a Zone game release borrows display labels only from its exact matching public revision', async () => {
  const { corroborateZoneSubject } = await import('../src/zones/subject-vocabulary');
  const { subjectBody } = await import('../src/features/pages/subject-read');
  const { gameShowcasePage } = await import('../src/kernel/fake/game-showcase');
  const { letterReleases } = await import('../src/kernel/fixtures/game-showcase');
  const overview = gameShowcasePage(letterReleases[1]!.id);
  const local: SubjectPageData = { ...overview, reads: structuredClone(overview.reads) };
  delete local.catalogue;
  const labelled = corroborateZoneSubject(local, overview);
  expect(labelled.zoneSubjectVocabulary?.definitions?.properties['schema:inLanguage']?.labels.en).toBeTruthy();
  expect(labelled.catalogue).toBeUndefined();
  expect(labelled.reads).toBe(local.reads);
  const stale = structuredClone(overview);
  subjectBody(stale)!.subject.revision++;
  expect(corroborateZoneSubject(local, stale)).toBe(local);
});

test('a scoped Subject view returns to its Zone overview through its compact title and tabs', async () => {
  const base = `/en/zones/${zoneId}/subjects/${subjectId}`;
  const overview = recordedSubject as unknown as SubjectPageData;
  const routeData = data({
    kind: 'page',
    page: {
      ...recordedSubject,
      zone: {
        id: zoneId,
        revision: '1',
        labels: { en: 'Reading Room' },
        primaryLanguage: 'en',
        visibility: 'public',
        appearance: {},
        navigation: [],
      },
    } as unknown as Extract<ZoneSubjectRouteData['outcome'], { kind: 'page' }>['page'],
    common: {
      page: overview,
      overview,
      view: 'editions',
      tabs: [{ view: 'overview' }, { view: 'editions' }],
    },
  });
  const html = await renderSubject(
    <ZoneSubjectRoute
      data={{ ...routeData, view: 'editions' }}
      id={zoneId}
      subjectId={subjectId}
      locale="en"
      view="editions"
    />,
    `${base}/editions`,
  );
  const header = html.match(/<header data-slot="subject-header"[^>]*>[\s\S]*?<\/header>/)?.[0];
  expect(html).toContain(`data-view="overview" href="${base}"`);
  expect(header).toContain(`href="${base}"`);
});
