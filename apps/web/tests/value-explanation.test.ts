import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { valueExplanationFixture, valueCursor, valueLastCursor } from '../src/kernel/fake/value-explanation';
import { readValueExplanation, type ValueRead } from '../src/features/catalogue/value-explanation';
import { readClassificationSource } from '../src/features/pages/subject-classification-window';
import { resolveValueEvidence, valueEvidenceHref } from '../src/features/catalogue/value-evidence';
import { explainSubjectSources } from '../src/features/catalogue/subject-sources';
import { m } from '../src/paraglide/messages.js';
import { readSubjectRevisionDetail } from '../src/features/catalogue/subject-changes-detail';
import type { NativeRevisionDetail } from '../src/features/catalogue/subject-changes';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { ValueExplanationPage } = await import('../src/features/catalogue/value-explanation-page');
const html = (result: ValueRead) => renderToStaticMarkup(createElement(ValueExplanationPage, { result, locale: 'en' }));

test('later classification inspection rechecks one native window and keeps only the exact original statement', async () => {
  const { selected, address } = valueExplanationFixture();
  const property = 'schema:keywords';
  const target = '00000000-0000-8000-8000-000000000112';
  selected.property = { id: property, data_type: 'wikibase-item' };
  selected.value = { type: 'value', content: target };
  const other = '00000000-0000-8000-8000-000000000115';
  const calls: Request[] = [];
  const client = createKernelClient('https://native-value.test', {
    fetch: (async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      calls.push(request);
      return Response.json({
        relations: [
          { statement: { ...selected, id: other }, target, related: { [other]: { type: 'skos:Concept' } } },
          {
            statement: selected,
            target,
            related: {
              [target]: { type: 'skos:Concept', label: { language: 'en', value: 'Later meaning' } },
            },
          },
        ],
        next: 'never drain',
      });
    }) as typeof fetch,
  });
  const source = await readClassificationSource(
    client,
    { ...address, property, relationCursor: valueCursor },
    { authorization: 'Bearer value-viewer' },
  );
  expect(calls).toHaveLength(1);
  const url = new URL(calls[0]!.url);
  expect(url.pathname).toBe(`/v1/subjects/${address.id}/relations`);
  expect(url.searchParams.get('cursor')).toBe(valueCursor);
  expect(url.searchParams.get('context')).toBe(address.context);
  expect(calls[0]!.headers.get('authorization')).toBe('Bearer value-viewer');
  expect(source?.selected.id).toBe(address.statement);
  expect(source?.related).toEqual({ [target]: { type: 'skos:Concept', labels: { en: 'Later meaning' } } });
});

test('a voice credit without a known Character still has a reviewable target slot', async () => {
  const fixture = valueExplanationFixture();
  const property = 'wdt:P725';
  const actor = '00000000-0000-8000-8000-000000000112';
  fixture.read.subject.type = 'schema:Movie';
  fixture.selected.property = { id: property, data_type: 'wikibase-item' };
  fixture.selected.value = { type: 'value', content: actor };
  fixture.selected.qualifiers = [];
  fixture.read.subject.statements = { [property]: [fixture.selected] };
  const result = await readValueExplanation(fixture.client, { ...fixture.address, property });
  expect(result.kind === 'ready' && result.page.competition?.kind).toBe('returned');
  const query = new URLSearchParams(fixture.calls.find((call) => call.path.endsWith('/candidates'))?.query);
  expect(query.get('target')).toBe(actor);
  expect(query.has('key')).toBe(false);
});

