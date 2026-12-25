import { candidateContext } from '../../features/catalogue/candidate-context';
import type { FakeRoute } from '../fake-modules';
import { bookEditions } from '../fixtures/book-showcase';
import accounts from '../recorded/accounts.json';
import { prepareBookShowcase } from './book-showcase';
import { identifiersProfileFixture } from './catalogue-identifiers-profile';
import { storyAccountId } from './identities';

export const inspectedEdition = bookEditions[2]!;
export const editionContributor = accounts.accounts[0]!.id;
let visit: ReturnType<typeof identifiersProfileFixture> | undefined;

export function prepareEditionCorrection() {
  const release = prepareBookShowcase();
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
export const routes: FakeRoute[] = [
  { method: 'POST', path: '/v1/viewerActions', story },
  { method: 'POST', path: candidates, story },
  { method: 'GET', path: candidates, story },
];
