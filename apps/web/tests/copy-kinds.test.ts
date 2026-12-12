import { describe, expect, test } from 'bun:test';
import { libraryChoices, libraryCopyKindLabel, libraryCopyStatusLabel } from '../src/library/profiles';
import type { Release } from '../src/subject/definitions';
import { writeFailure } from '../src/library/copies-read';

const release = {
  types: { 'schema:Book': { library: { profileId: 'book-profile' } } },
  libraryProfiles: {
    'book-profile': {
      copies: {
        kinds: [
          {
            id: 'print',
            labels: { en: 'Print' },
            statuses: [
              { id: 'shelf', labels: { en: 'On shelf' } },
              { id: 'loan', labels: { en: 'On loan' } },
            ],
          },
          { id: 'digital', labels: { en: 'Digital' }, statuses: [{ id: 'available', labels: { en: 'Available' } }] },
        ],
      },
    },
    'legacy-fixed-v1': {
      copies: {
        kinds: [{ id: 'legacy', labels: { en: 'Legacy' }, statuses: [{ id: 'owned', labels: { en: 'Owned' } }] }],
      },
    },
  },
} as unknown as Release;

describe('profile copy declarations', () => {
  test('keeps kind and status choices in declared order and scopes statuses to each kind', () => {
    expect(libraryChoices(release, 'schema:Book')?.copyKinds).toEqual([
      { id: 'print', statuses: ['shelf', 'loan'] },
      { id: 'digital', statuses: ['available'] },
    ]);
    expect(libraryCopyStatusLabel(release, 'schema:Book', 'digital', 'loan', 'en')).toBeUndefined();
  });

  test('names current and legacy kinds, while unknown IDs remain unnamed for neutral fallback', () => {
    expect(libraryCopyKindLabel(release, 'schema:Book', 'print', 'en')?.text).toBe('Print');
    expect(libraryCopyStatusLabel(release, 'schema:Book', 'legacy', 'owned', 'en')?.text).toBe('Owned');
    expect(libraryCopyStatusLabel(release, 'schema:Book', 'print', 'unknown', 'en')).toBeUndefined();
  });

  test('keeps unsupported profile writes distinct from invalid input', () => {
    expect(writeFailure(422, { value: { code: 'unsupported_library_profile' } })).toEqual({
      ok: false,
      reason: 'unsupported',
    });
    expect(writeFailure(422, { value: { code: 'invalid' } })).toEqual({ ok: false, reason: 'invalid' });
  });

  test('a missing profile has no copy choices', () => {
    expect(libraryChoices(release, 'schema:Unknown')?.copyKinds).toBeUndefined();
  });
});

import { mock, afterAll } from 'bun:test';
import { dirname } from 'node:path';
import { m } from '../src/paraglide/messages.js';
import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import { createFakeKernelFetch } from '../src/kernel/fake';
import fixtures from '../src/kernel/fixtures.json';
import { loadCopiesPage, removeCopy, saveCopy } from '../src/library/copies-read';
import { csrfTokenFromRequest } from '../src/session/csrf';

const routerExports = { ...(await import('@tanstack/react-router')) };
mock.module('../src/library/copies-actions', () => ({
  createCopy() {},
  updateCopy() {},
  deleteCopy() {},
  readCopySubject() {},
  readCopyDetail() {},
  undoCopy() {},
}));
mock.module('../src/threads/composer', () => ({ csrfHeaders: () => ({}) }));
mock.module('../src/kernel/exposure', () => ({
  Exposure: ({ children }: { children: ReactNode }) => createElement(Fragment, null, children),
}));
mock.module('@tanstack/react-router', () => ({
  ...routerExports,
  Link: ({ children }: { children: ReactNode }) => createElement('a', null, children),
  notFound: () => new Error('not found'),
}));
const views = await import('../src/library/copies-page');
const profiles = await import('../src/library/copies-profiles');
const actions = await import('../src/library/copies-form-action');
const fakeModule = await import('../src/kernel/fake/copies-kinds');
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window();
afterAll(async () => {
  mock.restore();
  fakeModule.resetCopyProfileScenario();
  await window.happyDOM.close();
});
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const key = '10203040-5060-4070-8090-102030405060';
const request = () =>
  new Request('https://site.test/en/library/copies', { headers: { authorization: 'Bearer owner' } });
const fields = { location: null, source: null, acquiredOn: null, disposedOn: null, note: null };
const copy = (kind: string | null = 'print', status = 'shelf') => ({
  id: 'copy-1',
  kind,
  status,
  revision: 1,
  ...fields,
  subject: { id: subjectId, type: 'schema:Book', types: ['schema:Book'], label: 'A book', cover: null },
  idempotencyKey: key,
});
const markup = (component: Parameters<typeof createElement>[0], props: object) =>
  renderToStaticMarkup(createElement(component, props));
const resolved = () => profiles.resolveCopyProfile(release, 'schema:Book', 'en');
const page = (profile = resolved()) => ({
  signedIn: true,
  subjectId,
  copies: [copy()],
  next: null,
  addKey: key,
  profile,
  sendKind: true,
});