test('Explain why a currently selected value is being read through existing current APIs with honest incomplete or denied states', async () => {
  const fixture = valueExplanationFixture();
  const result = await fixture.transport();
  if (result.kind !== 'ready') throw new Error('Expected the current native reading');
  expect(result.page.statement?.id).toBe(fixture.selected.id);
  expect(result.page.statement?.rank).toBe('preferred');
  expect(result.page.statement?.rezics.revision).toBe(2);
  expect(result.page.competition).toMatchObject({ kind: 'returned', decision: 'accepted', revision: 2 });
  expect(result.page.change).toEqual({ kind: 'unavailable' });
  const view = html(result);
  expect(view).toContain('9780156012195');
  expect(view).toContain('Édition originale');
  expect(view).toContain('lang="fr"');
  expect(view).toContain('https://catalogue.example.test/books/prince');
  expect(view).toContain(m.context_global());
  expect(view).toContain('/sources');
  expect(view).toContain('/changes');
  expect(view).not.toContain('/changes?revision=');
  expect(view).toContain('candidateField=schema%3Aisbn');
  expect(view).not.toContain('UNSELECTED PRIVATE ALTERNATIVE');
  expect(JSON.stringify(result)).not.toContain('PRIVATE SOURCE');
  expect(JSON.stringify(result)).not.toContain('head');
  expect(fixture.calls.every((call) => call.method === 'GET')).toBe(true);
  expect(fixture.calls.filter((call) => call.path.endsWith('/candidates'))).toHaveLength(1);
  expect(fixture.calls.every((call) => call.authorization === 'Bearer value-viewer')).toBe(true);

  const paged = valueExplanationFixture('paged');
  const first = await paged.transport();
  expect(first.kind === 'ready' && first.page.competition).toEqual({ kind: 'not-returned', next: valueCursor });
  expect(html(first)).toContain('9780156012195');
  expect(paged.calls.filter((call) => call.path.endsWith('/candidates'))).toHaveLength(1);
  const middle = await paged.transport(valueCursor, first.kind === 'ready' ? first.session : undefined);
  expect(middle.kind === 'ready' && middle.page.competition).toEqual({ kind: 'not-returned', next: valueLastCursor });
  expect(paged.calls.at(-1)).toMatchObject({ cursor: valueCursor, session: 'value-session' });
  const last = await paged.transport(valueLastCursor, middle.kind === 'ready' ? middle.session : undefined);
  expect(last.kind === 'ready' && last.page.competition?.kind).toBe('returned');
  expect(paged.calls.filter((call) => call.path.endsWith('/candidates'))).toHaveLength(3);

  for (const scenario of ['review-denied', 'review-error'] as const) {
    const denied = await valueExplanationFixture(scenario).transport();
    expect(denied.kind === 'ready' && denied.page.statement?.id).toBe(fixture.selected.id);
    expect(html(denied)).toContain(
      scenario === 'review-denied' ? m.value_metadata_denied() : m.value_metadata_unavailable(),
    );
  }
});

