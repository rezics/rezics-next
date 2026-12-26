import { readItemTypes } from '../../semantic/public-subject-facts.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { prepareKnowledgeSubjectDisclosure } from '../knowledge-subject-disclosure.ts';
import { KnowledgeNotFoundError, type KnowledgeDependencies } from '../knowledge-model.ts';
import type { Info, Task } from './model.ts';

export type Sources = Pick<KnowledgeDependencies, 'pool' | 'access'>;
type Method = Pick<Info, 'subjectId' | 'judge'>;
export function references(info: Method, tasks: Task[] = []) {
  return [
    info.subjectId,
    ...tasks.flatMap((t) => (t.workId ? [t.workId] : [])),
    ...(info.judge ? [info.judge.releaseId] : []),
  ];
}
export async function visible(deps: Sources, ids: string[], deadline: number) {
  const check = await prepareKnowledgeSubjectDisclosure(deps, [...new Set(ids)], {
    actor: { kind: 'anonymous' },
    deadline,
  });
  return check();
}
export async function verify(deps: Sources, info: Method, tasks: Task[], releases: string[], deadline: number) {
  const ids = [...new Set([...references(info, tasks), ...releases])];
  if (!(await visible(deps, ids, deadline))) throw new KnowledgeNotFoundError();
  const types = await withReadTransaction(deps.pool, (client) => readItemTypes(client, ids), deadline);
  if (
    types.get(info.subjectId) !== 'rezics:Benchmark' ||
    [...releases, ...(info.judge ? [info.judge.releaseId] : [])].some((id) => types.get(id) !== 'rezics:AIModelRelease')
  )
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
