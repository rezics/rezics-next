import type { Pool } from 'pg';
import type { AuthoritativeTime, CommandAttempt } from '../command/command.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { readSubjectRedirectHead } from '../semantic/subject-redirect.ts';
import { readSubjectVisibilityPoint } from '../semantic/subject-visibility-point.ts';
import { accessCheck, commandAccessContext } from './access-port.ts';

/** Prepare exact subject disclosure outside the command checkout and verify the original point in the command. */
export async function prepareThreadSubjectReferences(
  deps: { pool: Pool; access: Access },
  actor: Actor,
  ids: readonly string[],
  deadline: number,
  attempt: CommandAttempt,
  requiredType?: string,
) {
  const context = commandAccessContext({ pool: deps.pool, deadline }, attempt);
  const subjects = await Promise.all(
    ids.map(async (id) => {
      const route = routeOf(id);
      if (route === null) return null;
      const resource = { route, id };
      const read = await accessCheck(
        deps.access,
        actor,
        'subject:read',
        { ...resource, eligibility: subjectReadEligibility(resource) },
        context,
      );
      return { params: { route, subject_id: id }, read };
    }),
  );
  return async (client: AccessClient, time: AuthoritativeTime) => {
    for (const entry of subjects) {
      if (!entry) return false;
      const current = await readSubjectVisibilityPoint(client, entry.params);
      if (
        current?.visibility !== 'visible' ||
        (requiredType && current.type !== requiredType) ||
        (await readSubjectRedirectHead(client, entry.params))
      )
        return false;
      if (!(await entry.read(client, time))) return false;
    }
    return true;
  };
}