test('only an exact current disclosure can return from Sources to the reviewed value', async () => {
  const fixture = valueExplanationFixture();
  const result = await fixture.transport();
  if (result.kind !== 'ready') throw new Error('Expected selected value');
  const before = fixture.calls.length;
  const sources = explainSubjectSources(fixture.read, 'en');
  const selected = sources.fields[0]!;
  const fact = selected.facts[0]!;
  const href = await valueEvidenceHref(result.page, 'en');
  if (!href) throw new Error('Expected a scoped Sources link');
  const url = new URL(href, 'https://site.invalid');
  expect(url.pathname).toBe(new URL(sources.sourcesHref, url).pathname);
  expect(url.search).toBe('');
  expect(url.hash).toMatch(/^#field-evidence=schema:isbn~[a-f0-9]{64}$/);
  expect(href).not.toContain(fixture.selected.id);
  const other = { ...fact, statement: '00000000-0000-8000-8000-000000000080' };
  const page = { ...sources, fields: [{ ...selected, facts: [other, fact] }] };
  const match = await resolveValueEvidence(page, 'en', url.hash);
  expect(match?.fact).toBe(fact);
  const back = new URL(match!.href, url);
  expect(back.pathname).toBe(new URL(`${result.page.href}/value`, url).pathname);
  expect(back.searchParams.get('property')).toBe(selected.property);
  expect(back.searchParams.get('statement')).toBe(fixture.selected.id);
  expect(back.searchParams.get('context')).toBe(result.page.context);
  expect(back.hash).toBe('#value-citations');
  const moved = { ...sources, fields: [{ ...selected, facts: [other] }] };
  expect(await resolveValueEvidence(moved, 'en', url.hash)).toBeUndefined();
  expect(await resolveValueEvidence(page, 'ja', url.hash)).toBeUndefined();
  expect(await resolveValueEvidence({ ...page, id: other.statement }, 'en', url.hash)).toBeUndefined();
  expect(await resolveValueEvidence({ ...page, selectedSynopsis: 'matched' }, 'en', url.hash)).toBeUndefined();
  for (const hash of ['', '#subject-sources', `${url.hash}~more`, `${url.hash}&via=https://outside.invalid`])
    expect(await resolveValueEvidence(page, 'en', hash)).toBeUndefined();

  const realm = '00000000-0000-8000-8000-000000000081';
  const context = '00000000-0000-8000-8000-000000000082';
  const scoped = { ...result.page, context };
  expect(await valueEvidenceHref(scoped, 'en')).toBeUndefined();
  const realmUrl = new URL((await valueEvidenceHref(scoped, 'en', realm))!, url);
  expect(realmUrl.searchParams.get('realm')).toBe(realm);
  expect(await resolveValueEvidence(page, 'en', realmUrl.hash)).toBeUndefined();
  const realmPage = {
    ...page,
    realm,
    context: { id: context, population: { kind: 'realm' as const, id: realm, title: 'Readers' } },
  };
  const scopedMatch = await resolveValueEvidence(realmPage, 'en', realmUrl.hash);
  const scopedBack = new URL(scopedMatch!.href, url);
  expect(scopedBack.searchParams.get('realm')).toBe(realm);
  expect(scopedBack.searchParams.get('context')).toBe(context);
  const fallback = { ...realmPage, context: { id: result.page.context, population: { kind: 'global' as const } } };
  expect(await resolveValueEvidence(fallback, 'en', realmUrl.hash)).toBeUndefined();
  expect(fixture.calls).toHaveLength(before);
});

test('a native terms revision cannot masquerade as the origin of a currently selected statement', async () => {
  const fixture = valueExplanationFixture();
  const dto: NativeRevisionDetail = {
    subject: fixture.id,
    revision: { revision: fixture.selected.rezics.revision, kind: 'terms', release: fixture.selected.rezics.release },
    change: { kind: 'terms', fields: [{ field: 'labels', languages: ['en'] }] },
  };
  const calls: Request[] = [];
  const native = createKernelClient('https://native-value.test', {
    fetch: (async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      calls.push(request);
      return Response.json(dto, { headers: { 'rezics-session-token': 'revision-session' } });
    }) as typeof fetch,
  });
  let nativeDetail: Awaited<ReturnType<typeof readSubjectRevisionDetail>> | undefined;
  const result = await readValueExplanation(fixture.client, fixture.address, {
    authorization: 'Bearer value-viewer',
    detail: async (_client, input) => {
      nativeDetail = await readSubjectRevisionDetail(native, input);
      return nativeDetail;
    },
  });
  expect(nativeDetail?.kind === 'ready' && nativeDetail.detail.summary).toEqual(dto.change);
  expect(result.kind === 'ready' && result.page.change).toEqual({ kind: 'unavailable' });
  expect(html(result)).toContain('9780156012195');
  expect(html(result)).toContain(m.value_change_unavailable());
  expect(html(result)).not.toContain(m.changes_terms());
  expect(calls).toHaveLength(1);
  expect(new URL(calls[0]!.url).pathname).toBe(`/v1/subjects/${fixture.id}/revisions/2`);
  expect(calls[0]!.headers.get('authorization')).toBe('Bearer value-viewer');
  expect(calls[0]!.headers.get('rezics-session-token')).toBe('value-session');
});

