import {
  exploreBookPage,
  exploreZoneBook,
  exploreZonePreviewId,
  exploreZoneSubjects,
  readExploreZonePreview,
} from './zone-explore';
import { readStaticEdition } from './zone-static-editions';
import type { KernelRecording } from '../fake.ts';
import type { FakeRoute } from '../fake-modules.ts';
import {
  composedZoneAlicePrivateFake as composedAlice,
  composedZoneCollectionFake as composedCollection,
  composedZoneEditorFake as composedEditor,
  composedZoneEmptyFake as composedEmpty,
  composedZoneMembersFake as composedMembers,
  composedZonePrivateMountFake as composedPrivate,
  composedZoneSparseFake as composedSparse,
  composedZoneWithheldFake as composedWithheld,
  configuredStaticEmptyFake as configuredEmpty,
  configuredStaticZoneGuideFake as configuredStaticGuide,
  configuredStaticZoneHomeFake as configuredStaticHome,
  configuredStaticZonePrivateFake as configuredStaticPrivate,
  staticZoneGuideFake as staticGuide,
  staticZoneHomeFake as staticHome,
  staticZoneOwnerFake as staticOwnerHome,
} from '../../zones/static-fakes';
import recordedSubject from '../recorded/subject.json';
import kokoroPage from '../recorded/zone-subject-page.json';
import littlePrincePage from '../recorded/subject-page.json';
import littlePrincePageZhHans from '../recorded/subject-page-zh-Hans.json';
import subjectReactions from '../recorded/subject-reactions.json';

const zoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const hiddenZoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02';
const withinBudgetZoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e03';
const preparingZoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e04';
const unavailableZoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e05';
const alternateZoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e06';
const recoveringZoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e07';
const revokedZoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e08';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const recordedSubjectId = recordedSubject.subject.id;
const staticZoneId = staticHome.zone.id;
const staticOwnerZoneId = staticOwnerHome.zone.id;
const configuredStaticZoneId = configuredStaticHome.zone.id;
const configuredStaticPrivateZoneId = configuredStaticPrivate.zone.id;
const configuredEmptyZoneId = configuredEmpty.zone.id;
const sourceClosedZoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1e';
const composedZoneId = composedMembers.zone.id;
const composedPrivateZoneId = composedPrivate.zone.id;
const composedSparseZoneId = composedSparse.zone.id;
const composedEmptyZoneId = composedEmpty.zone.id;
const composedCollectionZoneId = composedCollection.zone.id;
const composedWithheldZoneId = composedWithheld.zone.id;
const composedAliceZoneId = composedAlice.zone.id;
const composedEditorZoneId = composedEditor.zone.id;
const recoveringReads = new Map<string, number>();

