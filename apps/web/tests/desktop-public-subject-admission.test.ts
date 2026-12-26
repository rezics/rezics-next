import { expect, test } from 'bun:test';
import { createKernelClient, SESSION_HEADER, type SubjectRead } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { publicSubjectAdmission, publicSubjectAdmissionPrefix } from '../src/features/pages/public-subject-admission';
import type { SubjectPageData } from '../src/features/pages/page-model';
import recordedPage from '../src/kernel/recorded/subject-page.json';
import recordedSubject from '../src/kernel/recorded/subject.json';

const id = recordedSubject.subject.id;
const otherId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const locale = 'ja';
const prefix = `https://rezics.invalid${publicSubjectAdmissionPrefix}`;
const url = `${prefix}${locale}/${id}`;

function pageFixture(subjectId = id, status = 200) {
  const page = structuredClone(recordedPage) as SubjectPageData;
  const read = structuredClone(recordedSubject) as SubjectRead;
  read.subject.id = subjectId;
  const planned = planReads(platformRegistry, page.document as CompositionDocument, { subject: id }).reads;
  const subject = Object.entries(planned).find(([, read]) => read.kind === 'subject' && read.id === id);
  if (!subject) throw new Error('The recorded page must plan its Subject read');
  page.reads[subject[0]] = { status, body: read };
  return page;
}

function admissionFixture(read: () => Response) {
  const requests: Request[] = [];
  const locales: string[] = [];
  const client = createKernelClient('https://kernel.invalid', {
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return read();
    },
  });
  return {
    requests,
    locales,
    respond: (request = new Request(url, { method: 'HEAD' })) =>
      publicSubjectAdmission(request, (locale) => {
        locales.push(locale);
        return client;
      }),
  };
}

function expectResponse(response: Response, status: number, classified = false) {
  expect(response.status).toBe(status);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('x-rezics-public-subject')).toBe(classified ? id : null);
  expect(response.headers.get('x-rezics-public-locale')).toBe(classified ? locale : null);
  if (status !== 204) expect(response.headers.get('x-rezics-public-title')).toBeNull();
  expect(response.headers.get('location')).toBeNull();
  expect(response.body).toBeNull();
}

test('Desktop pin admission reads the exact Subject again without inheriting caller credentials', async () => {
  let status = 200;
  const fixture = admissionFixture(() =>
    status === 200 ? Response.json(pageFixture()) : Response.json({ code: 'not_found' }, { status }),
  );
  const request = new Request(url, {
    method: 'HEAD',
    headers: {
      authorization: 'Bearer ignored',
      cookie: 'session=ignored',
      [SESSION_HEADER]: 'ignored',
      'if-none-match': '*',
    },
  });
  const admitted = await fixture.respond(request);
  expectResponse(admitted, 204, true);
  expect(admitted.headers.get('x-rezics-public-title')).toBe(encodeURIComponent(recordedSubject.subject.labels.ja));
  status = 404;
  expectResponse(await fixture.respond(request), 404, true);
  expect(fixture.locales).toEqual([locale, locale]);
  expect(fixture.requests).toHaveLength(2);
  for (const outgoing of fixture.requests) {
    expect(new URL(outgoing.url).pathname).toBe('/v1/pages:read');
    expect(outgoing.method).toBe('POST');
    expect(outgoing.redirect).toBe('manual');
    expect(outgoing.headers.get('authorization')).toBeNull();
    expect(outgoing.headers.get('cookie')).toBeNull();
    expect(outgoing.headers.get(SESSION_HEADER)).toBeNull();
    expect(outgoing.headers.get('if-none-match')).toBeNull();
    expect(await outgoing.json()).toEqual({ target: { subject: id }, languages: [locale] });
  }
});

test('Desktop pin admission rejects other methods and malformed or contextual addresses before reading', async () => {
  const fixture = admissionFixture(() => Response.json(pageFixture()));
  const method = await fixture.respond(new Request(url));
  expectResponse(method, 405);
  expect(method.headers.get('allow')).toBe('HEAD');
  for (const address of [
    `${prefix}nn/${id}`,
    `${prefix}${locale}/not-a-subject-id`,
    `${prefix}${locale}/${id.toUpperCase()}`,
    `${url}/different-page`,
    `${url}?realm=${otherId}`,
    `${url}?board=${otherId}`,
  ]) {
    expectResponse(await fixture.respond(new Request(address, { method: 'HEAD' })), 404);
  }
  expect(fixture.locales).toEqual([]);
  expect(fixture.requests).toEqual([]);
});

test('Desktop pin admission settles concealed Subjects and identity redirects without following them', async () => {
  const fixtures = [
    () => Response.json({ code: 'not_found' }, { status: 404 }),
    () => Response.json({ code: 'forbidden' }, { status: 403 }),
    () => Response.json(pageFixture(id, 404)),
    () => Response.json({ redirect: { from: id, to: otherId } }, { status: 308 }),
    () => Response.json({ redirect: { from: id, to: 'public-account' } }, { status: 308 }),
  ];
  for (const read of fixtures) {
    const fixture = admissionFixture(read);
    expectResponse(await fixture.respond(), 404, true);
    expect(fixture.requests).toHaveLength(1);
  }
});

test('Desktop pin admission leaves uncertain, mismatched and non-Global reads unclassified', async () => {
  const realmPage = pageFixture();
  realmPage.context = { id: otherId, population: { kind: 'realm', id: otherId, title: 'Realm' } };
  const fixtures = [
    () => Response.json({ preparing: true }, { status: 202 }),
    () => Response.json({ code: 'dependency_unavailable' }, { status: 503 }),
    () => Response.json(pageFixture(id, 503)),
    () => Response.json(pageFixture(otherId)),
    () => Response.json(realmPage),
    () => {
      throw new TypeError('Network unavailable');
    },
  ];
  for (const read of fixtures) {
    const fixture = admissionFixture(read);
    expectResponse(await fixture.respond(), 503);
    expect(fixture.requests).toHaveLength(1);
  }
});