test('current unresolved, concealed, changed and unknown values remain different without private or history fallback', async () => {
  for (const scenario of ['unresolved', 'not-selected', 'somevalue', 'novalue', 'concealed', 'error'] as const) {
    const fixture = valueExplanationFixture(scenario);
    const result = await fixture.transport();
    const view = html(result);
    const message =
      scenario === 'unresolved'
        ? m.context_unresolved()
        : scenario === 'not-selected'
          ? m.value_not_selected()
          : scenario === 'somevalue'
            ? m.subject_value_unknown()
            : scenario === 'novalue'
              ? m.subject_value_none()
              : scenario === 'concealed'
                ? m.value_missing()
                : m.value_error();
    expect(view).toContain(message);
    expect(view).not.toContain('9780156012195');
    if (scenario !== 'somevalue' && scenario !== 'novalue') expect(fixture.calls).toHaveLength(1);
  }
  const fixture = valueExplanationFixture();
  const mismatched = await readValueExplanation(fixture.client, {
    ...fixture.address,
    context: '00000000-0000-8000-8000-000000000099',
  });
  expect(mismatched).toEqual({ kind: 'unavailable' });
  fixture.selected.qualifiers.push({
    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
    value: { type: 'value', content: { amount: '1', unit: '1' } },
  });
  expect(html(await fixture.transport())).toContain(m.value_withheld());
  const revealed = await readValueExplanation(fixture.client, fixture.address, {
    reader: { spoilerLevel: 1, suitability: 'blur' },
  });
  expect(html(revealed)).toContain('9780156012195');
});

test('the recorded change links to the selected proposal revision, never the decision or latest revision', async () => {
  const fixture = valueExplanationFixture('recorded');
  const result = await fixture.transport();
  if (result.kind !== 'ready' || result.page.change?.kind !== 'ready') throw new Error('Expected a recorded change');
  const { page } = result;
  const { detail } = result.page.change;
  if (detail.summary.kind !== 'candidate') throw new Error('Expected the proposal for the selected statement');
  const before = fixture.calls.length;
  const view = html(result);
  expect(view).toContain(`href="${page.href}/changes?revision=2"`);
  expect(view).toContain(m.rwhistref_link({ revision: '2' }));
  expect(view).toContain(`href="${page.href}/changes"`);
  expect(view).not.toContain('/changes?revision=6');
  expect(view).not.toContain('/changes?revision=99');
  expect(fixture.calls.filter((call) => call.path.includes('/revisions/'))).toHaveLength(1);
  for (const mismatch of [
    { ...detail, id: crypto.randomUUID() },
    { ...detail, revision: 99 },
    { ...detail, summary: { ...detail.summary, candidate: crypto.randomUUID() } },
    { ...detail, summary: { ...detail.summary, property: 'schema:name' } },
    { ...detail, summary: { ...detail.summary, context: crypto.randomUUID() } },
    { ...detail, summary: { kind: 'limited' as const } },
  ]) {
    const limited = html({ ...result, page: { ...page, change: { kind: 'ready', detail: mismatch } } });
    expect(limited).not.toContain('/changes?revision=');
    expect(limited).toContain(`href="${page.href}/changes"`);
    if (mismatch.summary.kind === 'limited') expect(limited).toContain(m.changes_limited());
  }
  expect(html({ ...result, page: { ...page, href: `${page.href}?via=private` } })).not.toContain('revision=2');
  expect(fixture.calls).toHaveLength(before);
});

test('documents use only the current authorized representation and the existing renderer; safe details must match the selected origin', async () => {
  const fixture = valueExplanationFixture('document');
  expect(html(await fixture.transport())).toContain(m.candidate_value_unavailable());
  fixture.inlineDocument();
  expect(html(await fixture.transport())).toContain('Authorized original words');
  expect(fixture.calls.some((call) => call.path.includes('/documents/'))).toBe(false);
  const result = await readValueExplanation(fixture.client, fixture.address, {
    detail: async (_client, input) => ({
      kind: 'ready',
      detail: {
        id: input.id,
        revision: input.revision,
        summary: { kind: 'candidate', candidate: fixture.selected.id, property: fixture.property },
      },
    }),
  });
  expect(html(result)).toContain(m.changes_proposal_detail());
  const unrelated = await readValueExplanation(fixture.client, fixture.address, {
    detail: async (_client, input) => ({
      kind: 'ready',
      detail: { id: input.id, revision: 99, summary: { kind: 'limited' } },
    }),
  });
  expect(unrelated.kind === 'ready' && unrelated.page.change).toEqual({ kind: 'unavailable' });
  const revoked = await readValueExplanation(fixture.client, fixture.address, {
    detail: async () => ({ kind: 'denied', scope: 'subject' }),
  });
  expect(revoked).toEqual({ kind: 'denied' });
  expect(html(revoked)).not.toContain('Authorized original words');
});