type ZoneTarget = { route: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function memberPage(subject: unknown, languages: unknown) {
  if (subject === kokoroPage.subject) return kokoroPage;
  if (subject === littlePrincePage.subject)
    return Array.isArray(languages) && languages[0] === 'zh-Hans' ? littlePrincePageZhHans : littlePrincePage;
}

function admittedZoneSubject(home: KernelRecording, subject: string): boolean {
  if (subject === subjectId) return true;
  if (!isRecord(home.reads)) return false;
  return Object.values(home.reads).some((read) => {
    if (!isRecord(read) || !isRecord(read.body)) return false;
    const subjects = read.body.subjects;
    const members = read.body.members;
    return (
      (Array.isArray(subjects) && subjects.some((row) => isRecord(row) && row.id === subject)) ||
      (Array.isArray(members) && members.some((row) => isRecord(row) && row.subjectId === subject))
    );
  });
}

function homeDocument() {
  const title = {
    en: 'Field Notes',
    'zh-Hans': '田野札记',
  };
  const description = {
    en: 'A public page from the native Zone configuration.',
    'zh-Hans': '原生区域页面内容。',
  };
  return {
    root: { props: {} },
    content: [
      { type: 'Heading', props: { id: 'zone-title', level: 1, text: title } },
      { type: 'Text', props: { id: 'zone-intro', text: description } },
      {
        type: 'LinkGrid',
        props: {
          id: 'featured-subject',
          links: [{ href: `/subjects/${subjectId}/kokoro`, label: { en: 'Kokoro', 'zh-Hans': '心' } }],
        },
      },
      {
        type: 'TypeList',
        props: {
          id: 'books',
          title: { en: 'Books', 'zh-Hans': '书籍' },
          types: ['schema:Book'],
          sort: 'name',
          limit: 12,
        },
      },
    ],
  };
}

function typeListReads(id: string, labels: Record<string, string>) {
  return {
    r0: {
      status: 200,
      body: {
        subjects: [{ id, type: 'schema:Book', labels, summary: null }],
        next: null,
      },
    },
  };
}

function guideDocument() {
  return {
    root: {
      props: {
        appearance: { density: 'comfortable', radius: 'lg', surface: 'flat', cover: 'portrait', headingScale: 'md' },
      },
    },
    content: [
      { type: 'Heading', props: { id: 'guide-title', level: 1, text: { en: 'Guide', 'zh-Hans': '指南' } } },
      {
        type: 'Text',
        props: {
          id: 'guide-copy',
          text: { en: 'A second declared static page.', 'zh-Hans': '另一个已配置的静态页面。' },
        },
      },
    ],
  };
}

function zoneResponse(id: string, target: ZoneTarget): KernelRecording {
  const alternate = id === alternateZoneId;
  const route = target.route;
  if (route !== '' && route !== 'guide') return problem(404, { 'cache-control': 'no-store' });
  return {
    status: 200,
    profile: 'sha256:zone-story',
    template: { scope: 'route', key: route },
    document: route === 'guide' ? guideDocument() : homeDocument(),
    reads: route === 'guide' ? {} : typeListReads(subjectId, { en: 'Kokoro', 'zh-Hans': '心' }),
    zone: {
      id,
      revision: '1',
      labels: alternate
        ? { en: 'Open Archive', 'zh-Hans': '开放档案库' }
        : { en: 'Field Notes', 'zh-Hans': '田野札记' },
      visibility: 'public',
      appearance: alternate
        ? { density: 'comfortable', radius: 'lg', surface: 'flat', cover: 'portrait', headingScale: 'md' }
        : { density: 'compact', radius: 'sm', surface: 'cards', cover: 'square', headingScale: 'lg' },
      navigation: [{ route: '' }, { route: 'guide' }],
    },
  };
}

function problem(status: number, headers?: Record<string, string>): KernelRecording {
  return {
    status,
    headers,
    type: `https://rezics.com/problems/${status === 404 ? 'not_found' : 'presentation_not_ready'}`,
    title: status === 404 ? 'Not Found' : 'Service Unavailable',
    code: status === 404 ? 'not_found' : 'presentation_not_ready',
    retryable: status === 503,
    effect_status: 'not_applicable',
    request_id: `zone-${status}`,
  };
}

function sourceClosedProblem(): KernelRecording {
  return {
    status: 403,
    type: 'https://rezics.com/problems/platform_closed',
    title: 'Platform Closed',
    code: 'platform_closed',
    retryable: false,
    effect_status: 'not_applicable',
    request_id: 'zone-source-closed',
  };
}

async function response(request: Request, match: RegExpExecArray | null): Promise<KernelRecording | undefined> {
  const id = match?.[1] ? decodeURIComponent(match[1]) : undefined;
  if (!id) return undefined;
  if (id === sourceClosedZoneId) return sourceClosedProblem();
  if (id === hiddenZoneId) return problem(404, { 'cache-control': 'no-store' });
  if (id === unavailableZoneId) return problem(503, { 'cache-control': 'no-store', 'retry-after': '1' });

  const url = new URL(request.url);
  const cursor = url.searchParams.get('cursor');
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { status: 400, code: 'invalid_request' };
  }
  const target = isRecord(body) ? body.target : undefined;
  if (!isRecord(target)) return { status: 400, code: 'invalid_request' };
  if (typeof target.subject === 'string') {
    if (id === exploreZonePreviewId) {
      const page =
        request.headers.get('authorization') !== 'Bearer suspended' &&
        (await exploreZoneBook(request, body, target.subject));
      return page || problem(404, { 'cache-control': 'no-store' });
    }
    if (target.view !== undefined && target.view !== 'overview' && target.view !== 'details')
      return problem(404, { 'cache-control': 'no-store' });
    const requestedLanguages = isRecord(body) ? body.languages : undefined;
    const home = await response(
      new Request(request.url, {
        method: 'POST',
        headers: request.headers,
        body: JSON.stringify({
          target: { route: '' },
          ...(Array.isArray(requestedLanguages) ? { languages: requestedLanguages } : {}),
        }),
      }),
      match,
    );
    const page = memberPage(target.subject, requestedLanguages);
    if (!page || !home || home.status !== 200 || !('zone' in home) || !admittedZoneSubject(home, target.subject))
      return problem(404, { 'cache-control': 'no-store' });
    return {
      ...page,
      status: 200,
      views: ['overview', 'details'],
      zone: home.zone,
    };
  }
  if (typeof target.route !== 'string') return problem(404, { 'cache-control': 'no-store' });
  const actor = request.headers.get('authorization');
  if (actor === 'Bearer suspended')
    return {
      status: 401,
      type: 'https://rezics.com/problems/invalid_credentials',
      title: 'Unauthorized',
      code: 'invalid_credentials',
      headers: { 'www-authenticate': 'Bearer error="invalid_token"', 'cache-control': 'no-store' },
    };
  if (
    actor === 'Bearer banned' &&
    (id === composedPrivateZoneId || id === composedAliceZoneId || id === staticOwnerZoneId)
  )
    return problem(404, { 'cache-control': 'no-store' });
  if (id === staticOwnerZoneId)
    return request.headers.has('authorization') && target.route === ''
      ? { status: 200, ...staticOwnerHome }
      : problem(404, { 'cache-control': 'no-store' });
  if (id === configuredStaticPrivateZoneId)
    return request.headers.has('authorization') && target.route === ''
      ? { status: 200, ...configuredStaticPrivate }
      : problem(404, { 'cache-control': 'no-store' });
  if (id === exploreZonePreviewId) {
    const language = isRecord(body) && Array.isArray(body.languages) ? body.languages[0] : undefined;
    return readExploreZonePreview(target.route, language, cursor) ?? problem(404, { 'cache-control': 'no-store' });
  }
  const edition = readStaticEdition(id, target.route);
  if (edition !== undefined)
    return edition ? { status: 200, ...edition } : problem(404, { 'cache-control': 'no-store' });
  if (id === staticZoneId) {
    const recording = target.route === '' ? staticHome : target.route === 'guide' ? staticGuide : undefined;
    return recording ? { status: 200, ...recording } : problem(404, { 'cache-control': 'no-store' });
  }
  if (id === configuredStaticZoneId) {
    const recording =
      target.route === '' ? configuredStaticHome : target.route === 'guide' ? configuredStaticGuide : undefined;
    return recording ? { status: 200, ...recording } : problem(404, { 'cache-control': 'no-store' });
  }
  if (id === configuredEmptyZoneId) {
    return target.route === '' ? { status: 200, ...configuredEmpty } : problem(404, { 'cache-control': 'no-store' });
  }
  if (id === composedZoneId) {
    if (target.route !== '') return problem(404, { 'cache-control': 'no-store' });
    if (cursor === 'stale-source') return { status: 409, code: 'stale_cursor' };
    return { status: 200, ...composedMembers };
  }
  if (id === composedPrivateZoneId)
    return (actor === 'Bearer owner' || actor === 'Bearer alice') && target.route === ''
      ? { status: 200, ...composedPrivate }
      : problem(404, { 'cache-control': 'no-store' });
  if (id === composedAliceZoneId)
    return actor === 'Bearer alice' && target.route === ''
      ? { status: 200, ...composedAlice }
      : problem(404, { 'cache-control': 'no-store' });
  if (id === composedEditorZoneId)
    return (actor === 'Bearer editor' || actor === 'Bearer alice' || actor === null) && target.route === ''
      ? { status: 200, ...composedEditor }
      : problem(404, { 'cache-control': 'no-store' });
  if (id === composedWithheldZoneId)
    return target.route === '' ? { status: 200, ...composedWithheld } : problem(404, { 'cache-control': 'no-store' });
  if (id === composedSparseZoneId)
    return target.route === '' ? { status: 200, ...composedSparse } : problem(404, { 'cache-control': 'no-store' });
  if (id === composedEmptyZoneId)
    return target.route === '' ? { status: 200, ...composedEmpty } : problem(404, { 'cache-control': 'no-store' });
  if (id === composedCollectionZoneId)
    return target.route === '' ? { status: 200, ...composedCollection } : problem(404, { 'cache-control': 'no-store' });
  if (id === recoveringZoneId) {
    const count = recoveringReads.get(id) ?? 0;
    recoveringReads.set(id, count + 1);
    if (count === 0) return problem(503, { 'cache-control': 'no-store', 'retry-after': '3' });
    if (cursor !== null) return { status: 400, code: 'invalid_request' };
  }
  if (id === revokedZoneId) {
    const index = cursor === null ? 0 : Number(cursor.replace(/^cursor-/, ''));
    if (index >= 5) return problem(404, { 'cache-control': 'no-store' });
    return {
      status: 202,
      headers: { 'cache-control': 'no-store', 'retry-after': '2' },
      next: `cursor-${index + 1}`,
    };
  }
  const isContinuingZone = id === withinBudgetZoneId || id === preparingZoneId;
  if (isContinuingZone) {
    if (id === withinBudgetZoneId && cursor === 'cursor-2') return zoneResponse(id, target as unknown as ZoneTarget);
    if (id === preparingZoneId && cursor === 'cursor-5') return zoneResponse(id, target as unknown as ZoneTarget);
    const index = cursor === null ? 0 : Number(cursor.replace(/^cursor-/, ''));
    return {
      status: 202,
      headers: { 'cache-control': 'no-store', 'retry-after': '0' },
      next: `cursor-${index + 1}`,
    };
  }
  if (id !== zoneId && id !== alternateZoneId && id !== recoveringZoneId)
    return problem(404, { 'cache-control': 'no-store' });
  return zoneResponse(id, target as unknown as ZoneTarget);
}

