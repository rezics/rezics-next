import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { softwareReleaseExample } from '../src/features/catalogue/software-releases/example';
import {
  currentSoftwareRelease,
  projectSoftwareReleaseHistory,
  readSoftwareCurrentRelease,
  readSoftwareReleaseHistory,
  releaseOfSoftware,
  softwareLicense,
} from '../src/features/catalogue/software-releases/model';
import {
  SoftwareApplicationFacts,
  SoftwareReleaseFacts,
  SoftwareReleaseHistory,
} from '../src/features/catalogue/software-releases/view';

test('the current release and exact historical license use their own published facts and sources', async () => {
  const { application, older, newer, sparse, definitions, fields } = softwareReleaseExample();
  const requested: string[] = [];
  const client = createKernelClient('https://kernel.example', {
    fetch: (async (input: string | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      requested.push(url.pathname);
      expect(url.searchParams.get('context')).toBe(application.subject.context);
      return Response.json(newer);
    }) as typeof fetch,
  });
  const current = await readSoftwareCurrentRelease(client, application, definitions, 'en');
  expect(requested).toEqual([`/v1/subjects/${newer.subject.id}`]);
  expect(current).toMatchObject({
    state: 'current',
    release: { id: newer.subject.id },
    version: { value: { content: '2026.02+ledger.4' } },
  });
  const applicationHtml = renderToStaticMarkup(
    <SoftwareApplicationFacts fields={fields(application)!} current={current} locale="en" />,
  );
  expect(applicationHtml).toContain('2026.02+ledger.4');
  expect(applicationHtml).toContain('Apache-2.0');
  expect(applicationHtml).toContain('https://drift-ledger.example/license');
  expect(applicationHtml).not.toContain('MPL-2.0');

  const historicHtml = renderToStaticMarkup(<SoftwareReleaseFacts fields={fields(older)!} locale="en" />);
  expect(historicHtml).toContain('2025.11-stable');
  expect(historicHtml).toContain('2025-11-02');
  expect(historicHtml).toContain('MIT');
  expect(historicHtml).toContain('https://drift-ledger.example/releases/tidepool/license');
  expect(historicHtml).toContain('declaration-631');
  expect(historicHtml).not.toContain('Apache-2.0');
  expect(historicHtml).not.toContain('MPL-2.0');
  expect(renderToStaticMarkup(<SoftwareReleaseFacts fields={fields(sparse)!} locale="en" />)).toBe('');
});

test('current selection refuses a release belonging to another application and does not follow hidden referrals', async () => {
  const { application, newer, older, definitions } = softwareReleaseExample();
  newer.subject.statements[releaseOfSoftware]![0]!.value = { type: 'value', content: older.subject.id };
  let reads = 0;
  const client = createKernelClient('https://kernel.example', {
    fetch: (async () => {
      reads++;
      return Response.json(newer);
    }) as typeof fetch,
  });
  expect(await readSoftwareCurrentRelease(client, application, definitions, 'en')).toEqual({ state: 'withheld' });
  delete application.related[newer.subject.id];
  expect(await readSoftwareCurrentRelease(client, application, definitions, 'en')).toEqual({ state: 'withheld' });
  expect(reads).toBe(1);
  delete application.subject.statements[currentSoftwareRelease];
  expect(await readSoftwareCurrentRelease(client, application, definitions, 'en')).toEqual({ state: 'none' });
  expect(reads).toBe(1);
});

test('an unattributed license is not asserted and another subject source supplies no substitute', () => {
  const { older, fields } = softwareReleaseExample();
  older.subject.statements[softwareLicense]![0]!.references[0]!.parts[0]!.value = {
    type: 'value',
    content: 'javascript:source()',
  };
  older.subject.sourceRecords = [
    { name: 'Unrelated catalogue record', url: 'https://catalogue.example', licence: { id: 'CC0-1.0' } },
  ];
  const html = renderToStaticMarkup(<SoftwareReleaseFacts fields={fields(older)!} locale="en" />);
  expect(html).toContain('No citations are disclosed');
  expect(html).not.toContain('javascript:source()');
  expect(html).not.toContain('catalogue.example');
  expect(html).not.toContain('CC0-1.0');
  expect(html).not.toContain('MIT');
});

test('the history adapter keeps native order, bound and sparse continuation without target reads', async () => {
  const { application, older, newer, history, definitions } = softwareReleaseExample();
  const app = application.subject.id;
  const firstHref = `/en/subjects/${app}/drift-ledger/releases?realm=drift`;
  const requests: URL[] = [];
  const client = createKernelClient('https://kernel.example', {
    fetch: (async (input: string | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      requests.push(url);
      return Response.json(history);
    }) as typeof fetch,
  });
  const first = await readSoftwareReleaseHistory(client, application, definitions, 'en');
  expect(first).toMatchObject({
    state: 'ready',
    rows: [{ release: { id: newer.subject.id } }, { release: { id: older.subject.id } }],
    next: null,
  });
  expect(requests).toHaveLength(1);
  expect(requests[0]!.pathname).toBe(`/v1/subjects/${app}/links`);
  expect(Object.fromEntries(requests[0]!.searchParams)).toMatchObject({
    property: releaseOfSoftware,
    type: newer.subject.type,
    context: application.subject.context,
    limit: '20',
  });

  const hidden = { ...history.links[0]!, summary: { ...history.links[0]!.summary, label: null } };
  const input = { definitions, application: app, limit: 12 };
  const sparse = projectSoftwareReleaseHistory({ ...history, links: [hidden], next: 'opaque+/next' }, input);
  expect(sparse).toEqual({ state: 'ready', rows: [], partial: true, next: 'opaque+/next' });
  const html = renderToStaticMarkup(<SoftwareReleaseHistory history={sparse} firstHref={firstHref} locale="en" />);
  expect(html).toContain('realm=drift&amp;cursor=opaque%2B%2Fnext');
  expect(html).toContain(m.software_history_partial({}, { locale: 'en' }));
  const releases = `/en/subjects/${app}/drift-ledger/releases?node=software-releases`;
  const later = renderToStaticMarkup(
    <SoftwareReleaseHistory history={first} firstHref={releases} cursor="opaque+/next" locale="en" />,
  );
  expect(later).toContain(`via=${encodeURIComponent(releases + '&cursor=opaque%2B%2Fnext#software-releases')}`);
  expect(html).not.toContain(newer.subject.id);
  expect(projectSoftwareReleaseHistory(history, { ...input, limit: 1 })).toEqual({ state: 'unavailable' });
  const withdrawn = { ...definitions, types: { ...definitions.types } };
  delete withdrawn.types[newer.subject.type];
  expect(projectSoftwareReleaseHistory(history, { ...input, definitions: withdrawn })).toEqual({
    state: 'unsupported',
  });
  expect(projectSoftwareReleaseHistory(history, { ...input, cursor: 'old', status: 400 })).toEqual({
    state: 'restart',
  });
  expect(projectSoftwareReleaseHistory(history, { ...input, status: 503 })).toEqual({ state: 'unavailable' });
  expect(projectSoftwareReleaseHistory({ ...history, freshness: { caught_up: false } }, input)).toEqual({
    state: 'preparing',
  });
});