test('Realm inspection reacquires the exact selection and emits no other candidate or Global controls', async () => {
  const { readRealmValue } = await import('../src/features/catalogue/value-explanation-realm');
  const { valueRequest } = await import('../src/features/catalogue/value-explanation');
  const { candidateContext } = await import('../src/features/catalogue/candidate-context');
  const { defaultReader } = await import('../src/subject/reader');
  const {
    identifierVisitExample,
    identifierExampleAddress,
    identifierExampleRealm: realm,
    identifierExampleContext: context,
  } = await import('../src/stories/catalogue/files-and-evidence/identifier-current-visit-examples');
  const { page, read } = identifierVisitExample();
  const address = { id: read.subject.id, ...identifierExampleAddress, context, realm, locale: 'en', expectedReader: null };
  for (const extra of [{ context: candidateContext }, { context: undefined }, { cursor: 'other' }, { session: 'other' }])
    expect(() => valueRequest({ ...address, ...extra })).toThrow();
  const payload = { ...page, catalogue: undefined };
  let response: unknown = payload;
  let status = 200;
  const calls: unknown[] = [];
  const client = createKernelClient('https://example.invalid', {
    fetch: (async (input, init) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      const body = (await request.json()) as { target: unknown };
      calls.push([request.method, new URL(request.url).pathname, body.target, request.headers.has('authorization')]);
      return Response.json(response, { status });
    }) as typeof fetch,
  });
  const visit = () => readRealmValue(client, address, undefined, Promise.resolve(defaultReader), new AbortController().signal);
  const first = await visit();
  if (first.kind !== 'ready') throw new Error('The selected citation is missing');
  expect(first.page.statement?.id).toBe(address.statement);
  expect(first.page.context).toBe(context);
  expect(first.page.realm).toBe(realm);
  expect(html(first)).toContain(m.subject_context_selected({ title: 'Example Realm' }));
  expect(first.page.publicFactHref).toBeUndefined();
  expect(first.page.reviewHref).toBeUndefined();
  expect(first.page.competition).toBeUndefined();
  expect(first.page.change).toBeUndefined();
  expect(html(first)).toContain(`/sources?realm=${realm}`);
  expect(html(first)).not.toContain('/changes');
  expect(JSON.stringify(first)).not.toContain('https://catalogue.example/second');
  const member = await readRealmValue(
    client,
    { ...address, expectedReader: '00000000-0000-4000-8000-00000000d243' },
    'Bearer example',
    Promise.resolve(defaultReader),
    new AbortController().signal,
  );
  expect(member).toEqual(first);
  const requested = ['POST', '/v1/pages:read', { subject: address.id, realm }];
  expect(calls).toEqual([[...requested, false], [...requested, true]]);

  for (const change of [
    { id: context, population: { kind: 'global' } },
    { id: context, population: { kind: 'realm', id: address.id, title: 'Other' } },
    { id: address.id, population: { kind: 'realm', id: realm, title: 'Changed' } },
  ]) {
    response = { ...payload, context: change };
    expect(await visit()).toEqual({ kind: 'unavailable' });
  }
  response = payload;
  read.subject.context = address.id;
  expect(await visit()).toEqual({ kind: 'unavailable' });
  read.subject.context = context;
  const statements = read.subject.statements[address.property]!;
  statements[1]!.rank = 'preferred';
  const changed = await visit();
  expect(changed).toMatchObject({ kind: 'ready', page: { absence: 'not-selected' } });
  expect(JSON.stringify(changed)).not.toContain('catalogue.example');
  statements.length = 0;
  expect(await visit()).toMatchObject({ kind: 'ready', page: { absence: 'not-selected' } });
  status = 403;
  response = { code: 'permission_denied' };
  expect(await visit()).toEqual({ kind: 'denied' });
  status = 404;
  expect(await visit()).toEqual({ kind: 'missing' });
  expect(calls).toHaveLength(10);
  expect(calls.slice(2).every((call) => JSON.stringify(call) === JSON.stringify([...requested, false]))).toBe(true);
});
