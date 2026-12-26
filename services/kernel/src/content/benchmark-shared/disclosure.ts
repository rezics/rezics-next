import { readItemTypes } from '../../semantic/public-subject-facts.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { prepareKnowledgeSubjectDisclosure } from '../knowledge-subject-disclosure.ts';
import { KnowledgeNotFoundError, type KnowledgeDependencies } from '../knowledge-model.ts';

export type Sources = Pick<KnowledgeDependencies, 'pool' | 'access'>;
export async function visible(deps: Sources, ids: string[], deadline: number) {
  const check = await prepareKnowledgeSubjectDisclosure(deps, [...new Set(ids)], {
    actor: { kind: 'anonymous' },
    deadline,
  });
  return check();
}
export async function verifySubjects(
  deps: Sources,
  subjectId: string,
  releases: string[],
  deadline: number,
  related: string[] = [],
) {
  const ids = [...new Set([subjectId, ...releases, ...related])];
  if (!(await visible(deps, ids, deadline))) throw new KnowledgeNotFoundError();
  const types = await withReadTransaction(deps.pool, (client) => readItemTypes(client, ids), deadline);
  if (types.get(subjectId) !== 'rezics:Benchmark' || releases.some((id) => types.get(id) !== 'rezics:AIModelRelease'))
    throw new KnowledgeNotFoundError();
}

// The common path takes one batch. Isolate concealed references without dropping unrelated public entries.
export async function visibleSet(deps: Sources, ids: string[], deadline: number) {
  const allowed = new Set<string>();
  const unique = [...new Set(ids)];
  async function disclose(group: string[]): Promise<void> {
    if (await visible(deps, group, deadline)) {
      for (const id of group) allowed.add(id);
    } else if (group.length > 1) {
      const half = group.length >> 1;
      await disclose(group.slice(0, half));
      await disclose(group.slice(half));
    }
  }
  for (let i = 0; i < unique.length; i += 100) await disclose(unique.slice(i, i + 100));
  return allowed;
}