function transport(refusal = false) {
  const calls: { method: string; body: unknown }[] = [];
  fakeModule.setCopyProfileScenario({ copies: [copy()], refusal });
  const fake = createFakeKernelFetch(fixtures as unknown as Parameters<typeof createFakeKernelFetch>[0]);
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const req = new Request(input, init);
      calls.push({
        method: req.method,
        body: req.method === 'GET' || req.method === 'DELETE' ? null : await req.clone().json(),
      });
      return fake(input, init);
    }) as typeof fetch,
  });
  return { client, calls };
}
function posted(kind: string, changes: Record<string, string> = {}) {
  const profile = resolved();
  profile.kinds.find((choice) => choice.id === 'print')!.condition = 'physical-v1';
  const host: HTMLElement = window.document.createElement('main');
  host.innerHTML = markup(views.CopiesFallback, { page: page(profile), csrfToken: 'token' });
  const form = [...host.querySelectorAll('form')].find(
    (candidate) => candidate.querySelector<HTMLInputElement>('[name="kind"]')?.value === kind,
  )!;
  const body = new URLSearchParams();
  for (const [name, value] of new window.FormData(form)) body.set(name, String(value));
  for (const [name, value] of Object.entries(changes)) body.set(name, value);
  return new Request('https://site.test/en/library/copies', {
    method: 'POST',
    headers: { authorization: 'Bearer owner', origin: 'https://site.test' },
    body,
  });
}

test('a missing or empty create profile leaves existing copies listed and deletable', async () => {
  for (const profile of [profiles.resolveCopyProfile(release, 'missing', 'en'), { kinds: [] }]) {
    const html = markup(views.CopiesPage, { page: page(profile) });
    expect(html).toContain('A book');
    expect(html).not.toContain(m.library_copy_add());
    expect(html).toContain(m.library_copy_unsupported());
  }
  const { client, calls } = transport();
  expect(await removeCopy(client, request(), {}, { id: 'copy-1', revision: 1, idempotencyKey: key })).toEqual({
    ok: true,
  });
  expect(calls.map((call) => call.method)).toEqual(['DELETE']);
});

test('a status update never sends the immutable kind even if the caller supplies one', async () => {
  const { client, calls } = transport();
  expect(
    (
      await saveCopy(
        client,
        request(),
        {},
        { id: 'copy-1', revision: 1, idempotencyKey: key, kind: 'digital', status: 'loan', ...fields },
      )
    ).ok,
  ).toBe(true);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.body).not.toHaveProperty('kind');
  expect(calls[0]?.body).toMatchObject({ revision: 1, status: 'loan' });
});

test('unknown status and null kind survive the read without receiving a current label', async () => {
  const { client } = transport();
  fakeModule.setCopyProfileScenario({
    copies: [copy('print', 'unknown-status'), { ...copy(null, 'unknown-status'), id: 'copy-2' }],
  });
  const data = await loadCopiesPage(client, request(), {}, {});
  expect(data.copies).toHaveLength(2);
  for (const item of data.copies) {
    expect(item.status).toBe('unknown-status');
    expect(item.statusLabel).toBeUndefined();
  }
  expect(data.copies.find((item) => item.id === 'copy-2')?.kind).toBeNull();
});

test('a 422 unsupported profile response is shown by the page without retrying or changing copies', async () => {
  const { client, calls } = transport(true);
  const before = page();
  const result = await actions.postCopyForm(client, posted('print'), {});
  expect(result).toEqual({ ok: false, reason: 'unsupported' });
  expect(calls).toHaveLength(1);
  const html = markup(views.CopiesPage, { page: before, failure: result.ok ? undefined : result.reason });
  expect(html).toContain(m.library_copy_unsupported());
  expect(html).toContain('A book');
  expect(before.copies).toHaveLength(1);
});

test('the fallback action forwards the digital pair and accepts form CSRF only on eligible routes', async () => {
  const { client, calls } = transport();
  const req = posted('digital');
  expect(await csrfTokenFromRequest(req.clone())).toBe('token');
  expect((await actions.postCopyForm(client, req, {})).ok).toBe(true);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.body).toMatchObject({ kind: 'digital', status: 'available' });
  const unrelated = new Request('https://site.test/en/orders', {
    method: 'POST',
    body: new URLSearchParams({ csrf_token: 'token' }),
  });
  expect(await csrfTokenFromRequest(unrelated)).toBeNull();
});

test('ordinary Copy forms omit unchanged condition fields and preserve explicit unknown and clear independently', async () => {
  const omitted = transport();
  expect((await actions.postCopyForm(omitted.client, posted('print'), {})).ok).toBe(true);
  expect(omitted.calls).toHaveLength(1);
  expect(omitted.calls[0]!.body).not.toHaveProperty('mediaCondition');
  expect(omitted.calls[0]!.body).not.toHaveProperty('packagingCondition');

  expect(omitted.calls[0]!.body).toMatchObject({ subjectId, kind: 'print', status: 'shelf' });
  const edited = transport();
  const update = posted('print', {
    intent: 'update',
    id: 'copy-1',
    revision: '1',
    mediaCondition: 'unknown',
    packagingCondition: '__clear__',
  });
  expect((await actions.postCopyForm(edited.client, update, {})).ok).toBe(true);
  expect(edited.calls).toHaveLength(1);
  expect(edited.calls[0]!.body).toMatchObject({ mediaCondition: 'unknown', packagingCondition: null });
});