async function subjectPageResponse(request: Request): Promise<KernelRecording | undefined> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return undefined;
  }
  if (!isRecord(body) || !isRecord(body.target)) return undefined;
  const target = body.target;
  const page = memberPage(target.subject, body.languages);
  if (!page) return undefined;
  if (target.view !== undefined && target.view !== 'overview' && target.view !== 'details') return undefined;
  return {
    ...page,
    status: 200,
    views: ['overview', 'details'],
  };
}

async function subjectsResponse(request: Request, match: RegExpExecArray | null): Promise<KernelRecording | undefined> {
  const id = match?.[1] ? decodeURIComponent(match[1]) : undefined;
  if (!id) return undefined;
  if (id === exploreZonePreviewId) return exploreZoneSubjects(new URL(request.url).searchParams);
  if (readStaticEdition(id, '') !== undefined) return sourceClosedProblem();
  if (id === hiddenZoneId) return problem(404, { 'cache-control': 'no-store' });
  if (id === unavailableZoneId) return problem(503, { 'cache-control': 'no-store', 'retry-after': '1' });
  if (id === staticOwnerZoneId && !request.headers.has('authorization'))
    return problem(404, { 'cache-control': 'no-store' });
  const listed = id === staticZoneId ? recordedSubjectId : subjectId;
  const labels = id === staticZoneId ? recordedSubject.subject.labels : { en: 'Kokoro', 'zh-Hans': '心' };
  return {
    status: 200,
    subjects: [{ id: listed, type: 'schema:Book', labels, summary: null }],
    next: null,
  };
}

