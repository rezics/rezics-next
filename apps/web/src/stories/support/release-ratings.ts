import type { SubjectRead } from '@rezics/client';
import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { bookShowcasePage, narrationQuestion, prepareBookShowcase } from '../../kernel/fake/book-showcase';
import { gameShowcasePage, prepareGameShowcase } from '../../kernel/fake/game-showcase';
import { letterReleases } from '../../kernel/fixtures/game-showcase';
import { prepareSoftwareShowcase, softwareShowcasePage } from '../../kernel/fake/software-showcase';
import { book, bookEditions, bookId, bookRealm } from '../../kernel/fixtures/book-showcase';
import { getLocale } from '../../paraglide/runtime.js';
import { votePairKey } from '../../ratings/own-votes/inventory';
import { reviewMembership } from './review-membership';

const common = { ...narrationQuestion, grain: 'release' as const };
export const editions = {
  label: book.label + ' — English translation',
  targets: [bookEditions[2]!.id, bookEditions[3]!.id],
  distinctions: ['9784991000027', '9784991000034'],
  question: {
    ...common,
    id: bookId(9702),
    label: 'How accurate is this translation?',
    meaning: 'Rate the wording of the translation printed in this edition.',
  },
};
export const releases = {
  label: 'Fieldnotes Desktop',
  targets: [bookId(9720), bookId(9721)],
  distinctions: ['2.4.0', '2.3.1'],
  question: {
    ...common,
    id: bookId(9703),
    label: 'How reliable is this release?',
    meaning: 'Consider unexpected shutdowns while using this version.',
  },
};
export const gameReleases = {
  label: letterReleases[0]!.labels.en!,
  targets: [letterReleases[0]!.id, letterReleases[2]!.id],
  distinctions: ['1.0', '1.2'],
  question: releases.question,
};
export const realmName = 'Tide Archive';
const next = 'versions+/=';
type Answer = { units: number; audience: 'private' | 'public'; revision: number; at: string };
const refused = (status: number, code: string) => Response.json({ code }, { status });

/** A filtered continuation cannot be reused after changing the question prefix. */
export function releaseQuestionsPage(
  params: URLSearchParams,
  questions: readonly (typeof editions.question)[],
  continuation?: string,
) {
  const prefix = (params.get('prefix') ?? '').normalize('NFKC').toLowerCase();
  const cursor = params.get('cursor');
  if (params.get('grain') !== 'release') return refused(400, 'invalid_request');
  if (cursor && (prefix || cursor !== continuation)) return refused(400, 'invalid_cursor');
  if (continuation && !cursor && !prefix) return Response.json({ ratingQuestions: [], next: continuation });
  const matches = questions.filter(({ label }) => label.normalize('NFKC').toLowerCase().startsWith(prefix));
  return Response.json({ ratingQuestions: matches, next: null });
}

export function prepareReleaseRatings(pair: typeof editions, interrupt = false) {
  const teardown =
    pair === editions
      ? prepareBookShowcase()
      : pair === gameReleases
        ? prepareGameShowcase('rich', 'show')
        : prepareSoftwareShowcase({ suitability: 'show' });
  const { targets, label } = pair;
  const questions = [
    { ...editions.question, id: bookId(9704), meaning: 'Rate the accuracy of the translator’s notes on place names.' },
    editions.question,
    releases.question,
  ];
  const pages = targets.map((id, index) => {
    const page =
      pair === editions
        ? structuredClone(bookShowcasePage(id, 'overview', { locale: getLocale(), member: true }))
        : pair === gameReleases
          ? structuredClone(gameShowcasePage(id, 'overview', { locale: getLocale(), member: true }))
          : softwareShowcasePage(
              { id, label, version: pair.distinctions[index]!, date: index ? '2026-08-07' : '2026-11-19' },
              getLocale(),
            );
    const read = Object.values(page.reads)
      .map((row) => row.body as SubjectRead | null)
      .find((row) => row?.subject?.id === id)!;
    read.subject.labels = { en: label };
    read.summary!.label = { language: 'en', value: label };
    return { page, read };
  });
  const votes = new Map<string, Answer>();
  const clearedRevisions = new Map<string, number>();
  let lost: { key: string; id: string; body: string } | undefined;
  const previous = globalThis.fetch;
  const recorded = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return previous(input, init);
    if (pathname === '/v1/pages:read') {
      const { target } = (await request.clone().json()) as { target?: { subject: string; view: string } };
      const found = pages.find(({ page }) => page.subject === target?.subject);
      if (found && (!target?.view || target.view === 'overview')) return Response.json(found.page);
    }
    if (pathname === '/v1/me/realms')
      return Response.json({ items: [reviewMembership(bookRealm, realmName)], next: null });
    if (pathname === '/v1/realms/' + bookRealm)
      return Response.json({ realm: { realmId: bookRealm, title: realmName, state: 'active' } });
    if (pathname === '/v1/rating-questions' && searchParams.get('realm') === bookRealm)
      return releaseQuestionsPage(searchParams, questions, interrupt ? next : undefined);
    const selected = questions.find((row) => pathname === '/v1/rating-questions/' + row.id);
    if (selected) return Response.json(selected);
    const [, , , id, segment, q, action] = pathname.split('/');
    if (id && pathname.startsWith('/v1/subjects/')) {
      const found = pages.find(({ page }) => page.subject === id);
      if (found && !segment) return Response.json(found.read);
      if (segment === 'ratings' && found && !q && searchParams.get('population') === bookRealm) {
        return Response.json({
          subject: id,
          question: searchParams.get('question'),
          figures: [{ population: bookRealm, count: 0, freshness: { asOf: null, updating: false } }],
        });
      }
      const question = questions.find((row) => row.id === q);
      if (segment === 'ratings' && action === 'vote' && (request.method !== 'GET' || question)) {
        if (!request.headers.has('authorization') || !found || !question || request.headers.has('x-rating-observation'))
          return refused(403, 'forbidden');
        const address = votePairKey({ targetId: id, questionId: question.id });
        const before = votes.get(address);
        if (request.method === 'GET') return before ? Response.json(before) : refused(404, 'not_found');
        const key = request.headers.get('idempotency-key');
        if (!key) return refused(400, 'invalid_request');
        if (request.method === 'DELETE') {
          if (!before || searchParams.get('expectedRevision') !== String(before.revision))
            return refused(409, 'vote_review_stale');
          clearedRevisions.set(address, before.revision + 1);
          votes.delete(address);
          return new Response(null, { status: 204 });
        }
        const body = await request.text();
        if (lost?.key === key)
          return lost.id === address && body === lost.body ? Response.json(before) : refused(422, 'invalid_request');
        const { units, expectedRevision, audience } = JSON.parse(body);
        if (expectedRevision !== (before?.revision ?? null)) return refused(409, 'vote_review_stale');
        const saved = {
          units,
          audience: audience ?? before?.audience ?? 'private',
          revision: (before?.revision ?? clearedRevisions.get(address) ?? 0) + 1,
          at: '2026-11-10T12:00:00.000Z',
        };
        votes.set(address, saved);
        if (interrupt && !lost) {
          lost = { key, body, id: address };
          return refused(503, 'dependency_unavailable');
        }
        return Response.json(saved);
      }
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = recorded;
  return () => {
    if (globalThis.fetch === recorded) globalThis.fetch = previous;
    teardown();
  };
}
