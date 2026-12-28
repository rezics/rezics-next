import type { SelectedContext } from '@rezics/composition';
import type { RealmDependencies } from '../community/realm.ts';
import { readPagePublication } from '../community/publication-reads.ts';
import type { SelectedPageEvidence, SelectedPageSnapshot } from './page-contract.ts';
import type { CommunityAmbient } from '../community/index.ts';
import { deadlineClient } from '../access/authenticate.ts';
import { ProblemError } from '../http/problem.ts';
import { accessCheck, type Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readPageContext, publicContextEligibility } from '../semantic/context.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import type { SessionComponent } from '../tokens/session.ts';

type Authority = {
  deps: RealmDependencies & CommunityAmbient;
  actor: Actor;
  deadline: number;
  run<T>(work: () => Promise<T>): Promise<T>;
  record(component: SessionComponent): void;
};
const unavailable = () => new ProblemError('dependency_unavailable', { headers: { 'retry-after': '1' } });

async function contextAuthority(authority: Authority, id: string): Promise<void> {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('not_found');
  const resource = { route, id };
  const check = await accessCheck(
    authority.deps.access,
    authority.actor,
    'context:read',
    { ...resource, eligibility: publicContextEligibility(resource) },
    { pool: authority.deps.pool, deadline: authority.deadline },
  );
  const current = await readPageContext(authority.deps.pool, id, (client) =>
    check(deadlineClient(client, authority.deadline)),
  );
  if (!current) throw new ProblemError('not_found');
  authority.record(current.component);
}

async function observeSelection(authority: Authority, realmId: string, subjectId: string) {
  const result = await readPagePublication(authority.deps, realmId, subjectId, {
    actor: authority.actor,
    deadline: authority.deadline,
  });
  if (result.state === 'concealed') throw new ProblemError('not_found');
  if (result.state === 'changed') return null;
  const { binding, publication } = result;
  if (
    binding.contextId === null ||
    binding.realmId !== realmId ||
    binding.subjectId !== subjectId ||
    binding.publicationId !== (publication?.publicationId ?? null)
  )
    throw unavailable();
  const evidence: SelectedPageEvidence = Object.freeze({
    realmId,
    contextId: binding.contextId,
    headRevisionId: binding.realmHead,
    realmVersion: binding.realmVersion,
    subjectId,
    publicationId: binding.publicationId,
  });
  return { evidence, title: result.title, address: result.address };
}

/** Only a verified empty slot on a readable Realm can select Global. */
export async function selectPage(
  authority: Authority,
  realmId: string,
  subject: string,
): Promise<SelectedPageSnapshot> {
  return authority.run(async () => {
    const selected = await observeSelection(authority, realmId, subject);
    if (!selected) throw unavailable();
    const { evidence, title, address } = selected;
    const context: SelectedContext =
      evidence.publicationId === null
        ? { id: GLOBAL_CONTEXT, population: { kind: 'global' } }
        : {
            id: evidence.contextId,
            population: { kind: 'realm', id: realmId, title, ...(address ? { address } : {}) },
          };
    await contextAuthority(authority, context.id);
    return Object.freeze({ context, evidence });
  });
}

/** Keep a fresh closing read. The original version detects removal followed
 * by restoration even when the revision, Context and publication are unchanged. */
export async function guardSelectedPage(authority: Authority, selected: SelectedPageSnapshot): Promise<void> {
  await authority.run(async () => {
    const expected = selected.evidence;
    const current = await observeSelection(authority, expected.realmId, expected.subjectId);
    await contextAuthority(authority, selected.context.id);
    if (
      !current ||
      (selected.context.population.kind === 'realm' && current.address !== selected.context.population.address) ||
      current.evidence.realmId !== expected.realmId ||
      current.evidence.subjectId !== expected.subjectId ||
      current.evidence.contextId !== expected.contextId ||
      current.evidence.headRevisionId !== expected.headRevisionId ||
      current.evidence.realmVersion !== expected.realmVersion ||
      current.evidence.publicationId !== expected.publicationId
    )
      throw unavailable();
  });
}
