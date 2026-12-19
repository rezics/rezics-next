import { readItemTypes } from '../../semantic/public-subject-facts.ts';
import { withReadTransaction } from '../../semantic/read.ts';
import { prepareKnowledgeSubjectDisclosure } from '../knowledge-subject-disclosure.ts';
import { KnowledgeNotFoundError, type KnowledgeDependencies } from '../knowledge-model.ts';
import type { Info, Task } from './model.ts';

export type Sources = Pick<KnowledgeDependencies, 'pool' | 'access'>;
export function references(info: Info, tasks: Task[] = []) {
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
export async function verify(deps: Sources, info: Info, tasks: Task[], releases: string[], deadline: number) {
  const ids = [...new Set([...references(info, tasks), ...releases])];
  if (!(await visible(deps, ids, deadline))) throw new KnowledgeNotFoundError();
  const types = await withReadTransaction(deps.pool, (client) => readItemTypes(client, ids), deadline);
  if (
    types.get(info.subjectId) !== 'rezics:Benchmark' ||
    [...releases, ...(info.judge ? [info.judge.releaseId] : [])].some((id) => types.get(id) !== 'rezics:AIModelRelease')
  )
    throw new KnowledgeNotFoundError();
}
