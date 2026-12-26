import { verifySubjects, type Sources } from '../benchmark-shared/disclosure.ts';
import type { Info, Task } from './model.ts';

type Method = Pick<Info, 'subjectId' | 'judge'>;
function workIds(tasks: Task[]) {
  return tasks.flatMap((task) => (task.workId ? [task.workId] : []));
}

export function references(info: Method, tasks: Task[] = []) {
  return [info.subjectId, ...workIds(tasks), ...(info.judge ? [info.judge.releaseId] : [])];
}
export function verify(deps: Sources, info: Method, tasks: Task[], releases: string[], deadline: number) {
  return verifySubjects(
    deps,
    info.subjectId,
    info.judge ? [...releases, info.judge.releaseId] : releases,
    deadline,
    workIds(tasks),
  );
}
