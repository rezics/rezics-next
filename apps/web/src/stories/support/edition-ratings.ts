import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { bookContext, bookId, bookRealm } from '../../kernel/fixtures/book-showcase';
import recordedRealm from '../../kernel/recorded/realm.json';
import { editions, realmName, releaseQuestionsPage } from './release-ratings';
import { editionReviewRead } from './edition-reviews';
import { reviewMembership } from './review-membership';

const realm = {
  ...recordedRealm.realm,
  realmId: bookRealm,
  contextId: bookContext,
  title: realmName,
  address: 'tide-archive',
  summary: realmName,
};
const wording = { ...editions.question, canonicalLabel: editions.question.label, labelRevision: 1 };
export const notes = {
  ...wording,
  id: bookId(9704),
  meaning: 'Rate the accuracy of the translator’s notes on place names.',
};
const freshness = { asOf: '2026-11-12T12:01:00.000Z', updating: false };
const below = { count: 4, remaining: 1, freshness: { ...freshness, asOf: '2026-11-12T13:01:00.000Z' } };

export function editionFigures(pagedSources = false) {
  const reads: string[] = [];
  let state: 'ready' | 'interrupted' | 'withdrawn' | 'retired' = 'ready';
  const previous = globalThis.fetch;
  const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if ((init?.method ?? (input instanceof Request ? input.method : 'GET')) !== 'GET') return previous(input, init);
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return previous(input, init);
    const member = request.headers.has('authorization');
    const reviews = editionReviewRead(pathname, searchParams, member, () => previous(input, init));
    if (reviews) return reviews;
    for (const item of [wording, notes])
      if (pathname === '/v1/rating-questions/' + item.id)
        return member && (state !== 'retired' || item !== wording)
          ? Response.json(item)
          : Response.json({ code: 'not_found' }, { status: 404 });
    if (pathname === '/v1/me/realms' && pagedSources) {
      const page = Number(searchParams.get('cursor') ?? 1);
      if (!Number.isInteger(page) || page < 1 || page > 500) return new Response(null, { status: 400 });
      const items = Array.from({ length: 20 }, (_, index) => {
        const number = (page - 1) * 20 + index + 1;
        return number === 10_000
          ? reviewMembership(bookRealm, realmName)
          : reviewMembership(bookId(30_000 + number), 'Translation circle ' + number);
      });
      return Response.json({ items, next: page < 500 ? String(page + 1) : null });
    }
    if (pathname === '/v1/me/realms')
      return Response.json({ items: [reviewMembership(bookRealm, realmName)], next: null });
    if (member && pathname === '/v1/realmAddresses/' + realm.address) return Response.json({ realmId: bookRealm });
    if (member && pathname === '/v1/realms/' + bookRealm + '/members/me')
      return Response.json({ state: 'member', since: realm.createdAt });
    if (member && pathname === '/v1/realms/' + bookRealm + '/participation') return new Response(null, { status: 204 });
    if (pathname === '/v1/realms/' + bookRealm) return Response.json({ realm });
    if (pathname === '/v1/rating-questions' && searchParams.get('realm') === bookRealm) {
      // A lifecycle change invalidates the previously issued continuation, even if history remains readable.
      const cursor = state === 'retired' ? 'current+/=' : 'editions+/=';
      return releaseQuestionsPage(searchParams, state === 'retired' ? [notes] : [wording, notes], cursor);
    }
    const question = searchParams.get('question');
    const subject = /^\/v1\/subjects\/([^/]+)\/ratings$/.exec(pathname)?.[1];
    if (
      !subject ||
      (question !== wording.id && question !== notes.id && !searchParams.getAll('population').includes(bookRealm))
    )
      return previous(input, init);
    if (
      !request.headers.has('authorization') ||
      !editions.targets.includes(subject) ||
      (question !== wording.id && question !== notes.id) ||
      searchParams.getAll('question').length !== 1 ||
      searchParams.getAll('population').join() !== bookRealm
    )
      return Response.json({ code: 'forbidden' }, { status: 403 });
    const first = subject === editions.targets[0];
    reads.push(subject);
    if (question === wording.id && !first && state === 'interrupted') {
      state = 'ready';
      return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    }
    const figure =
      question === wording.id
        ? first
          ? { count: 5, mean: 0, histogram: [5, 0, 0, 0, 0], freshness }
          : state === 'withdrawn' || state === 'retired'
            ? below
            : { count: 5, mean: 3.2, histogram: [0, 0, 0, 4, 1], freshness }
        : first
          ? { count: 0, freshness: { asOf: null, updating: false } }
          : below;
    return Response.json({ subject, question, figures: [{ population: bookRealm, ...figure }] });
  }) as typeof fetch;
  return {
    prepare(interrupt = false) {
      state = interrupt ? 'interrupted' : 'ready';
      reads.length = 0;
      globalThis.fetch = recorded;
      return () => {
        if (globalThis.fetch === recorded) globalThis.fetch = previous;
      };
    },
    reads,
    withdraw: () => {
      state = 'withdrawn';
    },
    retire: () => {
      state = 'retired';
    },
  };
}
