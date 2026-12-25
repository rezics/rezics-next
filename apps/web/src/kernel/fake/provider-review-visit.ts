import { bookEditors } from './provider-review-context';
import type { FakeRoute } from '../fake-modules';
import accounts from '../recorded/accounts.json';
import { candidateContext } from '../../features/catalogue/candidate-context';
import { storyAccountId } from './identities';
import { candidateFixture } from './subject-candidates';

const editorial = bookEditors();
const editorialPath = '/v1/contexts/' + editorial.id + '/lifecycle';
export const providerReviewer = accounts.accounts[0]!.id;
function recordedVisit(interrupt: boolean) {
  const native = candidateFixture();
  const date = native.publicRead.subject.statements[native.property]![0]!;
  date.references = [
    {
      hash: 'catalogue',
      parts: [
        {
          property: { id: 'schema:url', data_type: 'url' },
          value: { type: 'value', content: 'https://catalogue.example.org/editions/new-york/1943' },
        },
      ],
    },
  ];
  return { native, interrupt, decisionMade: false };
}

let active: ReturnType<typeof recordedVisit> | undefined;
export function prepareProviderReview(interrupt = false) {
  const visit = recordedVisit(interrupt);
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

// The queue and exact-candidate editor share one recorded decision head and independent selection.
const story: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const visit = active;
  if (!visit || storyAccountId() !== providerReviewer) return;
  const { native } = visit;
  const { pathname, searchParams } = new URL(request.url);
  const subject = '/v1/subjects/' + native.id;
  const publicRead = pathname === subject && !request.headers.has('authorization');
  if (!publicRead && request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
  if (pathname === '/v1/contexts') {
    const query = searchParams.get('query')?.toLowerCase() ?? '';
    const matches = Object.values(editorial.labels).some((label) => label.toLowerCase().includes(query));
    return { status: 200, contexts: matches ? [editorial] : [], next: null };
  }
  if (pathname === editorialPath) return { status: 200, context: editorial };
  if (pathname === '/v1/contexts/' + candidateContext + '/lifecycle') {
    return {
      status: 200,
      context: {
        id: candidateContext,
        kind: 'global',
        labels: { en: 'Global' },
        state: 'active',
        deletedAt: null,
        purgeAfter: null,
      },
    };
  }
  if (pathname === '/v1/review-candidates') {
    const { candidate } = native;
    const scope = searchParams.get('context') === candidateContext && searchParams.get('source') === 'wikidata';
    const matches =
      searchParams.get('status') === 'accepted_unselected'
        ? candidate.decision === 'accepted' && !candidate.rank
        : candidate.decision === null;
    return {
      status: 200,
      headers: { 'rezics-session-token': 'candidate-session' },
      candidates: scope && matches ? [{ subject: native.id, candidate, adoption: { mode: 'replace', head: 1 } }] : [],
      next: null,
      freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
    };
  }
  if (pathname === '/v1/viewerActions') {
    const { resources } = (await request.clone().json()) as { resources: { type: string; id: string }[] };
    if (
      !resources?.length ||
      !resources.every(
        ({ type, id }) =>
          (type === 'semantic.context' && id === candidateContext) || (type === 'semantic.subject' && id === native.id),
      )
    )
      return;
  } else if (!(pathname === subject || pathname === subject + ':adopt' || pathname.startsWith(subject + '/candidates')))
    return;
  if (searchParams.has('context') && searchParams.get('context') !== candidateContext) return;
  if (pathname === subject && !publicRead && visit.decisionMade && visit.interrupt) {
    visit.interrupt = false;
    return { status: 503, code: 'unavailable' };
  }
  if (active !== visit) return;
  const response = await native.fetcher(request);
  if (request.method === 'POST' && pathname.startsWith(subject + '/candidates/') && response.ok)
    visit.decisionMade = true;
  return { status: response.status, headers: Object.fromEntries(response.headers), ...(await response.json()) };
};

export const routes: FakeRoute[] = [
  { method: 'GET', path: '/v1/contexts', story },
  { method: 'GET', path: editorialPath, story },
  { method: 'GET', path: '/v1/contexts/' + candidateContext + '/lifecycle', story },
  { method: 'GET', path: '/v1/review-candidates', story },
  { method: 'GET', path: /^\/v1\/subjects\/[0-9a-f-]+(?:\/candidates)?$/, story },
  { method: 'POST', path: /^\/v1\/subjects\/[0-9a-f-]+(?:\/candidates\/[0-9a-f-]+:(?:accept|reject)|:adopt)$/, story },
  { method: 'POST', path: '/v1/viewerActions', story },
];
