import { candidateContext } from '../../features/catalogue/candidate-context';
import type { FakeRoute } from '../fake-modules';
import { bookEditions } from '../fixtures/book-showcase';
import accounts from '../recorded/accounts.json';
import { prepareBookShowcase } from './book-showcase';
import { identifiersProfileFixture, identifiersCandidate } from './catalogue-identifiers-profile';
import { storyAccountId } from './identities';

export const inspectedEdition = bookEditions[2]!;
export const editionContributor = accounts.accounts[0]!.id;
let visit: ReturnType<typeof identifiersProfileFixture> | undefined;

export function prepareEditionCorrection() {
  return prepareCorrection(false);
}
export function prepareIsbnCorrection() {
  return prepareCorrection(true);
}
/** The reviewer's acceptance is already recorded. Global still lists 352 pages. */
export function prepareEditionDecision(reply: string) {
  const release = prepareCorrection(true);
  const original = inspectedEdition.statements['schema:numberOfPages']![0]!;
  const citation = (hash: string, content: string) => ({
    hash,
    parts: [{ property: { id: 'schema:url', data_type: 'url' as const }, value: { type: 'value' as const, content } }],
  });
  const revision = 2;
  const id = identifiersCandidate;
  const digest = inspectedEdition.release;
  visit!.candidates.push({
    id,
    revision,
    release: digest,
    source: null,
    retracted: null,
    retraction: null,
    decision: 'accepted',
    head: 1,
    rank: null,
    statement: {
      ...original,
      id,
      rezics: { release: digest, revision },
      value: { type: 'value', content: { amount: '+356', unit: '1' } },
      references: [
        citation('imprint', 'https://lantern-quay.example/editions/9784991000027/imprint'),
        citation('discussion', reply),
      ],
    },
  });
  return release;
}
function prepareCorrection(compare: boolean) {
  const release = prepareBookShowcase(compare ? 'isbn-comparison' : 'rich');
  const fixture = identifiersProfileFixture('ready', 'en', inspectedEdition);
  visit = fixture;
  return () => {
    if (visit === fixture) visit = undefined;
    release();
  };
}

// The ordinary page still supplies the public record. The contributor can propose and inspect, never adopt.
const candidates = `/v1/subjects/${inspectedEdition.id}/candidates`;
const story: NonNullable<FakeRoute['story']> = async ({ request }) => {
  const current = visit;
  if (
    !current ||
    storyAccountId() !== editionContributor ||
    request.headers.get('authorization') !== 'Bearer recorded-story-token'
  )
    return;
  if (new URL(request.url).pathname === '/v1/viewerActions') {
    const { resources } = (await request.clone().json()) as { resources: { type: string; id: string }[] };
    if (
      resources?.length !== 2 ||
      !resources.some(({ type, id }) => type === 'semantic.subject' && id === inspectedEdition.id) ||
      !resources.some(({ type, id }) => type === 'semantic.context' && id === candidateContext)
    )
      return;
  }
  if (current !== visit) return;
  const response = await current.respond(request);
  return { status: response.status, headers: Object.fromEntries(response.headers), ...(await response.json()) };
};
// Follow the exact statement submitted during this visit. Neither a pending nor an accepted proposal has been selected.
const revisions = `/v1/subjects/${inspectedEdition.id}/revisions`;
const lifecycle = `${candidates}/${identifiersCandidate}/lifecycle`;
const follow: NonNullable<FakeRoute['story']> = ({ request }) => {
  const entry = visit?.candidates.find((item) => item.id === identifiersCandidate);
  if (!entry || storyAccountId() !== editionContributor) return;
  const { pathname, searchParams } = new URL(request.url);
  const subject = inspectedEdition.id;
  const property = entry.statement.property.id;
  const candidate = entry.id;
  const revision = { kind: 'propose', release: entry.release, revision: entry.revision };
  if (pathname === lifecycle) {
    if (!request.headers.has('authorization') || searchParams.get('property') !== property) return;
    return {
      status: 200,
      subject,
      candidate,
      property,
      viewer: 'account',
      state: 'available',
      selected: false,
      actions: { state: 'available', operations: [] },
    };
  }
  const accepted = entry.decision === 'accepted';
  const creation = { kind: 'create', revision: 1, release: entry.release };
  const acceptance = { kind: 'accept', release: entry.release, revision: 3 };
  const decision = accepted ? { head: 1, verdict: 'accept', revision: 3 } : null;
  if (pathname === revisions)
    return {
      status: 200,
      revisions: [
        ...(accepted ? [{ ...acceptance, source: null }] : []),
        { ...revision, source: null },
        { ...creation, source: null },
      ],
      next: null,
    };
  if (accepted && pathname === revisions + '/1')
    return { status: 200, subject, revision: creation, change: { kind: 'record' } };
  const review = accepted && pathname === revisions + '/3';
  if (review || pathname === revisions + '/' + entry.revision)
    return {
      status: 200,
      subject,
      revision: review ? acceptance : revision,
      change: {
        ...(review ? { kind: 'decision', head: 1, verdict: 'accept' } : { kind: 'candidate' }),
        candidate,
        property,
        context: candidateContext,
        reading: { decision, selected: false, rank: null },
      },
    };
};
export const routes: FakeRoute[] = [
  { method: 'GET', path: lifecycle, story: follow },
  { method: 'GET', path: revisions, story: follow },
  { method: 'GET', path: revisions + '/1', story: follow },
  { method: 'GET', path: revisions + '/2', story: follow },
  { method: 'GET', path: revisions + '/3', story: follow },
  { method: 'POST', path: '/v1/viewerActions', story },
  { method: 'POST', path: candidates, story },
  { method: 'GET', path: candidates, story },
];