const route: FakeRoute = {
  method: 'POST',
  path: /^\/v1\/zones\/([^/]+):readPage$/,
  story: ({ request, match }) => response(request, match),
  fixture: ({ request, match }) => response(request, match),
};

const subjectPageRoute: FakeRoute = {
  method: 'POST',
  path: '/v1/pages:read',
  story: ({ request }) => subjectPageResponse(request),
  fixture: async ({ request }) => {
    const body: unknown = await request
      .clone()
      .json()
      .catch(() => null);
    return isRecord(body) && isRecord(body.target) ? exploreBookPage(request, body.target.subject) : undefined;
  },
};

const subjectReactionsRoute: FakeRoute = {
  method: 'GET',
  path: /^\/v1\/subjects\/([^/]+)\/reactions$/,
  story: ({ match }) => (match?.[1] === subjectId || match?.[1] === recordedSubjectId ? subjectReactions : undefined),
};

const subjectsRoute: FakeRoute = {
  method: 'GET',
  path: /^\/v1\/zones\/([^/]+)\/subjects$/,
  story: ({ request, match }) => subjectsResponse(request, match),
  fixture: ({ request, match }) => subjectsResponse(request, match),
};

export const routes = [route, subjectsRoute, subjectPageRoute, subjectReactionsRoute];
